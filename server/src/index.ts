import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './app';
import { errorInfo, log } from './log';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3001);

const server = createGameServer({
  clientDist: path.resolve(here, '../../client/dist'),
  // 계정/전적 DB. 호스팅에서는 영구 디스크(볼륨) 경로로 지정할 것
  dbFile: process.env.DB_PATH ?? path.resolve(here, '../../data/brain.db'),
  // 호스팅 서비스(Fly.io, Railway 등)는 앞단 프록시를 거치므로 운영에서는 TRUST_PROXY=1
  trustProxy: process.env.TRUST_PROXY === '1',
});

server.listen(port).then((p) => {
  log.info('server_start', { port: p, node: process.version, env: process.env.NODE_ENV ?? 'development' });
});

// 배포/재시작 때 호스팅이 SIGTERM 을 보낸다: 새 연결을 멈추고 정리한 뒤 종료
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info('server_shutdown', { signal });
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close().then(() => process.exit(0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// 예상 못한 오류: 기록하고 종료 → 호스팅이 자동으로 다시 띄운다 (애매한 상태로 계속 도는 것보다 안전)
process.on('uncaughtException', (err) => {
  log.error('uncaught_exception', errorInfo(err));
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  log.error('unhandled_rejection', errorInfo(reason));
});
