import { useEffect, useState } from 'react';
import { GAMES, type ChallengeInfo, type FriendInfo, type SocialState } from '@brain/shared';
import { challengeLink } from '../config';
import { shareLink } from '../shareCard';
import { request } from '../socket';
import { IconMore } from '../icons';
import { ReportDialog } from './ReportDialog';
import type { Game } from '../useGame';
import { PlayerName, TierBadge, timeAgo } from '../ui';

export function Friends({ game }: { game: Game }) {
  const [social, setSocial] = useState<SocialState | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const { setNotice, socialVersion, user } = game;

  const reload = () => request('social:get').then((r) => (r.ok ? setSocial(r.social) : setNotice(r.error)));

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socialVersion, user?.id]);

  const add = async () => {
    if (code.length < 6) return;
    setBusy(true);
    const r = await request('friend:add', code);
    setBusy(false);
    if (!r.ok) return setNotice(r.error);
    setNotice(`${r.friend.nickname}님과 친구가 됐어요`);
    setCode('');
    void reload();
  };

  const [menuFor, setMenuFor] = useState<FriendInfo | null>(null);
  const [reportFor, setReportFor] = useState<FriendInfo | null>(null);

  const unblock = async (b: { id: string; nickname: string }) => {
    await request('unblock', b.id);
    setNotice(`${b.nickname}님 차단을 풀었어요`);
    void reload();
  };

  const remove = async (f: FriendInfo) => {
    if (!confirm(`${f.nickname}님을 친구에서 삭제할까요?`)) return;
    await request('friend:remove', f.id);
    void reload();
  };

  const copyCode = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.friendCode);
      setNotice('친구 코드를 복사했어요');
    } catch {
      setNotice(`내 친구 코드: ${user.friendCode}`);
    }
  };

  const shareChallenge = async (c: ChallengeInfo) => {
    const r = await shareLink(challengeLink(c.id), `내 기록 ${c.score}점, 넘을 수 있어?`);
    if (r === 'copied') setNotice('도전장 링크를 복사했어요');
  };

  return (
    <main className="screen">
      <h2 className="screen-title">친구</h2>

      <div className="split friends-split">
        <div className="split-main">
          <section className="card">
            <div className="friend-code">
              <span className="muted-inline">내 친구 코드</span>
              <b className="code">{user?.friendCode ?? '······'}</b>
              <button className="btn small" onClick={copyCode}>
                복사
              </button>
            </div>
            <form
              className="join"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <input
                value={code}
                placeholder="친구 코드 6자리"
                maxLength={6}
                autoCapitalize="characters"
                aria-label="친구 코드"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
              <button className="btn" disabled={busy || code.length < 6}>
                추가
              </button>
            </form>
          </section>

          {!social && <div className="spinner" aria-label="불러오는 중" />}

          {social && (
            <>
              <h3 className="section-title">친구 {social.friends.length}명</h3>
              {social.friends.length === 0 && <p className="muted">친구 코드를 주고받아 친구를 추가해 보세요</p>}
              <ul className="friend-list">
                {social.friends.map((f) => (
                  <li key={f.id} className="friend">
                    <div className="friend-info">
                      <span
                        className={`online-dot ${f.online ? 'on' : ''}`}
                        aria-label={f.online ? '접속 중' : '오프라인'}
                      />
                      <div>
                        <PlayerName nickname={f.nickname} title={f.title} look={f.look} />
                        <div className="muted-inline small-text">
                          <TierBadge tier={f.tier} /> · 나와 {f.wins}승 {f.losses}패{f.draws ? ` ${f.draws}무` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="friend-actions">
                      <button
                        className="btn small primary"
                        disabled={!f.online}
                        onClick={() => game.inviteFriend(f.id)}
                      >
                        {f.online ? '대전' : '오프라인'}
                      </button>
                      <button className="btn small" onClick={() => game.createChallenge(f.id)}>
                        도전장
                      </button>
                      <button
                        className="icon-btn small"
                        aria-label={`${f.nickname} 더 보기`}
                        onClick={() => setMenuFor(f)}
                      >
                        <IconMore size={18} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <aside className="split-side">
          {social && (
            <>
              <h3 className="section-title">받은 도전장</h3>
              {social.received.length === 0 && <p className="muted">아직 없어요</p>}
              <ul className="challenge-list">
                {social.received.map((c) => (
                  <li key={c.id} className="challenge">
                    <div>
                      <b>{c.from.nickname}</b> · {c.score}점
                      <div className="muted-inline small-text">
                        {c.games.map((g) => GAMES[g].name).join(' · ')} · {timeAgo(c.createdAt)}
                      </div>
                    </div>
                    {c.myAttempt ? (
                      <span className={`result-chip ${c.myAttempt.won ? 'win' : 'lose'}`}>
                        {c.myAttempt.score}점 {c.myAttempt.won ? '승' : '패'}
                      </span>
                    ) : (
                      <button className="btn small primary" onClick={() => game.acceptChallenge(c.id)}>
                        도전
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              <h3 className="section-title">보낸 도전장</h3>
              {social.sent.length === 0 && <p className="muted">대전 탭이나 친구 옆 [도전장]으로 만들 수 있어요</p>}
              <ul className="challenge-list">
                {social.sent.map((c) => (
                  <li key={c.id} className="challenge">
                    <div>
                      {c.to ? (
                        <>
                          <b>{c.to.nickname}</b>에게
                        </>
                      ) : (
                        '공개 도전장'
                      )}{' '}
                      · 내 기록 {c.score}점
                      <div className="muted-inline small-text">
                        {c.attempts.length === 0
                          ? `아직 도전한 사람이 없어요 · ${timeAgo(c.createdAt)}`
                          : c.attempts.map((a) => `${a.nickname} ${a.score}${a.won ? '(승)' : '(패)'}`).join(', ')}
                      </div>
                    </div>
                    <button className="btn small" onClick={() => shareChallenge(c)}>
                      공유
                    </button>
                  </li>
                ))}
              </ul>

              {social.blocked.length > 0 && (
                <>
                  <h3 className="section-title">차단한 사람</h3>
                  <ul className="challenge-list">
                    {social.blocked.map((b) => (
                      <li key={b.id} className="challenge">
                        <span>{b.nickname}</span>
                        <button className="btn small" onClick={() => unblock(b)}>
                          차단 풀기
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </aside>
      </div>

      {menuFor && (
        <div className="overlay" role="dialog" aria-label={`${menuFor.nickname} 메뉴`} onClick={() => setMenuFor(null)}>
          <div className="dialog card" onClick={(e) => e.stopPropagation()}>
            <h3>{menuFor.nickname}</h3>
            <button
              className="btn"
              onClick={() => {
                const f = menuFor;
                setMenuFor(null);
                void remove(f);
              }}
            >
              친구 삭제
            </button>
            <button
              className="btn danger"
              onClick={() => {
                setReportFor(menuFor);
                setMenuFor(null);
              }}
            >
              신고 · 차단
            </button>
            <button className="btn ghost" onClick={() => setMenuFor(null)}>
              닫기
            </button>
          </div>
        </div>
      )}
      {reportFor && (
        <ReportDialog
          target={reportFor}
          onClose={() => setReportFor(null)}
          onNotice={setNotice}
          onBlocked={() => void reload()}
        />
      )}
    </main>
  );
}
