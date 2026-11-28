import { randomInt, randomUUID } from 'node:crypto';
import {
  EMOTES,
  applyAnswer,
  generateQuestion,
  pickRoundGames,
  type AnswerMsg,
  type BotSkill,
  type GameId,
  type Look,
  type MatchEnd,
  type MatchMode,
  type MatchResume,
  type MatchStart,
  type PlayerInfo,
  type RoundEnd,
  type ServerToClientEvents,
  type TierId,
  type Timing,
} from '@brain/shared';
import { botThink } from './bot';
import { log } from './log';
import type { GameServer, GameSocket } from './types';

/** 녹화된 답 하나: 라운드 시작 후 at(ms)에 q번 문제에 choice 를 골랐다 */
export interface AnswerRecord {
  at: number;
  q: number;
  choice: number;
}

/** 매치 참가자 */
export type Participant =
  | { kind: 'human'; socket: GameSocket; userId: string; nickname: string; title: string | null; tier: TierId; look: Look }
  | { kind: 'bot'; nickname: string; skill: BotSkill }
  /** 도전장: 다른 사람의 녹화된 플레이를 그대로 재생 */
  | { kind: 'ghost'; userId: string; nickname: string; title: string | null; look: Look; timeline: AnswerRecord[][] };

export interface RoundStat {
  game: GameId;
  score: number;
  correct: number;
  answered: number;
  maxCombo: number;
}

export interface PlayerSummary {
  id: string;
  kind: Participant['kind'];
  userId?: string;
  skill?: BotSkill;
  total: number;
  rounds: RoundStat[];
  recording: AnswerRecord[][];
}

export interface MatchSummary {
  matchId: string;
  mode: MatchMode;
  games: GameId[];
  seeds: number[];
  reason: MatchEnd['reason'];
  winnerId: string | null;
  players: PlayerSummary[];
  challengeId?: string;
  challengeTo?: string | null;
  /** 누가 라운드 도중에 나갔다면 그때 하던 게임 (이탈률 통계) */
  abandonedGame?: GameId;
}

export interface MatchOptions {
  mode: MatchMode;
  /** 도전장처럼 같은 문제를 다시 풀어야 할 때 고정 */
  games?: GameId[];
  seeds?: number[];
  challengeId?: string;
  challengeTo?: string | null;
  /** 연결이 끊긴 사람을 기다려 주는 시간 */
  reconnectGraceMs: number;
}

interface MatchHooks {
  onEnd(match: Match, summary: MatchSummary): void;
  onRematch(participants: Participant[], opts: MatchOptions): void;
  onDispose(match: Match): void;
}

interface PlayerState {
  participant: Participant;
  info: PlayerInfo;
  socket: GameSocket | null;
  left: boolean;
  graceTimer?: NodeJS.Timeout;
  total: number;
  score: number;
  combo: number;
  maxCombo: number;
  q: number;
  correct: number;
  answered: number;
  lastAnswerAt: number;
  rounds: RoundStat[];
  recording: AnswerRecord[][];
}

/** 매치가 끝난 뒤 재대결을 기다리는 시간 */
const KEEP_AFTER_END_MS = 2 * 60_000;

function playerInfo(p: Participant): PlayerInfo {
  switch (p.kind) {
    case 'human':
      return { id: p.userId, nickname: p.nickname, title: p.title, tier: p.tier, look: p.look };
    case 'bot':
      return { id: `bot:${randomUUID()}`, nickname: p.nickname, isBot: true };
    case 'ghost':
      return { id: `ghost:${p.userId}`, nickname: p.nickname, title: p.title, look: p.look, isGhost: true };
  }
}

/**
 * 서버 권위(server-authoritative) 매치. 1명(도전장 기록) 또는 2명.
 * - 라운드마다 시드만 내려보내고, 클라이언트는 같은 시드로 문제를 직접 만든다 (문제마다 왕복 없음).
 * - 정답 판정과 점수는 서버가 같은 시드로 문제를 다시 만들어 계산한다. 클라이언트 점수는 믿지 않는다.
 * - 봇과 고스트도 사람과 똑같이 handleAnswer 를 거친다 (같은 규칙으로 채점).
 * - 연결이 끊겨도 reconnectGraceMs 동안 자리를 지켜 주고, 다시 붙으면 지금 상태를 보내준다.
 */
export class Match {
  readonly id = randomUUID();
  readonly mode: MatchMode;
  private readonly players: PlayerState[];
  private readonly games: GameId[];
  private readonly seeds: number[];
  private round = -1;
  private startAt = 0;
  private endAt = 0;
  private phase: 'idle' | 'round' | 'between' | 'done' = 'idle';
  private startedAt = 0;
  private timer: NodeJS.Timeout | undefined;
  private readonly actorTimers = new Set<NodeJS.Timeout>();
  private readonly rematch = new Set<string>();
  private readonly history: RoundEnd[] = [];
  private matchEnd: MatchEnd | null = null;
  private abandonedGame: GameId | undefined;

