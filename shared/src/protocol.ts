import type { GameId } from './games';

/**
 * 클라이언트-서버 호환 버전. 아래 중 하나라도 바뀌면 올린다.
 * - 이벤트/메시지 형태
 * - 문제 생성 규칙 (같은 시드 → 같은 문제가 깨지므로, 다른 버전끼리는 매칭하지 않는다)
 * - 점수 규칙
 */
export const PROTOCOL_VERSION = 2; // v2: 미니게임 4종 추가 (방향 판단, 규칙 전환, 개수 세기, 기억 비교)

/** 서버가 받아주는 가장 오래된 클라이언트 버전. 이보다 낮으면 업데이트 요구 */
export const MIN_PROTOCOL_VERSION = 2; // v1 은 새 게임을 그릴 수 없음 (아직 출시 전이라 바로 올림)

export type Platform = 'web' | 'ios' | 'android';

/** 소켓 접속 시 handshake.auth 로 보내는 값 */
export interface ClientHello {
  protocol: number;
  platform: Platform;
  appVersion: string;
}

/** 버전이 낮아 접속이 거부될 때 connect_error 의 message */
export const UPDATE_REQUIRED = 'update_required';

export interface PlayerInfo {
  id: string;
  nickname: string;
  isBot?: boolean;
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
  /** 연습 모드: 바로 봇과 대전 */
  'bot:start': (p: { nickname: string; skill: BotSkill }, ack: Ack<Result>) => void;
  answer: (a: AnswerMsg) => void;
  'rematch:request': () => void;
  'match:leave': () => void;
}

export const BOT_SKILLS = ['easy', 'normal', 'hard'] as const;
export type BotSkill = (typeof BOT_SKILLS)[number];

export const NICKNAME_MAX = 12;

export function sanitizeNickname(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().slice(0, NICKNAME_MAX) : '';
  return s || '플레이어';
}
