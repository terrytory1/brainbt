import { useState, type PointerEvent } from 'react';
import { CATEGORIES, GAMES, type GameId } from '@brain/shared';

/**
 * 프로필 차트 두 개 (둘 다 한 시리즈라 범례 없이 제목이 이름 역할).
 * 색은 강조색 하나, 격자/축은 흐리게, 값은 글자로 직접 표시한다.
 */

// 카테고리끼리 붙어 있도록 축 순서를 정한다
const AXES: GameId[] = Object.values(CATEGORIES).flatMap((c) => c.games);

export function AbilityRadar({ abilities }: { abilities: Partial<Record<GameId, number>> }) {
  const [table, setTable] = useState(false);
  const size = 320;
  const c = size / 2;
  const r = 100;
  const point = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i / AXES.length) * Math.PI * 2;
    return [c + Math.cos(a) * r * (v / 100), c + Math.sin(a) * r * (v / 100)] as const;
  };
  // 아직 안 해 본 게임은 0점처럼 보이면 오해가 생기므로, 해 본 게임끼리만 잇는다
  const known = AXES.map((g, i) => [i, abilities[g]] as const).filter(
    (x): x is readonly [number, number] => x[1] !== undefined,
  );
  const poly = known.length >= 3 ? known.map(([i, v]) => point(i, v).join(',')).join(' ') : null;

  if (table)
    return (
      <div>
        <table className="data-table">
          <thead>
            <tr>
              <th>게임</th>
              <th>능력치</th>
            </tr>
          </thead>
          <tbody>
            {AXES.map((g) => (
              <tr key={g}>
                <td>{GAMES[g].name}</td>
                <td>{abilities[g] ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="link-btn" onClick={() => setTable(false)}>
          그래프로 보기
        </button>
      </div>
    );

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="게임별 능력치 그래프">
        {[25, 50, 75, 100].map((ring) => (
          <polygon key={ring} points={AXES.map((_, i) => point(i, ring).join(',')).join(' ')} className="chart-grid" />
        ))}
        {AXES.map((_, i) => {
          const [x, y] = point(i, 100);
          return <line key={i} x1={c} y1={c} x2={x} y2={y} className="chart-grid" />;
        })}
        {poly && <polygon points={poly} className="radar-area" />}
        {AXES.map((g, i) => {
          const v = abilities[g];
          const [x, y] = point(i, v ?? 0);
          const [lx, ly] = point(i, 128);
          return (
            <g key={g}>
              {v !== undefined && (
                <circle cx={x} cy={y} r={4} className="chart-dot">
                  <title>
                    {GAMES[g].name}: {v}
                  </title>
                </circle>
              )}
              <text x={lx} y={ly - 6} textAnchor="middle" className="chart-label">
                {GAMES[g].name}
              </text>
              <text x={lx} y={ly + 9} textAnchor="middle" className="chart-value">
                {v ?? '—'}
              </text>
            </g>
          );
        })}
      </svg>
      {known.length < AXES.length && <p className="muted small-text">— 는 아직 해 보지 않은 게임이에요</p>}
      <button className="link-btn" onClick={() => setTable(true)}>
        표로 보기
      </button>
    </div>
  );
}

export function AbilityHistory({ history }: { history: { date: string; overall: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (history.length < 2) return <p className="muted">며칠 더 플레이하면 날짜별 변화가 그래프로 보여요.</p>;

  const w = 320;
  const h = 150;
  const pad = { l: 28, r: 16, t: 12, b: 24 };
  const x = (i: number) => pad.l + (i / (history.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / 100) * (h - pad.t - pad.b);
  const path = history.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.overall)}`).join(' ');
  const last = history.length - 1;
  const label = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * w;
    const i = Math.round(((px - pad.l) / (w - pad.l - pad.r)) * last);
    setHover(Math.max(0, Math.min(last, i)));
  };

  const hv = hover !== null ? history[hover] : null;

  return (
    <div className="chart">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="날짜별 전체 능력치"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} className="chart-grid" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="chart-axis">
              {v}
            </text>
          </g>
        ))}
        <text x={x(0)} y={h - 6} textAnchor="start" className="chart-axis">
          {label(history[0].date)}
        </text>
        <text x={x(last)} y={h - 6} textAnchor="end" className="chart-axis">
          {label(history[last].date)}
        </text>
        <path d={path} className="chart-line" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={h - pad.b} className="chart-crosshair" />}
        {history.map((p, i) => (
          <circle
            key={p.date}
            cx={x(i)}
            cy={y(p.overall)}
            r={i === hover || i === last ? 4 : 2.5}
            className="chart-dot"
          />
        ))}
        {hover === null && (
          <text x={x(last)} y={y(history[last].overall) - 10} textAnchor="end" className="chart-value">
            {history[last].overall}
          </text>
        )}
      </svg>
      {hv && (
        <div className="chart-tooltip" style={{ left: `${(x(hover!) / w) * 100}%` }}>
          {label(hv.date)} · <b>{hv.overall}</b>
        </div>
      )}
    </div>
  );
}
