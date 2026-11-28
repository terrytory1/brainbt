import type { GameId } from './games';
import type { Look, ProductId } from './cosmetics';
import type { ReportReason } from './moderation';
import type { TierId } from './progression';

/**
 * 클라이언트-서버 호환 버전. 아래 중 하나라도 바뀌면 올린다.
 * - 이벤트/메시지 형태
 * - 문제 생성 규칙 (같은 시드 → 같은 문제가 깨지므로, 다른 버전끼리는 매칭하지 않는다)
 * - 점수 규칙
 */
export const PROTOCOL_VERSION = 6; // v6: 구글 로그인, 코인·꾸미기, 결제, 신고·차단

/** 서버가 받아주는 가장 오래된 클라이언트 버전. 이보다 낮으면 업데이트 요구 */
export const MIN_PROTOCOL_VERSION = 6;

export type Platform = 'web' | 'ios' | 'android';

/** 소켓 접속 시 handshake.auth 로 보내는 값 */
export interface ClientHello {
  protocol: number;
  platform: Platform;
  appVersion: string;
  /** 게스트 계정 토큰. 없으면 서버가 새 계정을 만들어 session 으로 돌려준다 */
  token?: string;
}

/** 버전이 낮아 접속이 거부될 때 connect_error 의 message */
export const UPDATE_REQUIRED = 'update_required';

// ───────────── 계정 ─────────────

export interface UserSummary {
  id: string;
  nickname: string;
  friendCode: string;
  title: string | null;
  rating: number;
  tier: TierId;
  xp: number;
  dayStreak: number;
  coins: number;
  look: Look;
  /** 가지고 있는 꾸미기 아이템 id */
  owned: string[];
  /** 광고 제거를 샀는지 */
  noAds: boolean;
  /** 구글 계정과 연결돼 있으면 그 이메일 */
  google: { email: string } | null;
}

export interface Session {
  user: UserSummary;
  /** 새로 만든 계정이면 토큰을 내려준다 (기기에 저장) */
  token?: string;
  /** 진행 중이던 매치에 다시 붙었는지 */
  resumed: boolean;
}

export interface MissionState {
  id: string;
  text: string;
  target: number;
  progress: number;
  done: boolean;
}

export interface Profile {
  user: UserSummary;
  season: string;
  seasonPlays: number;
  bestRating: number;
  lastSeason: { season: string; rating: number } | null;
  plays: number;
  wins: number;
  losses: number;
  draws: number;
  bestWinStreak: number;
  abilities: Partial<Record<GameId, number>>;
  /** 게임별 라운드 승패 */
  gameRecords: Partial<Record<GameId, { wins: number; losses: number; draws: number }>>;
  /** 최근 날짜별 전체 능력치 (오래된 것 → 최근) */
  history: { date: string; overall: number }[];
  achievements: { id: string; unlockedAt: number }[];
  missions: MissionState[];
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  nickname: string;
  look: Look;
  title: string | null;
  rating: number;
  tier: TierId;
}

export interface Leaderboard {
  season: string;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

// ───────────── 친구 · 도전장 ─────────────

export interface FriendInfo {
  id: string;
  nickname: string;
  title: string | null;
  look: Look;
  tier: TierId;
  online: boolean;
  /** 나와의 상대 전적 */
  wins: number;
  losses: number;
  draws: number;
}

export interface ChallengeInfo {
  id: string;
  from: { id: string; nickname: string; title: string | null };
  /** 받는 사람이 정해진 도전장이면 그 친구 */
  to: { id: string; nickname: string } | null;
  score: number;
  games: GameId[];
  createdAt: number;
  /** 내가 이미 도전했으면 결과 */
  myAttempt: { score: number; won: boolean } | null;
  /** 내가 보낸 도전장이면 도전한 사람들 결과 */
  attempts: { nickname: string; score: number; won: boolean }[];
}

export interface SocialState {
  friends: FriendInfo[];
  blocked: { id: string; nickname: string }[];
  received: ChallengeInfo[];
  sent: ChallengeInfo[];
}

// ───────────── 매치 ─────────────

export type MatchMode =
  /** 빠른 대전 (레이팅 변동) */
  | 'ranked'
  /** 친구 방 */
  | 'friendly'
  /** 봇 연습 */
  | 'practice'
  /** 도전장 기록하기 (혼자 플레이) */
  | 'challenge-record'
  /** 도전장 받기 (상대 기록과 대결) */
  | 'challenge';

export interface PlayerInfo {
  id: string;
  nickname: string;
  title?: string | null;
  tier?: TierId;
  isBot?: boolean;
  /** 녹화된 기록으로 움직이는 상대 */
  isGhost?: boolean;
  look?: Look;
}

export interface MatchStart {
  matchId: string;
  mode: MatchMode;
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
  /** 수신 시점 기준 시작까지 남은 시간. 재접속 시 이미 시작했으면 음수 */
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

/** 매치가 끝난 뒤 개인에게 보내는 보상 */
export interface MatchRewards {
  ratingBefore: number;
  ratingAfter: number;
  coinsBefore: number;
  coinsAfter: number;
  xpBefore: number;
  xpAfter: number;
  missionsCompleted: string[];
  achievementsUnlocked: string[];
  /** 도전장 기록 모드: 공유할 도전장 id */
  challengeId?: string;
}

/** 재접속했을 때 지금 상태를 한 번에 */
export interface MatchResume {
  start: MatchStart;
  history: RoundEnd[];
  round: RoundStart | null;
  phase: 'round' | 'between' | 'done';
  myQ: number;
  scores: Record<string, number>;
  myCombo: number;
  matchEnd: MatchEnd | null;
}

export interface EmoteMsg {
  from: string;
  emote: number;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type Ack<T> = (res: T) => void;

export interface ServerToClientEvents {
  session: (s: Session) => void;
  'match:start': (m: MatchStart) => void;
  'match:resume': (m: MatchResume) => void;
  'round:start': (r: RoundStart) => void;
  'answer:result': (r: AnswerResult) => void;
  'score:update': (s: ScoreUpdate) => void;
  'round:end': (r: RoundEnd) => void;
  'match:end': (m: MatchEnd) => void;
  'match:rewards': (r: MatchRewards) => void;
  'rematch:status': (s: { requested: string[] }) => void;
  'opponent:left': () => void;
  /** 상대 연결이 잠깐 끊김 / 다시 붙음 */
  'opponent:connection': (s: { connected: boolean }) => void;
  emote: (e: EmoteMsg) => void;
  /** 친구가 방에 초대 */
  'invite:received': (i: { from: { id: string; nickname: string }; code: string }) => void;
  /** 친구 목록/도전장이 바뀜 (다시 불러오기) */
  'social:changed': () => void;
}

export interface ClientToServerEvents {
  'queue:join': (nickname: string, ack: Ack<Result>) => void;
  'queue:leave': () => void;
  'room:create': (nickname: string, ack: Ack<Result<{ code: string }>>) => void;
  'room:join': (p: { code: string; nickname: string }, ack: Ack<Result>) => void;
  'room:cancel': () => void;
  /**
   * 연습 (혼자): game 을 고르면 그 게임 1라운드, 없으면 랜덤 3라운드.
   * 어떤 기록(레이팅·능력치·경험치·미션·출석)에도 반영되지 않는다.
   */
  'practice:start': (p: { game?: GameId }, ack: Ack<Result>) => void;
  answer: (a: AnswerMsg) => void;
  emote: (emote: number) => void;
  'rematch:request': () => void;
  'match:leave': () => void;

