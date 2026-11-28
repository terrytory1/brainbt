import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import {
  DEFAULT_LOOK,
  ITEMS,
  itemById,
  kstDate,
  seasonOf,
  seasonStartRating,
  tierFor,
  sanitizeNickname,
  type GameId,
  type Look,
  type UserSummary,
} from '@brain/shared';

/**
 * SQLite 저장소 (Node 내장 node:sqlite, 추가 설치 없음).
 * 파일 하나에 저장되므로 호스팅에서는 디스크(볼륨)를 붙여야 데이터가 유지된다.
 */

const SCHEMA = `
create table if not exists users (
  id text primary key,
  token_hash text not null unique,
  nickname text not null,
  friend_code text not null unique,
  title text,
  xp integer not null default 0,
  plays integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  win_streak integer not null default 0,
  best_win_streak integer not null default 0,
  max_combo integer not null default 0,
  perfect_rounds integer not null default 0,
  missions_done integer not null default 0,
  challenges_won integer not null default 0,
  day_streak integer not null default 0,
  last_play_date text,
  created_at integer not null
);
create table if not exists season_ratings (
  user_id text not null, season text not null,
  rating integer not null, plays integer not null default 0, best integer not null,
  primary key (user_id, season)
);
create index if not exists season_ratings_board on season_ratings (season, rating desc);
create table if not exists abilities (
  user_id text not null, game text not null, ability real not null, rounds integer not null,
  primary key (user_id, game)
);
create table if not exists game_records (
  user_id text not null, game text not null,
  wins integer not null default 0, losses integer not null default 0, draws integer not null default 0,
  primary key (user_id, game)
);
create table if not exists ability_daily (
  user_id text not null, date text not null, overall real not null,
  primary key (user_id, date)
);
create table if not exists mission_progress (
  user_id text not null, date text not null, mission_id text not null,
  progress integer not null, done integer not null,
  primary key (user_id, date, mission_id)
);
create table if not exists achievements (
  user_id text not null, id text not null, unlocked_at integer not null,
  primary key (user_id, id)
);
create table if not exists friends (
  user_id text not null, friend_id text not null, created_at integer not null,
  primary key (user_id, friend_id)
);
create table if not exists matches (
  id text primary key, mode text not null, played_at integer not null,
  a_id text not null, b_id text, a_score integer not null, b_score integer not null, winner_id text
);
create index if not exists matches_pair on matches (a_id, b_id);
create table if not exists challenges (
  id text primary key, from_id text not null, to_id text,
  games text not null, seeds text not null, score integer not null, timeline text not null,
  created_at integer not null
);
create index if not exists challenges_from on challenges (from_id, created_at desc);
create index if not exists challenges_to on challenges (to_id, created_at desc);
create table if not exists sessions (
  token_hash text primary key, user_id text not null, created_at integer not null
);
create index if not exists sessions_user on sessions (user_id);
create table if not exists owned_items (
  user_id text not null, item_id text not null, acquired_at integer not null,
  primary key (user_id, item_id)
);
create table if not exists purchases (
  id text primary key, user_id text not null, product text not null, amount integer not null,
  provider text not null, status text not null, created_at integer not null, completed_at integer
);
create table if not exists blocks (
  user_id text not null, blocked_id text not null, created_at integer not null,
  primary key (user_id, blocked_id)
);
create table if not exists reports (
  id integer primary key autoincrement, reporter_id text not null, target_id text not null,
  target_nickname text not null, reason text not null, detail text, created_at integer not null
);
create table if not exists daily_users (
  day text not null, user_id text not null, primary key (day, user_id)
);
create table if not exists metrics (
  day text not null, name text not null, dim text not null, count integer not null,
  primary key (day, name, dim)
);
create table if not exists challenge_attempts (
  challenge_id text not null, user_id text not null, score integer not null, won integer not null,
  played_at integer not null,
  primary key (challenge_id, user_id)
);
`;

export interface UserRow {
  id: string;
  nickname: string;
  friend_code: string;
  title: string | null;
  xp: number;
  plays: number;
  wins: number;
  losses: number;
  draws: number;
  win_streak: number;
  best_win_streak: number;
  max_combo: number;
  perfect_rounds: number;
  missions_done: number;
  challenges_won: number;
  day_streak: number;
  last_play_date: string | null;
  created_at: number;
  google_sub: string | null;
  email: string | null;
  coins: number;
  look: string | null;
  no_ads: number;
}

