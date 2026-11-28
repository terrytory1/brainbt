import { useCallback } from 'react';
import type { Overlay } from '../history';
import { sfx } from '../audio';
import { APP_VERSION } from '../config';
import { GoogleSignInButton } from '../googleSignIn';
import { IconBack, IconCheck } from '../icons';
import { request, signOutDevice, switchAccount } from '../socket';
import { updateSettings, vibrate } from '../storage';
import type { Game } from '../useGame';
import { Toggle, useSettings } from '../ui';

export function SettingsScreen({
  game,
  onClose,
  openOverlay,
}: {
  game: Game;
  onClose: () => void;
  openOverlay: (o: Overlay) => void;
}) {
  const s = useSettings();
  const { user, setNotice } = game;

  const onGoogle = useCallback(
    async (idToken: string) => {
      const r = await request('auth:google', { idToken });
      if (!r.ok) return setNotice(r.error);
      if (r.status === 'linked') return setNotice('구글 계정을 연결했어요');
      if (r.status === 'already') return setNotice('이미 연결된 계정이에요');
      if (r.status === 'exists' && r.existing) {
        const yes = confirm(
          `이 구글 계정에는 이미 '${r.existing.nickname}' (랭크 ${r.existing.rating}) 기록이 있어요.\n` +
            '그 계정으로 바꿀까요? 지금 이 기기의 게스트 기록은 이어지지 않아요.',
        );
        if (!yes) return;
        const sw = await request('auth:google', { idToken, confirmSwitch: true });
        if (!sw.ok) return setNotice(sw.error);
        if (sw.token) switchAccount(sw.token);
      }
    },
    [setNotice],
  );

  const logout = async () => {
    if (!confirm('이 기기에서 로그아웃할까요? 다시 구글로 로그인하면 기록이 그대로 돌아와요.')) return;
    const r = await request('auth:logout');
    if (!r.ok) return setNotice(r.error);
    signOutDevice();
  };

  return (
    <main className="screen narrow">
      <div className="screen-head">
        <button className="icon-btn" aria-label="뒤로" onClick={onClose}>
          <IconBack size={22} />
        </button>
        <h2 className="screen-title">설정</h2>
        <span />
      </div>

      <section className="card settings">
        <Toggle
          label="효과음"
          checked={s.sfx}
          onChange={(v) => {
            updateSettings({ sfx: v });
            if (v) sfx('correct');
          }}
        />
        <Toggle label="배경음 (게임 중)" checked={s.bgm} onChange={(v) => updateSettings({ bgm: v })} />
        <Toggle
          label="진동"
          checked={s.vibration}
          onChange={(v) => {
            updateSettings({ vibration: v });
            if (v) vibrate(30);
          }}
        />
        <label className="field-row">
          <span>음량</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
            onPointerUp={() => sfx('tick')}
          />
        </label>
        <p className="muted small-text">진동은 안드로이드 브라우저에서만 돼요 (아이폰은 앱 버전에서 지원 예정)</p>
      </section>

      <section className="card account">
        <h3>계정</h3>
        {user?.google ? (
          <>
            <p className="with-icon">
              <IconCheck size={18} className="icon ok-icon" /> 구글 계정 연결됨 · <b>{user.google.email}</b>
            </p>
            <p className="muted small-text left">다른 기기에서도 구글로 로그인하면 같은 기록으로 이어져요.</p>
            <button className="btn ghost small" onClick={logout}>
              이 기기에서 로그아웃
            </button>
          </>
        ) : (
          <>
            <p className="muted small-text left">
              지금은 <b>게스트 계정</b>이라 이 브라우저에만 저장돼요. 구글 계정을 연결하면 브라우저 데이터를 지우거나
              기기를 바꿔도 기록이 이어져요.
            </p>
            <GoogleSignInButton onCredential={onGoogle} onError={setNotice} />
          </>
        )}
      </section>

      <section className="card links">
        <button className="link-row" onClick={() => openOverlay('shop')}>
          상점 (꾸미기 · 광고 제거)
        </button>
        <button className="link-row" onClick={() => openOverlay('privacy')}>
          개인정보처리방침
        </button>
        <button className="link-row" onClick={() => openOverlay('terms')}>
          이용약관
        </button>
      </section>

      <p className="muted small-text">버전 {APP_VERSION}</p>
    </main>
  );
}
