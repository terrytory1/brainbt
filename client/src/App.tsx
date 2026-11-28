import { useEffect } from 'react';
import { startBgm, stopBgm, unlockAudio } from './audio';
import { useAppHistory, type Tab } from './history';
import { IconBolt, IconTarget, IconTrophy, IconUser, IconUsers, Logo } from './icons';
import { useGame } from './useGame';
import { Home } from './screens/Home';
import { Waiting } from './screens/Waiting';
import { MatchScreen } from './screens/MatchScreen';
import { UpdateRequired } from './screens/UpdateRequired';
import { Ranking } from './screens/Ranking';
import { Friends } from './screens/Friends';
import { ProfileScreen } from './screens/Profile';
import { SettingsScreen } from './screens/Settings';
import { Rules } from './screens/Rules';
import { Practice } from './screens/Practice';
import { Shop } from './screens/Shop';
import { Legal } from './screens/Legal';
import { AdSlot } from './ads';

export type { Overlay, Tab } from './history';

const TABS: { id: Tab; Icon: typeof IconBolt; label: string }[] = [
  { id: 'home', Icon: IconBolt, label: '대전' },
  { id: 'practice', Icon: IconTarget, label: '연습' },
  { id: 'rank', Icon: IconTrophy, label: '랭킹' },
  { id: 'friends', Icon: IconUsers, label: '친구' },
  { id: 'profile', Icon: IconUser, label: '내 정보' },
];

export function App() {
  const game = useGame();
  const nav = useAppHistory(game);
  const { notice, clearNotice, view } = game;
  const { tab, overlay } = nav;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 2800);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  // 브라우저는 첫 터치 이후에만 소리를 낼 수 있다
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // 배경음은 게임 중에만
  useEffect(() => {
    if (view.name === 'match') startBgm();
    else stopBgm(false);
  }, [view.name]);

  if (game.updateRequired) return <UpdateRequired />;

  // 계정 정보를 받기 전에는 광고를 띄우지 않는다 (광고 제거 구매자에게 잠깐 보였다 사라지는 것 방지)
  const showAds = !!game.user && !game.user.noAds;

  let screen;
  if (view.name === 'match' && game.match)
    screen = <MatchScreen game={game} match={game.match} onLeave={nav.requestLeave} />;
  else if (view.name === 'queue')
    screen = (
      <Waiting title="상대를 찾는 중…" hint="잠시 기다려도 상대가 없으면 봇과 대전해요" onCancel={game.cancelWaiting} />
    );
  else if (view.name === 'room')
    screen = <Waiting title="친구를 기다리는 중…" code={view.code} onCancel={game.cancelWaiting} />;
  else if (overlay === 'rules') screen = <Rules onClose={nav.closeOverlay} />;
  else if (overlay === 'settings')
    screen = <SettingsScreen game={game} onClose={nav.closeOverlay} openOverlay={nav.openOverlay} />;
  else if (overlay === 'shop') screen = <Shop game={game} onClose={nav.closeOverlay} />;
  else if (overlay === 'privacy' || overlay === 'terms') screen = <Legal doc={overlay} onClose={nav.closeOverlay} />;
  else {
    // 메뉴는 DOM 상 맨 위. 폰/태블릿(터치)에서는 CSS로 화면 아래에 고정, PC(마우스)에서는 위에 둔다
    screen = (
      <>
        <nav className="tabs" aria-label="메뉴">
          <span className="nav-brand" aria-hidden>
            <Logo size={24} /> 두뇌 배틀
          </span>
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'on' : ''}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => nav.goTab(t.id)}
            >
              <t.Icon size={22} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="tab-body">
          {/* 광고: 위·아래 배너, 넓은 화면은 양옆 세로 광고 (광고 제거 구매 시 없음, 게임 화면에는 없음) */}
          {showAds && <AdSlot kind="banner" className="ad-top" />}
          {tab === 'home' && <Home game={game} openOverlay={nav.openOverlay} />}
          {tab === 'practice' && <Practice game={game} openOverlay={nav.openOverlay} />}
          {tab === 'rank' && <Ranking game={game} />}
          {tab === 'friends' && <Friends game={game} />}
          {tab === 'profile' && <ProfileScreen game={game} openOverlay={nav.openOverlay} />}
          {showAds && <AdSlot kind="banner" className="ad-bottom" />}
        </div>
        {showAds && (
          <>
            <AdSlot kind="rail" className="ad-rail-left" />
            <AdSlot kind="rail" className="ad-rail-right" />
          </>
        )}
      </>
    );
  }

  return (
    <div className="app">
      {screen}
      {nav.confirmLeave && (
        <div className="overlay" role="alertdialog" aria-labelledby="leave-title">
          <div className="dialog card">
            <h3 id="leave-title">게임에서 나갈까요?</h3>
            <p className="muted">지금 나가면 기권패로 처리돼요.</p>
            <div className="row2-btn">
              <button className="btn" onClick={nav.cancelLeave} autoFocus>
                계속하기
              </button>
              <button className="btn danger" onClick={nav.acceptLeave}>
                나가기
              </button>
            </div>
          </div>
        </div>
      )}
      {game.invite && view.name !== 'match' && (
        <div className="invite-pop" role="dialog" aria-label="대전 초대">
          <p>
            <b>{game.invite.from.nickname}</b>님이 대전에 초대했어요
          </p>
          <div className="row">
            <button className="btn ghost small" onClick={game.dismissInvite}>
              나중에
            </button>
            <button className="btn primary small" onClick={game.acceptInvite}>
              수락
            </button>
          </div>
        </div>
      )}
      {notice && (
        <div className="toast" role="status" onClick={clearNotice}>
          {notice}
        </div>
      )}
    </div>
  );
}
