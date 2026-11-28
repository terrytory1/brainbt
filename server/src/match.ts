import { randomInt, randomUUID } from 'node:crypto';
import {
  pickRoundGames,
  applyAnswer,
  generateQuestion,
  type AnswerMsg,
  type BotSkill,
  type GameId,
  type MatchEnd,
  type PlayerInfo,
  type ServerToClientEvents,
  type Timing,
} from '@brain/shared';
import { botThink } from './bot';
import { log } from './log';
import type { GameServer, GameSocket } from './types';

/** 매치 참가자: 사람(소켓) 또는 서버가 직접 움직이는 봇 */
export type Participant =
  | { kind: 'human'; socket: GameSocket }
  | { kind: 'bot'; nickname: string; skill: BotSkill };

interface PlayerState {
  participant: Participant;
  info: PlayerInfo;
  left: boolean;
  total: number;
  /** 현재 라운드 */
  score: number;
  combo: number;
  q: number;
  correct: number;
  answered: number;
  lastAnswerAt: number;
}

interface MatchHooks {
  onRematch(participants: Participant[]): void;
  onDispose(match: Match): void;
}

/** 매치가 끝난 뒤 재대결을 기다리는 시간 */
const KEEP_AFTER_END_MS = 2 * 60_000;

const socketOf = (p: PlayerState) => (p.participant.kind === 'human' ? p.participant.socket : undefined);

/**
 * 서버 권위(server-authoritative) 1:1 매치.
 * - 라운드마다 시드만 내려보내고, 클라이언트는 같은 시드로 문제를 직접 만든다 (문제마다 왕복 없음).
 * - 정답 판정과 점수는 서버가 같은 시드로 문제를 다시 만들어 계산한다. 클라이언트 점수는 믿지 않는다.
 * - 봇도 사람과 똑같이 handleAnswer 를 거친다 (같은 규칙으로 채점).
 */
export class Match {
  readonly id = randomUUID();
  private readonly players: PlayerState[];
  private round = -1;
  private readonly games: GameId[] = pickRoundGames();
  private game: GameId = this.games[0];
  private seed = 0;
  private startAt = 0;
  private endAt = 0;
  private phase: 'idle' | 'round' | 'between' | 'done' = 'idle';
  private startedAt = 0;
  private timer: NodeJS.Timeout | undefined;
  private readonly botTimers = new Set<NodeJS.Timeout>();
  private readonly rematch = new Set<string>();

  constructor(
    private readonly io: GameServer,
    participants: Participant[],
    private readonly timing: Timing,
    private readonly hooks: MatchHooks,
  ) {
    this.players = participants.map((participant) => ({
      participant,
      info:
        participant.kind === 'human'
          ? { id: participant.socket.id, nickname: participant.socket.data.nickname }
          : { id: `bot:${randomUUID()}`, nickname: participant.nickname, isBot: true },
      left: false,
      total: 0,
      score: 0,
      combo: 0,
      q: 0,
      correct: 0,
      answered: 0,
      lastAnswerAt: 0,
    }));
  }

  get isActive(): boolean {
    return this.phase !== 'done';
  }

  private get room(): string {
    return `match:${this.id}`;
  }

  private emitAll<E extends keyof ServerToClientEvents>(
    ev: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ): void {
    this.io.to(this.room).emit(ev, ...args);
  }

  private collect(fn: (p: PlayerState) => number): Record<string, number> {
    return Object.fromEntries(this.players.map((p) => [p.info.id, fn(p)]));
  }

