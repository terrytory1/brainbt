import { useEffect, useState } from 'react';
import { GAMES, achievementById, missionById, playerLevel, tierFor } from '@brain/shared';
import { sfx } from '../audio';
import { challengeLink } from '../config';
import { renderShareCard, shareImage, shareLink } from '../shareCard';
import { IconCheck, IconGhost, IconMedal, IconShare } from '../icons';
import { WinEffect } from '../look';
import type { Game, MatchState } from '../useGame';
import { Coins } from '../ui';
import { ReportDialog } from './ReportDialog';

export function Result({ game, match }: { game: Game; match: MatchState }) {
  const end = match.matchEnd!;
  const r = match.rewards;
  const me = match.info.you;
  const opp = match.opponentId;
  const players = match.info.players;
  const oppInfo = players.find((p) => p.id === opp);
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '상대';
  const mode = match.info.mode;
  const solo = !oppInfo;
  const [sharing, setSharing] = useState(false);

  const outcome = solo ? 'record' : end.winnerId === null ? 'draw' : end.winnerId === me ? 'win' : 'lose';
  const soloPractice = solo && mode === 'practice';
  const [reporting, setReporting] = useState(false);
  /** 사람 상대만 신고·차단 (봇·녹화 기록 제외) */
  const canReport = !!oppInfo && !oppInfo.isBot && !oppInfo.isGhost;
  const title =
    mode === 'challenge'
      ? { win: '도전 성공!', lose: '도전 실패', draw: '무승부', record: '' }[outcome]
      : soloPractice
        ? '연습 완료'
        : {
            win: '승리!',
            lose: '패배',
            draw: '무승부',
            record: end.reason === 'complete' ? '기록 완료!' : '기록 취소',
          }[outcome];

  useEffect(() => {
    sfx(outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : outcome === 'draw' ? 'draw' : 'reward');
  }, [outcome]);

  useEffect(() => {
    if (r && (r.missionsCompleted.length || r.achievementsUnlocked.length)) sfx('reward');
  }, [r]);

  const iRequested = match.rematch.includes(me);
  const oppRequested = match.rematch.includes(opp);
  const canRematch = soloPractice || (!solo && mode !== 'challenge' && !match.opponentLeft);

  const share = async () => {
    setSharing(true);
    try {
      const rating = r?.ratingAfter ?? game.user?.rating ?? 1000;
      const tier = tierFor(rating);
      const blob = await renderShareCard({
        outcome,
        me: name(me),
        opponent: solo ? null : name(opp),
        myTotal: end.totals[me] ?? 0,
        oppTotal: solo ? null : (end.totals[opp] ?? 0),
        rounds: match.history.map((h) => ({
          game: h.game,
          mine: h.roundScores[me],
          theirs: solo ? null : h.roundScores[opp],
        })),
        tierName: tier.name,
        tierColor: tier.color,
        rating,
      });
      const how = await shareImage(blob, outcome === 'win' ? '두뇌 배틀에서 이겼어!' : '두뇌 배틀 한 판 어때?');
      if (how === 'downloaded') game.setNotice('결과 이미지를 저장했어요');
    } catch {
      game.setNotice('이미지를 만들지 못했어요');
    } finally {
      setSharing(false);
    }
  };

  const shareChallenge = async () => {
    if (!r?.challengeId) return;
    const res = await shareLink(challengeLink(r.challengeId), `내 기록 ${end.totals[me]}점, 넘을 수 있어?`);
    if (res === 'copied') game.setNotice('도전장 링크를 복사했어요');
  };

  const levelBefore = r ? playerLevel(r.xpBefore).level : 0;
  const levelAfter = r ? playerLevel(r.xpAfter).level : 0;
  const tierBefore = r ? tierFor(r.ratingBefore) : null;
  const tierAfter = r ? tierFor(r.ratingAfter) : null;
  const ratingDelta = r ? r.ratingAfter - r.ratingBefore : 0;

  return (
    <main className="screen result">
      <h1 className={`outcome ${outcome}`}>{title}</h1>
      {end.reason === 'forfeit' && !solo && (
        <p className="muted">{end.winnerId === me ? '상대가 경기를 떠났어요' : '경기를 떠나서 기권 처리됐어요'}</p>
      )}
      {oppInfo?.isGhost && (
        <p className="muted with-icon center">
          <IconGhost size={16} /> {oppInfo.nickname}님의 기록과 대결했어요
        </p>
      )}

      <div className="split result-split">
        <div className="split-main">
          <section className="card">
            <div className="totals">
              <div>
                <small>{name(me)}</small>
                <b>{end.totals[me] ?? 0}</b>
              </div>
              {!solo && (
                <>
                  <span className="vs">:</span>
                  <div>
                    <small>{name(opp)}</small>
                    <b>{end.totals[opp] ?? 0}</b>
                  </div>
                </>
              )}
            </div>
            {match.history.length > 0 && (
              <table className="rounds">
                <tbody>
                  {match.history.map((h) => (
                    <tr key={h.round}>
                      <td>{GAMES[h.game].name}</td>
                      <td className={solo || h.roundScores[me] >= h.roundScores[opp] ? 'hi' : ''}>
                        {h.roundScores[me]}
                      </td>
                      {!solo && (
                        <td className={h.roundScores[opp] >= h.roundScores[me] ? 'hi' : ''}>{h.roundScores[opp]}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <div className="split-side">
          {r && (
            <section className="card rewards">
              {ratingDelta !== 0 && (
                <p>
                  랭크 {r.ratingBefore} → <b>{r.ratingAfter}</b>{' '}
                  <span className={ratingDelta > 0 ? 'up' : 'down'}>
                    ({ratingDelta > 0 ? '+' : ''}
                    {ratingDelta})
                  </span>
                  {tierBefore && tierAfter && tierBefore.id !== tierAfter.id && (
                    <span className="tier-change">
                      {' '}
                      {tierBefore.name} → {tierAfter.name} {r.ratingAfter > r.ratingBefore ? '승급!' : '강등'}
                    </span>
                  )}
                </p>
              )}
              <p className="with-icon">
                +{r.xpAfter - r.xpBefore} XP
                {r.coinsAfter > r.coinsBefore && (
                  <>
                    {' · '}
                    <Coins n={r.coinsAfter - r.coinsBefore} /> 코인
                  </>
                )}
                {levelAfter > levelBefore && <b className="up"> · 레벨 업! Lv.{levelAfter}</b>}
              </p>
              {r.missionsCompleted.map((id) => (
                <p key={id} className="with-icon">
                  <IconCheck size={18} className="icon ok-icon" /> 미션 완료: {missionById(id)?.text}
                </p>
              ))}
              {r.achievementsUnlocked.map((id) => (
                <p key={id}>
                  <IconMedal size={18} className="icon medal-icon" /> 업적 달성: <b>{achievementById(id)?.name}</b>{' '}
                  <span className="muted-inline small-text">(내 정보에서 칭호로 달 수 있어요)</span>
                </p>
              ))}
            </section>
          )}

          {mode === 'challenge-record' && r?.challengeId && (
            <section className="card invite">
              <p>
                도전장을 만들었어요! 링크를 보내면 친구가 <b>똑같은 문제</b>로 이 기록에 도전해요.
              </p>
              <button className="btn primary" onClick={shareChallenge}>
                도전장 링크 보내기
              </button>
            </section>
          )}

          <div className="actions">
            {canRematch && (
              <button className="btn primary big" disabled={iRequested} onClick={game.requestRematch}>
                {soloPractice
                  ? '다시 하기'
                  : iRequested
                    ? '상대 응답 기다리는 중…'
                    : oppRequested
                      ? '재대결 수락!'
                      : '재대결'}
              </button>
            )}
            {oppRequested && !iRequested && <p className="muted">상대가 재대결을 원해요</p>}
            {!soloPractice && (solo ? end.reason === 'complete' : true) && (
              <button className="btn" disabled={sharing} onClick={share}>
                {sharing ? (
                  '이미지 만드는 중…'
                ) : (
                  <>
                    <IconShare size={18} /> 결과 공유하기
                  </>
                )}
              </button>
            )}
            <button className="btn ghost" onClick={game.leaveMatch}>
              홈으로
            </button>
            {canReport && (
              <button className="link-btn report-link" onClick={() => setReporting(true)}>
                {name(opp)}님 신고 · 차단
              </button>
            )}
          </div>
        </div>
      </div>
      {outcome === 'win' && game.user && <WinEffect effect={game.user.look.winEffect} />}
      {reporting && oppInfo && (
        <ReportDialog
          target={{ id: oppInfo.id, nickname: oppInfo.nickname }}
          onClose={() => setReporting(false)}
          onNotice={game.setNotice}
        />
      )}
    </main>
  );
}
