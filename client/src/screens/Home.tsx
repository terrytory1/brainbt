import { useState } from 'react';
import { NICKNAME_MAX } from '@brain/shared';
import type { Game } from '../useGame';
import { load, save } from '../storage';

function inviteCodeFromUrl(): string {
  return new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0, 4) ?? '';
}

export function Home({ game }: { game: Game }) {
  const [nickname, setNickname] = useState(() => load('nickname') ?? '');
  const [invite, setInvite] = useState(inviteCodeFromUrl);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const nick = () => {
    const n = nickname.trim();
    save('nickname', n);
    return n;
  };

  const join = async (c: string) => {
    if (c.length !== 4 || busy) return;
    setBusy(true);
    const ok = await game.joinRoom(c, nick());
    setBusy(false);
    if (ok || invite) {
      history.replaceState(null, '', location.pathname);
      setInvite('');
    }
  };

  const disabled = !game.connected || busy;

  return (
    <main className="screen home">
      <header className="brand">
        <div className="logo">⚡</div>
        <h1>두뇌 배틀</h1>
        <p className="sub">1:1 실시간 두뇌 대결</p>
      </header>

      <label className="field">
        <span>닉네임</span>
        <input
          value={nickname}
          maxLength={NICKNAME_MAX}
          placeholder="플레이어"
          onChange={(e) => setNickname(e.target.value)}
        />
      </label>

      {invite && (
        <section className="card invite">
          <p>
            친구가 <b>{invite}</b> 방으로 초대했어요
          </p>
          <button className="btn primary" disabled={disabled} onClick={() => join(invite)}>
            초대 수락하고 시작
          </button>
        </section>
      )}

      <div className="actions">
        <button className="btn primary big" disabled={disabled} onClick={() => game.quickMatch(nick())}>
          빠른 대전
        </button>
        <button className="btn" disabled={disabled} onClick={() => game.createRoom(nick())}>
          친구와 대전 (방 만들기)
        </button>
        <div className="practice">
          <span>연습 (봇)</span>
          {(
            [
              ['easy', '쉬움'],
              ['normal', '보통'],
              ['hard', '어려움'],
            ] as const
          ).map(([skill, label]) => (
            <button key={skill} className="btn small" disabled={disabled} onClick={() => game.startBot(nick(), skill)}>
              {label}
            </button>
          ))}
        </div>
        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault();
            join(code);
          }}
        >
          <input
            value={code}
            placeholder="방 코드"
            maxLength={4}
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
          <button className="btn" disabled={disabled || code.length !== 4}>
            참가
          </button>
        </form>
      </div>

      <p className={`status ${game.connected ? 'on' : 'off'}`}>
        {game.connected ? '● 서버 연결됨' : '○ 서버 연결 중…'}
      </p>
    </main>
  );
}
