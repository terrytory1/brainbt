import { useEffect, useState } from 'react';
import { CATEGORIES, GAMES, type BotSkill, type GameId } from '@brain/shared';
import type { Overlay } from '../App';
import { request } from '../socket';
import { load, save } from '../storage';
import type { Game } from '../useGame';

type Opponent = 'solo' | BotSkill;

const OPPONENTS: { id: Opponent; label: string }[] = [
  { id: 'solo', label: '혼자' },
  { id: 'easy', label: '봇 쉬움' },
  { id: 'normal', label: '봇 보통' },
  { id: 'hard', label: '봇 어려움' },
];

export function Practice({ game, openOverlay }: { game: Game; openOverlay: (o: Overlay) => void }) {
  const [opponent, setOpponent] = useState<Opponent>(() => {
    const saved = load('practiceOpponent');
    return OPPONENTS.some((o) => o.id === saved) ? (saved as Opponent) : 'solo';
  });
  const [abilities, setAbilities] = useState<Partial<Record<GameId, number>>>({});
  const [busy, setBusy] = useState(false);
  const disabled = !game.connected || !game.user || busy;

  useEffect(() => {
    if (!game.user) return;
    void request('profile:get').then((r) => r.ok && setAbilities(r.profile.abilities));
  }, [game.user]);

  const pick = (o: Opponent) => {
    setOpponent(o);
    save('practiceOpponent', o);
  };

  const start = async (g?: GameId) => {
    setBusy(true);
    try {
      await game.startPractice(g, opponent === 'solo' ? undefined : opponent);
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
      <p className="muted small-text left">랭크·미션·전적에는 들어가지 않아요. 능력치와 경험치(+10)는 쌓여요.</p>

      <div className="practice-top">
        <div className="segmented" role="radiogroup" aria-label="연습 상대">
          {OPPONENTS.map((o) => (
            <button
              key={o.id}
              role="radio"
              aria-checked={opponent === o.id}
              className={opponent === o.id ? 'on' : ''}
              onClick={() => pick(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>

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
                        능력치 <b>{abilities[g]}</b>
                      </>
                    ) : (
                      '아직 안 해봤어요'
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
