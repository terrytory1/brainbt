import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, Platform, ServerToClientEvents } from '@brain/shared';

export interface SocketData {
  nickname: string;
  matchId?: string;
  /** 같은 버전끼리만 매칭 (문제 생성 규칙이 같아야 하므로) */
  protocol: number;
  platform: Platform;
  ip: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type InterServerEvents = {};

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
