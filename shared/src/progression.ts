/**
 * 성장 시스템 규칙 (서버가 계산, 클라이언트는 표시용으로 같은 정의를 쓴다)
 * 랭크/티어/시즌, 레벨, 능력치, 일일 미션, 업적
 */
import { GAMES, type Category, type GameId } from './games';
import { Rng, hashSeed } from './rng';
import { TIMING } from './rules';
import type { BotSkill } from './protocol';

const TIMING_ROUND_MS = TIMING.roundMs;

// ───────────── 랭크 · 티어 ─────────────

export const START_RATING = 1000;

export const TIERS = [
  { id: 'bronze', name: '브론즈', min: 0, color: '#c58b5b' },
  { id: 'silver', name: '실버', min: 900, color: '#b8c2cc' },
  { id: 'gold', name: '골드', min: 1100, color: '#ffc531' },
  { id: 'platinum', name: '플래티넘', min: 1300, color: '#5ee0c9' },
  { id: 'diamond', name: '다이아', min: 1500, color: '#8fb6ff' },
] as const;
export type Tier = (typeof TIERS)[number];
export type TierId = Tier['id'];

export function tierFor(rating: number): Tier {
  let t: Tier = TIERS[0];
  for (const x of TIERS) if (rating >= x.min) t = x;
  return t;
}

/** 랭크전에서 봇의 가상 레이팅 (상대가 없을 때 봇과 붙어도 레이팅이 움직이게) */
export const BOT_RATING: Record<BotSkill, number> = { easy: 800, normal: 1000, hard: 1250 };

export const ELO_K = { human: 32, bot: 16 };

/** result: 1 승, 0.5 무, 0 패 */
export function eloDelta(rating: number, opponent: number, result: 0 | 0.5 | 1, k: number): number {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  return Math.round(k * (result - expected));
}

// ───────────── 시즌 (매월, 한국 시간 기준) ─────────────

const KST_OFFSET_MS = 9 * 3600_000;

/** 한국 시간 날짜 'YYYY-MM-DD' */
export function kstDate(d: Date = new Date()): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 시즌 id 'YYYY-MM' */
export function seasonOf(d: Date = new Date()): string {
  return kstDate(d).slice(0, 7);
}

export function seasonName(season: string): string {
  const [y, m] = season.split('-');
  return `${y}년 ${Number(m)}월 시즌`;
}

/** 새 시즌 시작 레이팅: 지난 시즌과 기본값의 중간 (완전 초기화보다 덜 가혹하게) */
export function seasonStartRating(previous: number | null): number {
  return previous === null ? START_RATING : Math.round(START_RATING + (previous - START_RATING) / 2);
}

// ───────────── 레벨 ─────────────

export const XP_REWARD = { match: 20, win: 15, mission: 50, practice: 10 };

/** 레벨 L 에 도달하는 누적 경험치 = 50·L·(L−1) → 2레벨 100, 3레벨 300, 4레벨 600 … */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function playerLevel(xp: number): { level: number; current: number; needed: number } {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const base = xpForLevel(level);
  return { level, current: xp - base, needed: xpForLevel(level + 1) - base };
}

// ───────────── 능력치 (게임별 0~100) ─────────────

/**
 * 라운드 점수 → 능력치. "보통 사람" 기준 점수(par)를 받으면 60점.
 * par = 라운드 시간 동안 평균 속도로 풀었을 때 + 콤보 보너스 대략치
 */
export function roundAbility(game: GameId, roundScore: number): number {
  const par = (TIMING_ROUND_MS / GAMES[game].paceMs) * 100 * 1.35;
  return Math.max(0, Math.min(100, (roundScore / par) * 60));
}

/** 새 라운드 결과를 기존 능력치에 섞는다 (최근 결과일수록 비중이 크게) */
export function blendAbility(previous: number | null, latest: number): number {
  return previous === null ? latest : previous * 0.7 + latest * 0.3;
}

// ───────────── 매치 하나에서 나온 개인 기록 (미션/업적 계산용) ─────────────

export interface MatchFacts {
  ranked: boolean;
  vsFriend: boolean;
  won: boolean;
  bestRoundScore: number;
  maxCombo: number;
  perfectRounds: number;
  categories: Category[];
}

// ───────────── 일일 미션 ─────────────

export type MissionKind = 'sum' | 'max';

export interface MissionDef {
  id: string;
  text: string;
  target: number;
  kind: MissionKind;
  /** 이번 매치로 늘어나는 값 (sum) 또는 이번 매치의 값 (max) */
  measure: (f: MatchFacts) => number;
}

