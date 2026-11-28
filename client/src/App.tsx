import { useEffect, useState } from 'react';
import { startBgm, stopBgm, unlockAudio } from './audio';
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

export type Tab = 'home' | 'practice' | 'rank' | 'friends' | 'profile';
export type Overlay = 'rules' | 'settings' | null;

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'home', icon: '⚡', label: '대전' },
  { id: 'practice', icon: '🎯', label: '연습' },
  { id: 'rank', icon: '🏆', label: '랭킹' },
  { id: 'friends', icon: '👥', label: '친구' },
  { id: 'profile', icon: '🧠', label: '내 정보' },
];

export function App() {
  const game = useGame();
  const { notice, clearNotice, view } = game;
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay>(null);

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

  // 게임이 끝나 홈으로 오면 대전 탭부터
  useEffect(() => {
    if (view.name === 'home') setOverlay(null);
  }, [view.name]);

  if (game.updateRequired) return <UpdateRequired />;

  let screen;
  if (view.name === 'match' && game.match) screen = <MatchScreen game={game} match={game.match} />;
  else if (view.name === 'queue')
    screen = (
      <Waiting title="상대를 찾는 중…" hint="잠시 기다려도 상대가 없으면 봇과 대전해요" onCancel={game.cancelWaiting} />
    );
  else if (view.name === 'room')
    screen = <Waiting title="친구를 기다리는 중…" code={view.code} onCancel={game.cancelWaiting} />;
  else if (overlay === 'rules') screen = <Rules onClose={() => setOverlay(null)} />;
  else if (overlay === 'settings') screen = <SettingsScreen onClose={() => setOverlay(null)} />;
  else {
    // 메뉴는 DOM 상 맨 위. 폰/태블릿(터치)에서는 CSS로 화면 아래에 고정, PC(마우스)에서는 위에 둔다
    screen = (
      <>
        <nav className="tabs" aria-label="메뉴">
          <span className="nav-brand" aria-hidden>
            ⚡ 두뇌 배틀
          </span>
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'on' : ''}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
            >
              <span aria-hidden>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="tab-body">
          {tab === 'home' && <Home game={game} openOverlay={setOverlay} />}
          {tab === 'practice' && <Practice game={game} openOverlay={setOverlay} />}
          {tab === 'rank' && <Ranking game={game} />}
          {tab === 'friends' && <Friends game={game} />}
          {tab === 'profile' && <ProfileScreen game={game} openOverlay={setOverlay} />}
        </div>
      </>
    );
  }

  return (
    <div className="app">
      {screen}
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
