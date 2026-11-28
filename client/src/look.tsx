import { useEffect, useRef } from 'react';
import { DEFAULT_LOOK, itemById, type Look } from '@brain/shared';

/**
 * 꾸미기 그리기: 아바타(색 원 + 그림), 테두리, 칭호 색, 승리 연출.
 * 모두 SVG/캔버스로 직접 그려서 이미지 파일이 필요 없다.
 */

const GLYPHS: Record<string, JSX.Element> = {
  'avatar.bolt': <path d="M13.5 3 6 13.5h5L10 21l8-11h-5.2L13.5 3Z" />,
  'avatar.star': <path d="m12 3 2.6 5.6 6 .6-4.5 4 1.3 6L12 16.2 6.6 19.2l1.3-6L3.4 9.2l6-.6L12 3Z" />,
  'avatar.leaf': (
    <path d="M19 4C10 4 5 8.5 5 15c0 1.6.4 3 1 4 1.2-4.5 4-7.6 8-9.5-3.2 2.4-5.4 5.3-6.4 9.3C9 19.6 10.4 20 12 20c5.3 0 8-5 7-16Z" />
  ),
  'avatar.moon': <path d="M15.5 3.5A8.5 8.5 0 1 0 20.5 15 7 7 0 0 1 15.5 3.5Z" />,
  'avatar.heart': <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
  'avatar.flame': (
    <path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3.6-2.7-5.5-3.6-9-1.8 1.8-2.7 3.6-2.7 5.4-.9-.9-1.8-1.8-1.8-3.6C8.6 9.1 5.5 11.8 5.5 14.5A6.5 6.5 0 0 0 12 21Z" />
  ),
  'avatar.diamond': (
    <path d="M7 4h10l4 5-9 11L3 9l4-5Zm-1.4 5h12.8M9.5 4 8 9l4 11 4-11-1.5-5" strokeWidth="1.2" stroke="#ffffff99" />
  ),
  'avatar.crown': <path d="M4 18h16l1-10-5 3.5L12 5l-4 6.5L3 8l1 10Zm0 2h16" />,
};

export function Avatar({ look, size = 32 }: { look?: Look; size?: number }) {
  const l = look ?? DEFAULT_LOOK;
  const avatar = itemById(l.avatar) ?? itemById(DEFAULT_LOOK.avatar)!;
  const frame = itemById(l.frame);
  const [a, b] = avatar.colors;
  const id = `av-${l.avatar}-${l.frame}`.replace(/\W/g, '');
  const hasFrame = !!frame && frame.colors.length > 0;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="avatar" aria-hidden>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        {hasFrame && (
          <linearGradient id={`${id}-fr`} x1="0" y1="0" x2="1" y2="1">
            {frame.colors.map((c, i) => (
              <stop key={i} offset={i / Math.max(1, frame.colors.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
        )}
      </defs>
      <circle cx="20" cy="20" r={hasFrame ? 15.5 : 19} fill={`url(#${id}-bg)`} />
      <g transform={hasFrame ? 'translate(8.5 8.5) scale(0.96)' : 'translate(6 6) scale(1.17)'} fill="#fff">
        {GLYPHS[avatar.id]}
      </g>
      {hasFrame && <circle cx="20" cy="20" r="17.5" fill="none" stroke={`url(#${id}-fr)`} strokeWidth="3.5" />}
    </svg>
  );
}

export function titleColor(look?: Look): string {
  return itemById(look?.titleColor ?? DEFAULT_LOOK.titleColor)?.colors[0] ?? '#c9bbff';
}

/** 승리 연출: 결과 화면 위에 잠깐 터지는 효과 (캔버스) */
export function WinEffect({ effect }: { effect: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const item = itemById(effect);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !item || item.colors.length === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const W = (canvas.width = window.innerWidth * dpr);
    const H = (canvas.height = window.innerHeight * dpr);
    const colors = item.colors;
    type P = { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number; spin: number };
    const parts: P[] = [];
    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    const burst = (x: number, y: number, n: number, speed: number) => {
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const v = rand(speed * 0.4, speed);
        parts.push({
          x,
          y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v,
          life: rand(50, 90),
          color: colors[i % colors.length],
          size: rand(2, 4) * dpr,
          spin: rand(0, Math.PI),
        });
      }
    };

    if (item.id === 'win.confetti') {
      for (let i = 0; i < 160; i++)
        parts.push({
          x: rand(0, W),
          y: rand(-H * 0.5, 0),
          vx: rand(-1, 1) * dpr,
          vy: rand(2, 5) * dpr,
          life: 220,
          color: colors[i % colors.length],
          size: rand(4, 8) * dpr,
          spin: rand(0, Math.PI),
        });
    }

    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, W, H);
      if (item.id === 'win.fireworks' && frame % 22 === 1 && frame < 140)
        burst(rand(W * 0.2, W * 0.8), rand(H * 0.15, H * 0.45), 70, 7 * dpr);
      if (item.id === 'win.stars' && frame < 120 && frame % 3 === 0)
        parts.push({
          x: rand(0, W),
          y: rand(0, H * 0.6),
          vx: 0,
          vy: 0.3 * dpr,
          life: 60,
          color: colors[frame % colors.length],
          size: rand(3, 7) * dpr,
          spin: 0,
        });

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx;
        p.y += p.vy;
        if (item.id === 'win.fireworks') {
          p.vy += 0.08 * dpr;
          p.vx *= 0.98;
        }
        p.spin += 0.1;
        p.life--;
        if (p.life <= 0 || p.y > H + 20) {
          parts.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, p.life / 30);
        ctx.fillStyle = p.color;
        if (item.id === 'win.confetti') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
        } else if (item.id === 'win.stars') {
          const r = p.size * (0.6 + 0.4 * Math.sin(p.life / 6));
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rr = k % 2 ? r * 0.35 : r;
            const a = (k / 8) * Math.PI * 2;
            ctx.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
          }
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (parts.length > 0 || frame < 140) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [item]);

  if (!item || item.colors.length === 0) return null;
  return <canvas ref={ref} className="win-effect" aria-hidden />;
}
