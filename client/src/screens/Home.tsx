import { useEffect, useState } from 'react';
import { GAMES, type ChallengeInfo, type FriendInfo, type LeaderboardEntry, type MissionState } from '@brain/shared';
import type { Overlay } from '../App';
import { request } from '../socket';
import { IconBook, IconCheck, IconFlame, IconGear, IconTrophy, IconUsers, Logo, RankBadge } from '../icons';
import type { Game } from '../useGame';
import { Coins, LevelBar, PlayerName, Progress, TierBadge, useIsWide } from '../ui';

function urlParam(name: string): string {
  return new URLSearchParams(location.search).get(name) ?? '';
}

/** ?room= ?challenge= 를 주소에서 지운다 (앱 기록 정보는 유지) */
function clearUrl() {
  history.replaceState(history.state, '', location.pathname);
}

export function Home({ game, openOverlay }: { game: Game; openOverlay: (o: Overlay) => void }) {
  const { user } = game;
  const wide = useIsWide();
  const [roomInvite, setRoomInvite] = useState(() => urlParam('room').toUpperCase().slice(0, 4));
  const [challengeId, setChallengeId] = useState(() => urlParam('challenge'));
  const [challenge, setChallenge] = useState<ChallengeInfo | null>(null);
  const [missions, setMissions] = useState<MissionState[] | null>(null);
  const [top, setTop] = useState<LeaderboardEntry[] | null>(null);
  const [onlineFriends, setOnlineFriends] = useState<FriendInfo[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const disabled = !game.connected || !user || busy;

  // 오늘의 미션 (매치가 끝나 계정 정보가 바뀌면 다시 불러온다)
  useEffect(() => {
    if (!user) return;
    void request('profile:get').then((r) => r.ok && setMissions(r.profile.missions));
  }, [user]);

  // 넓은 화면의 사이드 패널: 랭킹 TOP 5, 접속 중인 친구
  useEffect(() => {
    if (!wide || !user) return;
    void request('leaderboard:get').then((r) => r.ok && setTop(r.leaderboard.entries.slice(0, 5)));
    void request('social:get').then((r) => r.ok && setOnlineFriends(r.social.friends.filter((f) => f.online)));
  }, [wide, user, game.socialVersion]);

  // 도전장 링크로 들어왔으면 내용 불러오기
  const { setNotice } = game;
  const userId = user?.id;
  useEffect(() => {
    if (!challengeId || !userId) return;
    void request('challenge:get', challengeId).then((r) => {
      if (r.ok) setChallenge(r.challenge);
      else {
        setNotice(r.error);
        setChallengeId('');
        clearUrl();
      }
    });
  }, [challengeId, userId, setNotice]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const join = (c: string) =>
    run(async () => {
      if (c.length !== 4) return;
      const ok = await game.joinRoom(c);
      if (ok || roomInvite) {
        clearUrl();
        setRoomInvite('');
      }
    });

  const acceptChallenge = () =>
    run(async () => {
      if (!challenge) return;
      clearUrl();
      setChallengeId('');
      setChallenge(null);
      await game.acceptChallenge(challenge.id);
    });

  const missionCard = missions && (
    <section className="card missions">
      <h3>오늘의 미션</h3>
      {missions.map((m) => (
        <div key={m.id} className={`mission ${m.done ? 'done' : ''}`}>
          <div className="mission-top">
            <span>
              {m.done && <IconCheck size={16} className="icon ok-icon" />}
              {m.text}
            </span>
            <span className="muted-inline">
              {m.target >= 100 ? (m.done ? '완료' : `최고 ${m.progress}`) : `${m.progress}/${m.target}`}
            </span>
          </div>
          <Progress value={m.progress} max={m.target} />
        </div>
      ))}
      <p className="muted small-text">미션 하나에 +50 XP · 매일 자정(한국 시간)에 바뀌어요</p>
    </section>
  );

  return (
    <main className="screen home">
      {/* 폰: 위에 내 정보 한 줄 / 넓은 화면: 오른쪽 패널에 카드로 */}
      {!wide && (
        <header className="home-head">
          <div>
            {user ? (
              <PlayerName nickname={user.nickname} title={user.title} look={user.look} avatarSize={34} />
            ) : (
              <span className="muted-inline">접속 중…</span>
            )}
            {user && (
              <div className="head-meta">
                <TierBadge tier={user.tier} rating={user.rating} />
                {user.dayStreak > 0 && (
                  <span className="streak">
                    <IconFlame size={15} /> {user.dayStreak}일 연속
                  </span>
                )}
                <Coins n={user.coins} />
              </div>
            )}
          </div>
          <button className="icon-btn" aria-label="설정" onClick={() => openOverlay('settings')}>
            <IconGear size={22} />
          </button>
        </header>
      )}

      <div className="home-grid">
        <div className="home-main">
          <header className="brand">
            <div className="logo">
              <Logo size={72} />
            </div>
            <h1>두뇌 배틀</h1>
            {wide && <p className="sub">같은 문제, 20초, 누가 더 빠르고 정확할까?</p>}
          </header>

          {challenge && (
            <section className="card invite">
              <p>
                <b>{challenge.from.nickname}</b>님의 도전장
                <br />
                <span className="muted-inline">
                  {challenge.games.map((g) => GAMES[g].name).join(' · ')} — <b>{challenge.score}점</b>을 넘어보세요
                </span>
              </p>
              {challenge.from.id === user?.id ? (
                <p className="muted">내가 보낸 도전장이에요</p>
              ) : challenge.myAttempt ? (
                <p className="muted">
                  이미 도전했어요: {challenge.myAttempt.score}점 ({challenge.myAttempt.won ? '승리' : '패배'})
                </p>
              ) : (
                <button className="btn primary" disabled={disabled} onClick={acceptChallenge}>
                  도전하기
                </button>
              )}
            </section>
          )}

          {roomInvite && (
            <section className="card invite">
              <p>
                친구가 <b>{roomInvite}</b> 방으로 초대했어요
              </p>
              <button className="btn primary" disabled={disabled} onClick={() => join(roomInvite)}>
                초대 수락하고 시작
              </button>
            </section>
          )}

          <div className="actions">
            <button className="btn primary big" disabled={disabled} onClick={() => run(game.quickMatch)}>
              빠른 대전 <small className="btn-sub">랭크</small>
            </button>
            <div className="row2-btn">
              <button className="btn" disabled={disabled} onClick={() => run(game.createRoom)}>
                친구와 대전
              </button>
              <button className="btn" disabled={disabled} onClick={() => run(() => game.createChallenge())}>
                도전장 만들기
              </button>
            </div>
            <form
              className="join"
              onSubmit={(e) => {
                e.preventDefault();
                void join(code);
              }}
            >
              <input
                value={code}
                placeholder="방 코드"
                maxLength={4}
                autoCapitalize="characters"
                aria-label="방 코드"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
              <button className="btn" disabled={disabled || code.length !== 4}>
                참가
              </button>
            </form>
          </div>

          {!wide && missionCard}

          <button className="btn ghost" onClick={() => openOverlay('rules')}>
            <IconBook size={18} /> 게임 설명 보기
          </button>
        </div>

        {wide && (
          <aside className="home-side">
            {user && (
              <section className="card me-card">
                <div className="me-top">
                  <div>
                    <PlayerName nickname={user.nickname} title={user.title} look={user.look} avatarSize={34} />
                    <div className="head-meta">
                      <TierBadge tier={user.tier} rating={user.rating} />
                      {user.dayStreak > 0 && (
                        <span className="streak">
                          <IconFlame size={15} /> {user.dayStreak}일 연속
                        </span>
                      )}
                      <Coins n={user.coins} />
                    </div>
                  </div>
                  <button className="icon-btn" aria-label="설정" onClick={() => openOverlay('settings')}>
                    <IconGear size={22} />
                  </button>
                </div>
                <LevelBar xp={user.xp} />
              </section>
            )}

            {missionCard}

            <section className="card side-list">
              <h3 className="with-icon">
                <IconTrophy size={18} /> 이번 시즌 TOP 5
              </h3>
              {top === null ? (
                <p className="muted small-text">불러오는 중…</p>
              ) : top.length === 0 ? (
                <p className="muted small-text">아직 기록이 없어요. 빠른 대전으로 1등을 차지해 보세요!</p>
              ) : (
                <ol>
                  {top.map((e) => (
                    <li key={e.id} className={e.id === user?.id ? 'me' : ''}>
                      <RankBadge rank={e.rank} />
                      <PlayerName nickname={e.nickname} title={e.title} look={e.look} />
                      <TierBadge tier={e.tier} rating={e.rating} />
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="card side-list">
              <h3 className="with-icon">
                <IconUsers size={18} /> 접속 중인 친구
              </h3>
              {onlineFriends === null ? (
                <p className="muted small-text">불러오는 중…</p>
              ) : onlineFriends.length === 0 ? (
                <p className="muted small-text">지금 접속한 친구가 없어요</p>
              ) : (
                <ul>
                  {onlineFriends.map((f) => (
                    <li key={f.id}>
                      <span className="online-dot on" aria-hidden />
                      <PlayerName nickname={f.nickname} title={f.title} look={f.look} />
                      <button
                        className="btn small primary"
                        disabled={disabled}
                        onClick={() => run(() => game.inviteFriend(f.id))}
                      >
                        대전
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        )}
      </div>

      <p className={`status ${game.connected ? 'on' : 'off'}`}>
        {game.connected ? '● 서버 연결됨' : '○ 서버 연결 중…'}
      </p>
    </main>
  );
}
