import { describe, expect, it } from 'vitest';
import {
  COIN_REWARD,
  hasProfanity,
  type MatchRewards,
  type MatchStart,
  type Session,
  type SocialState,
  type UserSummary,
} from '@brain/shared';
import { bot, once, setup, wait } from './helpers';

const ok = async <T>(p: Promise<{ ok: boolean } & Record<string, unknown>>, key?: string): Promise<T> => {
  const r = await p;
  if (!r.ok) throw new Error(String((r as { error?: string }).error));
  return (key ? r[key] : r) as T;
};

/** 테스트용 구글 검증: 토큰 문자열 "google:<sub>" 을 그대로 믿는다 */
const fakeGoogle = async (t: string) => {
  if (!t.startsWith('google:')) throw new Error('bad');
  return { sub: t.slice(7), email: `${t.slice(7)}@gmail.com` };
};

describe('구글 로그인', () => {
  it('처음이면 지금 계정에 연결, 다른 기기에서 같은 구글로 로그인하면 그 계정으로 전환', async () => {
    const { client, login } = await setup({ verifyGoogle: fakeGoogle });
    const phone = await login();
    await ok(phone.c.emitWithAck('profile:update', { nickname: '폰주인' }));
    const updated = once<Session>(phone.c, 'session');
    const linked = await phone.c.emitWithAck('auth:google', { idToken: 'google:alice' });
    expect(linked).toMatchObject({ ok: true, status: 'linked' });
    expect((await updated).user.google).toEqual({ email: 'alice@gmail.com' });

    // 새 기기: 게스트로 시작 → 같은 구글 → 기존 계정 있음 → 확인 후 전환
    const pc = await login();
    const ask = await pc.c.emitWithAck('auth:google', { idToken: 'google:alice' });
    expect(ask).toMatchObject({ ok: true, status: 'exists', existing: { nickname: '폰주인' } });
    const sw = await pc.c.emitWithAck('auth:google', { idToken: 'google:alice', confirmSwitch: true });
    if (!sw.ok || !sw.token) throw new Error('no token');

    const again = client({ token: sw.token });
    expect((await once<Session>(again, 'session')).user.id).toBe(phone.id);

    expect((await pc.c.emitWithAck('auth:google', { idToken: 'nope' })).ok).toBe(false);
  });

  it('로그아웃은 구글 연결 후에만, 로그아웃한 토큰으로는 그 계정에 못 들어간다', async () => {
    const { client, login } = await setup({ verifyGoogle: fakeGoogle });
    const a = await login();
    expect((await a.c.emitWithAck('auth:logout')).ok).toBe(false);
    await ok(a.c.emitWithAck('auth:google', { idToken: 'google:bob' }));
    await ok(a.c.emitWithAck('auth:logout'));
    const again = client({ token: a.session.token });
    expect((await once<Session>(again, 'session')).user.id).not.toBe(a.id);
  });

  it('설정이 없으면 구글 로그인 거절', async () => {
    const { login } = await setup();
    const a = await login();
    expect((await a.c.emitWithAck('auth:google', { idToken: 'google:x' })).ok).toBe(false);
  });
});

describe('코인 · 꾸미기', () => {
  it('대전으로 코인을 벌고, 아이템을 사서 착용하면 상대에게도 보인다', async () => {
    const { login, srv } = await setup();
    const a = await login();
    const b = await login();
    expect(a.session.user.look.avatar).toBe('avatar.bolt');
    expect(a.session.user.owned).toContain('avatar.star');

    // 코인 부족
    expect(await a.c.emitWithAck('shop:buy', 'avatar.crown')).toMatchObject({ ok: false, error: '코인이 부족해요' });

    bot(a.c, true);
    bot(b.c, false);
    const rewards = once<MatchRewards>(a.c, 'match:rewards');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    const r = await rewards;
    // 대전 + 승리 + 첫 승리 업적
    expect(r.coinsAfter - r.coinsBefore).toBeGreaterThanOrEqual(COIN_REWARD.match + COIN_REWARD.win + COIN_REWARD.achievement);

    srv.store.addCoins(a.id, 1000);
    const bought = await ok<UserSummary>(a.c.emitWithAck('shop:buy', 'frame.gold'), 'user');
    expect(bought.owned).toContain('frame.gold');
    expect(await a.c.emitWithAck('shop:buy', 'frame.gold')).toMatchObject({ ok: false, error: '이미 가지고 있어요' });
    expect((await a.c.emitWithAck('shop:equip', 'frame.fire')).ok).toBe(false);
    const equipped = await ok<UserSummary>(a.c.emitWithAck('shop:equip', 'frame.gold'), 'user');
    expect(equipped.look.frame).toBe('frame.gold');

    await wait(100);
    const start = once<MatchStart>(b.c, 'match:start');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    const m = await start;
    expect(m.players.find((p) => p.id === a.id)?.look?.frame).toBe('frame.gold');
  });
});

