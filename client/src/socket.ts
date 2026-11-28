import { io, type Socket } from 'socket.io-client';
import {
  PROTOCOL_VERSION,
  type ClientHello,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@brain/shared';
import { APP_VERSION, PLATFORM, SERVER_URL } from './config';
import { load, save } from './storage';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const TOKEN_KEY = 'token';

const hello: ClientHello = {
  protocol: PROTOCOL_VERSION,
  platform: PLATFORM,
  appVersion: APP_VERSION,
  token: load(TOKEN_KEY) || undefined,
};

export const socket: ClientSocket = io(SERVER_URL, { transports: ['websocket'], auth: hello });

// 서버가 새 게스트 계정을 만들어 주면 토큰을 저장하고, 재접속 때도 같은 계정으로 붙는다
socket.on('session', (s) => {
  if (!s.token) return;
  save(TOKEN_KEY, s.token);
  socket.auth = { ...hello, token: s.token };
});

/** 구글 로그인으로 다른(기존) 계정으로 바꿀 때: 새 토큰을 저장하고 처음부터 다시 접속 */
export function switchAccount(token: string): void {
  save(TOKEN_KEY, token);
  location.reload();
}

/** 이 기기에서 로그아웃: 토큰을 지우면 다음 접속 때 새 게스트 계정이 된다 */
export function signOutDevice(): void {
  save(TOKEN_KEY, '');
  location.reload();
}

/** 서버가 이 시간 안에 응답하지 않으면 실패로 처리 (버튼이 무한정 멈춰 있지 않게) */
const ACK_TIMEOUT_MS = 8000;
export const NO_RESPONSE = { ok: false as const, error: '서버 응답이 없어요. 잠시 후 다시 시도해 주세요' };

type AckOf<E extends keyof ClientToServerEvents> =
  Parameters<ClientToServerEvents[E]> extends [...unknown[], (res: infer R) => void] ? R : never;
type ArgsOf<E extends keyof ClientToServerEvents> =
  Parameters<ClientToServerEvents[E]> extends [...infer A, (res: never) => void] ? A : never;

/** 응답(ack)을 기다리는 요청. 시간 초과·연결 끊김이면 NO_RESPONSE */
export async function request<E extends keyof ClientToServerEvents>(
  event: E,
  ...args: ArgsOf<E>
): Promise<AckOf<E> | typeof NO_RESPONSE> {
  const s = socket.timeout(ACK_TIMEOUT_MS);
  const emit = s.emitWithAck as (e: E, ...a: unknown[]) => Promise<AckOf<E>>;
  try {
    // this 를 잃지 않도록 반드시 s 에 묶어서 호출
    return await emit.call(s, event, ...args);
  } catch (err) {
    if (!(err instanceof Error) || !/timed out|disconnected/i.test(err.message)) console.error(`[request ${event}]`, err);
    return NO_RESPONSE;
  }
}
