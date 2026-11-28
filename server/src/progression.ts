import {
  ACHIEVEMENTS,
  BOT_RATING,
  ELO_K,
  GAMES,
  XP_REWARD,
  COIN_REWARD,
  blendAbility,
  dailyMissions,
  eloDelta,
  kstDate,
  roundAbility,
  type MatchFacts,
  type MatchRewards,
  type MissionState,
  type UserTotals,
} from '@brain/shared';
import type { Store } from './db';
import type { MatchSummary, PlayerSummary } from './match';

/** 실수 없는 라운드로 인정하는 최소 문제 수 */
const PERFECT_MIN_ANSWERS = 5;

/**
 * 끝난 매치 하나를 반영한다: 레이팅, 경험치, 출석, 능력치, 미션, 업적, 도전장, 상대 전적.
 * 사람 플레이어마다 보상 요약을 돌려준다.
 */
export function processMatch(store: Store, m: MatchSummary): Map<string, MatchRewards> {
  const rewards = new Map<string, MatchRewards>();
  // 연습은 어떤 기록에도 남기지 않는다
  if (m.mode === 'practice') return rewards;
  // 도전장 기록 중에 나가면 아무것도 남기지 않는다
  if (m.mode === 'challenge-record' && m.reason !== 'complete') return rewards;

  const humans = m.players.filter((p) => p.kind === 'human' && p.userId);
  if (humans.length === 0) return rewards;

  // 레이팅은 매치 전 값끼리 비교해야 하므로 먼저 계산
  const ratingAfter = new Map<string, { before: number; after: number }>();
  if (m.mode === 'ranked') {
    for (const p of humans) {
      const opp = opponentOf(m, p);
      if (!opp) continue;
      const before = store.seasonRating(p.userId!).rating;
      const oppRating =
        opp.kind === 'human' && opp.userId ? store.seasonRating(opp.userId).rating : BOT_RATING[opp.skill ?? 'normal'];
      const k = opp.kind === 'human' ? ELO_K.human : ELO_K.bot;
      const after = Math.max(0, before + eloDelta(before, oppRating, resultOf(m, p), k));
      ratingAfter.set(p.userId!, { before, after });
    }
  }

  store.transaction(() => {
    for (const p of humans) rewards.set(p.userId!, applyToPlayer(store, m, p, ratingAfter.get(p.userId!)));
    recordHeadToHead(store, m);
  });
  return rewards;
}

function opponentOf(m: MatchSummary, p: PlayerSummary): PlayerSummary | undefined {
  return m.players.find((x) => x.id !== p.id);
}

function resultOf(m: MatchSummary, p: PlayerSummary): 0 | 0.5 | 1 {
  if (m.winnerId === p.id) return 1;
  if (m.winnerId === null) return 0.5;
  return 0;
}

function applyToPlayer(
  store: Store,
  m: MatchSummary,
  p: PlayerSummary,
  rating: { before: number; after: number } | undefined,
): MatchRewards {
  const userId = p.userId!;
  const u = store.user(userId)!;
  const opp = opponentOf(m, p);
  const hasOpponent = !!opp;
  const result = resultOf(m, p);
  const won = hasOpponent && result === 1;
  const draw = hasOpponent && result === 0.5;
  const today = kstDate();
  const yesterday = kstDate(new Date(Date.now() - 86400_000));

  // ── 레이팅
  const currentRating = store.seasonRating(userId).rating;
  if (rating) store.setSeasonRating(userId, rating.after);

  // ── 이번 매치의 기록
  const played = p.rounds.filter((r) => r.answered > 0);
  const facts: MatchFacts = {
    ranked: m.mode === 'ranked',
    vsFriend:
      m.mode === 'friendly' || ((m.mode === 'challenge' || m.mode === 'ranked') && !!opp?.userId && store.areFriends(userId, opp.userId)),
    won,
    bestRoundScore: Math.max(0, ...p.rounds.map((r) => r.score)),
    maxCombo: Math.max(0, ...p.rounds.map((r) => r.maxCombo)),
    perfectRounds: p.rounds.filter((r) => r.answered >= PERFECT_MIN_ANSWERS && r.correct === r.answered).length,
    categories: played.map((r) => GAMES[r.game].category),
  };

  // ── 출석 (연속 일수)
  const dayStreak = u.last_play_date === today ? u.day_streak : u.last_play_date === yesterday ? u.day_streak + 1 : 1;

  // ── 누적 기록
  const winStreak = won ? u.win_streak + 1 : hasOpponent ? 0 : u.win_streak;
  let challengesWon = u.challenges_won;
  if (m.mode === 'challenge' && m.challengeId) {
    store.recordAttempt(m.challengeId, userId, p.total, won);
    if (won) challengesWon++;
  }

  // ── 게임별 승패: 같은 라운드에서 상대보다 점수가 높았는지 (상대가 있는 판만)
  if (opp) {
    p.rounds.forEach((r, i) => {
      const theirs = opp.rounds[i];
      if (!theirs || (r.answered === 0 && theirs.answered === 0)) return;
      store.addGameRecord(userId, r.game, r.score > theirs.score ? 'win' : r.score < theirs.score ? 'loss' : 'draw');
    });
  }

  // ── 능력치
  for (const r of played) {
    const prev = store.get<{ ability: number }>('select ability from abilities where user_id = ? and game = ?', userId, r.game);
    const next = blendAbility(prev?.ability ?? null, roundAbility(r.game, r.score));
    store.run(
      `insert into abilities (user_id, game, ability, rounds) values (?, ?, ?, 1)
       on conflict (user_id, game) do update set ability = excluded.ability, rounds = rounds + 1`,
      userId,
      r.game,
      next,
    );
  }
  if (played.length > 0) {
    const overall = store.get<{ avg: number }>('select avg(ability) as avg from abilities where user_id = ?', userId)!.avg;
    store.run(
      `insert into ability_daily (user_id, date, overall) values (?, ?, ?)
       on conflict (user_id, date) do update set overall = excluded.overall`,
      userId,
      today,
      overall,
    );
  }

  // ── 일일 미션
  const missionsCompleted = updateMissions(store, userId, today, facts);

  // ── 경험치
  const xpGain = XP_REWARD.match + (won ? XP_REWARD.win : 0) + missionsCompleted.length * XP_REWARD.mission;

  store.run(
    `update users set
       xp = xp + ?, plays = plays + ?,
       wins = wins + ?, losses = losses + ?, draws = draws + ?,
       win_streak = ?, best_win_streak = max(best_win_streak, ?),
       max_combo = max(max_combo, ?), perfect_rounds = perfect_rounds + ?,
       missions_done = missions_done + ?, challenges_won = ?,
       day_streak = ?, last_play_date = ?
     where id = ?`,
    xpGain,
    1,
    won ? 1 : 0,
    hasOpponent && !won && !draw ? 1 : 0,
    draw ? 1 : 0,
    winStreak,
    winStreak,
    facts.maxCombo,
    facts.perfectRounds,
    missionsCompleted.length,
    challengesWon,
    dayStreak,
    today,
    userId,
  );

  // ── 코인 (업적 코인은 unlockAchievements 에서)
  store.addCoins(
    userId,
    COIN_REWARD.match + (won ? COIN_REWARD.win : 0) + missionsCompleted.length * COIN_REWARD.mission,
  );

  // ── 도전장 만들기
  let challengeId: string | undefined;
  if (m.mode === 'challenge-record') {
    challengeId = store.createChallenge({
      fromId: userId,
      toId: m.challengeTo ?? null,
      games: m.games,
      seeds: m.seeds,
      score: p.total,
      timeline: p.recording,
    });
  }

  // ── 업적
  const achievementsUnlocked = unlockAchievements(store, userId);

  return {
    coinsBefore: u.coins,
    coinsAfter: store.user(userId)!.coins,
    ratingBefore: rating?.before ?? currentRating,
    ratingAfter: rating?.after ?? currentRating,
    xpBefore: u.xp,
    xpAfter: u.xp + xpGain,
    missionsCompleted,
    achievementsUnlocked,
    challengeId,
  };
}

