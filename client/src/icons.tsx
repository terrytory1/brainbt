import type { ReactNode, SVGProps } from 'react';
import type { GameId } from '@brain/shared';

/**
 * 앱 전체에서 쓰는 아이콘. 이모지는 기기마다 모양이 달라서 직접 그린 SVG 로 통일한다.
 * 선 아이콘: 24×24, 2px 선, currentColor (글자색을 따라간다)
 */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className="icon"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconBolt = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
  </Svg>
);
export const IconTarget = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </Svg>
);
export const IconTrophy = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
    <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
    <path d="M12 13v4M8 21h8M9 17h6" />
  </Svg>
);
export const IconUsers = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
  </Svg>
);
export const IconUser = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </Svg>
);
export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Svg>
);
export const IconBook = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2Z" />
    <path d="M6 21h14v-3" />
  </Svg>
);
export const IconFlame = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8a7 7 0 0 0 7 7Z" />
  </Svg>
);
export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12 3 3 5-6" />
  </Svg>
);
export const IconMedal = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 3h10l-3 6h-4L7 3Z" />
    <circle cx="12" cy="15" r="6" />
    <path d="m12 12 1 2h2l-1.5 1.3.5 2.2-2-1.2-2 1.2.5-2.2L9 14h2l1-2Z" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconLock = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
);
export const IconShare = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 15V3M8 7l4-4 4 4" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </Svg>
);
export const IconBot = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="8" width="16" height="12" rx="3" />
    <path d="M12 4v4M9 13v1M15 13v1M10 17h4" />
    <circle cx="12" cy="3.5" r="1" fill="currentColor" />
  </Svg>
);
export const IconGhost = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 21V11a7 7 0 0 1 14 0v10l-2.5-2-2.3 2-2.2-2-2.2 2-2.3-2L5 21Z" />
    <path d="M9.5 11v.5M14.5 11v.5" />
  </Svg>
);
export const IconArrowUp = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 20V4M5 11l7-7 7 7" />
  </Svg>
);
export const IconBack = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 12H5M11 5l-7 7 7 7" />
  </Svg>
);
export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);
export const IconSparkle = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  </Svg>
);

/** 앱 로고: 그라데이션 번개 */
export function Logo({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="logo-svg">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd25e" />
          <stop offset="1" stopColor="#ff6a5e" />
        </linearGradient>
      </defs>
      <path d="M36 4 12 38h17l-4 22 26-35H33l3-21Z" fill="url(#logo-g)" />
    </svg>
  );
}

/** 순위 배지: 1~3위는 금·은·동 원, 그 밖은 숫자 */
export function RankBadge({ rank }: { rank: number }) {
  const colors = ['#ffc531', '#c9d1db', '#d08a55'];
  if (rank > 3) return <span className="rank-no">{rank}</span>;
  return (
    <span className="rank-medal" style={{ background: colors[rank - 1] }} aria-label={`${rank}위`}>
      {rank}
    </span>
  );
}

// ───────────── 게임 안의 모양 (●▲■★◆♥○) ─────────────

/** 문자 대신 SVG 로 그린다 (★·♥ 는 기기에 따라 컬러 이모지로 바뀌기 때문) */
export function Shape({ symbol, size = '1em' }: { symbol: string; size?: number | string }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-label': symbol, role: 'img' as const };
  const fill = 'currentColor';
  switch (symbol) {
    case '●':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" fill={fill} />
        </svg>
      );
    case '○':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" fill="none" stroke={fill} strokeWidth="2.5" />
        </svg>
      );
    case '▲':
      return (
        <svg {...common}>
          <path d="M12 3 22 20H2L12 3Z" fill={fill} />
        </svg>
      );
    case '■':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" fill={fill} />
        </svg>
      );
    case '★':
      return (
        <svg {...common}>
          <path d="m12 2 2.9 6.6 7.1.7-5.4 4.8 1.6 7L12 17.5 5.8 21.1l1.6-7L2 9.3l7.1-.7L12 2Z" fill={fill} />
        </svg>
      );
    case '◆':
      return (
        <svg {...common}>
          <path d="M12 2 22 12 12 22 2 12 12 2Z" fill={fill} />
        </svg>
      );
    case '♥':
      return (
        <svg {...common}>
          <path
            d="M12 21s-8.5-5.3-8.5-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 2.8C20.5 15.7 12 21 12 21Z"
            fill={fill}
          />
        </svg>
      );
    default:
      return <span>{symbol}</span>;
  }
}

