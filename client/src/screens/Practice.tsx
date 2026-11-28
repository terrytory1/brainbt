import { useEffect, useState } from 'react';
import { CATEGORIES, GAMES, type GameId } from '@brain/shared';
import type { Overlay } from '../App';
import { request } from '../socket';
import type { Game } from '../useGame';

export function Practice({ game, openOverlay }: { game: Game; openOverlay: (o: Overlay) => void }) {
  const [abilities, setAbilities] = useState<Partial<Record<GameId, number>>>({});
  const [busy, setBusy] = useState(false);
  const disabled = !game.connected || !game.user || busy;

  // 카드에 보여주는 능력치는 실제 대전 기록 (연습은 반영되지 않는다)
  useEffect(() => {
    if (!game.user) return;
    void request('profile:get').then((r) => r.ok && setAbilities(r.profile.abilities));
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
        <button className="link-btn" onClick={() => openOverlay('rules')}>
          📖 게임 설명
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

      <div className="practice-cats">
        {Object.values(CATEGORIES).map((cat) => (
          <section key={cat.name} className="practice-group">
            <h3 className="section-title">{cat.name}</h3>
            <div className="practice-games">
              {cat.games.map((g) => (
                <button key={g} className="practice-game" disabled={disabled} onClick={() => start(g)}>
                  <b>{GAMES[g].name}</b>
                  <small>{GAMES[g].instruction}</small>
                  <span className="ability">
                    {abilities[g] !== undefined ? (
                      <>
                        대전 능력치 <b>{abilities[g]}</b>
                      </>
                    ) : (
                      '대전 기록 없음'
                    )}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
