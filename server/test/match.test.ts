import { afterEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import {
  PROTOCOL_VERSION,
  UPDATE_REQUIRED,
  generateQuestion,
  type ClientHello,
  type ClientToServerEvents,
  type MatchEnd,
  type MatchStart,
  type ServerToClientEvents,
} from '@brain/shared';
import { createGameServer } from '../src/app';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const FAST = {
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

async function setup(opts: Parameters<typeof createGameServer>[0] = {}) {
  const srv = createGameServer({ timing: FAST, botFallbackMs: 0, ...opts });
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
  cleanup.push(async () => {
    clients.forEach((c) => c.close());
    await srv.close();
  });
  return { client };
}

/** 라운드마다 자동으로 답하는 봇. smart=false면 일부러 오답 */
function bot(c: Client, smart: boolean) {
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
    setTimeout(tick, r.startsInMs + 5);
  });
}

const once = <T>(c: Client, ev: 'match:start' | 'match:end' | 'round:end') =>
  new Promise<T>((resolve) => c.once(ev, resolve as never));

describe('version', () => {
  it('버전 정보가 없거나 너무 낮으면 접속을 거부한다 (업데이트 안내)', async () => {
    const { client } = await setup();
    const errors = await Promise.all(
      [client(null), client({ protocol: 0 })].map(
        (c) => new Promise<Error>((resolve) => c.once('connect_error', resolve)),
      ),
    );
    for (const err of errors) expect(err.message).toBe(UPDATE_REQUIRED);
  });

  it('버전이 다르면 매칭되지 않는다', async () => {
    const { client } = await setup();
    const host = client({ protocol: PROTOCOL_VERSION + 1 });
    const guest = client();
    const created = await host.emitWithAck('room:create', 'H');
    if (!created.ok) throw new Error(created.error);
    const res = await guest.emitWithAck('room:join', { code: created.code, nickname: 'G' });
    expect(res.ok).toBe(false);
  });
});

describe('match', () => {
  it('빠른 대전: 3라운드를 끝까지 하고, 정답을 많이 맞힌 쪽이 이긴다', async () => {
    const { client } = await setup();
    const a = client();
    const b = client();
    bot(a, true);
    bot(b, false);
    const startA = once<MatchStart>(a, 'match:start');
    const endA = once<MatchEnd>(a, 'match:end');
    const endB = once<MatchEnd>(b, 'match:end');

    expect(await a.emitWithAck('queue:join', 'A')).toEqual({ ok: true });
    expect(await b.emitWithAck('queue:join', 'B')).toEqual({ ok: true });

    const { you: aId, players } = await startA;
    expect(players.map((p) => p.nickname)).toEqual(['A', 'B']);
    const [ea, eb] = await Promise.all([endA, endB]);
    expect(ea).toEqual(eb);
    expect(ea.reason).toBe('complete');
    expect(ea.winnerId).toBe(aId);
    expect(ea.totals[aId]).toBeGreaterThan(0);
  });

  it('조작된 답(잘못된 문제 번호, 잘못된 라운드)은 무시된다', async () => {
    const { client } = await setup();
    const a = client();
    const b = client();
    const results: boolean[] = [];
    a.on('answer:result', (r) => results.push(r.correct));
    a.once('round:start', (r) => {
      setTimeout(() => {
        const q0 = generateQuestion(r.game, r.seed, 0);
        a.emit('answer', { round: r.round, q: 5, choice: 0 }); // 순서 건너뛰기
        a.emit('answer', { round: r.round + 1, q: 0, choice: 0 }); // 다른 라운드
        a.emit('answer', { round: r.round, q: 0, choice: q0.answer }); // 정상
      }, r.startsInMs + 10);
    });
    await a.emitWithAck('queue:join', 'A');
    await b.emitWithAck('queue:join', 'B');
    await new Promise((r) => setTimeout(r, 300));
    expect(results).toEqual([true]);
  });

  it('친구 방: 코드로 참가하고, 상대가 나가면 기권승', async () => {
    const { client } = await setup();
    const host = client();
    const guest = client();
    const startHost = once<MatchStart>(host, 'match:start');
    const endHost = once<MatchEnd>(host, 'match:end');

    const created = await host.emitWithAck('room:create', 'Host');
    if (!created.ok) throw new Error(created.error);
    expect(created.code).toMatch(/^[A-Z2-9]{4}$/);

    expect(await guest.emitWithAck('room:join', { code: 'ZZZZ', nickname: 'G' })).toMatchObject({ ok: false });
    expect(await guest.emitWithAck('room:join', { code: created.code.toLowerCase(), nickname: 'G' })).toEqual({ ok: true });

    const { you: hostId } = await startHost;
    guest.disconnect();
    const end = await endHost;
    expect(end).toMatchObject({ reason: 'forfeit', winnerId: hostId });
  });

  it('재대결: 둘 다 요청하면 새 매치가 시작된다', async () => {
    const { client } = await setup();
    const a = client();
    const b = client();
    const endA = once<MatchEnd>(a, 'match:end');
    const first = once<MatchStart>(a, 'match:start');
    await a.emitWithAck('queue:join', 'A');
    await b.emitWithAck('queue:join', 'B');
    const m1 = await first;
    await endA;

    const second = once<MatchStart>(a, 'match:start');
    a.emit('rematch:request');
    b.emit('rematch:request');
    const m2 = await second;
    expect(m2.matchId).not.toBe(m1.matchId);
  });
});

