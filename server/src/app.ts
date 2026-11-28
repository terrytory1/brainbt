import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import {
  BOT_SKILLS,
  MIN_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
  TIMING,
  UPDATE_REQUIRED,
  sanitizeNickname,
  type BotSkill,
  type ClientHello,
  type ClientToServerEvents,
  type Platform,
  type Timing,
} from '@brain/shared';
import { Match, type Participant } from './match';
import { botName } from './bot';
import { errorInfo, log } from './log';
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
}

const DEFAULT_BOT_FALLBACK_MS = 8000;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O, 1/I 제외
const CODE_LENGTH = 4;

export function createGameServer(opts: GameServerOptions = {}) {
  const timing: Timing = { ...TIMING, ...opts.timing };
  const botFallbackMs = opts.botFallbackMs ?? DEFAULT_BOT_FALLBACK_MS;
  const trustProxy = opts.trustProxy ?? false;
  const maxConnectionsPerIp = opts.maxConnectionsPerIp ?? MAX_CONNECTIONS_PER_IP;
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

  // IP 하나가 연결을 너무 많이 여는 것 차단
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
    next();
  });

  const matches = new Map<string, Match>();
  let queue: GameSocket[] = [];
  const rooms = new Map<string, GameSocket>(); // 방 코드 → 방장
  const botTimers = new Map<string, NodeJS.Timeout>(); // 대기열 소켓 id → 봇 매칭 타이머

  function removeFromWaiting(s: GameSocket): void {
    queue = queue.filter((x) => x.id !== s.id);
    for (const [code, host] of rooms) if (host.id === s.id) rooms.delete(code);
    clearTimeout(botTimers.get(s.id));
    botTimers.delete(s.id);
  }

  function currentMatch(s: GameSocket): Match | undefined {
    const id = s.data.matchId;
    return id ? matches.get(id) : undefined;
  }

  /** 끝난 매치에 남아 있으면 정리하고, 진행 중이면 false */
  function readyForNewGame(s: GameSocket): boolean {
    const m = currentMatch(s);
    if (m?.isActive) return false;
    m?.leave(s.id);
    removeFromWaiting(s);
    return true;
  }

  function startMatch(participants: Participant[]): void {
    for (const p of participants) if (p.kind === 'human') removeFromWaiting(p.socket);
    const match = new Match(io, participants, timing, {
      onRematch: (ps) => startMatch(ps),
      onDispose: (m) => matches.delete(m.id),
    });
    matches.set(match.id, match);
    match.start();
  }

  const human = (socket: GameSocket): Participant => ({ kind: 'human', socket });
  const bot = (skill: BotSkill): Participant => ({ kind: 'bot', nickname: botName(), skill });

  function newRoomCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++)
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!rooms.has(code)) return code;
    }
  }

  io.on('connection', (s) => {
    s.data.nickname = sanitizeNickname(undefined);

    // 이벤트 연타 제한: 넘치는 이벤트는 조용히 버리고, 계속 넘치면 연결을 끊는다
    const buckets = {
      answer: new TokenBucket(SOCKET_LIMITS.answer.capacity, SOCKET_LIMITS.answer.refillPerSec),
      lobby: new TokenBucket(SOCKET_LIMITS.lobby.capacity, SOCKET_LIMITS.lobby.refillPerSec),
    };
    let strikes = 0;
    s.use(([event], next) => {
      const bucket = event === 'answer' ? buckets.answer : buckets.lobby;
      if (bucket.take()) return next();
      if (++strikes === SOCKET_LIMITS.maxStrikes) {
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
        }
      }) as never);
    };

    on('queue:join', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(nickname);
      ack({ ok: true });
      const opponent = queue.find(
        (x) => x.connected && x.id !== s.id && x.data.protocol === s.data.protocol,
      );
      if (opponent) return startMatch([human(opponent), human(s)]);

      queue.push(s);
      // 사람이 없으면 잠시 뒤 봇과 매칭 (초기 유저가 적을 때 대기 이탈 방지)
      if (botFallbackMs > 0) {
        const t = setTimeout(() => {
          botTimers.delete(s.id);
          if (s.connected && queue.some((x) => x.id === s.id)) startMatch([human(s), bot('normal')]);
        }, botFallbackMs);
        t.unref?.();
        botTimers.set(s.id, t);
      }
    });

    on('bot:start', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      const skill: BotSkill = BOT_SKILLS.includes(p?.skill) ? p.skill : 'normal';
      s.data.nickname = sanitizeNickname(p?.nickname);
      ack({ ok: true });
      startMatch([human(s), bot(skill)]);
    });

    on('queue:leave', () => removeFromWaiting(s));

    on('room:create', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(nickname);
      const code = newRoomCode();
      rooms.set(code, s);
      ack({ ok: true, code });
    });

    on('room:join', (p, ack) => {
      if (typeof ack !== 'function') return;
      const code = typeof p?.code === 'string' ? p.code.trim().toUpperCase() : '';
      const host = rooms.get(code);
      if (!host || !host.connected) return ack({ ok: false, error: '방을 찾을 수 없어요' });
      if (host.id === s.id) return ack({ ok: false, error: '내가 만든 방이에요' });
      if (host.data.protocol !== s.data.protocol)
        return ack({ ok: false, error: '친구와 게임 버전이 달라요. 둘 다 최신 버전으로 업데이트해 주세요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(p.nickname);
      ack({ ok: true });
      startMatch([human(host), human(s)]);
    });

    on('room:cancel', () => removeFromWaiting(s));
    on('answer', (msg) => currentMatch(s)?.handleAnswer(s.id, msg));
    on('rematch:request', () => currentMatch(s)?.requestRematch(s.id));
    on('match:leave', () => currentMatch(s)?.leave(s.id));

    s.on('disconnect', () => {
      removeFromWaiting(s);
      currentMatch(s)?.leave(s.id);
      releaseIp(s.data.ip);
    });
  });

  return {
    io,
    httpServer,
    listen(port: number): Promise<number> {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve((httpServer.address() as AddressInfo).port));
      });
    },
    close(): Promise<void> {
      for (const t of botTimers.values()) clearTimeout(t);
      botTimers.clear();
      for (const m of [...matches.values()]) m.dispose();
      return new Promise((resolve) => io.close(() => resolve()));
    },
  };
}