export const MISSIONS: MissionDef[] = [
  { id: 'play3', text: '대전 3판 하기', target: 3, kind: 'sum', measure: () => 1 },
  { id: 'play5', text: '대전 5판 하기', target: 5, kind: 'sum', measure: () => 1 },
  { id: 'win2', text: '2번 이기기', target: 2, kind: 'sum', measure: (f) => (f.won ? 1 : 0) },
  { id: 'ranked2', text: '빠른 대전 2판 하기', target: 2, kind: 'sum', measure: (f) => (f.ranked ? 1 : 0) },
  { id: 'combo8', text: '한 라운드에서 콤보 8 달성', target: 8, kind: 'max', measure: (f) => f.maxCombo },
  { id: 'score1500', text: '한 라운드 1500점 넘기기', target: 1500, kind: 'max', measure: (f) => f.bestRoundScore },
  { id: 'perfect1', text: '실수 없이 라운드 끝내기 (5문제 이상)', target: 1, kind: 'sum', measure: (f) => f.perfectRounds },
  { id: 'calc2', text: '계산 라운드 2번 하기', target: 2, kind: 'sum', measure: (f) => f.categories.filter((c) => c === 'calc').length },
  { id: 'focus2', text: '집중 라운드 2번 하기', target: 2, kind: 'sum', measure: (f) => f.categories.filter((c) => c === 'focus').length },
  { id: 'memory2', text: '관찰·기억 라운드 2번 하기', target: 2, kind: 'sum', measure: (f) => f.categories.filter((c) => c === 'memory').length },
  { id: 'friend1', text: '친구와 1판 하기', target: 1, kind: 'sum', measure: (f) => (f.vsFriend ? 1 : 0) },
];

export const DAILY_MISSION_COUNT = 3;

/** 날짜마다 모두에게 같은 미션 3개 */
export function dailyMissions(date: string): MissionDef[] {
  let seed = 0;
  for (const ch of date) seed = hashSeed(seed, ch.charCodeAt(0));
  const pool = new Rng(seed).shuffle([...MISSIONS]);
  const picked: MissionDef[] = [];
  for (const m of pool) {
    // 비슷한 미션(대전 3판/5판)이 같이 나오지 않게
    if (picked.some((p) => p.id.replace(/\d+$/, '') === m.id.replace(/\d+$/, ''))) continue;
    picked.push(m);
    if (picked.length === DAILY_MISSION_COUNT) break;
  }
  return picked;
}

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}

// ───────────── 업적 · 칭호 ─────────────

/** 업적 판정에 쓰는 누적 기록 */
export interface UserTotals {
  plays: number;
  wins: number;
  bestWinStreak: number;
  maxCombo: number;
  perfectRounds: number;
  dayStreak: number;
  friends: number;
  challengesWon: number;
  missionsDone: number;
  bestRating: number;
}

export interface AchievementDef {
  id: string;
  /** 칭호로도 쓰인다 */
  name: string;
  desc: string;
  check: (t: UserTotals) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_win', name: '첫 승리', desc: '처음으로 이기기', check: (t) => t.wins >= 1 },
  { id: 'wins_10', name: '승리의 맛', desc: '10번 이기기', check: (t) => t.wins >= 10 },
  { id: 'wins_50', name: '베테랑', desc: '50번 이기기', check: (t) => t.wins >= 50 },
  { id: 'streak_5', name: '연승 머신', desc: '5연승 하기', check: (t) => t.bestWinStreak >= 5 },
  { id: 'combo_10', name: '콤보 장인', desc: '한 라운드에서 콤보 10 달성', check: (t) => t.maxCombo >= 10 },
  { id: 'perfect', name: '무결점', desc: '실수 없이 라운드 끝내기 (5문제 이상)', check: (t) => t.perfectRounds >= 1 },
  { id: 'days_3', name: '꾸준함', desc: '3일 연속 플레이', check: (t) => t.dayStreak >= 3 },
  { id: 'days_7', name: '개근상', desc: '7일 연속 플레이', check: (t) => t.dayStreak >= 7 },
  { id: 'plays_100', name: '두뇌 중독', desc: '100판 플레이', check: (t) => t.plays >= 100 },
  { id: 'friend', name: '친구 사이', desc: '친구 1명 추가', check: (t) => t.friends >= 1 },
  { id: 'challenge', name: '도전 성공', desc: '도전장에서 이기기', check: (t) => t.challengesWon >= 1 },
  { id: 'missions_20', name: '성실왕', desc: '일일 미션 20개 완료', check: (t) => t.missionsDone >= 20 },
  { id: 'gold', name: '골드 두뇌', desc: '골드 티어 달성', check: (t) => t.bestRating >= 1100 },
  { id: 'diamond', name: '다이아 두뇌', desc: '다이아 티어 달성', check: (t) => t.bestRating >= 1500 },
];

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

// ───────────── 이모티콘 ─────────────

export const EMOTES = ['👍', '🔥', '😱', '😂', '🤔', '👋'] as const;
