import { randomInt, randomUUID } from 'node:crypto';
import {
  ROUND_GAMES,
  applyAnswer,
  generateQuestion,
  type AnswerMsg,
  type GameId,
  type MatchEnd,
  type PlayerInfo,
  type Timing,
} from '@brain/shared';
import type { GameServer, GameSocket } from './types';

interface PlayerState {
  socket: GameSocket;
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
  onRematch(sockets: GameSocket[]): void;
  onDispose(match: Match): void;
}

/** 매치가 끝난 뒤 재대결을 기다리는 시간 */
const KEEP_AFTER_END_MS = 2 * 60_000;

/**
 * 서버 권위(server-authoritative) 1:1 매치.
 * - 라운드마다 시드만 내려보내고, 클라이언트는 같은 시드로 문제를 직접 만든다 (문제마다 왕복 없음).
 * - 정답 판정과 점수는 서버가 같은 시드로 문제를 다시 만들어 계산한다. 클라이언트 점수는 믿지 않는다.
 */
export class Match {
  readonly id = randomUUID();
  private readonly players: PlayerState[];
  private round = -1;
  private game: GameId = ROUND_GAMES[0];
  private seed = 0;
  private startAt = 0;
  private endAt = 0;
  private phase: 'idle' | 'round' | 'between' | 'done' = 'idle';
  private timer: NodeJS.Timeout | undefined;
  private readonly rematch = new Set<string>();

  constructor(
    private readonly io: GameServer,
    sockets: GameSocket[],
    private readonly timing: Timing,
    private readonly hooks: MatchHooks,
  ) {
    this.players = sockets.map((socket) => ({
      socket,
      info: { id: socket.id, nickname: socket.data.nickname },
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

  private collect(fn: (p: PlayerState) => number): Record<string, number> {
    return Object.fromEntries(this.players.map((p) => [p.info.id, fn(p)]));
  }

  private schedule(ms: number, fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, ms);
    this.timer.unref?.();
  }

  start(): void {
    const players = this.players.map((p) => p.info);
    for (const p of this.players) {
      p.socket.join(this.room);
      p.socket.data.matchId = this.id;
      p.socket.emit('match:start', {
        matchId: this.id,
        you: p.info.id,
        players,
        totalRounds: ROUND_GAMES.length,
      });
    }
    this.nextRound();
  }

  private nextRound(): void {
    this.round++;
    if (this.round >= ROUND_GAMES.length) return this.finish('complete');

    this.game = ROUND_GAMES[this.round];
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
    this.io.to(this.room).emit('round:start', {
      round: this.round,
      game: this.game,
      seed: this.seed,
      startsInMs: countdownMs,
      durationMs: roundMs,
    });
    this.schedule(countdownMs + roundMs + graceMs, () => this.endRound());
  }

  handleAnswer(playerId: string, msg: AnswerMsg): void {
    if (this.phase !== 'round') return;
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || !msg || msg.round !== this.round || msg.q !== p.q) return;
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

    p.socket.emit('answer:result', {
      round: this.round,
      q,
      correct,
      delta: r.delta,
      score: r.score,
      combo: r.combo,
    });
    this.io.to(this.room).emit('score:update', {
      round: this.round,
      scores: this.collect((x) => x.score),
    });
  }

  private endRound(): void {
    this.phase = 'between';
    for (const p of this.players) p.total += p.score;
    this.io.to(this.room).emit('round:end', {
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
    if (winnerId === undefined) {
      const [a, b] = this.players;
      winnerId = a.total === b.total ? undefined : a.total > b.total ? a.info.id : b.info.id;
    }
    this.io.to(this.room).emit('match:end', {
      winnerId: winnerId ?? null,
      totals: this.collect((p) => p.total),
      reason,
    });
    this.schedule(KEEP_AFTER_END_MS, () => this.dispose());
  }

  /** 나가기 또는 연결 끊김 */
  leave(playerId: string): void {
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left) return;
    p.left = true;
    p.socket.leave(this.room);
    if (p.socket.data.matchId === this.id) delete p.socket.data.matchId;

    const others = this.players.filter((x) => !x.left);
    for (const o of others) o.socket.emit('opponent:left');

    if (this.phase !== 'done') {
      // 도중에 나가면 남은 사람의 기권승. 이번 라운드 점수도 합산해서 보여준다.
      if (this.phase === 'round') for (const x of this.players) x.total += x.score;
      this.finish('forfeit', others[0]?.info.id);
    }
    if (others.length === 0) this.dispose();
  }

  requestRematch(playerId: string): void {
    if (this.phase !== 'done') return;
    if (this.players.some((p) => p.left || !p.socket.connected)) return;
    this.rematch.add(playerId);
    this.io.to(this.room).emit('rematch:status', { requested: [...this.rematch] });
    if (this.rematch.size === this.players.length) {
      const sockets = this.players.map((p) => p.socket);
      this.dispose();
      this.hooks.onRematch(sockets);
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const p of this.players) {
      p.socket.leave(this.room);
      if (p.socket.data.matchId === this.id) delete p.socket.data.matchId;
    }
    this.hooks.onDispose(this);
  }
}
