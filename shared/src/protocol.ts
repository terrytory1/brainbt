import type { GameId } from './games';

export interface PlayerInfo {
  id: string;
  nickname: string;
}

export interface MatchStart {
  matchId: string;
  /** 내 플레이어 id */
  you: string;
  players: PlayerInfo[];
  totalRounds: number;
}

export interface RoundStart {
  round: number;
  game: GameId;
  /** 이 시드로 양쪽이 같은 문제를 받는다 */
  seed: number;
  /** 수신 시점 기준 시작까지 남은 시간 (서버/클라 시계 차이에 영향 없음) */
  startsInMs: number;
  durationMs: number;
}

export interface AnswerMsg {
  round: number;
  /** 문제 번호 (0부터) */
  q: number;
  choice: number;
}

export interface AnswerResult {
  round: number;
  q: number;
  correct: boolean;
  delta: number;
  score: number;
  combo: number;
}

export interface ScoreUpdate {
  round: number;
  scores: Record<string, number>;
}

export interface RoundEnd {
  round: number;
  game: GameId;
  roundScores: Record<string, number>;
  correct: Record<string, number>;
  answered: Record<string, number>;
  totals: Record<string, number>;
  nextInMs: number;
}

export interface MatchEnd {
  /** null = 무승부 */
  winnerId: string | null;
  totals: Record<string, number>;
  reason: 'complete' | 'forfeit';
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type Ack<T> = (res: T) => void;

export interface ServerToClientEvents {
  'match:start': (m: MatchStart) => void;
  'round:start': (r: RoundStart) => void;
  'answer:result': (r: AnswerResult) => void;
  'score:update': (s: ScoreUpdate) => void;
  'round:end': (r: RoundEnd) => void;
  'match:end': (m: MatchEnd) => void;
  'rematch:status': (s: { requested: string[] }) => void;
  'opponent:left': () => void;
}

export interface ClientToServerEvents {
  'queue:join': (nickname: string, ack: Ack<Result>) => void;
  'queue:leave': () => void;
  'room:create': (nickname: string, ack: Ack<Result<{ code: string }>>) => void;
  'room:join': (p: { code: string; nickname: string }, ack: Ack<Result>) => void;
  'room:cancel': () => void;
  answer: (a: AnswerMsg) => void;
  'rematch:request': () => void;
  'match:leave': () => void;
}

export const NICKNAME_MAX = 12;

export function sanitizeNickname(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().slice(0, NICKNAME_MAX) : '';
  return s || '플레이어';
}
