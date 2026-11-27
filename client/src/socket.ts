import { io, type Socket } from 'socket.io-client';
import {
  PROTOCOL_VERSION,
  type ClientHello,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@brain/shared';
import { APP_VERSION, PLATFORM, SERVER_URL } from './config';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const hello: ClientHello = { protocol: PROTOCOL_VERSION, platform: PLATFORM, appVersion: APP_VERSION };

export const socket: ClientSocket = io(SERVER_URL, { transports: ['websocket'], auth: hello });
