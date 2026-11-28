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
