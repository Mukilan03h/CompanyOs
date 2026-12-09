/**
 * Outbox relay (KRN-EVT-01/02): publishes events at-least-once and delivers HMAC-signed
 * webhooks (§10.5) with retry/backoff; failures land on the event row for admins.
 */
import { createHmac } from 'node:crypto';
import type { Db } from './db.ts';

export function startRelay(db: Db, log: { error?: (o: unknown) => void } = {}) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const { rows } = await db.query<{ event_id: string; type: string; payload: unknown; occurred_at: string; attempts: number }>(
        "select event_id, type, payload, occurred_at, attempts from outbox where published_at is null and attempts < 8 and occurred_at < now() - (attempts * interval '30 seconds') order by occurred_at limit 100",
      );
      if (!rows.length) return;
      const subs = await db.query<{ id: string; event_pattern: string; url: string; secret_ref: string }>('select * from webhook_subscriptions where active');
      for (const ev of rows) {
        let error: string | null = null;
        for (const s of subs.rows) {
          const re = new RegExp(`^${s.event_pattern.replace(/\./g, '\\.').replace(/\*/g, '.*')}$`);
          if (!re.test(ev.type)) continue;
          const body = JSON.stringify({ event_id: ev.event_id, type: ev.type, occurred_at: ev.occurred_at, payload: ev.payload });
          // secret_ref names a secrets-manager entry (invariant #9); env lookup in dev
          const secret = process.env[s.secret_ref] ?? 'dev-webhook-secret';
          const sig = createHmac('sha256', secret).update(body).digest('hex');
          try {
            const res = await fetch(s.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-scos-signature': `sha256=${sig}`, 'x-scos-event': ev.type }, body, signal: AbortSignal.timeout(5000) });
            if (!res.ok) error = `HTTP ${res.status} from ${s.url}`;
          } catch (e) {
            error = `${(e as Error).message} (${s.url})`;
          }
        }
        if (error) await db.query('update outbox set attempts=attempts+1, last_error=$2 where event_id=$1', [ev.event_id, error]);
        else await db.query('update outbox set published_at=now(), attempts=attempts+1, last_error=null where event_id=$1', [ev.event_id]);
      }
    } catch (e) {
      log.error?.(e);
    } finally {
      running = false;
    }
  };
  const h = setInterval(tick, 2000);
  h.unref?.();
  return () => clearInterval(h);
}
