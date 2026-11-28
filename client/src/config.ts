import type { Platform } from '@brain/shared';

declare const __APP_VERSION__: string;

/**
 * 게임 서버 주소.
 * - 비워두면 같은 origin (웹: 개발은 Vite 프록시, 운영은 서버가 웹을 함께 서빙)
 * - 앱(Capacitor)은 origin 이 capacitor://localhost 라서 반드시 지정해야 한다
 */
export const SERVER_URL: string | undefined = import.meta.env.VITE_SERVER_URL || undefined;

/** 초대 링크에 쓰는 공개 웹 주소. 앱 안에서는 location.origin 을 쓸 수 없다 */
export const PUBLIC_URL: string = (import.meta.env.VITE_PUBLIC_URL || location.origin).replace(/\/$/, '');

export const APP_VERSION: string = __APP_VERSION__;

/** 구글 로그인 OAuth 웹 클라이언트 ID (서버의 GOOGLE_CLIENT_ID 와 같은 값). 없으면 버튼 대신 안내 */
export const GOOGLE_CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;

/** 애드센스: 게시자 ID(ca-pub-…)와 광고 단위 ID. 없으면 광고를 띄우지 않는다 */
export const ADSENSE = {
  client: import.meta.env.VITE_ADSENSE_CLIENT || undefined,
  bannerSlot: import.meta.env.VITE_ADSENSE_SLOT_BANNER || undefined,
  railSlot: import.meta.env.VITE_ADSENSE_SLOT_RAIL || undefined,
};

/** 광고 자리 미리보기: 실제 광고 대신 회색 상자로 자리만 보여준다 (애드센스 승인 전 레이아웃 확인용) */
export const ADS_PREVIEW: boolean = import.meta.env.VITE_ADS_PREVIEW === '1';

/** Capacitor 앱 안이면 네이티브 플랫폼, 아니면 web (Capacitor 패키지 없이 감지) */
export function detectPlatform(): Platform {
  const cap = (window as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  const p = cap?.getPlatform?.();
  return p === 'ios' || p === 'android' ? p : 'web';
}

export const PLATFORM: Platform = detectPlatform();

export function inviteLink(code: string): string {
  return `${PUBLIC_URL}/?room=${code}`;
}

export function challengeLink(id: string): string {
  return `${PUBLIC_URL}/?challenge=${id}`;
}
