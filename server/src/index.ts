import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './app';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3001);

const server = createGameServer({ clientDist: path.resolve(here, '../../client/dist') });
server.listen(port).then((p) => {
  console.log(`[brain-battle] server listening on http://localhost:${p}`);
});