/** 오늘 미션 진행도 반영, 이번에 새로 완료한 미션 id 목록 */
function updateMissions(store: Store, userId: string, date: string, facts: MatchFacts): string[] {
  const completed: string[] = [];
  for (const def of dailyMissions(date)) {
    const row = store.get<{ progress: number; done: number }>(
      'select progress, done from mission_progress where user_id = ? and date = ? and mission_id = ?',
      userId,
      date,
      def.id,
    );
    if (row?.done) continue;
    const value = def.measure(facts);
    const prev = row?.progress ?? 0;
    const progress = Math.min(def.target, def.kind === 'sum' ? prev + value : Math.max(prev, value));
    const done = progress >= def.target;
    store.run(
      `insert into mission_progress (user_id, date, mission_id, progress, done) values (?, ?, ?, ?, ?)
       on conflict (user_id, date, mission_id) do update set progress = excluded.progress, done = excluded.done`,
      userId,
      date,
      def.id,
      progress,
      done ? 1 : 0,
    );
    if (done) completed.push(def.id);
  }
  return completed;
}

export function missionStates(store: Store, userId: string, date = kstDate()): MissionState[] {
  return dailyMissions(date).map((def) => {
    const row = store.get<{ progress: number; done: number }>(
      'select progress, done from mission_progress where user_id = ? and date = ? and mission_id = ?',
      userId,
      date,
      def.id,
    );
    return { id: def.id, text: def.text, target: def.target, progress: row?.progress ?? 0, done: !!row?.done };
  });
}

export function userTotals(store: Store, userId: string): UserTotals {
  const u = store.user(userId)!;
  return {
    plays: u.plays,
    wins: u.wins,
    bestWinStreak: u.best_win_streak,
    maxCombo: u.max_combo,
    perfectRounds: u.perfect_rounds,
    dayStreak: u.day_streak,
    friends: store.friendIds(userId).length,
    challengesWon: u.challenges_won,
    missionsDone: u.missions_done,
    bestRating: store.bestRatingEver(userId),
  };
}

/** 조건을 새로 만족한 업적을 해금하고 id 목록을 돌려준다 */
export function unlockAchievements(store: Store, userId: string): string[] {
  const totals = userTotals(store, userId);
  const have = new Set(
    store.all<{ id: string }>('select id from achievements where user_id = ?', userId).map((r) => r.id),
  );
  const unlocked: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id) || !a.check(totals)) continue;
    store.run('insert into achievements (user_id, id, unlocked_at) values (?, ?, ?)', userId, a.id, Date.now());
    store.addCoins(userId, COIN_REWARD.achievement);
    unlocked.push(a.id);
  }
  return unlocked;
}

/** 사람끼리 붙은 판(도전장 포함)은 상대 전적에 남긴다 */
function recordHeadToHead(store: Store, m: MatchSummary): void {
  const [a, b] = m.players;
  if (!a?.userId || !b?.userId || a.userId === b.userId) return;
  if (m.mode === 'practice' || m.mode === 'challenge-record') return;
  const winner = m.winnerId === null ? null : m.players.find((p) => p.id === m.winnerId)?.userId ?? null;
  store.recordMatch({ mode: m.mode, a: a.userId, b: b.userId, aScore: a.total, bScore: b.total, winner });
}
