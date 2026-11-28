import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface GoogleProfile {
  /** 구글 계정 고유 id (이메일이 바뀌어도 그대로) */
  sub: string;
  email: string | null;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleProfile>;

/**
 * 브라우저가 받은 구글 ID 토큰(JWT)을 서버에서 검증한다.
 * - 서명: 구글 공개키(JWKS)로 확인 (키는 jose 가 캐시)
 * - 발급자: accounts.google.com
 * - 대상(aud): 우리 앱의 클라이언트 ID 여야 한다 (다른 앱용 토큰 재사용 차단)
 */
export function googleVerifier(clientId: string): GoogleVerifier {
  const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  return async (idToken) => {
    if (typeof idToken !== 'string' || idToken.length > 4096) throw new Error('bad token');
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
    });
    if (!payload.sub) throw new Error('no sub');
    const email = typeof payload.email === 'string' && payload.email_verified !== false ? payload.email : null;
    return { sub: payload.sub, email };
  };
}