  'profile:get': (ack: Ack<Result<{ profile: Profile }>>) => void;
  'profile:update': (p: { nickname?: string; title?: string | null }, ack: Ack<Result<{ user: UserSummary }>>) => void;
  'leaderboard:get': (ack: Ack<Result<{ leaderboard: Leaderboard }>>) => void;

  'social:get': (ack: Ack<Result<{ social: SocialState }>>) => void;
  'friend:add': (code: string, ack: Ack<Result<{ friend: FriendInfo }>>) => void;
  'friend:remove': (id: string, ack: Ack<Result>) => void;
  /** 친구를 방으로 초대: 방이 만들어지고 초대가 전달된다 */
  'friend:invite': (id: string, ack: Ack<Result<{ code: string }>>) => void;

  /** 도전장 만들기: 혼자 한 판 하고 그 기록이 도전장이 된다 */
  'challenge:create': (p: { to?: string }, ack: Ack<Result>) => void;
  'challenge:get': (id: string, ack: Ack<Result<{ challenge: ChallengeInfo }>>) => void;
  'challenge:accept': (id: string, ack: Ack<Result>) => void;

  /**
   * 구글 로그인. 이 구글 계정이 처음이면 지금 계정에 연결하고,
   * 이미 다른 계정에 연결돼 있으면 'exists' → confirmSwitch 로 다시 보내면 그 계정 토큰을 준다.
   */
  'auth:google': (
    p: { idToken: string; confirmSwitch?: boolean },
    ack: Ack<Result<{ status: 'linked' | 'already' | 'exists' | 'switched'; token?: string; existing?: { nickname: string; rating: number } }>>,
  ) => void;
  /** 이 기기의 로그인 토큰 폐기 */
  'auth:logout': (ack: Ack<Result>) => void;

  'shop:buy': (itemId: string, ack: Ack<Result<{ user: UserSummary }>>) => void;
  'shop:equip': (itemId: string, ack: Ack<Result<{ user: UserSummary }>>) => void;

  /** 유료 결제: 시작 → (결제창) → 확인. 지금은 테스트 결제만 연결돼 있다 */
  'purchase:start': (product: ProductId, ack: Ack<Result<{ paymentId: string; amount: number; test: boolean }>>) => void;
  'purchase:confirm': (paymentId: string, ack: Ack<Result<{ user: UserSummary }>>) => void;

  report: (p: { userId: string; reason: ReportReason; detail?: string }, ack: Ack<Result>) => void;
  block: (userId: string, ack: Ack<Result>) => void;
  unblock: (userId: string, ack: Ack<Result>) => void;
}

export const BOT_SKILLS = ['easy', 'normal', 'hard'] as const;
export type BotSkill = (typeof BOT_SKILLS)[number];

export const NICKNAME_MAX = 12;

export function sanitizeNickname(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, NICKNAME_MAX) : '';
  return s || '플레이어';
}

export const MATCH_MODE_NAMES: Record<MatchMode, string> = {
  ranked: '빠른 대전',
  friendly: '친구 대전',
  practice: '연습',
  'challenge-record': '도전장 기록',
  challenge: '도전장 대결',
};