  private schedule(ms: number, fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, ms);
    this.timer.unref?.();
  }

  private clearBotTimers(): void {
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers.clear();
  }

  start(): void {
    const players = this.players.map((p) => p.info);
    for (const p of this.players) {
      const socket = socketOf(p);
      if (!socket) continue;
      socket.join(this.room);
      socket.data.matchId = this.id;
      socket.emit('match:start', {
        matchId: this.id,
        you: p.info.id,
        players,
        totalRounds: this.games.length,
      });
    }
    this.startedAt = Date.now();
    log.info('match_start', {
      matchId: this.id,
      games: this.games,
      players: this.players.map((p) =>
        p.participant.kind === 'bot' ? `bot:${p.participant.skill}` : p.participant.socket.data.platform,
      ),
    });
    this.nextRound();
  }

  private nextRound(): void {
    this.round++;
    if (this.round >= this.games.length) return this.finish('complete');

    this.game = this.games[this.round];
    this.seed = randomInt(0, 0xffffffff);
    for (const p of this.players) {
      p.score = 0;
      p.combo = 0;
      p.q = 0;
      p.correct = 0;
      p.answered = 0;
      p.lastAnswerAt = 0;
    }
    const { countdownMs, roundMs, graceMs } = this.timing;
    const now = Date.now();
    this.startAt = now + countdownMs;
    this.endAt = this.startAt + roundMs;
    this.phase = 'round';
    this.emitAll('round:start', {
      round: this.round,
      game: this.game,
      seed: this.seed,
      startsInMs: countdownMs,
      durationMs: roundMs,
    });
    this.schedule(countdownMs + roundMs + graceMs, () => this.endRound());
    for (const p of this.players) if (p.participant.kind === 'bot') this.scheduleBot(p);
  }

  /** 봇이 다음 문제를 언제 무엇으로 풀지 정하고 예약 */
  private scheduleBot(p: PlayerState): void {
    if (p.participant.kind !== 'bot' || this.phase !== 'round' || p.left) return;
    const question = generateQuestion(this.game, this.seed, p.q);
    const move = botThink(p.participant.skill, this.game, p.q, question);
    const now = Date.now();
    const at = Math.max(now, this.startAt, p.lastAnswerAt) + move.delayMs;
    if (at > this.endAt) return;

    const round = this.round;
    const q = p.q;
    const t = setTimeout(() => {
      this.botTimers.delete(t);
      this.handleAnswer(p.info.id, { round, q, choice: move.choice });
      this.scheduleBot(p);
    }, at - now);
    t.unref?.();
    this.botTimers.add(t);
  }

  handleAnswer(playerId: string, msg: AnswerMsg): void {
    if (this.phase !== 'round') return;
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left || !msg || msg.round !== this.round || msg.q !== p.q) return;
    if (!Number.isInteger(msg.choice)) return;

    const now = Date.now();
    // 카운트다운 중이거나 (유예시간 포함) 종료 후 도착한 답은 무시
    if (now < this.startAt - 100 || now > this.endAt + this.timing.graceMs) return;

    const question = generateQuestion(this.game, this.seed, p.q);
    let correct = msg.choice === question.answer;
    if (now - p.lastAnswerAt < this.timing.minAnswerIntervalMs) correct = false;
    p.lastAnswerAt = now;

    const r = applyAnswer(p, correct);
    p.score = r.score;
    p.combo = r.combo;
    p.answered++;
    if (correct) p.correct++;
    const q = p.q++;

    socketOf(p)?.emit('answer:result', {
      round: this.round,
      q,
      correct,
      delta: r.delta,
      score: r.score,
      combo: r.combo,
    });
    this.emitAll('score:update', { round: this.round, scores: this.collect((x) => x.score) });
  }

  private endRound(): void {
    this.phase = 'between';
    this.clearBotTimers();
    for (const p of this.players) p.total += p.score;
    this.emitAll('round:end', {
      round: this.round,
      game: this.game,
      roundScores: this.collect((p) => p.score),
      correct: this.collect((p) => p.correct),
      answered: this.collect((p) => p.answered),
      totals: this.collect((p) => p.total),
      nextInMs: this.timing.betweenRoundsMs,
    });
    this.schedule(this.timing.betweenRoundsMs, () => this.nextRound());
  }

  private finish(reason: MatchEnd['reason'], winnerId?: string): void {
    this.phase = 'done';
    this.clearBotTimers();
    if (winnerId === undefined) {
      const [a, b] = this.players;
      winnerId = a.total === b.total ? undefined : a.total > b.total ? a.info.id : b.info.id;
    }
    this.emitAll('match:end', {
      winnerId: winnerId ?? null,
      totals: this.collect((p) => p.total),
      reason,
    });
    log.info('match_end', {
      matchId: this.id,
      reason,
      rounds: this.round + 1,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      vsBot: this.players.some((p) => p.participant.kind === 'bot'),
    });
    this.schedule(KEEP_AFTER_END_MS, () => this.dispose());
  }

  /** 나가기 또는 연결 끊김 */
  leave(playerId: string): void {
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left) return;
    p.left = true;
    const socket = socketOf(p);
    if (socket) {
      socket.leave(this.room);
      if (socket.data.matchId === this.id) delete socket.data.matchId;
    }

    const others = this.players.filter((x) => !x.left);
    this.emitAll('opponent:left');

    if (this.phase !== 'done') {
      // 도중에 나가면 남은 사람의 기권승. 이번 라운드 점수도 합산해서 보여준다.
      if (this.phase === 'round') for (const x of this.players) x.total += x.score;
      this.finish('forfeit', others[0]?.info.id);
    }
    // 사람이 아무도 안 남았으면 (봇만 남음) 바로 정리
    if (!others.some((x) => x.participant.kind === 'human')) this.dispose();
  }

  requestRematch(playerId: string): void {
    if (this.phase !== 'done') return;
    const humansOk = this.players.every((p) => {
      const s = socketOf(p);
      return !p.left && (!s || s.connected);
    });
    if (!humansOk) return;

    this.rematch.add(playerId);
    // 봇은 항상 재대결 수락
    for (const p of this.players) if (p.participant.kind === 'bot') this.rematch.add(p.info.id);
    this.emitAll('rematch:status', { requested: [...this.rematch] });

    if (this.rematch.size === this.players.length) {
      const participants = this.players.map((p) => p.participant);
      this.dispose();
      this.hooks.onRematch(participants);
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.clearBotTimers();
    for (const p of this.players) {
      const socket = socketOf(p);
      if (!socket) continue;
      socket.leave(this.room);
      if (socket.data.matchId === this.id) delete socket.data.matchId;
    }
    this.hooks.onDispose(this);
  }
}
