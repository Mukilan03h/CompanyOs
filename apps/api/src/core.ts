/**
 * Kernel services shared by every module: errors, request context, metadata registry,
 * audit (hash-chained), access log, outbox events, notifications and sequences.
 */
import { createHash } from 'node:crypto';
import {
  effectivePermissions,
  formatNumberPattern,
  fyKey,
  type EffectivePermissions,
  type ObjectDef,
  type Principal,
  type RoleDef,
  type WorkflowDef,
} from '@scos/kernel';
import { uuidv7, type Db, type Q } from './db.ts';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public errors?: { field?: string; message: string; rule?: string }[],
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}
export const forbidden = (msg = 'You do not have permission to do this') => new ApiError(403, 'forbidden', msg);
export const notFound = (what = 'Record') => new ApiError(404, 'not_found', `${what} not found`);

export interface Ctx {
  db: Db;
  principal: Principal;
  perms: EffectivePermissions;
  requestId: string;
  channel: string;
  /** Access-log entries flushed after the request (outside any rolled-back transaction) */
  accessLog: AccessEntry[];
  /** System context bypasses authorization (seed, automations); always audited with on-behalf-of */
  system?: boolean;
}

export interface AccessEntry {
  action: string;
  object?: string;
  recordId?: string;
  decision: 'deny' | 'allow';
  reason: string;
}

/* ------------------------------------------------------------------ */
/* Metadata registry                                                    */
/* ------------------------------------------------------------------ */

export class Registry {
  private defs = new Map<string, ObjectDef>();
  private versions = new Map<string, number>();
  private roles = new Map<string, RoleDef>();
  private wfCache = new Map<string, WorkflowDef | undefined>();

  constructor(private db: Db) {}

  async load() {
    const { rows } = await this.db.query<{ api_name: string; published: ObjectDef; published_version: number }>(
      'select api_name, published, published_version from object_defs',
    );
    this.defs.clear();
    for (const r of rows) {
      this.defs.set(r.api_name, r.published);
      this.versions.set(r.api_name, r.published_version);
    }
    const roles = await this.db.query<{ key: string; def: RoleDef }>('select key, def from roles');
    this.roles.clear();
    for (const r of roles.rows) this.roles.set(r.key, r.def);
  }

  get(api: string): ObjectDef {
    const d = this.defs.get(api);
    if (!d) throw notFound(`Object "${api}"`);
    return d;
  }
  has(api: string) {
    return this.defs.has(api);
  }
  all(): ObjectDef[] {
    return [...this.defs.values()];
  }
  map() {
    return this.defs;
  }
  version(api: string) {
    return this.versions.get(api) ?? 1;
  }
  role(key: string) {
    return this.roles.get(key);
  }
  allRoles() {
    return [...this.roles.values()];
  }
  perms(roles: string[]): EffectivePermissions {
    return effectivePermissions(roles.map((r) => this.roles.get(r)).filter(Boolean) as RoleDef[]);
  }

  /** KRN-WF-03: records keep the workflow version they started on. */
  async workflowFor(q: Q, api: string, version: number | null | undefined): Promise<WorkflowDef | undefined> {
    const cur = this.version(api);
    if (!version || version === cur) return this.get(api).workflow;
    const key = `${api}@${version}`;
    if (this.wfCache.has(key)) return this.wfCache.get(key);
    const { rows } = await q.query<{ definition: ObjectDef }>('select definition from config_versions where object_api_name=$1 and version=$2', [api, version]);
    const wf = rows[0]?.definition.workflow ?? this.get(api).workflow;
    this.wfCache.set(key, wf);
    return wf;
  }
}

/* ------------------------------------------------------------------ */
/* Audit (KRN-AUD-01/02)                                                */
/* ------------------------------------------------------------------ */

