import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@brain/shared';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** 같은 origin으로 접속 (개발: Vite 프록시 → :3001, 운영: 서버가 클라이언트를 함께 서빙) */
export const socket: ClientSocket = io({ transports: ['websocket'] });
