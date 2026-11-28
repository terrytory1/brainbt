import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, NICKNAME_MAX, seasonName, tierFor, type Profile } from '@brain/shared';
import type { Overlay } from '../App';
import { AbilityHistory, AbilityRadar } from '../Charts';
import { request } from '../socket';
import { IconGear, IconLock, IconMedal } from '../icons';
import type { Game } from '../useGame';
import { Avatar } from '../look';
import { Coins, LevelBar, PlayerName, TierBadge } from '../ui';

export function ProfileScreen({ game, openOverlay }: { game: Game; openOverlay: (o: Overlay) => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [nickname, setNickname] = useState('');
  const { setNotice, setUser, user } = game;

  useEffect(() => {
    void request('profile:get').then((r) => {
      if (!r.ok) return setNotice(r.error);
      setProfile(r.profile);
      setNickname(r.profile.user.nickname);
    });
  }, [user?.xp, setNotice]);

  const update = async (patch: { nickname?: string; title?: string | null }) => {
    const r = await request('profile:update', patch);
    if (!r.ok) return setNotice(r.error);
    setUser(r.user);
    setProfile((p) => p && { ...p, user: r.user });
    setNickname(r.user.nickname);
    setNotice('저장했어요');
  };

  if (!profile)
    return (
      <main className="screen">
        <div className="spinner" aria-label="불러오는 중" />
      </main>
    );

  const u = profile.user;
  const unlocked = new Set(profile.achievements.map((a) => a.id));
  const titles = ACHIEVEMENTS.filter((a) => unlocked.has(a.id));
  const decided = profile.wins + profile.losses;
  const winRate = decided ? Math.round((profile.wins / decided) * 100) : 0;

  return (
    <main className="screen profile">
      <div className="screen-head">
        <h2 className="screen-title">내 정보</h2>
        <button className="icon-btn" aria-label="설정" onClick={() => openOverlay('settings')}>
          <IconGear size={22} />
        </button>
      </div>

      <div className="profile-grid">
        <div className="profile-col">
          <section className="card">
            <div className="me-hero">
              <Avatar look={user?.look ?? u.look} size={64} />
              <div>
                <PlayerName nickname={u.nickname} title={u.title} look={user?.look ?? u.look} avatarSize={0} />
                <div className="with-icon">
                  <Coins n={user?.coins ?? u.coins} />
                </div>
              </div>
              <button className="btn small primary" onClick={() => openOverlay('shop')}>
                상점
              </button>
            </div>
            <form
              className="join"
              onSubmit={(e) => {
                e.preventDefault();
                if (nickname.trim() && nickname !== u.nickname) void update({ nickname });
              }}
            >
              <input
                value={nickname}
                maxLength={NICKNAME_MAX}
                aria-label="닉네임"
                onChange={(e) => setNickname(e.target.value)}
              />
              <button className="btn" disabled={!nickname.trim() || nickname === u.nickname}>
                저장
              </button>
            </form>
            <label className="field-row">
              <span>칭호</span>
              <select value={u.title ?? ''} onChange={(e) => void update({ title: e.target.value || null })}>
                <option value="">없음</option>
                {titles.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <LevelBar xp={u.xp} />
          </section>

          <section className="card tier-card">
            <div className="tier-big" style={{ color: tierFor(u.rating).color }}>
              {tierFor(u.rating).name}
            </div>
            <div className="rating">{u.rating}</div>
            <p className="muted small-text">
              {seasonName(profile.season)} · {profile.seasonPlays}판 · 최고 {profile.bestRating}
              {profile.lastSeason && (
                <>
                  <br />
                  지난 시즌 {seasonName(profile.lastSeason.season)}:{' '}
                  <TierBadge tier={tierFor(profile.lastSeason.rating).id} rating={profile.lastSeason.rating} />
                </>
              )}
            </p>
          </section>

          <section className="stats">
            {[
              ['판수', profile.plays],
              ['승률', `${winRate}%`],
              ['최고 연승', profile.bestWinStreak],
              ['연속 출석', `${u.dayStreak}일`],
            ].map(([label, value]) => (
              <div key={label} className="stat">
                <b>{value}</b>
                <small>{label}</small>
              </div>
            ))}
          </section>
        </div>
        <div className="profile-col">
          <section className="card">
            <h3>게임별 능력치</h3>
            {Object.keys(profile.abilities).length === 0 ? (
              <p className="muted">게임을 하면 능력치가 쌓여요</p>
            ) : (
              <AbilityRadar abilities={profile.abilities} />
            )}
          </section>

          <section className="card">
            <h3>전체 능력치 변화</h3>
            <AbilityHistory history={profile.history} />
          </section>
        </div>
      </div>

      <section className="card">
        <h3>
          업적 {unlocked.size}/{ACHIEVEMENTS.length}
        </h3>
        <p className="muted small-text">얻은 업적은 칭호로 달 수 있어요</p>
        <ul className="achievements">
          {ACHIEVEMENTS.map((a) => (
            <li key={a.id} className={unlocked.has(a.id) ? 'on' : ''}>
              {unlocked.has(a.id) ? <IconMedal size={22} className="icon medal-icon" /> : <IconLock size={20} />}
              <div>
                <b>{a.name}</b>
                <small>{a.desc}</small>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
