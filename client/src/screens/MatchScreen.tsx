import { useEffect, useMemo, useRef, useState } from 'react';
import { EMOTES, GAMES, generateQuestion } from '@brain/shared';
import { sfx } from '../audio';
import { GameArt, IconBot, IconGhost, IconTarget } from '../icons';
import { Avatar } from '../look';
import type { Game, MatchState } from '../useGame';
import { PlayerName } from '../ui';
import { GameView } from './GameView';
import { Result } from './Result';

/** 매 프레임 갱신되는 현재 시각 (타이머 표시용) */
function useNow(): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    let id = 0;
    const loop = () => {
      setNow(performance.now());
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  return now;
}

export function MatchScreen({ game, match, onLeave }: { game: Game; match: MatchState; onLeave: () => void }) {
  const now = useNow();
  const [flash, setFlash] = useState<{ n: number; ok: boolean } | null>(null);
  const lastCount = useRef<number | null>(null);

  const { round, info } = match;
  const me = info.players.find((p) => p.id === info.you)!;
  const opp = info.players.find((p) => p.id === match.opponentId);
  const solo = !opp;

  const countdown = match.phase === 'round' && now < match.localStart;
  const playing = match.phase === 'round' && now >= match.localStart && now < match.localEnd;
  const timeUp = match.phase === 'round' && now >= match.localEnd;
  const remaining = round ? Math.max(0, match.localEnd - Math.max(now, match.localStart)) : 0;
  const count = countdown ? Math.ceil((match.localStart - now) / 1000) : 0;

  const question = useMemo(() => (round ? generateQuestion(round.game, round.seed, match.q) : null), [round, match.q]);

  // 카운트다운 효과음: 3, 2, 1 → 시작
  useEffect(() => {
    if (countdown && count !== lastCount.current) sfx('tick');
    if (!countdown && lastCount.current && playing) sfx('go');
    lastCount.current = countdown ? count : null;
  }, [countdown, count, playing]);

  const choose = (i: number) => {
    const ok = game.answer(i);
    if (ok === null) return;
    setFlash((f) => ({ n: (f?.n ?? 0) + 1, ok }));
  };

  // 데스크톱: 숫자키 1~4로 답하기 (방향 판단은 방향키도 가능)
  useEffect(() => {
    if (!playing || !question) return;
    const onKey = (e: KeyboardEvent) => {
      if (question.kind === 'flanker' && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const dir = e.key.slice(5).toLowerCase() as (typeof question.choices)[number];
        const i = question.choices.indexOf(dir);
        if (i >= 0) choose(i);
        return;
      }
      const i = Number(e.key) - 1;
      if (i >= 0 && i < question.choices.length) choose(i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (match.phase === 'matchEnd') return <Result game={game} match={match} />;

  const lastRound = match.history[match.history.length - 1];
  const roundNo = (round?.round ?? Math.max(0, match.history.length - 1)) + 1;
  const canEmote = !!opp && !opp.isGhost && !match.opponentLeft;
  const emotesOf = (id: string) => match.emotes.filter((e) => e.from === id);

  return (
    <main className="screen match">
      <header className="hud">
        <div className="player me">
          <span className="name">
            <PlayerName nickname={me.nickname} title={me.title} look={me.look} avatarSize={22} />
          </span>
          <span className="score">{match.myScore}</span>
          <div className="emote-float left" aria-live="polite">
            {emotesOf(me.id).map((e) => (
              <span key={e.key}>{EMOTES[e.emote]}</span>
            ))}
          </div>
        </div>
        <div className="round-label">
          {roundNo}/{info.totalRounds}
          {round && <small>{GAMES[round.game].name}</small>}
        </div>
        {solo ? (
          <div className="player opp solo">
            {info.mode === 'challenge-record' ? (
              <>
                <span className="name">도전장 기록 중</span>
                <span className="muted-inline small-text">이 점수가 도전장이 돼요</span>
              </>
            ) : (
              <>
                <span className="name with-icon">
                  <IconTarget size={16} /> 혼자 연습
                </span>
                {match.combo >= 2 && <span className="muted-inline small-text">콤보 {match.combo}</span>}
              </>
            )}
          </div>
        ) : (
          <div className="player opp">
            <span className="name opp-name">
              {opp.isBot && <IconBot size={16} />}
              {opp.isGhost && <IconGhost size={16} />}
              {opp.look && !opp.isBot ? <Avatar look={opp.look} size={22} /> : null}
              <span className="nick">{opp.nickname}</span>
            </span>
            <span className="score">{match.oppScore}</span>
            {!match.opponentConnected && <span className="conn-lost">연결 끊김…</span>}
            <div className="emote-float right" aria-live="polite">
              {emotesOf(opp.id).map((e) => (
                <span key={e.key}>{EMOTES[e.emote]}</span>
              ))}
            </div>
          </div>
        )}
      </header>

      <div className="timer">
        <div
          className={`bar ${remaining < 5000 ? 'low' : ''}`}
          style={{ width: `${round ? (remaining / round.durationMs) * 100 : 100}%` }}
        />
      </div>

      <section className="stage">
        {match.opponentLeft && match.phase !== 'roundEnd' && <p className="muted">상대가 나갔어요</p>}

        {match.phase === 'waiting' && <p className="muted">곧 시작해요…</p>}

        {countdown && round && (
          <div className="intro">
            <GameArt game={round.game} size={84} />
            <h2>{GAMES[round.game].name}</h2>
            <p>{GAMES[round.game].instruction}</p>
            <ul className="intro-rules">
              {GAMES[round.game].rules.slice(0, 2).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="count">{count}</div>
          </div>
        )}

        {playing && question && (
          <>
            {match.combo >= 2 && <div className="combo">{match.combo} COMBO</div>}
            <GameView key={match.q} question={question} onChoice={choose} />
          </>
        )}

        {timeUp && (
          <div className="intro">
            <h2>시간 종료!</h2>
          </div>
        )}

        {match.phase === 'roundEnd' && lastRound && (
          <div className="intro">
            <h2>{GAMES[lastRound.game].name} 결과</h2>
            <div className="round-result">
              <div>
                <b>{lastRound.roundScores[me.id]}</b>
                <small>
                  {lastRound.correct[me.id]}/{lastRound.answered[me.id]} 정답
                </small>
              </div>
              {opp && (
                <>
                  <span className="vs">vs</span>
                  <div>
                    <b>{lastRound.roundScores[opp.id]}</b>
                    <small>
                      {lastRound.correct[opp.id]}/{lastRound.answered[opp.id]} 정답
                    </small>
                  </div>
                </>
              )}
            </div>
            <p className="muted">
              누적 {lastRound.totals[me.id]}
              {opp && ` : ${lastRound.totals[opp.id]}`}
            </p>
          </div>
        )}

        {flash && <div key={flash.n} className={`flash ${flash.ok ? 'ok' : 'bad'}`} aria-hidden />}
      </section>

      {canEmote && (
        <div className="emote-bar" aria-label="이모티콘">
          {EMOTES.map((e, i) => (
            <button key={e} onClick={() => game.emote(i)} aria-label={`이모티콘 ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}

      <button className="btn ghost small leave" onClick={onLeave}>
        나가기
      </button>

      {game.reconnecting && (
        <div className="overlay" role="alert">
          <div className="spinner" aria-hidden />
          <p>연결이 끊겼어요. 다시 연결하는 중…</p>
          <p className="muted small-text">잠시 안에 돌아오면 이어서 할 수 있어요</p>
        </div>
      )}
    </main>
  );
}
