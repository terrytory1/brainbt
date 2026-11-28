import { GAMES, type RoundEnd } from '@brain/shared';
import { PUBLIC_URL } from './config';

export interface ShareData {
  outcome: 'win' | 'lose' | 'draw' | 'record';
  me: string;
  opponent: string | null;
  myTotal: number;
  oppTotal: number | null;
  rounds: { game: RoundEnd['game']; mine: number; theirs: number | null }[];
  tierName: string;
  tierColor: string;
  rating: number;
}

const W = 1080;
const H = 1350;

/** 결과 공유용 이미지 (1080×1350, 인스타 세로 비율) */
export async function renderShareCard(d: ShareData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const font = (size: number, weight = 700) =>
    `${weight} ${size}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;

  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2a2560');
  bg.addColorStop(1, '#14122b');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  g.textAlign = 'center';
  g.fillStyle = '#a9a4d6';
  g.font = font(44, 600);
  g.fillText('⚡ 두뇌 배틀', W / 2, 120);

  const title = { win: '승리!', lose: '아쉬운 패배', draw: '무승부', record: '도전장 기록' }[d.outcome];
  g.fillStyle = d.outcome === 'win' ? '#ffc531' : '#f4f2ff';
  g.font = font(150, 900);
  g.fillText(title, W / 2, 310);

  // 점수
  g.font = font(48, 600);
  g.fillStyle = '#a9a4d6';
  if (d.opponent !== null && d.oppTotal !== null) {
    g.fillText(d.me, W * 0.28, 450);
    g.fillText(d.opponent, W * 0.72, 450);
    g.fillStyle = '#f4f2ff';
    g.font = font(130, 900);
    g.fillText(String(d.myTotal), W * 0.28, 600);
    g.fillText(String(d.oppTotal), W * 0.72, 600);
    g.fillStyle = '#a9a4d6';
    g.font = font(70, 700);
    g.fillText(':', W / 2, 585);
  } else {
    g.fillText(d.me, W / 2, 450);
    g.fillStyle = '#f4f2ff';
    g.font = font(150, 900);
    g.fillText(String(d.myTotal), W / 2, 610);
  }

  // 라운드별
  let y = 740;
  for (const r of d.rounds) {
    g.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(g, 120, y - 62, W - 240, 92, 24);
    g.fill();
    g.textAlign = 'left';
    g.fillStyle = '#a9a4d6';
    g.font = font(40, 600);
    g.fillText(GAMES[r.game].name, 160, y);
    g.textAlign = 'right';
    g.fillStyle = '#f4f2ff';
    g.font = font(44, 800);
    g.fillText(r.theirs === null ? String(r.mine) : `${r.mine}  :  ${r.theirs}`, W - 160, y);
    y += 120;
  }

  // 티어
  g.textAlign = 'center';
  g.fillStyle = d.tierColor;
  g.beginPath();
  g.arc(W / 2 - 150, H - 190, 16, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f4f2ff';
  g.font = font(44, 700);
  g.fillText(`${d.tierName} · ${d.rating}`, W / 2 + 10, H - 175);

  g.fillStyle = '#a9a4d6';
  g.font = font(36, 500);
  g.fillText(PUBLIC_URL.replace(/^https?:\/\//, ''), W / 2, H - 90);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들 수 없어요'))), 'image/png'),
  );
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** 공유 시트(모바일) → 안 되면 이미지 저장 */
export async function shareImage(blob: Blob, text: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], 'brain-battle.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch {
      /* 취소 → 아래에서 저장 */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'brain-battle.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/** 링크 공유 (모바일 공유 시트 → 안 되면 클립보드) */
export async function shareLink(url: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ title: '두뇌 배틀', text, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