export interface ChallengeRow {
  id: string;
  from_id: string;
  to_id: string | null;
  games: string;
  seeds: string;
  score: number;
  timeline: string;
  created_at: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export class Store {
  readonly db: DatabaseSync;
  private readonly cache = new Map<string, StatementSync>();

  constructor(file = ':memory:') {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
    this.db.exec(SCHEMA);
    this.migrate();
  }

  /** 이미 만들어진 DB 파일에 새 칸 추가 (없을 때만) */
  private migrate(): void {
    const cols = new Set(
      (this.db.prepare('pragma table_info(users)').all() as { name: string }[]).map((c) => c.name),
    );
    const add = (name: string, def: string) => {
      if (!cols.has(name)) this.db.exec(`alter table users add column ${name} ${def}`);
    };
    add('google_sub', 'text');
    add('email', 'text');
    add('coins', 'integer not null default 0');
    add('look', 'text');
    add('no_ads', 'integer not null default 0');
    this.db.exec('create unique index if not exists users_google on users (google_sub) where google_sub is not null');
  }

  close(): void {
    this.db.close();
  }

  /** 준비된 SQL 재사용 */
  private q(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  get<T>(sql: string, ...params: (string | number | null)[]): T | undefined {
    return this.q(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: (string | number | null)[]): T[] {
    return this.q(sql).all(...params) as T[];
  }

  run(sql: string, ...params: (string | number | null)[]): void {
    this.q(sql).run(...params);
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('begin');
    try {
      const r = fn();
      this.db.exec('commit');
      return r;
    } catch (err) {
      this.db.exec('rollback');
      throw err;
    }
  }

  // ───────────── 계정 ─────────────

  createGuest(): { user: UserRow; token: string } {
    const id = randomUUID();
    const token = randomBytes(32).toString('base64url');
    let code: string;
    do {
      code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (this.get('select 1 from users where friend_code = ?', code));
    const nickname = `플레이어${Math.floor(1000 + Math.random() * 9000)}`;
    this.run(
      'insert into users (id, token_hash, nickname, friend_code, created_at) values (?, ?, ?, ?, ?)',
      id,
      hashToken(token),
      nickname,
      code,
      Date.now(),
    );
    return { user: this.user(id)!, token };
  }

  /** 처음 만들 때 받은 토큰 또는 로그인으로 새로 받은 토큰(다른 기기) 모두 인정 */
  userByToken(token: unknown): UserRow | undefined {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return undefined;
    const h = hashToken(token);
    return (
      this.get<UserRow>('select * from users where token_hash = ?', h) ??
      this.get<UserRow>('select u.* from users u join sessions s on s.user_id = u.id where s.token_hash = ?', h)
    );
  }

  /** 새 기기용 로그인 토큰 발급 */
  createSession(userId: string): string {
    const token = randomBytes(32).toString('base64url');
    this.run('insert into sessions (token_hash, user_id, created_at) values (?, ?, ?)', hashToken(token), userId, Date.now());
    return token;
  }

  /** 이 토큰으로는 더 이상 접속하지 못하게 */
  revokeToken(token: string): void {
    const h = hashToken(token);
    this.run('delete from sessions where token_hash = ?', h);
    // 처음 토큰이면 다른 값으로 바꿔 무효화 (계정은 그대로, 구글로 다시 로그인 가능)
    this.run('update users set token_hash = ? where token_hash = ?', hashToken(randomBytes(32).toString('base64url')), h);
  }

  userByGoogle(sub: string): UserRow | undefined {
    return this.get<UserRow>('select * from users where google_sub = ?', sub);
  }

  linkGoogle(userId: string, sub: string, email: string | null): void {
    this.run('update users set google_sub = ?, email = ? where id = ?', sub, email, userId);
  }

  // ───────────── 코인 · 꾸미기 ─────────────

  look(userId: string): Look {
    const raw = this.user(userId)?.look;
    try {
      return { ...DEFAULT_LOOK, ...(raw ? (JSON.parse(raw) as Partial<Look>) : {}) };
    } catch {
      return DEFAULT_LOOK;
    }
  }

  setLook(userId: string, look: Look): void {
    this.run('update users set look = ? where id = ?', JSON.stringify(look), userId);
  }

  /** 기본(무료) 아이템 + 산 아이템 */
  owned(userId: string): string[] {
    const bought = this.all<{ item_id: string }>('select item_id from owned_items where user_id = ?', userId).map(
      (r) => r.item_id,
    );
    return [...ITEMS.filter((i) => i.price === 0).map((i) => i.id), ...bought];
  }

  addCoins(userId: string, n: number): void {
    if (n) this.run('update users set coins = coins + ? where id = ?', n, userId);
  }

  /** 코인으로 아이템 구매. 실패 이유를 돌려주고, 성공이면 null */
  buyItem(userId: string, itemId: string): string | null {
    const item = itemById(itemId);
    if (!item) return '없는 아이템이에요';
    if (this.owned(userId).includes(itemId)) return '이미 가지고 있어요';
    return this.transaction(() => {
      const coins = this.user(userId)!.coins;
      if (coins < item.price) return '코인이 부족해요';
      this.run('update users set coins = coins - ? where id = ?', item.price, userId);
      this.run('insert into owned_items (user_id, item_id, acquired_at) values (?, ?, ?)', userId, itemId, Date.now());
      return null;
    });
  }

  // ───────────── 유료 결제 ─────────────

  createPurchase(userId: string, product: string, amount: number, provider: string): string {
    const id = randomUUID();
    this.run(
      'insert into purchases (id, user_id, product, amount, provider, status, created_at) values (?, ?, ?, ?, ?, ?, ?)',
      id,
      userId,
      product,
      amount,
      provider,
      'pending',
      Date.now(),
    );
    return id;
  }

  purchase(id: string): { id: string; user_id: string; product: string; status: string } | undefined {
    return this.get('select id, user_id, product, status from purchases where id = ?', id);
  }

  completePurchase(id: string): void {
    this.transaction(() => {
      const p = this.purchase(id);
      if (!p || p.status !== 'pending') return;
      this.run("update purchases set status = 'paid', completed_at = ? where id = ?", Date.now(), id);
      if (p.product === 'no_ads') this.run('update users set no_ads = 1 where id = ?', p.user_id);
    });
  }

  // ───────────── 차단 · 신고 ─────────────

  block(userId: string, targetId: string): void {
    this.run('insert or ignore into blocks (user_id, blocked_id, created_at) values (?, ?, ?)', userId, targetId, Date.now());
    this.removeFriend(userId, targetId);
  }

  unblock(userId: string, targetId: string): void {
    this.run('delete from blocks where user_id = ? and blocked_id = ?', userId, targetId);
  }

  /** 어느 한쪽이라도 차단했으면 true (매칭·초대·도전장 막기) */
  isBlocked(a: string, b: string): boolean {
    return !!this.get(
      'select 1 from blocks where (user_id = ? and blocked_id = ?) or (user_id = ? and blocked_id = ?)',
      a,
      b,
      b,
      a,
    );
  }

  blockedList(userId: string): { id: string; nickname: string }[] {
    return this.all(
      'select u.id, u.nickname from blocks b join users u on u.id = b.blocked_id where b.user_id = ? order by b.created_at desc',
      userId,
    );
  }

  report(reporterId: string, targetId: string, reason: string, detail: string | null): void {
    const nickname = this.user(targetId)?.nickname ?? '?';
    this.run(
      'insert into reports (reporter_id, target_id, target_nickname, reason, detail, created_at) values (?, ?, ?, ?, ?, ?)',
      reporterId,
      targetId,
      nickname,
      reason,
      detail,
      Date.now(),
    );
  }

  // ───────────── 통계 ─────────────

  markActive(userId: string, day = kstDate()): void {
    this.run('insert or ignore into daily_users (day, user_id) values (?, ?)', day, userId);
  }

  bump(name: string, dim = '', n = 1, day = kstDate()): void {
    this.run(
      `insert into metrics (day, name, dim, count) values (?, ?, ?, ?)
       on conflict (day, name, dim) do update set count = count + excluded.count`,
      day,
      name,
      dim,
      n,
    );
  }

  user(id: string): UserRow | undefined {
    return this.get<UserRow>('select * from users where id = ?', id);
  }

  userByFriendCode(code: string): UserRow | undefined {
    return this.get<UserRow>('select * from users where friend_code = ?', code.trim().toUpperCase());
  }

  setNickname(id: string, nickname: unknown): void {
    this.run('update users set nickname = ? where id = ?', sanitizeNickname(nickname), id);
  }

  setTitle(id: string, title: string | null): void {
    this.run('update users set title = ? where id = ?', title, id);
  }

  // ───────────── 시즌 레이팅 ─────────────

  /** 이번 시즌 레이팅. 시즌 첫 접속이면 지난 기록을 반영해 새로 만든다 */
  seasonRating(userId: string, season = seasonOf()): { rating: number; plays: number; best: number } {
    const row = this.get<{ rating: number; plays: number; best: number }>(
      'select rating, plays, best from season_ratings where user_id = ? and season = ?',
      userId,
      season,
    );
    if (row) return row;
    const prev = this.get<{ rating: number }>(
      'select rating from season_ratings where user_id = ? and season < ? order by season desc limit 1',
      userId,
      season,
    );
    const rating = seasonStartRating(prev?.rating ?? null);
    this.run(
      'insert into season_ratings (user_id, season, rating, plays, best) values (?, ?, ?, 0, ?)',
      userId,
      season,
      rating,
      rating,
    );
    return { rating, plays: 0, best: rating };
  }

  setSeasonRating(userId: string, rating: number, season = seasonOf()): void {
    this.seasonRating(userId, season);
    this.run(
      'update season_ratings set rating = ?, plays = plays + 1, best = max(best, ?) where user_id = ? and season = ?',
      rating,
      rating,
      userId,
      season,
    );
  }

  bestRatingEver(userId: string): number {
    return this.get<{ best: number | null }>('select max(best) as best from season_ratings where user_id = ?', userId)
      ?.best ?? 0;
  }

  summary(userId: string): UserSummary {
    const u = this.user(userId)!;
    const { rating } = this.seasonRating(userId);
    return {
      id: u.id,
      nickname: u.nickname,
      friendCode: u.friend_code,
      title: u.title,
      rating,
      tier: tierFor(rating).id,
      xp: u.xp,
      dayStreak: u.day_streak,
      coins: u.coins,
      look: this.look(userId),
      owned: this.owned(userId),
      noAds: !!u.no_ads,
      google: u.google_sub ? { email: u.email ?? '' } : null,
    };
  }

  // ───────────── 능력치 ─────────────

  abilities(userId: string): Partial<Record<GameId, number>> {
    const rows = this.all<{ game: GameId; ability: number }>(
      'select game, ability from abilities where user_id = ?',
      userId,
    );
    return Object.fromEntries(rows.map((r) => [r.game, Math.round(r.ability)]));
  }

  /** 게임별 라운드 승패 (그 게임 라운드에서 상대보다 점수가 높았는지) */
  gameRecords(userId: string): Partial<Record<GameId, { wins: number; losses: number; draws: number }>> {
    const rows = this.all<{ game: GameId; wins: number; losses: number; draws: number }>(
      'select game, wins, losses, draws from game_records where user_id = ?',
      userId,
    );
    return Object.fromEntries(rows.map((r) => [r.game, { wins: r.wins, losses: r.losses, draws: r.draws }]));
  }

  addGameRecord(userId: string, game: GameId, result: 'win' | 'loss' | 'draw'): void {
    this.run(
      `insert into game_records (user_id, game, wins, losses, draws) values (?, ?, ?, ?, ?)
       on conflict (user_id, game) do update set
         wins = wins + excluded.wins, losses = losses + excluded.losses, draws = draws + excluded.draws`,
      userId,
      game,
      result === 'win' ? 1 : 0,
      result === 'loss' ? 1 : 0,
      result === 'draw' ? 1 : 0,
    );
  }

  // ───────────── 친구 ─────────────

  friendIds(userId: string): string[] {
    return this.all<{ friend_id: string }>('select friend_id from friends where user_id = ?', userId).map(
      (r) => r.friend_id,
    );
  }

  areFriends(a: string, b: string): boolean {
    return !!this.get('select 1 from friends where user_id = ? and friend_id = ?', a, b);
  }

  addFriend(a: string, b: string): void {
    const now = Date.now();
    this.run('insert or ignore into friends (user_id, friend_id, created_at) values (?, ?, ?)', a, b, now);
    this.run('insert or ignore into friends (user_id, friend_id, created_at) values (?, ?, ?)', b, a, now);
  }

  removeFriend(a: string, b: string): void {
    this.run('delete from friends where (user_id = ? and friend_id = ?) or (user_id = ? and friend_id = ?)', a, b, b, a);
  }

  /** a 기준 상대 전적 */
  headToHead(a: string, b: string): { wins: number; losses: number; draws: number } {
    const r = this.get<{ wins: number; losses: number; draws: number }>(
      `select
         coalesce(sum(winner_id = ?), 0) as wins,
         coalesce(sum(winner_id = ?), 0) as losses,
         coalesce(sum(winner_id is null), 0) as draws
       from matches where (a_id = ? and b_id = ?) or (a_id = ? and b_id = ?)`,
      a,
      b,
      a,
      b,
      b,
      a,
    );
    return r ?? { wins: 0, losses: 0, draws: 0 };
  }

  recordMatch(m: {
    mode: string;
    a: string;
    b: string | null;
    aScore: number;
    bScore: number;
    winner: string | null;
  }): void {
    this.run(
      'insert into matches (id, mode, played_at, a_id, b_id, a_score, b_score, winner_id) values (?, ?, ?, ?, ?, ?, ?, ?)',
      randomUUID(),
      m.mode,
      Date.now(),
      m.a,
      m.b,
      m.aScore,
      m.bScore,
      m.winner,
    );
  }

  // ───────────── 도전장 ─────────────

  createChallenge(c: {
    fromId: string;
    toId: string | null;
    games: GameId[];
    seeds: number[];
    score: number;
    timeline: unknown;
  }): string {
    const id = randomBytes(6).toString('base64url');
    this.run(
      'insert into challenges (id, from_id, to_id, games, seeds, score, timeline, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      c.fromId,
      c.toId,
      JSON.stringify(c.games),
      JSON.stringify(c.seeds),
      c.score,
      JSON.stringify(c.timeline),
      Date.now(),
    );
    return id;
  }

  challenge(id: string): ChallengeRow | undefined {
    return this.get<ChallengeRow>('select * from challenges where id = ?', id);
  }

  attempt(challengeId: string, userId: string): { score: number; won: number } | undefined {
    return this.get('select score, won from challenge_attempts where challenge_id = ? and user_id = ?', challengeId, userId);
  }

  attempts(challengeId: string): { user_id: string; score: number; won: number }[] {
    return this.all(
      'select user_id, score, won from challenge_attempts where challenge_id = ? order by played_at',
      challengeId,
    );
  }

  recordAttempt(challengeId: string, userId: string, score: number, won: boolean): void {
    this.run(
      'insert or ignore into challenge_attempts (challenge_id, user_id, score, won, played_at) values (?, ?, ?, ?, ?)',
      challengeId,
      userId,
      score,
      won ? 1 : 0,
      Date.now(),
    );
  }

  /** 나에게 온 도전장: 나를 지정했거나, 친구가 보낸 공개 도전장 / 내가 이미 받은 것 포함 (최근 30일) */
  receivedChallenges(userId: string): ChallengeRow[] {
    const since = Date.now() - 30 * 86400_000;
    return this.all<ChallengeRow>(
      `select c.* from challenges c
       where c.created_at > ? and c.from_id != ? and (
         c.to_id = ?
         or exists (select 1 from challenge_attempts a where a.challenge_id = c.id and a.user_id = ?)
       )
       order by c.created_at desc limit 30`,
      since,
      userId,
      userId,
      userId,
    );
  }

  sentChallenges(userId: string): ChallengeRow[] {
    const since = Date.now() - 30 * 86400_000;
    return this.all<ChallengeRow>(
      'select * from challenges where from_id = ? and created_at > ? order by created_at desc limit 30',
      userId,
      since,
    );
  }
}
