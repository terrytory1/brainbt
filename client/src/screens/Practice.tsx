import { useEffect, useState } from 'react';
import { CATEGORIES, GAMES, type GameId, type Profile } from '@brain/shared';
import type { Overlay } from '../App';
import { GameArt, IconBook } from '../icons';
import { request } from '../socket';
import type { Game } from '../useGame';

type Records = Profile['gameRecords'];

function RecordLine({ r }: { r: Records[GameId] }) {
  if (!r || r.wins + r.losses + r.draws === 0) return <span className="record none">대전 기록 없음</span>;
  return (
    <span className="record">
      대전 <b className="w">{r.wins}승</b> <b className="l">{r.losses}패</b>
      {r.draws > 0 && <> {r.draws}무</>}
    </span>
  );
}

export function Practice({ game, openOverlay }: { game: Game; openOverlay: (o: Overlay) => void }) {
  const [records, setRecords] = useState<Records>({});
  const [busy, setBusy] = useState(false);
  const disabled = !game.connected || !game.user || busy;

  // 카드의 승패는 실제 대전에서 그 게임 라운드를 이겼는지 (연습은 반영되지 않는다)
  useEffect(() => {
    if (!game.user) return;
    void request('profile:get').then((r) => r.ok && setRecords(r.profile.gameRecords ?? {}));
  }, [game.user]);

  const start = async (g?: GameId) => {
    setBusy(true);
    try {
      await game.startPractice(g);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="screen practice-screen">
      <div className="screen-head">
        <h2 className="screen-title">연습</h2>
        <button className="link-btn with-icon" onClick={() => openOverlay('rules')}>
          <IconBook size={16} /> 게임 설명
        </button>
      </div>

      <div className="practice-top">
        <p className="muted small-text left">
          혼자 연습하는 공간이에요. 점수는 어디에도 기록되지 않으니 부담 없이 해보세요.
        </p>
        <button className="btn primary big" disabled={disabled} onClick={() => start()}>
          랜덤 3라운드
        </button>
      </div>

      {Object.values(CATEGORIES).map((cat) => (
        <section key={cat.name} className="practice-row">
          <h3 className="section-title">{cat.name}</h3>
          <div className="practice-strip">
            {cat.games.map((g) => (
              <button key={g} className="practice-game" disabled={disabled} onClick={() => start(g)}>
                <GameArt game={g} size={52} />
                <b>{GAMES[g].name}</b>
                <small>{GAMES[g].instruction}</small>
                <RecordLine r={records[g]} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
