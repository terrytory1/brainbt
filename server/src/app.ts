import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import {
  ACHIEVEMENTS,
  BOT_SKILLS,
  GAME_IDS,
  MIN_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
  TIMING,
  UPDATE_REQUIRED,
  seasonOf,
  sanitizeNickname,
  tierFor,
  type BotSkill,
  type ChallengeInfo,
  type ClientHello,
  type ClientToServerEvents,
  type FriendInfo,
  type GameId,
  type Leaderboard,
  type LeaderboardEntry,
  type Platform,
  type Profile,
  type ServerToClientEvents,
  type Timing,
} from '@brain/shared';
import { botName } from './bot';
import { Store, type ChallengeRow } from './db';
import { errorInfo, log } from './log';
import { Match, type AnswerRecord, type MatchOptions, type Participant } from './match';
import { missionStates, processMatch, unlockAchievements } from './progression';
import { MAX_CONNECTIONS_PER_IP, MAX_MESSAGE_BYTES, SOCKET_LIMITS, TokenBucket } from './rateLimit';
import type { GameServer, GameSocket } from './types';

export interface GameServerOptions {
  timing?: Partial<Timing>;
  /** 빌드된 클라이언트(dist)가 있으면 같은 서버에서 정적 파일로 서빙 */
  clientDist?: string;
  /** 빠른 대전에서 이 시간 동안 상대가 없으면 봇과 매칭 (0 = 끔) */
  botFallbackMs?: number;
  /** 호스팅 프록시 뒤에서 실행 중이면 true: X-Forwarded-For 로 실제 IP 확인 */
  trustProxy?: boolean;
  maxConnectionsPerIp?: number;
  /** SQLite 파일 경로. 없으면 메모리 (테스트용) */
  dbFile?: string;
  /** 게임 중 연결이 끊긴 사람을 기다려 주는 시간 */
  reconnectGraceMs?: number;
}

const DEFAULT_BOT_FALLBACK_MS = 8000;
const DEFAULT_RECONNECT_GRACE_MS = 15_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O, 1/I 제외
const CODE_LENGTH = 4;
const LEADERBOARD_SIZE = 50;

