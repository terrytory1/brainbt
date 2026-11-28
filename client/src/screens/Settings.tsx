import { sfx } from '../audio';
import { APP_VERSION } from '../config';
import { IconBack } from '../icons';
import { updateSettings, vibrate } from '../storage';
import { Toggle, useSettings } from '../ui';

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const s = useSettings();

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

      <section className="card">
        <h3>계정</h3>
        <p className="muted small-text">
          지금은 게스트 계정이라 이 기기의 이 브라우저에만 저장돼요. 브라우저 데이터를 지우거나 다른 기기로 바꾸면
          기록이 이어지지 않아요. (로그인 기능은 준비 중)
        </p>
      </section>

      <p className="muted small-text">버전 {APP_VERSION}</p>
    </main>
  );
}
