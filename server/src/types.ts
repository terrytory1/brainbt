import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, Platform, ServerToClientEvents } from '@brain/shared';

export interface SocketData {
  nickname: string;
  matchId?: string;
  /** 같은 버전끼리만 매칭 (문제 생성 규칙이 같아야 하므로) */
  protocol: number;
  platform: Platform;
  ip: string;
  /** 게스트 계정 id */
  userId: string;
  /** 이번 접속에서 새로 만든 계정이면 토큰 (session 으로 한 번 내려준다) */
  newToken?: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type InterServerEvents = {};

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
