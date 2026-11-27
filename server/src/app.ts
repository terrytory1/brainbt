import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { TIMING, sanitizeNickname, type Timing } from '@brain/shared';
import { Match } from './match';
import type { GameServer, GameSocket } from './types';

export interface GameServerOptions {
  timing?: Partial<Timing>;
  /** 빌드된 클라이언트(dist)가 있으면 같은 서버에서 정적 파일로 서빙 */
  clientDist?: string;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O, 1/I 제외
const CODE_LENGTH = 4;

export function createGameServer(opts: GameServerOptions = {}) {
  const timing: Timing = { ...TIMING, ...opts.timing };

  const app = express();
  app.get('/health', (_req, res) => {
    res.json({ ok: true, matches: matches.size, queue: queue.length });
  });
  if (opts.clientDist && existsSync(opts.clientDist)) {
    const dist = opts.clientDist;
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const httpServer = createServer(app);
  const io: GameServer = new Server(httpServer, { cors: { origin: true } });

  const matches = new Map<string, Match>();
  let queue: GameSocket[] = [];
  const rooms = new Map<string, GameSocket>(); // 방 코드 → 방장

  function removeFromWaiting(s: GameSocket): void {
    queue = queue.filter((x) => x.id !== s.id);
    for (const [code, host] of rooms) if (host.id === s.id) rooms.delete(code);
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

  function startMatch(sockets: GameSocket[]): void {
    sockets.forEach(removeFromWaiting);
    const match = new Match(io, sockets, timing, {
      onRematch: (ss) => startMatch(ss),
      onDispose: (m) => matches.delete(m.id),
    });
    matches.set(match.id, match);
    match.start();
  }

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

    s.on('queue:join', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(nickname);
      ack({ ok: true });
      const opponent = queue.find((x) => x.connected && x.id !== s.id);
      if (opponent) startMatch([opponent, s]);
      else queue.push(s);
    });

    s.on('queue:leave', () => removeFromWaiting(s));

    s.on('room:create', (nickname, ack) => {
      if (typeof ack !== 'function') return;
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(nickname);
      const code = newRoomCode();
      rooms.set(code, s);
      ack({ ok: true, code });
    });

    s.on('room:join', (p, ack) => {
      if (typeof ack !== 'function') return;
      const code = typeof p?.code === 'string' ? p.code.trim().toUpperCase() : '';
      const host = rooms.get(code);
      if (!host || !host.connected) return ack({ ok: false, error: '방을 찾을 수 없어요' });
      if (host.id === s.id) return ack({ ok: false, error: '내가 만든 방이에요' });
      if (!readyForNewGame(s)) return ack({ ok: false, error: '이미 게임 중이에요' });
      s.data.nickname = sanitizeNickname(p.nickname);
      ack({ ok: true });
      startMatch([host, s]);
    });

    s.on('room:cancel', () => removeFromWaiting(s));
    s.on('answer', (msg) => currentMatch(s)?.handleAnswer(s.id, msg));
    s.on('rematch:request', () => currentMatch(s)?.requestRematch(s.id));
    s.on('match:leave', () => currentMatch(s)?.leave(s.id));

    s.on('disconnect', () => {
      removeFromWaiting(s);
      currentMatch(s)?.leave(s.id);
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
      for (const m of [...matches.values()]) m.dispose();
      return new Promise((resolve) => io.close(() => resolve()));
    },
  };
}
