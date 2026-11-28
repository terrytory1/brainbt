import { useEffect, useRef } from 'react';
import { ADSENSE, ADS_PREVIEW } from './config';

/**
 * 배너 광고 자리 (구글 애드센스).
 * - 애드센스 설정이 없으면: 미리보기 모드일 때만 회색 상자, 아니면 아무것도 그리지 않는다
 * - 게임 중 화면에는 넣지 않는다 (실수로 누르기 쉽고 광고 정책 위반이 될 수 있음)
 */

let scriptAdded = false;

function ensureScript(client: string) {
  if (scriptAdded) return;
  scriptAdded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  document.head.appendChild(s);
}

export type AdKind = 'banner' | 'rail';

export function AdSlot({ kind, className = '' }: { kind: AdKind; className?: string }) {
  const ref = useRef<HTMLModElement>(null);
  const slot = kind === 'rail' ? ADSENSE.railSlot : ADSENSE.bannerSlot;
  const live = !!ADSENSE.client && !!slot;

  useEffect(() => {
    if (!live || !ref.current) return;
    ensureScript(ADSENSE.client!);
    try {
      ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ??= []).push({});
    } catch {
      /* 광고 차단기 등 */
    }
  }, [live]);

  if (live)
    return (
      <div className={`ad ad-${kind} ${className}`}>
        <ins
          ref={ref}
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={ADSENSE.client}
          data-ad-slot={slot}
          data-ad-format={kind === 'rail' ? 'vertical' : 'horizontal'}
          data-full-width-responsive={kind === 'banner' ? 'true' : 'false'}
        />
      </div>
    );

  if (ADS_PREVIEW)
    return (
      <div className={`ad ad-${kind} ad-preview ${className}`} aria-hidden>
        광고
      </div>
    );

  return null;
}