export interface AuditInput {
  action: string;
  object?: string;
  recordId?: string;
  recordName?: string;
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
  onBehalfOf?: string | null;
  actorId?: string | null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .filter((k) => o[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

export async function audit(q: Q, ctx: Ctx, a: AuditInput) {
  // Serialize chain writers so each row links to its predecessor of the same day.
  await q.query('select pg_advisory_xact_lock(7331)');
  const day = new Date().toISOString().slice(0, 10);
  const prev = await q.query<{ hash: string }>('select hash from audit_log where day=$1 order by id desc limit 1', [day]);
  const prevHash = prev.rows[0]?.hash ?? `GENESIS:${day}`;
  const at = new Date().toISOString();
  const actor = a.actorId !== undefined ? a.actorId : ctx.principal.id;
  const body = {
    at,
    actor_id: actor,
    on_behalf_of: a.onBehalfOf ?? null,
    action: a.action,
    object_api_name: a.object ?? null,
    record_id: a.recordId ?? null,
    before: a.before ?? null,
    after: a.after ?? null,
    meta: a.meta ?? null,
    request_id: ctx.requestId,
    channel: ctx.channel,
  };
  const hash = sha(prevHash + canonical(body));
  await q.query(
    `insert into audit_log (at, day, actor_id, on_behalf_of, action, object_api_name, record_id, record_name, before, after, meta, request_id, channel, prev_hash, hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [at, day, actor, body.on_behalf_of, a.action, body.object_api_name, body.record_id, a.recordName ?? null, json(body.before), json(body.after), json(body.meta), ctx.requestId, ctx.channel, prevHash, hash],
  );
}

const json = (v: unknown) => (v == null ? null : JSON.stringify(v));

/** Recompute the hash chain for a day; returns the first broken row if tampering is detected. */
export async function verifyAuditChain(q: Q, day: string) {
  const { rows } = await q.query<{
    id: number;
    at: string | Date;
    actor_id: string | null;
    on_behalf_of: string | null;
    action: string;
    object_api_name: string | null;
    record_id: string | null;
    before: unknown;
    after: unknown;
    meta: unknown;
    request_id: string;
    channel: string;
    prev_hash: string;
    hash: string;
  }>('select * from audit_log where day=$1 order by id', [day]);
  let prev = `GENESIS:${day}`;
  for (const r of rows) {
    const body = {
      at: new Date(r.at).toISOString(),
      actor_id: r.actor_id,
      on_behalf_of: r.on_behalf_of,
      action: r.action,
      object_api_name: r.object_api_name,
      record_id: r.record_id,
      before: r.before,
      after: r.after,
      meta: r.meta,
      request_id: r.request_id,
      channel: r.channel,
    };
    if (r.prev_hash !== prev || sha(prev + canonical(body)) !== r.hash) return { ok: false, rows: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, rows: rows.length, head: prev };
}

export function deny(ctx: Ctx, action: string, reason: string, object?: string, recordId?: string): ApiError {
  ctx.accessLog.push({ action, object, recordId, decision: 'deny', reason });
  return forbidden(reason);
}

export async function flushAccessLog(db: Db, ctx: Ctx) {
  if (!ctx.accessLog.length) return;
  const entries = ctx.accessLog.splice(0);
  for (const e of entries)
    await db.query(
      'insert into access_log (actor_id, action, object_api_name, record_id, decision, reason, request_id) values ($1,$2,$3,$4,$5,$6,$7)',
      [ctx.principal.id, e.action, e.object ?? null, e.recordId ?? null, e.decision, e.reason, ctx.requestId],
    );
}

/* ------------------------------------------------------------------ */
/* Outbox events (KRN-EVT-01)                                           */
/* ------------------------------------------------------------------ */

export async function emit(
  q: Q,
  ctx: Ctx,
  type: string,
  aggregate: { type?: string; id?: string; legalEntityId?: string | null },
  payload: Record<string, unknown>,
  causationId?: string,
) {
  const id = uuidv7();
  await q.query(
    `insert into outbox (event_id, type, version, actor, legal_entity_id, aggregate_type, aggregate_id, correlation_id, causation_id, payload)
     values ($1,$2,1,$3,$4,$5,$6,$7,$8,$9)`,
    [id, type, ctx.principal.id, aggregate.legalEntityId ?? null, aggregate.type ?? null, aggregate.id ?? null, ctx.requestId, causationId ?? null, JSON.stringify(payload)],
  );
  return id;
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export async function notify(q: Q, userIds: string[], n: { title: string; body?: string; link?: string; kind?: string }) {
  for (const u of [...new Set(userIds)].filter(Boolean))
    await q.query('insert into notifications (id, user_id, kind, title, body, link) values ($1,$2,$3,$4,$5,$6)', [
      uuidv7(),
      u,
      n.kind ?? 'info',
      n.title,
      n.body ?? null,
      n.link ?? null,
    ]);
}

/* ------------------------------------------------------------------ */
/* Sequences (KRN-SEQ-01)                                               */
/* ------------------------------------------------------------------ */

/**
 * Allocates the next number inside the caller's transaction. The row lock taken by the UPDATE
 * is held until commit; a rollback returns the number, so the series stays gap-free.
 */
export async function nextNumber(q: Q, def: ObjectDef, entityId: string | null, date = new Date(), fyStartMonth = 4): Promise<string | null> {
  if (!def.numberPattern) return null;
  const scope = def.gapFree ? `${def.apiName}:${entityId ?? 'none'}:${fyKey(date, fyStartMonth)}` : `${def.apiName}:${def.numberPattern.includes('{YYYY}') ? date.getUTCFullYear() : 'all'}`;
  const { rows } = await q.query<{ v: number }>(
    `insert into sequences (key, next_value) values ($1, 2)
     on conflict (key) do update set next_value = sequences.next_value + 1
     returning next_value - 1 as v`,
    [scope],
  );
  return formatNumberPattern(def.numberPattern, Number(rows[0].v), date, fyStartMonth);
}

export function systemCtx(db: Db, reg: Registry, principal?: Partial<Principal>): Ctx {
  const p: Principal = { id: principal?.id ?? '00000000-0000-7000-8000-000000000000', name: 'System', email: 'system@scos.local', roles: ['system_admin'], ...principal } as Principal;
  return { db, principal: p, perms: reg.perms(p.roles), requestId: `sys-${uuidv7()}`, channel: 'system', accessLog: [], system: true };
}