describe('bot', () => {
  it('연습 모드: 봇과 끝까지 대전하고, 봇도 문제를 푼다', async () => {
    const { client } = await setup({ timing: { ...FAST, roundMs: 1500 } });
    const a = client();
    bot(a, true);
    const start = once<MatchStart>(a, 'match:start');
    const end = once<MatchEnd>(a, 'match:end');
    let botAnswered = 0;
    let botId = '';
    a.on('round:end', (r) => (botAnswered += r.answered[botId] ?? 0));

    expect(await a.emitWithAck('bot:start', { nickname: 'A', skill: 'hard' })).toEqual({ ok: true });
    const m = await start;
    const botPlayer = m.players.find((p) => p.isBot);
    expect(botPlayer).toBeDefined();
    botId = botPlayer!.id;

    const e = await end;
    expect(e.reason).toBe('complete');
    expect(botAnswered).toBeGreaterThan(0);
  }, 15000);

  it('빠른 대전에서 상대가 없으면 봇과 매칭된다', async () => {
    const { client } = await setup({ botFallbackMs: 100 });
    const a = client();
    const start = once<MatchStart>(a, 'match:start');
    await a.emitWithAck('queue:join', 'A');
    const m = await start;
    expect(m.players.some((p) => p.isBot)).toBe(true);
  });

  it('대기 중 사람이 들어오면 봇이 아니라 사람과 매칭된다', async () => {
    const { client } = await setup({ botFallbackMs: 300 });
    const a = client();
    const b = client();
    const start = once<MatchStart>(a, 'match:start');
    await a.emitWithAck('queue:join', 'A');
    await b.emitWithAck('queue:join', 'B');
    const m = await start;
    expect(m.players.some((p) => p.isBot)).toBe(false);
    await new Promise((r) => setTimeout(r, 400)); // 봇 타이머가 남아 있다가 엉뚱한 매치를 만들지 않는지
    expect(a.connected).toBe(true);
  });

  it('봇과의 재대결은 내가 요청하면 바로 시작된다', async () => {
    const { client } = await setup();
    const a = client();
    const first = once<MatchStart>(a, 'match:start');
    const end = once<MatchEnd>(a, 'match:end');
    await a.emitWithAck('bot:start', { nickname: 'A', skill: 'easy' });
    const m1 = await first;
    await end;
    const second = once<MatchStart>(a, 'match:start');
    a.emit('rematch:request');
    const m2 = await second;
    expect(m2.matchId).not.toBe(m1.matchId);
    expect(m2.players.some((p) => p.isBot)).toBe(true);
  });
});

describe('limits', () => {
  it('IP 하나당 동시 연결 수를 제한한다', async () => {
    const { client } = await setup({ maxConnectionsPerIp: 2 });
    const ok = [client(), client()];
    await Promise.all(ok.map((c) => new Promise<void>((r) => c.once('connect', () => r()))));
    const third = client();
    const err = await new Promise<Error>((r) => third.once('connect_error', r));
    expect(err.message).toBe('too_many_connections');

    // 하나가 나가면 다시 들어올 수 있다
    ok[0].disconnect();
    await new Promise((r) => setTimeout(r, 100));
    const fourth = client();
    await new Promise<void>((r) => fourth.once('connect', () => r()));
  });

  it('이벤트를 과도하게 보내면 연결을 끊는다', async () => {
    const { client } = await setup();
    const c = client();
    await new Promise<void>((r) => c.once('connect', () => r()));
    const closed = new Promise<void>((r) => c.once('disconnect', () => r()));
    for (let i = 0; i < 200; i++) c.emit('queue:leave');
    await closed;
  });
});
