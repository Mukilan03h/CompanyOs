import { openDb } from '../db.ts';
import { buildApp } from '../app.ts';

const db = await openDb();
const t = Date.now();
const { app } = await buildApp({ db, seed: true, relay: false });
const { rows } = await db.query<{ object_api_name: string; c: number }>('select object_api_name, count(*)::int c from records group by 1 order by 1');
console.table(rows);
console.log(`Seeded in ${Date.now() - t} ms`);
await app.close();
