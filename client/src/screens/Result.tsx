import { GAMES } from '@brain/shared';
import type { Game, MatchState } from '../useGame';

export function Result({ game, match }: { game: Game; match: MatchState }) {
  const end = match.matchEnd!;
  const me = match.info.you;
  const opp = match.opponentId;
  const players = match.info.players;
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '상대';

  const outcome = end.winnerId === null ? 'draw' : end.winnerId === me ? 'win' : 'lose';
  const title = { win: '승리!', lose: '패배', draw: '무승부' }[outcome];

  const iRequested = match.rematch.includes(me);
  const oppRequested = match.rematch.includes(opp);

  return (
    <main className="screen result">
      <h1 className={`outcome ${outcome}`}>{title}</h1>
      {end.reason === 'forfeit' && <p className="muted">상대가 경기를 떠났어요</p>}

      <section className="card">
        <div className="totals">
          <div>
            <small>{name(me)}</small>
            <b>{end.totals[me] ?? 0}</b>
          </div>
          <span className="vs">:</span>
          <div>
            <small>{name(opp)}</small>
            <b>{end.totals[opp] ?? 0}</b>
          </div>
        </div>
        {match.history.length > 0 && (
          <table className="rounds">
            <tbody>
              {match.history.map((r) => (
                <tr key={r.round}>
                  <td>{GAMES[r.game].name}</td>
                  <td className={r.roundScores[me] >= r.roundScores[opp] ? 'hi' : ''}>{r.roundScores[me]}</td>
                  <td className={r.roundScores[opp] >= r.roundScores[me] ? 'hi' : ''}>{r.roundScores[opp]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="actions">
        {!match.opponentLeft && (
          <button className="btn primary big" disabled={iRequested} onClick={game.requestRematch}>
            {iRequested ? '상대 응답 기다리는 중…' : oppRequested ? '재대결 수락!' : '재대결'}
          </button>
        )}
        {oppRequested && !iRequested && <p className="muted">상대가 재대결을 원해요</p>}
        <button className="btn" onClick={game.leaveMatch}>
          홈으로
        </button>
      </div>
    </main>
  );
}
