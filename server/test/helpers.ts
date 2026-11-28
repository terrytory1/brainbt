import { afterEach } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import {
  PROTOCOL_VERSION,
  generateQuestion,
  type ClientHello,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type Session,
} from '@brain/shared';
import { createGameServer, type GameServerOptions } from '../src/app';

export type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

export const FAST = {
  countdownMs: 50,
  roundMs: 400,
  betweenRoundsMs: 50,
  graceMs: 100,
  minAnswerIntervalMs: 0,
};

let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.reverse()) await fn();
  cleanup = [];
});

export async function setup(opts: GameServerOptions = {}) {
  const srv = createGameServer({ timing: FAST, botFallbackMs: 0, reconnectGraceMs: 50, ...opts });
  const port = await srv.listen(0);
  const clients: Client[] = [];
  const client = (hello: Partial<ClientHello> | null = {}): Client => {
    const auth = hello && { protocol: PROTOCOL_VERSION, platform: 'web', appVersion: 'test', ...hello };
    const c: Client = connect(`http://localhost:${port}`, {
      transports: ['websocket'],
      forceNew: true,
      ...(auth ? { auth } : {}),
    });
    clients.push(c);
    return c;
  };
  /** 접속하고 세션(계정)까지 받은 클라이언트 */
  const login = async (hello: Partial<ClientHello> = {}) => {
    const c = client(hello);
    const session = await once<Session>(c, 'session');
    return { c, session, id: session.user.id };
  };
  cleanup.push(async () => {
    clients.forEach((c) => c.close());
    await srv.close();
  });
  return { client, login, srv };
}

/** 라운드마다 자동으로 답하는 봇. smart=false면 일부러 오답 */
export function bot(c: Client, smart: boolean) {
  c.on('round:start', (r) => {
    const begin = Date.now() + r.startsInMs;
    let q = 0;
    const tick = () => {
      if (Date.now() > begin + r.durationMs - 30) return;
      const question = generateQuestion(r.game, r.seed, q);
      const choice = smart ? question.answer : (question.answer + 1) % question.choices.length;
      c.emit('answer', { round: r.round, q, choice });
      q++;
      setTimeout(tick, 80); // 사람 속도 (서버 연타 제한 15회/초 이하)
    };
    setTimeout(tick, Math.max(0, r.startsInMs) + 5);
  });
}

export function once<T>(c: Client, ev: keyof ServerToClientEvents): Promise<T> {
  return new Promise<T>((resolve) => c.once(ev, resolve as never));
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
