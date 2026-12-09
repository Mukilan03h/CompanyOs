import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

const db = await openDb();
const t0 = Date.now();
const { app } = await buildApp({ db, logger: process.env.LOG === '1' });

// Serve the built web app (production / single-process mode)
const webDist = join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  const stat = (await import('@fastify/static')).default;
  await app.register(stat, { root: webDist, wildcard: false });
  app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api') ? reply.status(404).send({ title: 'Not found', status: 404 }) : reply.sendFile('index.html')));
}

const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`\n  SCOS API ready on http://localhost:${port}  (db: ${db.kind}, boot ${Date.now() - t0} ms)\n`);