  constructor(
    private readonly io: GameServer,
    participants: Participant[],
    private readonly timing: Timing,
    private readonly opts: MatchOptions,
    private readonly hooks: MatchHooks,
  ) {
    this.mode = opts.mode;
    this.games = opts.games ?? pickRoundGames();
    this.seeds = opts.seeds ?? this.games.map(() => randomInt(0, 0xffffffff));
    this.players = participants.map((participant) => ({
      participant,
      info: playerInfo(participant),
      socket: participant.kind === 'human' ? participant.socket : null,
      left: false,
      total: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      q: 0,
      correct: 0,
      answered: 0,
      lastAnswerAt: 0,
      rounds: [],
      recording: [],
    }));
  }

  get isActive(): boolean {
    return this.phase !== 'done';
  }

  /** 이 매치에 (아직 나가지 않고) 참가 중인 사람 계정들 */
  humanUserIds(): string[] {
    return this.players.filter((p) => p.participant.kind === 'human' && !p.left).map((p) => p.info.id);
  }

  private get room(): string {
    return `match:${this.id}`;
  }

  private emitAll<E extends keyof ServerToClientEvents>(ev: E, ...args: Parameters<ServerToClientEvents[E]>): void {
    this.io.to(this.room).emit(ev, ...args);
  }

  sendTo<E extends keyof ServerToClientEvents>(
    playerId: string,
    ev: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ): void {
    this.players.find((p) => p.info.id === playerId)?.socket?.emit(ev, ...args);
  }

  private collect(fn: (p: PlayerState) => number): Record<string, number> {
    return Object.fromEntries(this.players.map((p) => [p.info.id, fn(p)]));
  }