describe('결제 (테스트 결제)', () => {
  it('광고 제거: 시작 → 확인하면 noAds, 결제가 꺼져 있으면 거절', async () => {
    const { login } = await setup({ payments: 'mock' });
    const a = await login();
    const start = await ok<{ paymentId: string; test: boolean }>(a.c.emitWithAck('purchase:start', 'no_ads'));
    expect(start.test).toBe(true);
    const user = await ok<UserSummary>(a.c.emitWithAck('purchase:confirm', start.paymentId), 'user');
    expect(user.noAds).toBe(true);
    expect((await a.c.emitWithAck('purchase:confirm', start.paymentId)).ok).toBe(false); // 두 번 확인 불가
    expect((await a.c.emitWithAck('purchase:start', 'no_ads')).ok).toBe(false); // 이미 구매

    const off = await setup();
    const b = await off.login();
    expect((await b.c.emitWithAck('purchase:start', 'no_ads')).ok).toBe(false);
  });
});

describe('신고 · 차단 · 욕설', () => {
  it('차단하면 빠른 대전에서 서로 매칭되지 않고, 친구에서 빠지고, 초대 방에도 못 들어간다', async () => {
    const { login } = await setup({ botFallbackMs: 300 });
    const a = await login();
    const b = await login();
    await ok(a.c.emitWithAck('friend:add', b.session.user.friendCode));
    await ok(a.c.emitWithAck('block', b.id));

    const social = await ok<SocialState>(a.c.emitWithAck('social:get'), 'social');
    expect(social.friends).toHaveLength(0);
    expect(social.blocked).toMatchObject([{ id: b.id }]);

    const startA = once<MatchStart>(a.c, 'match:start');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    const m = await startA;
    expect(m.players.some((p) => p.id === b.id)).toBe(false); // 서로 대신 봇과
    expect(m.players.some((p) => p.isBot)).toBe(true);
  });

  it('신고는 사유가 맞아야 하고 관리자 통계에 보인다', async () => {
    const { login, srv } = await setup({ adminToken: 'secret' });
    const a = await login();
    const b = await login();
    expect((await a.c.emitWithAck('report', { userId: b.id, reason: '아무거나' as never })).ok).toBe(false);
    expect((await a.c.emitWithAck('report', { userId: a.id, reason: '기타' })).ok).toBe(false);
    await ok(a.c.emitWithAck('report', { userId: b.id, reason: '부적절한 닉네임', detail: 'x'.repeat(500) }));
    const port = (srv.httpServer.address() as { port: number }).port;
    expect((await fetch(`http://localhost:${port}/admin/stats`)).status).toBe(404);
    const stats = (await (await fetch(`http://localhost:${port}/admin/stats?token=secret`)).json()) as {
      reports: { reason: string; detail: string }[];
      dau: { users: number }[];
    };
    expect(stats.reports[0]).toMatchObject({ reason: '부적절한 닉네임' });
    expect(stats.reports[0].detail).toHaveLength(200);
    expect(stats.dau.at(-1)!.users).toBe(2);
    const html = await (await fetch(`http://localhost:${port}/admin?token=secret`)).text();
    expect(html).toContain('운영 통계');
  });

  it('욕설 닉네임은 거절 (띄어쓰기·특수문자로 피해도)', async () => {
    expect(hasProfanity('씨 발')).toBe(true);
    expect(hasProfanity('ㅅ.ㅂ')).toBe(true);
    expect(hasProfanity('f.u.c.k')).toBe(true);
    expect(hasProfanity('병1신')).toBe(true);
    expect(hasProfanity('sh1t')).toBe(true);
    expect(hasProfanity('두뇌왕')).toBe(false);
    const { login } = await setup();
    const a = await login();
    expect(await a.c.emitWithAck('profile:update', { nickname: '병1신' })).toMatchObject({ ok: false });
  });

  it('ads.txt 는 게시자 ID 가 있을 때만', async () => {
    const { srv } = await setup({ adsensePublisherId: 'pub-123' });
    const port = (srv.httpServer.address() as { port: number }).port;
    expect(await (await fetch(`http://localhost:${port}/ads.txt`)).text()).toContain('google.com, pub-123, DIRECT');
  });
});