export function createGameServer(opts: GameServerOptions = {}) {
  const timing: Timing = { ...TIMING, ...opts.timing };
  const botFallbackMs = opts.botFallbackMs ?? DEFAULT_BOT_FALLBACK_MS;
  const trustProxy = opts.trustProxy ?? false;
  const maxConnectionsPerIp = opts.maxConnectionsPerIp ?? MAX_CONNECTIONS_PER_IP;
  const reconnectGraceMs = opts.reconnectGraceMs ?? DEFAULT_RECONNECT_GRACE_MS;
  const store = new Store(opts.dbFile);
  const startedAt = Date.now();

  const app = express();
  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      protocol: PROTOCOL_VERSION,
      minProtocol: MIN_PROTOCOL_VERSION,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      connections: io.engine.clientsCount,
      matches: matches.size,
      queue: queue.length,
    });
  });
  if (opts.clientDist && existsSync(opts.clientDist)) {
    const dist = opts.clientDist;
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const httpServer = createServer(app);
  // 앱(capacitor://localhost 등)과 다른 도메인의 웹에서도 접속하므로 origin 제한 없음.
  // 로그인(쿠키)을 붙일 때는 허용 origin 목록으로 좁힐 것.
  const io: GameServer = new Server(httpServer, {
    cors: { origin: true },
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
  });

  // ───────────── 접속 제한 · 버전 · 계정 ─────────────

  const connectionsByIp = new Map<string, number>();
  const releaseIp = (ip: string): void => {
    const n = (connectionsByIp.get(ip) ?? 1) - 1;
    if (n <= 0) connectionsByIp.delete(ip);
    else connectionsByIp.set(ip, n);
  };
  const clientIp = (socket: GameSocket): string => {
    // 호스팅 앞단 프록시를 믿을 때만 X-Forwarded-For 사용 (아니면 위조 가능)
    const fwd = socket.handshake.headers['x-forwarded-for'];
    if (trustProxy && typeof fwd === 'string') return fwd.split(',')[0].trim();
    return socket.handshake.address;
  };

  io.use((socket, next) => {
    const ip = clientIp(socket);
    const n = connectionsByIp.get(ip) ?? 0;
    if (n >= maxConnectionsPerIp) {
      log.warn('too_many_connections', { ip, n });
      return next(new Error('too_many_connections'));
    }
    socket.data.ip = ip;
    connectionsByIp.set(ip, n + 1);
    next();
  });

  // 버전 확인: 너무 오래된 클라이언트(주로 업데이트 안 한 앱)는 접속 거부 → 업데이트 안내
  // 계정: 토큰이 있으면 그 계정, 없으면 게스트 계정을 새로 만든다
  io.use((socket, next) => {
    const hello = (socket.handshake.auth ?? {}) as Partial<ClientHello>;
    const protocol = Number(hello.protocol);
    if (!Number.isInteger(protocol) || protocol < MIN_PROTOCOL_VERSION) {
      releaseIp(socket.data.ip);
      const err = new Error(UPDATE_REQUIRED) as Error & { data?: unknown };
      err.data = { minProtocol: MIN_PROTOCOL_VERSION };
      return next(err);
    }
    const platforms: Platform[] = ['web', 'ios', 'android'];
    socket.data.protocol = protocol;
    socket.data.platform = platforms.includes(hello.platform as Platform) ? (hello.platform as Platform) : 'web';
    try {
      let user = store.userByToken(hello.token);
      if (!user) {
        const created = store.createGuest();
        user = created.user;
        socket.data.newToken = created.token;
      }
      socket.data.userId = user.id;
      socket.data.nickname = user.nickname;
      next();
    } catch (err) {
      releaseIp(socket.data.ip);
      log.error('auth_error', errorInfo(err));
      next(new Error('server_error'));
    }
  });

  // ───────────── 상태 ─────────────

  const matches = new Map<string, Match>();
  const userMatch = new Map<string, Match>(); // 계정 → 참가 중인 매치
  const online = new Map<string, Set<GameSocket>>(); // 계정 → 접속 중인 소켓들
  let queue: GameSocket[] = [];
  const rooms = new Map<string, GameSocket>(); // 방 코드 → 방장
  const botTimers = new Map<string, NodeJS.Timeout>(); // 대기열 소켓 id → 봇 매칭 타이머

  const isOnline = (userId: string) => (online.get(userId)?.size ?? 0) > 0;
  const emitToUser = <E extends keyof ServerToClientEvents>(
    userId: string,
    ev: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ): void => {
    for (const s of online.get(userId) ?? []) s.emit(ev, ...args);
  };
  const notifySocial = (userId: string) => emitToUser(userId, 'social:changed');
  const notifyFriends = (userId: string) => store.friendIds(userId).forEach(notifySocial);

  function removeFromWaiting(s: GameSocket): void {
    queue = queue.filter((x) => x.id !== s.id);
    for (const [code, host] of rooms) if (host.id === s.id) rooms.delete(code);
    clearTimeout(botTimers.get(s.id));
    botTimers.delete(s.id);
  }

  /** 이 소켓이 지금 붙어 있는 매치 (같은 계정의 다른 탭이 가져갔으면 없음) */
  function matchOf(s: GameSocket): Match | undefined {
    const m = userMatch.get(s.data.userId);
    return m && s.data.matchId === m.id ? m : undefined;
  }

  /** 끝난 매치에 남아 있으면 정리하고, 진행 중이면 false */
  function readyForNewGame(s: GameSocket): boolean {
    const m = userMatch.get(s.data.userId);
    if (m?.isActive) return false;
    m?.leave(s.data.userId);
    removeFromWaiting(s);
    return true;
  }

  function human(s: GameSocket): Participant {
    const u = store.user(s.data.userId)!;
    return {
      kind: 'human',
      socket: s,
      userId: u.id,
      nickname: u.nickname,
      title: u.title,
      tier: tierFor(store.seasonRating(u.id).rating).id,
    };
  }
  const bot = (skill: BotSkill): Participant => ({ kind: 'bot', nickname: botName(), skill });

  function startMatch(participants: Participant[], mopts: Omit<MatchOptions, 'reconnectGraceMs'>): void {
    for (const p of participants) if (p.kind === 'human') removeFromWaiting(p.socket);
    const match = new Match(io, participants, timing, { ...mopts, reconnectGraceMs }, {
      onEnd: (m, summary) => {
        try {
          const rewards = processMatch(store, summary);
          for (const [userId, r] of rewards) {
            m.sendTo(userId, 'match:rewards', r);
            emitToUser(userId, 'session', { user: store.summary(userId), resumed: false });
          }
          // 도전장이 새로 생겼거나 누가 도전했으면 관련된 사람들 목록 갱신
          if (summary.mode === 'challenge-record' && summary.challengeTo) notifySocial(summary.challengeTo);
          if (summary.mode === 'challenge' && summary.challengeId) {
            const c = store.challenge(summary.challengeId);
            if (c) notifySocial(c.from_id);
          }
        } catch (err) {
          log.error('process_match_error', { matchId: m.id, ...errorInfo(err) });
        }
      },
      onRematch: (ps, o) => startMatch(ps, o),
      onDispose: (m) => {
        matches.delete(m.id);
        for (const [userId, x] of userMatch) if (x === m) userMatch.delete(userId);
      },
    });
    matches.set(match.id, match);
    for (const p of participants) if (p.kind === 'human') userMatch.set(p.userId, match);
    match.start();
  }

  function newRoomCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!rooms.has(code)) return code;
    }
  }

  // ───────────── 조회용 데이터 만들기 ─────────────

  function profileOf(userId: string): Profile {
    const u = store.user(userId)!;
    const season = seasonOf();
    const sr = store.seasonRating(userId, season);
    const last = store.get<{ season: string; rating: number }>(
      'select season, rating from season_ratings where user_id = ? and season < ? order by season desc limit 1',
      userId,
      season,
    );
    return {
      user: store.summary(userId),
      season,
      seasonPlays: sr.plays,
      bestRating: store.bestRatingEver(userId),
      lastSeason: last ?? null,
      plays: u.plays,
      wins: u.wins,
      losses: u.losses,
      draws: u.draws,
      bestWinStreak: u.best_win_streak,
      abilities: store.abilities(userId),
      history: store
        .all<{ date: string; overall: number }>(
          'select date, overall from ability_daily where user_id = ? order by date desc limit 14',
          userId,
        )
        .reverse()
        .map((h) => ({ date: h.date, overall: Math.round(h.overall) })),
      achievements: store
        .all<{ id: string; unlocked_at: number }>(
          'select id, unlocked_at from achievements where user_id = ? order by unlocked_at',
          userId,
        )
        .map((a) => ({ id: a.id, unlockedAt: a.unlocked_at })),
      missions: missionStates(store, userId),
    };
  }

  function leaderboard(userId: string): Leaderboard {
    const season = seasonOf();
    type Row = { user_id: string; rating: number; nickname: string; title: string | null };
    const rows = store.all<Row>(
      `select s.user_id, s.rating, u.nickname, u.title from season_ratings s join users u on u.id = s.user_id
       where s.season = ? and s.plays > 0 order by s.rating desc, s.plays desc limit ?`,
      season,
      LEADERBOARD_SIZE,
    );
    const entry = (r: Row, rank: number): LeaderboardEntry => ({
      rank,
      id: r.user_id,
      nickname: r.nickname,
      title: r.title,
      rating: r.rating,
      tier: tierFor(r.rating).id,
    });
    const entries = rows.map((r, i) => entry(r, i + 1));
    let me = entries.find((e) => e.id === userId) ?? null;
    if (!me) {
      const sr = store.seasonRating(userId, season);
      if (sr.plays > 0) {
        const above = store.get<{ n: number }>(
          'select count(*) as n from season_ratings where season = ? and plays > 0 and rating > ?',
          season,
          sr.rating,
        )!.n;
        const u = store.user(userId)!;
        me = entry({ user_id: userId, rating: sr.rating, nickname: u.nickname, title: u.title }, above + 1);
      }
    }
    return { season, entries, me };
  }

  function friendInfo(me: string, friendId: string): FriendInfo | null {
    const f = store.user(friendId);
    if (!f) return null;
    return {
      id: f.id,
      nickname: f.nickname,
      title: f.title,
      tier: tierFor(store.seasonRating(f.id).rating).id,
      online: isOnline(f.id),
      ...store.headToHead(me, f.id),
    };
  }

  function challengeInfo(c: ChallengeRow, viewer: string): ChallengeInfo {
    const from = store.user(c.from_id)!;
    const to = c.to_id ? store.user(c.to_id) : undefined;
    const mine = store.attempt(c.id, viewer);
    return {
      id: c.id,
      from: { id: from.id, nickname: from.nickname, title: from.title },
      to: to ? { id: to.id, nickname: to.nickname } : null,
      score: c.score,
      games: JSON.parse(c.games) as GameId[],
      createdAt: c.created_at,
      myAttempt: mine ? { score: mine.score, won: !!mine.won } : null,
      attempts:
        viewer === c.from_id
          ? store.attempts(c.id).map((a) => ({
              nickname: store.user(a.user_id)?.nickname ?? '?',
              score: a.score,
              won: !!a.won,
            }))
          : [],
    };
  }

  // ───────────── 소켓 이벤트 ─────────────

  io.on('connection', (s) => {
    const userId = s.data.userId;

    // 이벤트 연타 제한: 넘치는 이벤트는 조용히 버리고, 계속 넘치면 연결을 끊는다
    const buckets = {
      answer: new TokenBucket(SOCKET_LIMITS.answer.capacity, SOCKET_LIMITS.answer.refillPerSec),
      emote: new TokenBucket(SOCKET_LIMITS.emote.capacity, SOCKET_LIMITS.emote.refillPerSec),
      lobby: new TokenBucket(SOCKET_LIMITS.lobby.capacity, SOCKET_LIMITS.lobby.refillPerSec),
    };
    let strikes = 0;
    s.use(([event], next) => {
      const bucket = event === 'answer' ? buckets.answer : event === 'emote' ? buckets.emote : buckets.lobby;
      if (bucket.take()) return next();
      // 이모티콘 연타는 끊을 정도는 아님
      if (event !== 'emote' && ++strikes === SOCKET_LIMITS.maxStrikes) {
        log.warn('rate_limit_disconnect', { ip: s.data.ip, event });
        s.disconnect(true);
      }
    });

    /** 핸들러에서 예외가 나도 서버 전체가 죽지 않게 감싼다 */
    const on = <E extends keyof ClientToServerEvents>(event: E, handler: ClientToServerEvents[E]) => {
      s.on(event, ((...args: unknown[]) => {
        try {
          (handler as (...a: unknown[]) => void)(...args);
        } catch (err) {
          log.error('handler_error', { event, ...errorInfo(err) });
          const ack = args[args.length - 1];
          if (typeof ack === 'function') ack({ ok: false, error: '서버 오류가 났어요' });
        }
      }) as never);
    };

    // 접속 처리: 온라인 표시, 세션 전달, 진행 중이던 매치가 있으면 다시 붙기
    const wasOnline = isOnline(userId);
    if (!online.has(userId)) online.set(userId, new Set());
    online.get(userId)!.add(s);
    if (!wasOnline) notifyFriends(userId);

    const existing = userMatch.get(userId);
    const resumed = !!existing?.isActive;
    s.emit('session', { user: store.summary(userId), token: s.data.newToken, resumed });
    if (resumed) existing!.attach(userId, s);

    const setNick = (nickname: unknown) => {
      if (typeof nickname !== 'string' || !nickname.trim()) return;
      store.setNickname(userId, nickname);
      s.data.nickname = sanitizeNickname(nickname);
    };

    // ── 매칭
    on('queue:join', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      setNick(nickname);
      ack({ ok: true });
      const opponent = queue.find(
        (x) => x.connected && x.data.userId !== userId && x.data.protocol === s.data.protocol,
      );
      if (opponent) return startMatch([human(opponent), human(s)], { mode: 'ranked' });

      queue.push(s);
      // 사람이 없으면 잠시 뒤 봇과 매칭 (초기 유저가 적을 때 대기 이탈 방지)
      if (botFallbackMs > 0) {
        const t = setTimeout(() => {
          botTimers.delete(s.id);
          if (s.connected && queue.some((x) => x.id === s.id)) startMatch([human(s), bot('normal')], { mode: 'ranked' });
        }, botFallbackMs);
        t.unref?.();
        botTimers.set(s.id, t);
      }
    });

    on('queue:leave', () => removeFromWaiting(s));

    on('practice:start', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      const game = p?.game;
      if (game !== undefined && !GAME_IDS.includes(game)) return ack({ ok: false, error: '없는 게임이에요' });
      const skill = p?.skill;
      if (skill !== undefined && !BOT_SKILLS.includes(skill)) return ack({ ok: false, error: '없는 난이도예요' });
      ack({ ok: true });
      startMatch(skill ? [human(s), bot(skill)] : [human(s)], {
        mode: 'practice',
        games: game ? [game] : undefined,
      });
    });

    on('room:create', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      setNick(nickname);
      const code = newRoomCode();
      rooms.set(code, s);
      ack({ ok: true, code });
    });

    on('room:join', (p, ack) => {
      if (typeof ack !== 'function') return;
      const code = typeof p?.code === 'string' ? p.code.trim().toUpperCase() : '';
      const host = rooms.get(code);
      if (!host || !host.connected) return ack({ ok: false, error: '방을 찾을 수 없어요' });
      if (host.data.userId === userId) return ack({ ok: false, error: '내가 만든 방이에요' });
      if (host.data.protocol !== s.data.protocol)
        return ack({ ok: false, error: '친구와 게임 버전이 달라요. 둘 다 최신 버전으로 업데이트해 주세요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      setNick(p.nickname);
      ack({ ok: true });
      startMatch([human(host), human(s)], { mode: 'friendly' });
    });

    on('room:cancel', () => removeFromWaiting(s));

    // ── 매치 중
    on('answer', (msg) => matchOf(s)?.handleAnswer(userId, msg));
    on('emote', (emote) => matchOf(s)?.emote(userId, emote));
    on('rematch:request', () => matchOf(s)?.requestRematch(userId));
    on('match:leave', () => userMatch.get(userId)?.leave(userId));

    // ── 프로필 · 랭킹
    on('profile:get', (ack) => {
      if (typeof ack !== 'function') return;
      ack({ ok: true, profile: profileOf(userId) });
    });

    on('profile:update', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (p?.nickname !== undefined) setNick(p.nickname);
      if (p?.title !== undefined) {
        if (p.title === null) store.setTitle(userId, null);
        else {
          const a = ACHIEVEMENTS.find((x) => x.name === p.title);
          const unlocked = a && store.get('select 1 from achievements where user_id = ? and id = ?', userId, a.id);
          if (!unlocked) return ack({ ok: false, error: '아직 얻지 못한 칭호예요' });
          store.setTitle(userId, a.name);
        }
      }
      ack({ ok: true, user: store.summary(userId) });
    });

    on('leaderboard:get', (ack) => {
      if (typeof ack !== 'function') return;
      ack({ ok: true, leaderboard: leaderboard(userId) });
    });

    // ── 친구
    on('social:get', (ack) => {
      if (typeof ack !== 'function') return;
      const friends = store
        .friendIds(userId)
        .map((id) => friendInfo(userId, id))
        .filter((f): f is FriendInfo => !!f)
        .sort((a, b) => Number(b.online) - Number(a.online) || a.nickname.localeCompare(b.nickname));
      ack({
        ok: true,
        social: {
          friends,
          received: store.receivedChallenges(userId).map((c) => challengeInfo(c, userId)),
          sent: store.sentChallenges(userId).map((c) => challengeInfo(c, userId)),
        },
      });
    });

    on('friend:add', (code, ack) => {
      if (typeof ack !== 'function') return;
      const f = typeof code === 'string' ? store.userByFriendCode(code) : undefined;
      if (!f) return ack({ ok: false, error: '친구 코드를 찾을 수 없어요' });
      if (f.id === userId) return ack({ ok: false, error: '내 친구 코드예요' });
      store.addFriend(userId, f.id);
      unlockAchievements(store, userId);
      unlockAchievements(store, f.id);
      notifySocial(f.id);
      ack({ ok: true, friend: friendInfo(userId, f.id)! });
    });

    on('friend:remove', (id, ack) => {
      if (typeof ack !== 'function') return;
      if (typeof id === 'string') {
        store.removeFriend(userId, id);
        notifySocial(id);
      }
      ack({ ok: true });
    });

    on('friend:invite', (id, ack) => {
      if (typeof ack !== 'function') return;
      if (typeof id !== 'string' || !store.areFriends(userId, id)) return ack({ ok: false, error: '친구가 아니에요' });
      if (!isOnline(id)) return ack({ ok: false, error: '친구가 지금 접속해 있지 않아요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      const code = newRoomCode();
      rooms.set(code, s);
      emitToUser(id, 'invite:received', { from: { id: userId, nickname: s.data.nickname }, code });
      ack({ ok: true, code });
    });

    // ── 도전장
    on('challenge:create', (p, ack) => {
      if (typeof ack !== 'function') return;
      const to = typeof p?.to === 'string' ? p.to : null;
      if (to && !store.areFriends(userId, to)) return ack({ ok: false, error: '친구가 아니에요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      ack({ ok: true });
      startMatch([human(s)], { mode: 'challenge-record', challengeTo: to });
    });

    on('challenge:get', (id, ack) => {
      if (typeof ack !== 'function') return;
      const c = typeof id === 'string' ? store.challenge(id) : undefined;
      if (!c) return ack({ ok: false, error: '도전장을 찾을 수 없어요' });
      ack({ ok: true, challenge: challengeInfo(c, userId) });
    });

    on('challenge:accept', (id, ack) => {
      if (typeof ack !== 'function') return;
      const c = typeof id === 'string' ? store.challenge(id) : undefined;
      if (!c) return ack({ ok: false, error: '도전장을 찾을 수 없어요' });
      if (c.from_id === userId) return ack({ ok: false, error: '내가 보낸 도전장이에요' });
      if (store.attempt(c.id, userId)) return ack({ ok: false, error: '이미 도전한 도전장이에요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      const owner = store.user(c.from_id)!;
      ack({ ok: true });
      startMatch(
        [
          human(s),
          {
            kind: 'ghost',
            userId: owner.id,
            nickname: owner.nickname,
            title: owner.title,
            timeline: JSON.parse(c.timeline) as AnswerRecord[][],
          },
        ],
        {
          mode: 'challenge',
          games: JSON.parse(c.games) as GameId[],
          seeds: JSON.parse(c.seeds) as number[],
          challengeId: c.id,
        },
      );
    });

    s.on('disconnect', () => {
      removeFromWaiting(s);
      const m = matchOf(s);
      if (m) m.detach(userId);
      const set = online.get(userId);
      set?.delete(s);
      if (set && set.size === 0) {
        online.delete(userId);
        notifyFriends(userId);
      }
      releaseIp(s.data.ip);
    });
  });

  return {
    io,
    httpServer,
    store,
    listen(port: number): Promise<number> {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve((httpServer.address() as AddressInfo).port));
      });
    },
    close(): Promise<void> {
      for (const t of botTimers.values()) clearTimeout(t);
      botTimers.clear();
      for (const m of [...matches.values()]) m.dispose();
      return new Promise((resolve) =>
        io.close(() => {
          store.close();
          resolve();
        }),
      );
    },
  };
}
