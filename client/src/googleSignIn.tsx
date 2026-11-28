import { useEffect, useRef } from 'react';
import { GOOGLE_CLIENT_ID } from './config';

/**
 * 구글 공식 로그인 버튼 (Google Identity Services).
 * 버튼을 누르면 구글이 ID 토큰(credential)을 주고, 그걸 서버로 보내 검증한다.
 */

interface Gis {
  accounts: {
    id: {
      initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup' }): void;
      renderButton(el: HTMLElement, o: Record<string, unknown>): void;
    };
  };
}

let loading: Promise<Gis> | null = null;

function loadGis(): Promise<Gis> {
  const w = window as unknown as { google?: Gis };
  if (w.google?.accounts?.id) return Promise.resolve(w.google);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error('gis')));
    s.onerror = () => {
      loading = null;
      reject(new Error('구글 로그인을 불러오지 못했어요'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function GoogleSignInButton({
  onCredential,
  onError,
}: {
  onCredential: (idToken: string) => void;
  onError: (m: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let alive = true;
    loadGis()
      .then((g) => {
        if (!alive || !ref.current) return;
        g.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID!,
          callback: (r) => cb.current(r.credential),
          ux_mode: 'popup',
        });
        g.accounts.id.renderButton(ref.current, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: 'ko',
          width: 260,
        });
      })
      .catch((e: Error) => onError(e.message));
    return () => {
      alive = false;
    };
  }, [onError]);

  if (!GOOGLE_CLIENT_ID)
    return <p className="muted small-text">구글 로그인은 아직 설정 전이에요 (관리자: GOOGLE_CLIENT_ID 필요)</p>;
  return <div ref={ref} className="google-btn" />;
}
