import { useEffect, useState } from 'react';
import { TIERS, seasonName, tierFor, type Leaderboard, type LeaderboardEntry } from '@brain/shared';
import { request } from '../socket';
import type { Game } from '../useGame';
import { PlayerName, TierBadge } from '../ui';

function Row({ e, me }: { e: LeaderboardEntry; me: boolean }) {
  return (
    <li className={`rank-row ${me ? 'me' : ''}`}>
      <span className={`rank-no ${e.rank <= 3 ? 'top' : ''}`}>{e.rank <= 3 ? ['🥇', '🥈', '🥉'][e.rank - 1] : e.rank}</span>
      <PlayerName nickname={e.nickname} title={e.title} />
      <TierBadge tier={e.tier} rating={e.rating} />
    </li>
  );
}

export function Ranking({ game }: { game: Game }) {
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { user } = game;

  useEffect(() => {
    void request('leaderboard:get').then((r) => (r.ok ? setBoard(r.leaderboard) : setError(r.error)));
  }, [user]);

  const myTier = user ? tierFor(user.rating) : null;

  return (
    <main className="screen">
      <h2 className="screen-title">랭킹</h2>

      <div className="split">
        <aside className="split-side">
          {user && myTier && (
            <section className="card tier-card">
              <p className="muted small-text">{board ? seasonName(board.season) : '이번 시즌'}</p>
              <div className="tier-big" style={{ color: myTier.color }}>
                {myTier.name}
              </div>
              <div className="rating">{user.rating}</div>
              <p className="muted small-text">
                {board?.me ? `${board.me.rank}위` : '빠른 대전을 한 판 하면 순위가 나와요'}
              </p>
            </section>
          )}
          <section className="card tier-ladder">
            <h3>티어</h3>
            <ul>
              {[...TIERS].reverse().map((t) => (
                <li key={t.id} className={myTier?.id === t.id ? 'on' : ''}>
                  <TierBadge tier={t.id} />
                  <span className="muted-inline">{t.min > 0 ? `${t.min}+` : `~${TIERS[1].min - 1}`}</span>
                </li>
              ))}
            </ul>
            <p className="muted small-text">빠른 대전 결과로만 바뀌어요 · 매달 새 시즌</p>
          </section>
        </aside>

        <div className="split-main">
          {error && <p className="muted">{error}</p>}
          {!board && !error && <div className="spinner" aria-label="불러오는 중" />}

          {board && board.entries.length === 0 && (
            <section className="card">
              <p>아직 이번 시즌 기록이 없어요. 빠른 대전으로 첫 번째가 되어보세요!</p>
            </section>
          )}

          {board && board.entries.length > 0 && (
            <ol className="rank-list">
              {board.entries.map((e) => (
                <Row key={e.id} e={e} me={e.id === user?.id} />
              ))}
            </ol>
          )}

          {board?.me && !board.entries.some((e) => e.id === board.me!.id) && (
            <>
              <p className="muted">내 순위</p>
              <ol className="rank-list">
                <Row e={board.me} me />
              </ol>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
