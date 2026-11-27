import { useEffect } from 'react';
import { useGame } from './useGame';
import { Home } from './screens/Home';
import { Waiting } from './screens/Waiting';
import { MatchScreen } from './screens/MatchScreen';
import { UpdateRequired } from './screens/UpdateRequired';

export function App() {
  const game = useGame();
  const { notice, clearNotice } = game;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 2500);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  if (game.updateRequired) return <UpdateRequired />;

  let screen;
  switch (game.view.name) {
    case 'home':
      screen = <Home game={game} />;
      break;
    case 'queue':
      screen = (
        <Waiting
          title="상대를 찾는 중…"
          hint="잠시 기다려도 상대가 없으면 봇과 대전해요"
          onCancel={game.cancelWaiting}
        />
      );
      break;
    case 'room':
      screen = <Waiting title="친구를 기다리는 중…" code={game.view.code} onCancel={game.cancelWaiting} />;
      break;
    case 'match':
      screen = game.match ? <MatchScreen game={game} match={game.match} /> : <Home game={game} />;
      break;
  }

  return (
    <div className="app">
      {screen}
      {notice && (
        <div className="toast" role="status" onClick={clearNotice}>
          {notice}
        </div>
      )}
    </div>
  );
}