// ───────────── 게임 그림 (연습 카드, 게임 설명, 라운드 시작) ─────────────

const ART_BG: Record<string, [string, string]> = {
  calc: ['#6d5dfc', '#4c8dff'],
  focus: ['#ff8a4c', '#ff5a8a'],
  memory: ['#2fd27a', '#20b8c8'],
};

const GAME_CATEGORY: Record<GameId, keyof typeof ART_BG> = {
  math: 'calc',
  compare: 'calc',
  stroop: 'focus',
  flanker: 'focus',
  switch: 'focus',
  count: 'memory',
  nback: 'memory',
};

function ArtGlyph({ game }: { game: GameId }) {
  const w = '#fff';
  switch (game) {
    case 'math':
      return (
        <g stroke={w} strokeWidth="5" strokeLinecap="round">
          <path d="M18 24h14M25 17v14" />
          <path d="M37 37l10 10M47 37 37 47" />
          <path d="M16 44h14" opacity=".7" />
          <circle cx="42" cy="20" r="2.5" fill={w} stroke="none" opacity=".7" />
        </g>
      );
    case 'compare':
      return (
        <g fill={w}>
          <rect x="12" y="30" width="10" height="20" rx="3" opacity=".7" />
          <rect x="42" y="14" width="10" height="36" rx="3" />
          <path
            d="M26 24l10 8-10 8"
            fill="none"
            stroke={w}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'stroop':
      return (
        <g>
          <text
            x="32"
            y="42"
            textAnchor="middle"
            fontSize="30"
            fontWeight="900"
            fill="#ffe14d"
            fontFamily="system-ui, sans-serif"
          >
            가
          </text>
          <circle cx="16" cy="52" r="4" fill="#4c8dff" stroke={w} strokeWidth="1.5" />
          <circle cx="27" cy="52" r="4" fill="#ffe14d" stroke={w} strokeWidth="1.5" />
          <circle cx="38" cy="52" r="4" fill="#2fd27a" stroke={w} strokeWidth="1.5" />
          <circle cx="49" cy="52" r="4" fill="#ff5a5f" stroke={w} strokeWidth="1.5" />
        </g>
      );
    case 'flanker':
      return (
        <g stroke={w} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <g opacity=".55">
            <path d="M17 26l-6 6 6 6M11 32h12" />
            <path d="M47 26l6 6-6 6M53 32H41" />
          </g>
          <path d="M28 25l7 7-7 7M22 32h13" strokeWidth="5" />
        </g>
      );
    case 'switch':
      return (
        <g>
          <rect x="12" y="14" width="40" height="16" rx="8" fill="#ffffff40" />
          <circle cx="44" cy="22" r="6" fill={w} />
          <text
            x="32"
            y="52"
            textAnchor="middle"
            fontSize="20"
            fontWeight="900"
            fill={w}
            fontFamily="system-ui, sans-serif"
          >
            7 · 2
          </text>
        </g>
      );
    case 'count':
      return (
        <g fill={w}>
          {[0, 1, 2].flatMap((r) =>
            [0, 1, 2].map((c) => (
              <circle
                key={`${r}${c}`}
                cx={18 + c * 14}
                cy={18 + r * 14}
                r="4.5"
                opacity={(r + c) % 2 === 0 ? 1 : 0.35}
              />
            )),
          )}
        </g>
      );
    case 'nback':
      return (
        <g>
          <rect x="12" y="16" width="24" height="32" rx="5" fill="#ffffff55" transform="rotate(-10 24 32)" />
          <rect x="28" y="14" width="24" height="32" rx="5" fill={w} />
          <path d="M40 22l7 12H33l7-12Z" fill={ART_BG.memory[0]} />
        </g>
      );
  }
}

/** 게임마다 그린 그림 배지 */
export function GameArt({ game, size = 56 }: { game: GameId; size?: number }) {
  const [a, b] = ART_BG[GAME_CATEGORY[game]];
  const id = `art-${game}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="game-art">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <ArtGlyph game={game} />
    </svg>
  );
}

export const IconMore = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="5" cy="12" r="1.3" fill="currentColor" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    <circle cx="19" cy="12" r="1.3" fill="currentColor" />
  </Svg>
);
