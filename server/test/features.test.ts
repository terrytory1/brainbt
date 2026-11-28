import { describe, expect, it } from 'vitest';
import type {
  ChallengeInfo,
  EmoteMsg,
  Leaderboard,
  MatchEnd,
  MatchResume,
  MatchRewards,
  MatchStart,
  Profile,
  Session,
  SocialState,
} from '@brain/shared';
import { FAST, bot, once, setup, wait } from './helpers';

const get = async <T>(p: Promise<{ ok: boolean } & Record<string, unknown>>, key: string): Promise<T> => {
  const r = await p;
  if (!r.ok) throw new Error(String((r as { error?: string }).error));
  return r[key] as T;
};

describe('계정', () => {
  it('처음 접속하면 게스트 계정과 토큰을 받고, 토큰으로 다시 접속하면 같은 계정', async () => {
    const { client, login } = await setup();
    const first = await login();
    expect(first.session.token).toBeTruthy();
    expect(first.session.user.rating).toBe(1000);
    first.c.close();

    const again = client({ token: first.session.token });
    const s = await once<Session>(again, 'session');
    expect(s.user.id).toBe(first.id);
    expect(s.token).toBeUndefined();
  });

  it('닉네임과 칭호: 얻지 못한 칭호는 못 단다', async () => {
    const { login } = await setup();
    const { c } = await login();
    const user = await get<Session['user']>(c.emitWithAck('profile:update', { nickname: '  두뇌  왕  ' }), 'user');
    expect(user.nickname).toBe('두뇌 왕');
    const r = await c.emitWithAck('profile:update', { title: '베테랑' });
    expect(r.ok).toBe(false);
  });
});

describe('재접속', () => {
  it('게임 중 끊겼다가 같은 계정으로 다시 붙으면 이어서 한다', async () => {
    const { client, login } = await setup({ reconnectGraceMs: 3000, timing: { ...FAST, roundMs: 800 } });
    const a = await login();
    const b = await login();
    const startA = once<MatchStart>(a.c, 'match:start');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    const m = await startA;
    await wait(200);

    a.c.disconnect();
    await wait(200);
    const a2 = client({ token: a.session.token });
    const resume = await once<MatchResume>(a2, 'match:resume');
    expect(resume.start.matchId).toBe(m.matchId);
    expect(resume.start.you).toBe(a.id);

    const end = await once<MatchEnd>(a2, 'match:end');
    expect(end.reason).toBe('complete');
  }, 15000);

  it('대기 시간 안에 안 돌아오면 기권 처리', async () => {
    const { login } = await setup({ reconnectGraceMs: 100, timing: { ...FAST, roundMs: 3000 } });
    const a = await login();
    const b = await login();
    const endB = once<MatchEnd>(b.c, 'match:end');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    await wait(100);
    a.c.disconnect();
    expect(await endB).toMatchObject({ reason: 'forfeit', winnerId: b.id });
  });
});

describe('랭크 · 성장', () => {
  it('빠른 대전 결과로 레이팅, 경험치, 전적, 업적, 랭킹이 바뀐다', async () => {
    const { login } = await setup();
    const a = await login();
    const b = await login();
    bot(a.c, true);
    bot(b.c, false);
    const rewardsA = once<MatchRewards>(a.c, 'match:rewards');
    const rewardsB = once<MatchRewards>(b.c, 'match:rewards');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');

    const [ra, rb] = await Promise.all([rewardsA, rewardsB]);
    expect(ra.ratingAfter).toBeGreaterThan(ra.ratingBefore);
    expect(rb.ratingAfter).toBeLessThan(rb.ratingBefore);
    expect(ra.xpAfter).toBeGreaterThan(rb.xpAfter); // 승리 보너스
    expect(ra.achievementsUnlocked).toContain('first_win');

    const profile = await get<Profile>(a.c.emitWithAck('profile:get'), 'profile');
    expect(profile).toMatchObject({ plays: 1, wins: 1, losses: 0 });
    expect(profile.user.dayStreak).toBe(1);
    expect(Object.keys(profile.abilities).length).toBe(3);
    // 게임별 승패: 3라운드 모두 이겼다
    const records = Object.values(profile.gameRecords);
    expect(records).toHaveLength(3);
    expect(records.every((r) => r!.wins === 1 && r!.losses === 0)).toBe(true);
    const bProfile = await get<Profile>(b.c.emitWithAck('profile:get'), 'profile');
    expect(Object.values(bProfile.gameRecords).every((r) => r!.losses === 1)).toBe(true);
    expect(profile.history).toHaveLength(1);
    expect(profile.missions).toHaveLength(3);

    const board = await get<Leaderboard>(a.c.emitWithAck('leaderboard:get'), 'leaderboard');
    expect(board.entries.map((e) => e.id)).toEqual([a.id, b.id]);
    expect(board.me?.rank).toBe(1);
  });

  it('게임 하나 혼자 연습: 1라운드, 어떤 기록에도 남지 않고, 다시 하기 가능', async () => {
    const { login } = await setup();
    const a = await login();
    bot(a.c, true);
    let gotRewards = false;
    a.c.on('match:rewards', () => (gotRewards = true));
    const start = once<MatchStart>(a.c, 'match:start');
    const end = once<MatchEnd>(a.c, 'match:end');
    expect(await a.c.emitWithAck('practice:start', { game: 'flanker' })).toEqual({ ok: true });
    const m = await start;
    expect(m).toMatchObject({ mode: 'practice', totalRounds: 1 });
    expect(m.players).toHaveLength(1);
    await end;
    await wait(100);
    expect(gotRewards).toBe(false);

    const profile = await get<Profile>(a.c.emitWithAck('profile:get'), 'profile');
    expect(profile).toMatchObject({ plays: 0, abilities: {}, history: [] });
    expect(profile.user).toMatchObject({ xp: 0, dayStreak: 0 });
    expect(profile.missions.every((x) => x.progress === 0)).toBe(true);

    const again = once<MatchStart>(a.c, 'match:start');
    a.c.emit('rematch:request');
    expect((await again).totalRounds).toBe(1);

    expect((await a.c.emitWithAck('practice:start', { game: 'nope' as never })).ok).toBe(false);
  });

  it('빠른 대전에서 상대가 없어 봇과 붙어도 레이팅이 움직인다 (사람 상대보다 작게)', async () => {
    const { login } = await setup({ botFallbackMs: 50, timing: { ...FAST, roundMs: 1500 } });
    const a = await login();
    bot(a.c, true);
    const rewards = once<MatchRewards>(a.c, 'match:rewards');
    await a.c.emitWithAck('queue:join', 'A');
    const r = await rewards;
    expect(r.ratingAfter).toBeGreaterThan(r.ratingBefore);
    expect(r.ratingAfter - r.ratingBefore).toBeLessThanOrEqual(16);
  }, 15000);
});

