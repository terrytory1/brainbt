import { useSyncExternalStore } from 'react';

/** 넓은 화면 레이아웃 기준 (screens.css 의 @media (min-width: 900px) 와 같은 값) */
const WIDE_QUERY = '(min-width: 900px)';

/** 넓은 화면에서만 보여줄 내용(사이드 패널 등)을 고를 때 */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(WIDE_QUERY);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
  );
}
import { TIERS, playerLevel, type Look, type TierId } from '@brain/shared';
import { Avatar, titleColor } from './look';
import { getSettings, subscribeSettings } from './storage';

export function useSettings() {
  return useSyncExternalStore(subscribeSettings, getSettings);
}

export function tierOf(id: TierId | undefined) {
  return TIERS.find((t) => t.id === id) ?? TIERS[0];
}

/** 티어 뱃지: 색 점 + 이름 (색만으로 구분하지 않도록 항상 글자와 함께) */
export function TierBadge({ tier, rating }: { tier: TierId | undefined; rating?: number }) {
  const t = tierOf(tier);
  return (
    <span className="tier-badge">
      <span className="tier-dot" style={{ background: t.color }} aria-hidden />
      {t.name}
      {rating !== undefined && <span className="muted-inline"> {rating}</span>}
    </span>
  );
}

export function LevelBar({ xp }: { xp: number }) {
  const { level, current, needed } = playerLevel(xp);
  return (
    <div className="level">
      <div className="level-top">
        <b>Lv.{level}</b>
        <span className="muted-inline">
          {current} / {needed} XP
        </span>
      </div>
      <div className="bar-track" role="progressbar" aria-valuenow={current} aria-valuemax={needed}>
        <div className="bar-fill" style={{ width: `${(current / needed) * 100}%` }} />
      </div>
    </div>
  );
}

export function Progress({ value, max }: { value: number; max: number }) {
  return (
    <div className="bar-track small" role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className="bar-fill" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

/** 이름 + (있으면) 아바타·칭호. 칭호 색은 꾸미기에서 고른 색 */
export function PlayerName({
  nickname,
  title,
  look,
  avatarSize = 26,
}: {
  nickname: string;
  title?: string | null;
  look?: Look;
  avatarSize?: number;
}) {
  const color = titleColor(look);
  return (
    <span className="player-name">
      {look && avatarSize > 0 && <Avatar look={look} size={avatarSize} />}
      {title && (
        <span className="title-chip" style={{ color, background: `${color}26` }}>
          {title}
        </span>
      )}
      <span className="nick">{nickname}</span>
    </span>
  );
}

export function Coins({ n }: { n: number }) {
  return (
    <span className="coins" aria-label={`코인 ${n}개`}>
      <span className="coin-dot" aria-hidden />
      {n.toLocaleString()}
    </span>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden />
    </label>
  );
}

export function timeAgo(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}