  private schedule(ms: number, fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, ms);
    this.timer.unref?.();
  }

  private scheduleActor(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.actorTimers.delete(t);
      fn();
    }, Math.max(0, ms));
    t.unref?.();
    this.actorTimers.add(t);
  }

  private clearActorTimers(): void {
    for (const t of this.actorTimers) clearTimeout(t);
    this.actorTimers.clear();
  }

  private startInfo(p: PlayerState): MatchStart {
    return {
      matchId: this.id,
      mode: this.mode,
      you: p.info.id,
      players: this.players.map((x) => x.info),
      totalRounds: this.games.length,
    };
  }

  private bindSocket(p: PlayerState, socket: GameSocket): void {
    p.socket = socket;
    socket.join(this.room);
    socket.data.matchId = this.id;
  }

  private unbindSocket(p: PlayerState): void {
    if (!p.socket) return;
    p.socket.leave(this.room);
    if (p.socket.data.matchId === this.id) delete p.socket.data.matchId;
    p.socket = null;
  }

  start(): void {
    for (const p of this.players) {
      if (!p.socket) continue;
      this.bindSocket(p, p.socket);
      p.socket.emit('match:start', this.startInfo(p));
    }
    this.startedAt = Date.now();
    log.info('match_start', {
      matchId: this.id,
      mode: this.mode,
      games: this.games,
      players: this.players.map((p) =>
        p.participant.kind === 'human'
          ? p.participant.socket.data.platform
          : p.participant.kind === 'bot'
            ? `bot:${p.participant.skill}`
            : 'ghost',
      ),
    });
    this.nextRound();
  }

  private nextRound(): void {
    this.round++;
    if (this.round >= this.games.length) return this.finish('complete');

    for (const p of this.players) {
      p.score = 0;
      p.combo = 0;
      p.maxCombo = 0;
      p.q = 0;
      p.correct = 0;
      p.answered = 0;
      p.lastAnswerAt = 0;
      p.recording[this.round] = [];
    }
    const { countdownMs, roundMs, graceMs } = this.timing;
    this.startAt = Date.now() + countdownMs;
    this.endAt = this.startAt + roundMs;
    this.phase = 'round';
    this.emitAll('round:start', this.roundStart());
    this.schedule(countdownMs + roundMs + graceMs, () => this.endRound());

    for (const p of this.players) {
      if (p.participant.kind === 'bot') this.scheduleBot(p);
      if (p.participant.kind === 'ghost') this.scheduleGhost(p, p.participant.timeline[this.round] ?? []);
    }
  }

  private roundStart() {
    return {
      round: this.round,
      game: this.games[this.round],
      seed: this.seeds[this.round],
      startsInMs: this.startAt - Date.now(),
      durationMs: this.timing.roundMs,
    };
  }

  /** 봇이 다음 문제를 언제 무엇으로 풀지 정하고 예약 */
  private scheduleBot(p: PlayerState): void {
    if (p.participant.kind !== 'bot' || this.phase !== 'round' || p.left) return;
    const game = this.games[this.round];
    const question = generateQuestion(game, this.seeds[this.round], p.q);
    const move = botThink(p.participant.skill, game, p.q, question);
    const now = Date.now();
    const at = Math.max(now, this.startAt, p.lastAnswerAt) + move.delayMs;
    if (at > this.endAt) return;
    const round = this.round;
    const q = p.q;
    this.scheduleActor(at - now, () => {
      this.handleAnswer(p.info.id, { round, q, choice: move.choice });
      this.scheduleBot(p);
    });
  }

  /** 고스트: 녹화된 시각에 녹화된 답을 그대로 */
  private scheduleGhost(p: PlayerState, records: AnswerRecord[]): void {
    const round = this.round;
    const now = Date.now();
    for (const r of records) {
      this.scheduleActor(this.startAt + r.at - now, () =>
        this.handleAnswer(p.info.id, { round, q: r.q, choice: r.choice }, true),
      );
    }
  }

  /** trusted: 서버가 재생하는 녹화 기록 (타이머 오차로 연타 판정에 걸리지 않게) */
  handleAnswer(playerId: string, msg: AnswerMsg, trusted = false): void {
    if (this.phase !== 'round') return;
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left || !msg || msg.round !== this.round || msg.q !== p.q) return;
    if (!Number.isInteger(msg.choice)) return;

    const now = Date.now();
    // 카운트다운 중이거나 (유예시간 포함) 종료 후 도착한 답은 무시
    if (now < this.startAt - 100 || now > this.endAt + this.timing.graceMs) return;

    const question = generateQuestion(this.games[this.round], this.seeds[this.round], p.q);
    let correct = msg.choice === question.answer;
    if (!trusted && now - p.lastAnswerAt < this.timing.minAnswerIntervalMs) correct = false;
    p.lastAnswerAt = now;

    const r = applyAnswer(p, correct);
    p.score = r.score;
    p.combo = r.combo;
    p.maxCombo = Math.max(p.maxCombo, r.combo);
    p.answered++;
    if (correct) p.correct++;
    p.recording[this.round].push({ at: now - this.startAt, q: p.q, choice: msg.choice });
    const q = p.q++;

    p.socket?.emit('answer:result', { round: this.round, q, correct, delta: r.delta, score: r.score, combo: r.combo });
    this.emitAll('score:update', { round: this.round, scores: this.collect((x) => x.score) });
  }

  /** 라운드 결과를 누적 기록으로 옮긴다 */
  private closeRound(): void {
    for (const p of this.players) {
      p.total += p.score;
      p.rounds.push({
        game: this.games[this.round],
        score: p.score,
        correct: p.correct,
        answered: p.answered,
        maxCombo: p.maxCombo,
      });
    }
  }

  private endRound(): void {
    this.phase = 'between';
    this.clearActorTimers();
    this.closeRound();
    const end: RoundEnd = {
      round: this.round,
      game: this.games[this.round],
      roundScores: this.collect((p) => p.score),
      correct: this.collect((p) => p.correct),
      answered: this.collect((p) => p.answered),
      totals: this.collect((p) => p.total),
      nextInMs: this.timing.betweenRoundsMs,
    };
    this.history.push(end);
    this.emitAll('round:end', end);
    this.botReact(end);
    this.schedule(this.timing.betweenRoundsMs, () => this.nextRound());
  }

  /** 봇도 가끔 이모티콘으로 반응 (덜 기계적으로 느껴지게) */
  private botReact(end: RoundEnd): void {
    for (const p of this.players) {
      if (p.participant.kind !== 'bot' || Math.random() > 0.35) continue;
      const mine = end.roundScores[p.info.id];
      const best = Math.max(...Object.values(end.roundScores));
      const emote = mine >= best ? 1 /* 🔥 */ : Math.random() < 0.5 ? 2 /* 😱 */ : 4; /* 🤔 */
      this.scheduleActor(400 + Math.random() * 1200, () => this.emitAll('emote', { from: p.info.id, emote }));
    }
  }

  private finish(reason: MatchEnd['reason'], winnerId?: string | null): void {
    clearTimeout(this.timer);
    this.phase = 'done';
    this.clearActorTimers();
    if (winnerId === undefined) {
      const [a, b] = this.players;
      winnerId = !b || a.total === b.total ? null : a.total > b.total ? a.info.id : b.info.id;
    }
    this.matchEnd = { winnerId, totals: this.collect((p) => p.total), reason };
    this.emitAll('match:end', this.matchEnd);
    log.info('match_end', {
      matchId: this.id,
      mode: this.mode,
      reason,
      rounds: this.round + 1,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
    });

    this.hooks.onEnd(this, {
      matchId: this.id,
      mode: this.mode,
      games: this.games,
      seeds: this.seeds,
      reason,
      winnerId,
      challengeId: this.opts.challengeId,
      challengeTo: this.opts.challengeTo,
      abandonedGame: this.abandonedGame,
      players: this.players.map((p) => ({
        id: p.info.id,
        kind: p.participant.kind,
        userId: p.participant.kind === 'bot' ? undefined : p.participant.userId,
        skill: p.participant.kind === 'bot' ? p.participant.skill : undefined,
        total: p.total,
        rounds: p.rounds,
        recording: p.recording,
      })),
    });

    if (!this.players.some((p) => p.socket && !p.left)) this.dispose();
    else this.schedule(KEEP_AFTER_END_MS, () => this.dispose());
  }

  // ───────────── 연결 끊김 · 재접속 ─────────────

  /** 연결이 끊김: 잠시 자리를 지켜 주고, 시간이 지나면 나간 것으로 처리 */
  detach(playerId: string): void {
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left) return;
    if (this.phase === 'done') return this.leave(playerId);
    this.unbindSocket(p);
    this.emitAll('opponent:connection', { connected: false });
    clearTimeout(p.graceTimer);
    p.graceTimer = setTimeout(() => this.leave(playerId), this.opts.reconnectGraceMs);
    p.graceTimer.unref?.();
  }

  /** 다시 접속: 소켓을 바꿔 끼우고 지금 상태를 보낸다 */
  attach(playerId: string, socket: GameSocket): boolean {
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left) return false;
    clearTimeout(p.graceTimer);
    if (p.socket && p.socket.id !== socket.id) this.unbindSocket(p);
    this.bindSocket(p, socket);
    if (p.participant.kind === 'human') p.participant = { ...p.participant, socket };

    const resume: MatchResume = {
      start: this.startInfo(p),
      history: this.history,
      round: this.phase === 'round' ? this.roundStart() : null,
      phase: this.phase === 'idle' ? 'round' : this.phase,
      myQ: p.q,
      scores: this.collect((x) => x.score),
      myCombo: p.combo,
      matchEnd: this.matchEnd,
    };
    socket.emit('match:resume', resume);
    socket.to(this.room).emit('opponent:connection', { connected: true });
    return true;
  }

  /** 나가기 (직접 나가거나, 재접속 대기 시간이 지남) */
  leave(playerId: string): void {
    const p = this.players.find((x) => x.info.id === playerId);
    if (!p || p.left) return;
    p.left = true;
    clearTimeout(p.graceTimer);
    this.unbindSocket(p);

    const others = this.players.filter((x) => !x.left);
    this.emitAll('opponent:left');

    if (this.phase !== 'done') {
      // 도중에 나가면 남은 쪽의 기권승. 진행 중이던 라운드 점수도 합산한다.
      if (this.phase === 'round') {
        this.abandonedGame = this.games[this.round];
        this.closeRound();
      }
      this.finish('forfeit', others[0]?.info.id ?? null);
    }
    if (!others.some((x) => x.socket)) this.dispose();
  }

  emote(playerId: string, emote: number): void {
    if (!Number.isInteger(emote) || emote < 0 || emote >= EMOTES.length) return;
    if (!this.players.some((p) => p.info.id === playerId && !p.left)) return;
    this.emitAll('emote', { from: playerId, emote });
  }

  requestRematch(playerId: string): void {
    if (this.phase !== 'done') return;
    // 도전장은 한 번뿐
    if (this.mode === 'challenge' || this.mode === 'challenge-record') return;
    if (this.players.some((p) => p.left || (p.participant.kind === 'human' && !p.socket?.connected))) return;

    this.rematch.add(playerId);
    // 봇은 항상 재대결 수락
    for (const p of this.players) if (p.participant.kind === 'bot') this.rematch.add(p.info.id);
    this.emitAll('rematch:status', { requested: [...this.rematch] });

    if (this.rematch.size === this.players.length) {
      const participants = this.players.map((p) =>
        p.participant.kind === 'human' ? { ...p.participant, socket: p.socket! } : p.participant,
      );
      this.dispose();
      this.hooks.onRematch(participants, {
        mode: this.mode,
        // 게임 하나만 연습 중이었으면 같은 게임으로 (문제는 새로)
        games: this.mode === 'practice' ? this.opts.games : undefined,
        reconnectGraceMs: this.opts.reconnectGraceMs,
      });
    }
  }

  private disposed = false;

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.timer);
    this.clearActorTimers();
    for (const p of this.players) {
      clearTimeout(p.graceTimer);
      this.unbindSocket(p);
    }
    this.hooks.onDispose(this);
  }
}