describe('친구', () => {
  it('친구 코드로 추가하고, 초대해서 같이 하면 상대 전적이 쌓인다', async () => {
    const { login } = await setup();
    const a = await login();
    const b = await login();
    const added = await a.c.emitWithAck('friend:add', b.session.user.friendCode.toLowerCase());
    expect(added.ok).toBe(true);
    expect((await a.c.emitWithAck('friend:add', a.session.user.friendCode)).ok).toBe(false);

    const social = await get<SocialState>(b.c.emitWithAck('social:get'), 'social');
    expect(social.friends).toMatchObject([{ id: a.id, online: true }]);

    // 초대 → 받은 코드로 참가 → 친선전
    bot(a.c, true);
    bot(b.c, false);
    const invite = once<{ code: string }>(b.c, 'invite:received');
    const start = once<MatchStart>(a.c, 'match:start');
    const end = once<MatchEnd>(a.c, 'match:end');
    await a.c.emitWithAck('friend:invite', b.id);
    const { code } = await invite;
    expect((await b.c.emitWithAck('room:join', { code, nickname: 'B' })).ok).toBe(true);
    expect((await start).mode).toBe('friendly');
    await end;
    await wait(50);

    const after = await get<SocialState>(a.c.emitWithAck('social:get'), 'social');
    expect(after.friends[0]).toMatchObject({ wins: 1, losses: 0 });
  });

  it('게임 중 이모티콘이 상대에게 전달된다', async () => {
    const { login } = await setup({ timing: { ...FAST, roundMs: 2000 } });
    const a = await login();
    const b = await login();
    const start = once<MatchStart>(b.c, 'match:start');
    await a.c.emitWithAck('queue:join', 'A');
    await b.c.emitWithAck('queue:join', 'B');
    await start;
    const got = once<EmoteMsg>(b.c, 'emote');
    a.c.emit('emote', 1);
    expect(await got).toEqual({ from: a.id, emote: 1 });
  });
});

describe('도전장', () => {
  it('혼자 기록한 판이 도전장이 되고, 받은 사람은 그 기록(고스트)과 똑같이 대결한다', async () => {
    const { login } = await setup({ timing: { ...FAST, roundMs: 1000 } });
    const a = await login();
    const b = await login();
    bot(a.c, true);

    const recorded = once<MatchRewards>(a.c, 'match:rewards');
    const startRec = once<MatchStart>(a.c, 'match:start');
    await a.c.emitWithAck('challenge:create', {});
    expect((await startRec).mode).toBe('challenge-record');
    const { challengeId } = await recorded;
    expect(challengeId).toBeTruthy();

    const info = await get<ChallengeInfo>(b.c.emitWithAck('challenge:get', challengeId!), 'challenge');
    expect(info.from.id).toBe(a.id);
    expect(info.score).toBeGreaterThan(0);

    // B는 아무것도 안 하고 지켜본다 → 고스트 점수가 기록과 정확히 같아야 한다
    const start = once<MatchStart>(b.c, 'match:start');
    const end = once<MatchEnd>(b.c, 'match:end');
    expect((await b.c.emitWithAck('challenge:accept', challengeId!)).ok).toBe(true);
    const m = await start;
    expect(m.mode).toBe('challenge');
    const ghost = m.players.find((p) => p.isGhost)!;
    const result = await end;
    expect(result.totals[ghost.id]).toBe(info.score);
    expect(result.winnerId).toBe(ghost.id);

    // 같은 도전장은 한 번만
    expect((await b.c.emitWithAck('challenge:accept', challengeId!)).ok).toBe(false);
    await wait(50);
    const mine = await get<ChallengeInfo>(a.c.emitWithAck('challenge:get', challengeId!), 'challenge');
    expect(mine.attempts).toMatchObject([{ won: false }]);
  }, 20000);
});
