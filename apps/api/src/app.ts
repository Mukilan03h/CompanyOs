/**
 * HTTP layer (PRD §10.1). Every endpoint declares its permission action and goes through the
 * service layer; no direct table writes from here except kernel-owned tables.
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { createHash } from 'node:crypto';
import { canSeeField, check, evaluate, FIELD_TYPES, findReferences, FUNCTION_DOCS, test, diffDefs, type FieldDef, type ObjectDef, type Principal, type RoleDef } from '@scos/kernel';
import { migrate, uuidv7, type Db, type Q } from './db.ts';
import { ApiError, audit, deny, flushAccessLog, forbidden, notFound, Registry, verifyAuditChain, type Ctx } from './core.ts';
import { RecordService, type RecordRow } from './services/records.ts';
import { approvalDetails, decide, inbox } from './services/approvals.ts';
import * as meta from './services/meta.ts';
import { install, seedDemo } from './seed/demo.ts';
import { buildOpenApi } from './openapi.ts';
import { startRelay } from './relay.ts';

declare module 'fastify' {
  interface FastifyRequest {
    ctx: Ctx;
    requestId: string;
  }
}

export interface AppOptions {
  db: Db;
  seed?: boolean;
  jwtSecret?: string;
  logger?: boolean;
  relay?: boolean;
  allowDevLogin?: boolean;
}

export async function buildApp(opts: AppOptions) {
  const { db } = opts;
  await migrate(db);
  const reg = new Registry(db);
  await reg.load();
  const svc = new RecordService(reg);
  await install(db, reg);
  if (opts.seed !== false) await seedDemo(db, reg, svc);
  await reg.load();

  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 5 * 1024 * 1024, genReqId: () => uuidv7() });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(jwt, { secret: opts.jwtSecret ?? process.env.JWT_SECRET ?? 'scos-dev-secret-change-me-0123456789' });
  const allowDevLogin = opts.allowDevLogin ?? process.env.SCOS_DEV_LOGIN !== 'false';

  /* ---------------------------------------------------------------- errors */
  app.setErrorHandler((err, req, reply) => {
    const e = err as Error & { statusCode?: number; validation?: unknown };
    if (e instanceof ApiError) {
      return reply
        .status(e.status)
        .type('application/problem+json')
        .send({ type: `https://scos.dev/problems/${e.code}`, title: e.message, status: e.status, code: e.code, errors: e.errors, request_id: req.id, ...e.extra });
    }
    const msg = String(e.message ?? e);
    if (/append-only/.test(msg)) return reply.status(403).send({ title: 'Audit records are immutable', code: 'audit_immutable', status: 403, request_id: req.id });
    if (/duplicate key/.test(msg)) return reply.status(409).send({ title: 'Duplicate value', code: 'conflict', status: 409, request_id: req.id });
    req.log?.error?.(e);
    return reply.status(e.statusCode ?? 500).type('application/problem+json').send({ title: e.statusCode ? msg : 'Unexpected error', detail: process.env.NODE_ENV === 'production' ? undefined : msg, status: e.statusCode ?? 500, code: 'internal', request_id: req.id });
  });

  /* ---------------------------------------------------------------- auth */
  const userCache = new Map<string, { at: number; p: Principal }>();
  async function principalFor(id: string): Promise<Principal> {
    const hit = userCache.get(id);
    if (hit && Date.now() - hit.at < 15000) return hit.p;
    const { rows } = await db.query<{ id: string; name: string; email: string; roles: string[]; manager_id: string | null; account_id: string | null; kind: string; active: boolean; legal_entity_ids: string[] }>(
      'select * from users where id=$1',
      [id],
    );
    const u = rows[0];
    if (!u || !u.active) throw new ApiError(401, 'unauthenticated', 'Session expired');
    const team = await db.query<{ id: string }>('with recursive t as (select id from users where manager_id=$1 union select u.id from users u join t on u.manager_id=t.id) select id from t', [id]);
    const p: Principal = { id: u.id, name: u.name, email: u.email, roles: u.roles, managerId: u.manager_id, accountId: u.account_id, teamIds: team.rows.map((r) => r.id), kind: u.kind as Principal['kind'], legalEntityIds: u.legal_entity_ids };
    userCache.set(id, { at: Date.now(), p });
    return p;
  }

  app.addHook('onRequest', async (req) => {
    req.requestId = (req.headers['x-request-id'] as string) || req.id;
  });

  const publicPaths = ['/api/v1/auth/login', '/api/v1/auth/demo-users', '/health/live', '/health/ready', '/api/v1/openapi.json'];
  app.addHook('preHandler', async (req) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || publicPaths.includes(path)) return;
    let sub: string;
    try {
      const tok = (await req.jwtVerify()) as { sub: string };
      sub = tok.sub;
    } catch {
      throw new ApiError(401, 'unauthenticated', 'Sign in required');
    }
    const principal = await principalFor(sub);
    req.ctx = { db, principal, perms: reg.perms(principal.roles), requestId: req.requestId, channel: (req.headers['x-scos-channel'] as string) || 'web', accessLog: [] };
  });
  app.addHook('onResponse', async (req) => {
    if (req.ctx?.accessLog.length) await flushAccessLog(db, req.ctx).catch(() => {});
  });

  const tx = <T>(fn: (q: Q) => Promise<T>) => db.tx(fn);
  const requireAdmin = (ctx: Ctx) => {
    if (!ctx.perms.admin) throw deny(ctx, 'configure', 'Admin permission required');
  };

  /* ------------------------------------------------------- idempotency */
  async function idempotent(req: FastifyRequest, reply: FastifyReply, fn: () => Promise<unknown>) {
    const key = req.headers['idempotency-key'] as string | undefined;
    if (!key) return fn();
    const { rows } = await db.query<{ response: unknown; status: number }>("select response, status from idempotency_keys where key=$1 and principal_id=$2 and created_at > now() - interval '24 hours'", [key, req.ctx.principal.id]);
    if (rows[0]) {
      reply.header('idempotent-replay', 'true');
      return reply.status(rows[0].status).send(rows[0].response);
    }
    const res = await fn();
    await db.query('insert into idempotency_keys (key, principal_id, response, status) values ($1,$2,$3,$4) on conflict do nothing', [key, req.ctx.principal.id, JSON.stringify(res), reply.statusCode || 200]);
    return res;
  }

  /* ------------------------------------------------------- presentation */
  async function refsFor(q: Q, ctx: Ctx, def: ObjectDef, recs: RecordRow[]) {
    const ids = new Set<string>();
    const uids = new Set<string>();
    for (const r of recs) {
      if (r.owner_id) uids.add(r.owner_id);
      for (const f of def.fields) {
        const v = r.data[f.key];
        if (typeof v !== 'string') continue;
        if (f.type === 'lookup') ids.add(v);
        if (f.type === 'user') uids.add(v);
      }
    }
    const refs: Record<string, { name: string; object?: string; number?: string | null; color?: string; status?: string | null }> = {};
    if (ids.size) {
      const { rows } = await q.query<{ id: string; name: string; object_api_name: string; number: string | null; status: string | null }>('select id, name, object_api_name, number, status from records where id = any($1::uuid[])', [[...ids]]);
      for (const r of rows) refs[r.id] = { name: r.name, object: r.object_api_name, number: r.number, status: r.status };
    }
    if (uids.size) {
      const { rows } = await q.query<{ id: string; name: string; avatar_color: string }>('select id, name, avatar_color from users where id = any($1::uuid[])', [[...uids]]);
      for (const r of rows) refs[r.id] = { name: r.name, object: 'user', color: r.avatar_color };
    }
    return refs;
  }

  function present(ctx: Ctx, def: ObjectDef, r: RecordRow) {
    const s = svc.shape(ctx, def, r);
    return {
      id: s.id,
      object: s.object_api_name,
      number: s.number,
      name: s.name,
      status: s.status,
      owner_id: s.owner_id,
      version: s.version,
      workflow_version: s.workflow_version,
      pending_approval_id: s.pending_approval_id,
      created_at: s.created_at,
      updated_at: s.updated_at,
      data: s.data,
    };
  }

  function presentDef(ctx: Ctx, def: ObjectDef) {
    const fields = def.fields.map((f) => ({ ...f, restricted: !canSeeField(ctx.perms, f) }));
    return { ...def, fields, version: reg.version(def.apiName) };
  }

  /* ================================================================ routes */

  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async () => {
    await db.query('select 1');
    return { status: 'ok', db: db.kind };
  });
  app.get('/api/v1/openapi.json', async () => buildOpenApi(reg.all()));

  /* ---------- auth ---------- */
  app.get('/api/v1/auth/demo-users', async () => {
    if (!allowDevLogin) throw forbidden('Dev login disabled — use SSO');
    const { rows } = await db.query("select id, name, email, title, roles, avatar_color, kind from users where kind in ('user','portal') and active order by kind, name");
    return rows;
  });
  app.post('/api/v1/auth/login', async (req) => {
    if (!allowDevLogin) throw forbidden('Dev login disabled — use SSO (KRN-AUTH-01)');
    const { email } = (req.body ?? {}) as { email?: string };
    const { rows } = await db.query<{ id: string; kind: string }>('select id, kind from users where lower(email)=lower($1) and active', [email ?? '']);
    if (!rows[0] || rows[0].kind === 'service') throw new ApiError(401, 'invalid_login', 'Unknown user');
    const token = app.jwt.sign({ sub: rows[0].id, realm: rows[0].kind === 'portal' ? 'portal' : 'internal' }, { expiresIn: '12h' });
    const ctx: Ctx = { db, principal: await principalFor(rows[0].id), perms: reg.perms([]), requestId: req.id, channel: 'web', accessLog: [] };
    await db.tx((q) => audit(q, ctx, { action: 'login', meta: { realm: rows[0].kind === 'portal' ? 'portal' : 'internal' } }));
    return { token };
  });
  app.get('/api/v1/auth/me', async (req) => {
    const { principal, perms } = req.ctx;
    const objects: Record<string, Record<string, string>> = {};
    for (const d of reg.all())
      objects[d.apiName] = Object.fromEntries((['read', 'create', 'update', 'delete', 'transition', 'export'] as const).map((a) => [a, perms.scope(d.apiName, a)]));
    const { rows } = await db.query('select title, avatar_color, kind from users where id=$1', [principal.id]);
    const roles = principal.roles.map((r) => reg.role(r)).filter(Boolean) as RoleDef[];
    return { ...principal, ...rows[0], admin: perms.admin, portal: perms.portal, fieldClasses: [...perms.fieldClasses], objects, roleDefs: roles.map((r) => ({ key: r.key, label: r.label, home: r.home, color: r.color })) };
  });

  /* ---------- directory ---------- */
  app.get('/api/v1/users', async (req) => {
    const { rows } = await db.query("select id, name, email, title, avatar_color, roles, manager_id, kind, active from users where kind <> 'service' order by name");
    if (req.ctx.perms.portal) return rows.filter((r) => r.id === req.ctx.principal.id);
    return rows;
  });
  app.get('/api/v1/entities', async () => (await db.query('select id, name, legal_name, country, state, base_currency, fy_start_month, gstin from legal_entities order by created_at')).rows);

  /* ---------- metadata ---------- */
  app.get('/api/v1/meta/objects', async (req) => {
    const ctx = req.ctx;
    return reg
      .all()
      .filter((d) => ctx.perms.admin || ctx.perms.scope(d.apiName, 'read') !== 'none')
      .map((d) => presentDef(ctx, d));
  });
  app.get('/api/v1/meta/objects/:api', async (req) => {
    const { api } = req.params as { api: string };
    const def = reg.get(api);
    if (!req.ctx.perms.admin && req.ctx.perms.scope(api, 'read') === 'none') throw deny(req.ctx, 'read', `No access to ${api}`, api);
    const out: Record<string, unknown> = { published: presentDef(req.ctx, def), version: reg.version(api) };
    if (req.ctx.perms.admin) {
      const { rows } = await db.query<{ draft: ObjectDef | null; is_system: boolean }>('select draft, is_system from object_defs where api_name=$1', [api]);
      out.draft = rows[0]?.draft;
      out.isSystem = rows[0]?.is_system;
      const counts = await db.query<{ c: number; v: number }>('select count(*)::int c, coalesce(min(workflow_version), 0)::int v from records where object_api_name=$1 and archived_at is null', [api]);
      out.recordCount = counts.rows[0].c;
    }
    return out;
  });
  app.post('/api/v1/meta/objects', async (req) => {
    requireAdmin(req.ctx);
    const body = req.body as { label: string };
    if (!body?.label?.trim()) throw new ApiError(422, 'validation_failed', 'Label is required');
    const def = await tx((q) => meta.createObject(q, req.ctx, reg, body as never));
    await reg.load();
    return presentDef(req.ctx, def);
  });
  app.put('/api/v1/meta/objects/:api/draft', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    reg.get(api);
    const def = req.body as ObjectDef;
    def.apiName = api;
    return tx((q) => meta.saveDraft(q, req.ctx, reg, def));
  });
  app.delete('/api/v1/meta/objects/:api/draft', async (req) => {
    requireAdmin(req.ctx);
    await meta.discardDraft(db, (req.params as { api: string }).api);
    return { ok: true };
  });
  app.post('/api/v1/meta/objects/:api/publish', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    const { note, definition } = (req.body ?? {}) as { note?: string; definition?: ObjectDef };
    const r = await tx((q) => meta.publish(q, req.ctx, reg, api, note, definition));
    await reg.load();
    return r;
  });
  app.post('/api/v1/meta/objects/:api/rollback', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    const { version } = req.body as { version: number };
    const r = await tx((q) => meta.rollback(q, req.ctx, reg, api, Number(version)));
    await reg.load();
    return r;
  });
  app.get('/api/v1/meta/objects/:api/versions', async (req) => {
    requireAdmin(req.ctx);
    return meta.versions(db, (req.params as { api: string }).api);
  });
  app.get('/api/v1/meta/objects/:api/versions/:v', async (req) => {
    requireAdmin(req.ctx);
    const { api, v } = req.params as { api: string; v: string };
    const { rows } = await db.query<{ definition: ObjectDef }>('select definition from config_versions where object_api_name=$1 and version=$2', [api, Number(v)]);
    if (!rows[0]) throw notFound('Version');
    const prev = await db.query<{ definition: ObjectDef }>('select definition from config_versions where object_api_name=$1 and version=$2', [api, Number(v) - 1]);
    return { definition: rows[0].definition, diff: diffDefs(prev.rows[0]?.definition ?? null, rows[0].definition) };
  });
  app.post('/api/v1/meta/objects/:api/diff', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    return diffDefs(reg.get(api), req.body as ObjectDef);
  });
  app.get('/api/v1/meta/objects/:api/references', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    const { field } = req.query as { field?: string };
    return findReferences(reg.all(), api, field);
  });
  app.delete('/api/v1/meta/objects/:api', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    const { rows } = await db.query<{ is_system: boolean }>('select is_system from object_defs where api_name=$1', [api]);
    if (!rows[0]) throw notFound('Object');
    if (rows[0].is_system) throw new ApiError(422, 'system_object', 'Standard objects cannot be deleted');
    const refs = findReferences(reg.all(), api);
    if (refs.length) throw new ApiError(422, 'in_use', `Object is referenced by ${refs.map((r) => `${r.object} (${r.where})`).join(', ')}`);
    const c = await db.query<{ c: number }>('select count(*)::int c from records where object_api_name=$1 and archived_at is null', [api]);
    if (c.rows[0].c > 0) throw new ApiError(422, 'in_use', `Object has ${c.rows[0].c} records — archive them first`);
    await tx(async (q) => {
      await q.query('delete from object_defs where api_name=$1', [api]);
      await audit(q, req.ctx, { action: 'config.object.deleted', object: api });
    });
    await reg.load();
    return { ok: true };
  });
  app.get('/api/v1/meta/field-types', async () => FIELD_TYPES);
  app.get('/api/v1/meta/functions', async () => FUNCTION_DOCS);
  app.post('/api/v1/meta/expr/check', async (req) => {
    const { expr, object, recordId, sample } = req.body as { expr: string; object?: string; recordId?: string; sample?: Record<string, unknown> };
    const r = check(expr ?? '');
    if (!r.ok) return r;
    const unknown: string[] = [];
    if (object && reg.has(object)) {
      const def = reg.get(object);
      const known = new Set([...def.fields.map((f) => f.key), 'status', 'id', 'number', 'owner_id', 'name']);
      for (const i of r.identifiers) if (!known.has(i) && !i.startsWith('$')) unknown.push(i);
    }
    let value: unknown;
    let evalError: string | undefined;
    try {
      if (recordId && object) {
        const rec = await svc.get(db, req.ctx, object, recordId);
        value = evaluate(expr, await svc.buildCtx(db, req.ctx, reg.get(object), rec));
      } else if (sample) value = evaluate(expr, { ...sample, $tables: svc.tables() });
    } catch (e) {
      evalError = (e as Error).message;
    }
    return { ...r, unknown, value, evalError };
  });
  /** KRN-RULE-03: simulate a rule/condition over the last 90 days of records. */
  app.post('/api/v1/meta/objects/:api/simulate', async (req) => {
    requireAdmin(req.ctx);
    const { api } = req.params as { api: string };
    const { condition, kind } = req.body as { condition: string; kind?: 'validation' | 'automation' };
    const def = reg.get(api);
    const c = check(condition);
    if (!c.ok) throw new ApiError(422, 'invalid_expression', c.error);
    const { rows } = await db.query<RecordRow>("select * from records where object_api_name=$1 and archived_at is null and updated_at > now() - interval '90 days' order by updated_at desc limit 500", [api]);
    const hits: { id: string; name: string; status: string | null }[] = [];
    for (const r of rows) {
      const ctxv = await svc.buildCtx(db, req.ctx, def, r);
      const ok = test(condition, ctxv, true, false);
      if (kind === 'validation' ? !ok : ok) hits.push({ id: r.id, name: r.name, status: r.status });
    }
    return { evaluated: rows.length, matched: hits.length, label: kind === 'validation' ? 'would fail validation' : 'would trigger', sample: hits.slice(0, 25) };
  });
  app.get('/api/v1/meta/package', async (req) => {
    requireAdmin(req.ctx);
    await tx((q) => audit(q, req.ctx, { action: 'config.export' }));
    return meta.exportPackage(db);
  });
  app.post('/api/v1/meta/package/preview', async (req) => {
    requireAdmin(req.ctx);
    const pkg = req.body as { objects: { definition: ObjectDef }[] };
    return (pkg.objects ?? []).map((o) => ({ apiName: o.definition.apiName, exists: reg.has(o.definition.apiName), diff: diffDefs(reg.has(o.definition.apiName) ? reg.get(o.definition.apiName) : null, o.definition) }));
  });
  app.post('/api/v1/meta/package/import', async (req) => {
    requireAdmin(req.ctx);
    const pkg = req.body as { objects: { definition: ObjectDef }[] };
    const results = [];
    for (const o of pkg.objects ?? []) {
      const d = o.definition;
      if (!reg.has(d.apiName)) {
        await tx((q) => meta.installObject(q, d, false, req.ctx.principal.id));
        await reg.load();
        results.push({ apiName: d.apiName, action: 'created' });
      } else {
        const r = await tx((q) => meta.publish(q, req.ctx, reg, d.apiName, 'Imported package', d));
        await reg.load();
        results.push({ apiName: d.apiName, action: 'published', version: r.version });
      }
    }
    return results;
  });

  /* ---------- roles & users (admin) ---------- */
  app.get('/api/v1/admin/roles', async (req) => {
    if (!req.ctx.perms.admin && !req.ctx.principal.roles.includes('auditor')) throw deny(req.ctx, 'configure', 'Admin permission required');
    const { rows } = await db.query<{ key: string; def: RoleDef }>('select key, def from roles order by key');
    const counts = await db.query<{ r: string; c: number }>('select unnest(roles) r, count(*)::int c from users group by 1');
    const by = Object.fromEntries(counts.rows.map((r) => [r.r, r.c]));
    return rows.map((r) => ({ ...r.def, userCount: by[r.key] ?? 0 }));
  });
  app.put('/api/v1/admin/roles/:key', async (req) => {
    requireAdmin(req.ctx);
    const { key } = req.params as { key: string };
    const def = req.body as RoleDef;
    def.key = key;
    const existing = reg.role(key);
    if (existing?.system && (!def.admin || def.portal)) throw new ApiError(422, 'system_role', 'System roles must keep admin rights');
    await tx(async (q) => {
      await q.query('insert into roles (key, def) values ($1,$2) on conflict (key) do update set def=$2, updated_at=now()', [key, JSON.stringify(def)]);
      await audit(q, req.ctx, { action: 'permission.change', meta: { role: key }, before: existing ?? null, after: def });
    });
    await reg.load();
    userCache.clear();
    return def;
  });
  app.delete('/api/v1/admin/roles/:key', async (req) => {
    requireAdmin(req.ctx);
    const { key } = req.params as { key: string };
    if (reg.role(key)?.system) throw new ApiError(422, 'system_role', 'System roles cannot be deleted');
    const { rows } = await db.query<{ c: number }>('select count(*)::int c from users where $1 = any(roles)', [key]);
    if (rows[0].c) throw new ApiError(422, 'in_use', `${rows[0].c} user(s) still have this role`);
    await tx(async (q) => {
      await q.query('delete from roles where key=$1', [key]);
      await audit(q, req.ctx, { action: 'permission.change', meta: { role: key, deleted: true } });
    });
    await reg.load();
    return { ok: true };
  });
  app.patch('/api/v1/admin/users/:id', async (req) => {
    requireAdmin(req.ctx);
    const { id } = req.params as { id: string };
    const body = req.body as { roles?: string[]; active?: boolean; manager_id?: string | null; title?: string };
    const { rows } = await db.query<{ kind: string; roles: string[] }>('select kind, roles from users where id=$1', [id]);
    if (!rows[0]) throw notFound('User');
    if (body.roles) {
      for (const r of body.roles) if (!reg.role(r)) throw new ApiError(422, 'unknown_role', `Unknown role ${r}`);
      const portal = body.roles.some((r) => reg.role(r)?.portal);
      // §2.1: external portal users can never receive internal roles
      if ((rows[0].kind === 'portal') !== portal || (portal && body.roles.some((r) => !reg.role(r)?.portal)))
        throw new ApiError(422, 'realm_violation', 'Portal users can only hold portal roles, and internal users cannot hold portal roles');
    }
    await tx(async (q) => {
      await q.query('update users set roles=coalesce($2, roles), active=coalesce($3, active), manager_id=coalesce($4, manager_id), title=coalesce($5, title) where id=$1', [id, body.roles ?? null, body.active ?? null, body.manager_id ?? null, body.title ?? null]);
      await audit(q, req.ctx, { action: 'permission.change', meta: { user: id }, before: { roles: rows[0].roles }, after: body });
    });
    userCache.clear();
    return { ok: true };
  });
  app.post('/api/v1/admin/users', async (req) => {
    requireAdmin(req.ctx);
    const b = req.body as { name: string; email: string; title?: string; roles: string[] };
    if (!b?.name || !b?.email) throw new ApiError(422, 'validation_failed', 'Name and email are required');
    const id = uuidv7();
    const colors = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#06b6d4'];
    await tx(async (q) => {
      await q.query('insert into users (id, email, name, title, roles, avatar_color) values ($1,$2,$3,$4,$5,$6)', [id, b.email, b.name, b.title ?? null, b.roles ?? [], colors[Math.floor(Math.random() * colors.length)]]);
      await audit(q, req.ctx, { action: 'user.created', meta: { id, email: b.email, roles: b.roles } });
    });
    return { id };
  });

  /* ---------- records (generic, any object incl. custom: §10.1) ---------- */
  app.get('/api/v1/objects/:api/records', async (req) => {
    const { api } = req.params as { api: string };
    const def = reg.get(api);
    const ctx = req.ctx;
    if (svc.scope(ctx, api, 'read') === 'none') throw deny(ctx, 'read', `No read access to ${def.pluralLabel}`, api);
    const qs = req.query as Record<string, string>;
    const params: unknown[] = [api];
    const where = ['r.object_api_name = $1', 'r.archived_at is null', svc.readPredicate(ctx, api, params)];
    if (qs.q) {
      params.push(`%${qs.q}%`);
      where.push(`(r.name ilike $${params.length} or r.number ilike $${params.length})`);
    }
    // filter[field]=v | filter[field][op]=v  (eq, ne, gt, gte, lt, lte, in, like)
    for (const [k, v] of Object.entries(qs)) {
      const m = /^filter\[([a-z0-9_]+)\](?:\[(eq|ne|gt|gte|lt|lte|in|like)\])?$/.exec(k);
      if (!m) continue;
      const [, field, op = 'eq'] = m;
      const f = def.fields.find((x) => x.key === field);
      if (!['status', 'owner_id', 'number'].includes(field) && !f) throw new ApiError(400, 'bad_filter', `Unknown filter field ${field}`);
      if (f && !canSeeField(ctx.perms, f)) throw deny(ctx, 'read', `Cannot filter on restricted field ${field}`, api);
      const col = ['status', 'owner_id', 'number'].includes(field)
        ? `r.${field}${field === 'owner_id' ? '::text' : ''}`
        : f?.type === 'money'
          ? `((r.data->'${field}'->>'amount_minor')::numeric / 100)`
          : ['integer', 'decimal', 'percent', 'rollup', 'rating', 'duration'].includes(f!.type) || (f!.type === 'formula' && ['number', 'percent'].includes(f!.formulaType ?? ''))
            ? `(r.data->>'${field}')::numeric`
            : `(r.data->>'${field}')`;
      const sqlOp = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'ilike', in: 'in' }[op];
      if (op === 'in') {
        params.push(String(v).split(','));
        where.push(`${col}::text = any($${params.length}::text[])`);
      } else {
        params.push(op === 'like' ? `%${v}%` : v);
        where.push(`${col} ${sqlOp} $${params.length}${col.includes('::numeric') ? '::numeric' : ''}`);
      }
    }
    let order = 'r.updated_at desc';
    if (qs.sort) {
      const desc = qs.sort.startsWith('-');
      const key = qs.sort.replace(/^-/, '');
      const dir = desc ? 'desc' : 'asc';
      const f = def.fields.find((x) => x.key === key);
      if (['name', 'number', 'status', 'created_at', 'updated_at'].includes(key)) order = `r.${key} ${dir} nulls last`;
      else if (f && canSeeField(ctx.perms, f) && /^[a-z0-9_]+$/.test(key))
        order = `coalesce((r.data->'${key}'->>'amount_minor')::numeric, case when jsonb_typeof(r.data->'${key}') = 'number' then (r.data->>'${key}')::numeric end) ${dir} nulls last, r.data->>'${key}' ${dir} nulls last`;
    }
    const limit = Math.min(Number(qs.limit ?? 50), 500);
    const offset = Number(qs.cursor ?? 0);
    const totalQ = await db.query<{ c: number }>(`select count(*)::int as c from records r where ${where.join(' and ')}`, params);
    params.push(limit, offset);
    const { rows } = await db.query<RecordRow>(`select r.* from records r where ${where.join(' and ')} order by ${order}, r.id limit $${params.length - 1} offset $${params.length}`, params);
    const refs = await refsFor(db, ctx, def, rows);
    return { items: rows.map((r) => present(ctx, def, r)), total: totalQ.rows[0].c, nextCursor: offset + rows.length < totalQ.rows[0].c ? String(offset + rows.length) : null, refs };
  });

  app.post('/api/v1/objects/:api/records', async (req, reply) =>
    idempotent(req, reply, async () => {
      const { api } = req.params as { api: string };
      const rec = await tx((q) => svc.create(q, req.ctx, api, (req.body ?? {}) as Record<string, unknown>));
      reply.status(201);
      return present(req.ctx, reg.get(api), rec);
    }),
  );

  app.get('/api/v1/objects/:api/records/:id', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    const ctx = req.ctx;
    const def = reg.get(api);
    const rec = await svc.get(db, ctx, api, id);
    const [transitions, approvals, refs] = await Promise.all([svc.availableTransitions(db, ctx, rec), approvalDetails(db, id), refsFor(db, ctx, def, [rec])]);
    const canUpdate = svc.scope(ctx, api, 'update') !== 'none';
    const canDelete = svc.scope(ctx, api, 'delete') !== 'none';
    const wf = await reg.workflowFor(db, api, rec.workflow_version);
    const state = wf?.states.find((s) => s.key === rec.status);
    if (ctx.perms.portal) await db.tx((q) => audit(q, ctx, { action: 'portal.view', object: api, recordId: id, recordName: rec.name }));
    return {
      record: present(ctx, def, rec),
      refs,
      transitions: transitions.map((t) => ({ key: t.key, label: t.label, to: t.to, variant: t.variant, allowed: t.allowed, reason: t.reason, requireComment: t.requireComment, requiredFields: t.requiredFields, approvalPolicy: t.approvalPolicy })),
      approvals: approvals.filter((a) => !ctx.perms.portal),
      workflow: wf ? { states: wf.states, current: state } : null,
      permissions: { update: canUpdate && !state?.locked && !rec.pending_approval_id, delete: canDelete && !state?.locked, locked: !!state?.locked },
    };
  });

  app.patch('/api/v1/objects/:api/records/:id', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    const ifMatch = req.headers['if-match'];
    const rec = await tx((q) => svc.update(q, req.ctx, api, id, (req.body ?? {}) as Record<string, unknown>, { expectedVersion: ifMatch ? Number(ifMatch) : undefined }));
    return present(req.ctx, reg.get(api), rec);
  });

  app.delete('/api/v1/objects/:api/records/:id', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    await tx((q) => svc.remove(q, req.ctx, api, id));
    return { ok: true };
  });

  app.post('/api/v1/objects/:api/records/:id/actions/:key', async (req, reply) =>
    idempotent(req, reply, async () => {
      const { api, id, key } = req.params as { api: string; id: string; key: string };
      const { comment, values } = (req.body ?? {}) as { comment?: string; values?: Record<string, unknown> };
      const r = await tx((q) => svc.transition(q, req.ctx, api, id, key, { comment, values }));
      return { record: present(req.ctx, reg.get(api), r.record), approval: r.approval ? { id: r.approval.id, status: r.approval.status } : null };
    }),
  );

  app.get('/api/v1/objects/:api/records/:id/timeline', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    await svc.get(db, req.ctx, api, id);
    const def = reg.get(api);
    const hidden = new Set(def.fields.filter((f) => !canSeeField(req.ctx.perms, f)).map((f) => f.key));
    const strip = (o: unknown) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o as object).filter(([k]) => !hidden.has(k))) : o);
    const { rows: auditRows } = await db.query<{ id: number; at: string; action: string; before: unknown; after: unknown; meta: unknown; actor_name: string; actor_color: string; on_behalf_name: string | null; channel: string }>(
      `select a.id, a.at, a.action, a.before, a.after, a.meta, a.channel, u.name as actor_name, u.avatar_color as actor_color, ob.name as on_behalf_name
         from audit_log a left join users u on u.id=a.actor_id left join users ob on ob.id=a.on_behalf_of where a.record_id=$1 order by a.id desc limit 200`,
      [id],
    );
    const { rows: comments } = await db.query(`select c.id, c.body, c.created_at as at, u.name as actor_name, u.avatar_color as actor_color from comments c join users u on u.id=c.author_id where record_id=$1 order by c.created_at desc`, [id]);
    return {
      events: auditRows.map((r) => ({ ...r, before: strip(r.before), after: strip(r.after), kind: 'audit' })),
      comments: comments.map((c) => ({ ...c, kind: 'comment' })),
    };
  });

  app.post('/api/v1/objects/:api/records/:id/comments', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    const { body } = req.body as { body: string };
    if (!body?.trim()) throw new ApiError(422, 'validation_failed', 'Comment is empty');
    const rec = await svc.get(db, req.ctx, api, id);
    const cid = uuidv7();
    await tx(async (q) => {
      await q.query('insert into comments (id, record_id, author_id, body) values ($1,$2,$3,$4)', [cid, id, req.ctx.principal.id, body.slice(0, 5000)]);
      await audit(q, req.ctx, { action: 'comment', object: api, recordId: id, recordName: rec.name, meta: { comment_id: cid } });
      // @mentions → notifications
      const mentions = [...body.matchAll(/@([A-Za-z]+(?: [A-Za-z]+)?)/g)].map((m) => m[1].toLowerCase());
      if (mentions.length) {
        const { rows } = await q.query<{ id: string; name: string }>('select id, name from users');
        const ids = rows.filter((u) => mentions.some((m) => u.name.toLowerCase().startsWith(m))).map((u) => u.id);
        for (const uid of ids)
          if (await svc.userCanRead(q, uid, rec))
            await q.query('insert into notifications (id, user_id, kind, title, body, link) values ($1,$2,$3,$4,$5,$6)', [uuidv7(), uid, 'mention', `${req.ctx.principal.name} mentioned you on ${rec.name}`, body.slice(0, 200), `/o/${api}/${id}`]);
      }
    });
    return { id: cid };
  });

  app.get('/api/v1/objects/:api/records/:id/related', async (req) => {
    const { api, id } = req.params as { api: string; id: string };
    await svc.get(db, req.ctx, api, id);
    const out = [];
    for (const d of reg.all()) {
      const links = d.fields.filter((f) => f.type === 'lookup' && f.lookupObject === api && canSeeField(req.ctx.perms, f));
      if (!links.length || svc.scope(req.ctx, d.apiName, 'read') === 'none') continue;
      const params: unknown[] = [d.apiName, id];
      const pred = svc.readPredicate(req.ctx, d.apiName, params);
      const { rows } = await db.query<RecordRow>(
        `select r.* from records r where r.object_api_name=$1 and r.archived_at is null and (${links.map((l) => `r.data->>'${l.key}' = $2`).join(' or ')}) and ${pred} order by r.created_at desc limit 50`,
        params,
      );
      if (!rows.length && d.apiName === api) continue;
      out.push({ object: d.apiName, label: d.pluralLabel, icon: d.icon, color: d.color, via: links.map((l) => l.key), total: rows.length, items: rows.map((r) => present(req.ctx, d, r)), refs: await refsFor(db, req.ctx, d, rows) });
    }
    return out.filter((r) => r.total > 0 || ['contact', 'opportunity', 'project', 'milestone', 'invoice', 'time_entry', 'estimate_line', 'quote', 'resource_request', 'booking', 'raid_item'].includes(r.object));
  });

  app.get('/api/v1/objects/:api/lookup', async (req) => {
    const { api } = req.params as { api: string };
    if (svc.scope(req.ctx, api, 'read') === 'none') return [];
    const { q: term } = req.query as { q?: string };
    const params: unknown[] = [api];
    const pred = svc.readPredicate(req.ctx, api, params);
    params.push(`%${term ?? ''}%`);
    const { rows } = await db.query(`select id, name, number, status from records r where object_api_name=$1 and archived_at is null and ${pred} and (name ilike $${params.length} or number ilike $${params.length}) order by name limit 20`, params);
    return rows;
  });

  /** CSV export (KRN-FORM-04) — requires `export`, audited, sensitive fields excluded. */
  app.get('/api/v1/objects/:api/export.csv', async (req, reply) => {
    const { api } = req.params as { api: string };
    const def = reg.get(api);
    if (req.ctx.perms.scope(api, 'export') === 'none') throw deny(req.ctx, 'export', `No export permission on ${def.pluralLabel}`, api);
    const params: unknown[] = [api];
    const pred = svc.readPredicate(req.ctx, api, params);
    const { rows } = await db.query<RecordRow>(`select r.* from records r where object_api_name=$1 and archived_at is null and ${pred} order by created_at`, params);
    const fields = svc.visibleFields(req.ctx, def);
    const esc = (v: unknown) => {
      let s = v == null ? '' : typeof v === 'object' ? ('amount_minor' in (v as object) ? String((v as { amount_minor: number }).amount_minor / 100) : JSON.stringify(v)) : String(v);
      if (/^[=+\-@]/.test(s)) s = `'${s}`; // CSV injection guard
      return `"${s.replace(/"/g, '""')}"`;
    };
    const csv = [['id', 'number', 'name', 'status', ...fields.map((f) => f.key)].map(esc).join(','), ...rows.map((r) => [r.id, r.number, r.name, r.status, ...fields.map((f) => r.data[f.key])].map(esc).join(','))].join('\n');
    await tx((q) => audit(q, req.ctx, { action: 'export', object: api, meta: { rows: rows.length, fields: fields.length } }));
    req.ctx.accessLog.push({ action: 'export', object: api, decision: 'allow', reason: `${rows.length} rows` });
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${api}.csv"`);
    return csv;
  });

  /* ---------- approvals ---------- */
  app.get('/api/v1/approvals/inbox', async (req) => {
    const rows = (await inbox(db, req.ctx.principal.id)) as (Record<string, unknown> & { object_api_name: string; data: Record<string, unknown> })[];
    return rows.map((r) => {
      const def = reg.get(r.object_api_name);
      const data = Object.fromEntries(Object.entries(r.data).filter(([k]) => {
        const f = def.fields.find((x) => x.key === k);
        return f && canSeeField(req.ctx.perms, f);
      }));
      return { ...r, data, object_label: def.label, object_icon: def.icon, object_color: def.color, metrics: def.metrics ?? [] };
    });
  });
  app.post('/api/v1/approvals/tasks/:id/decide', async (req, reply) =>
    idempotent(req, reply, async () => {
      const { id } = req.params as { id: string };
      const { decision, comment } = req.body as { decision: 'approve' | 'reject'; comment?: string };
      if (!['approve', 'reject'].includes(decision)) throw new ApiError(422, 'validation_failed', 'decision must be approve or reject');
      return tx((q) => decide(svc, q, req.ctx, id, decision, comment, req.ctx.channel));
    }),
  );
  app.post('/api/v1/approvals/bulk', async (req) => {
    const { taskIds, decision, comment } = req.body as { taskIds: string[]; decision: 'approve' | 'reject'; comment?: string };
    const results = [];
    for (const t of taskIds ?? []) {
      try {
        results.push({ id: t, ...(await tx((q) => decide(svc, q, req.ctx, t, decision, comment, 'web-bulk'))) });
      } catch (e) {
        results.push({ id: t, error: (e as Error).message });
      }
    }
    return results;
  });
  app.get('/api/v1/approvals/requested', async (req) => {
    const { rows } = await db.query(
      `select a.id, a.status, a.requested_at, a.completed_at, a.policy->>'name' as policy_name, a.policy->>'transitionLabel' as transition_label, r.id as record_id, r.name as record_name, r.object_api_name
         from approvals a join records r on r.id=a.record_id where a.requested_by=$1 order by a.requested_at desc limit 50`,
      [req.ctx.principal.id],
    );
    return rows;
  });
  app.get('/api/v1/delegations', async (req) => (await db.query('select d.*, u.name as to_name from delegations d join users u on u.id=d.to_user where from_user=$1 order by starts_on desc', [req.ctx.principal.id])).rows);
  app.post('/api/v1/delegations', async (req) => {
    const b = req.body as { to_user: string; starts_on: string; ends_on: string };
    // KRN-AUTHZ-05: delegate must have equal or higher authority (holds every role of the delegator)
    const { rows } = await db.query<{ roles: string[] }>('select roles from users where id=$1', [b.to_user]);
    if (!rows[0]) throw notFound('User');
    if (!req.ctx.principal.roles.every((r) => rows[0].roles.includes(r) || ['exec', 'system_admin'].some((x) => rows[0].roles.includes(x))))
      throw new ApiError(422, 'insufficient_authority', 'Delegate must hold equal or higher authority');
    const id = uuidv7();
    await tx(async (q) => {
      await q.query('insert into delegations (id, from_user, to_user, starts_on, ends_on) values ($1,$2,$3,$4,$5)', [id, req.ctx.principal.id, b.to_user, b.starts_on, b.ends_on]);
      await audit(q, req.ctx, { action: 'delegation.created', meta: b });
    });
    return { id };
  });

  /* ---------- notifications ---------- */
  app.get('/api/v1/notifications', async (req) => {
    const { rows } = await db.query('select * from notifications where user_id=$1 order by created_at desc limit 50', [req.ctx.principal.id]);
    const unread = await db.query<{ c: number }>('select count(*)::int c from notifications where user_id=$1 and read_at is null', [req.ctx.principal.id]);
    return { items: rows, unread: unread.rows[0].c };
  });
  app.post('/api/v1/notifications/read-all', async (req) => {
    await db.query('update notifications set read_at=now() where user_id=$1 and read_at is null', [req.ctx.principal.id]);
    return { ok: true };
  });
  app.post('/api/v1/notifications/:id/read', async (req) => {
    await db.query('update notifications set read_at=now() where id=$1 and user_id=$2', [(req.params as { id: string }).id, req.ctx.principal.id]);
    return { ok: true };
  });

  /* ---------- search (KRN-SRCH-01) ---------- */
  app.get('/api/v1/search', async (req) => {
    const { q: term } = req.query as { q?: string };
    if (!term || term.trim().length < 2) return [];
    const parts: string[] = [];
    const params: unknown[] = [`%${term.trim()}%`];
    for (const d of reg.all()) {
      if (svc.scope(req.ctx, d.apiName, 'read') === 'none') continue;
      params.push(d.apiName);
      const idx = params.length;
      const pred = svc.readPredicate(req.ctx, d.apiName, params);
      parts.push(`(select r.id, r.object_api_name, r.name, r.number, r.status, r.updated_at from records r where r.object_api_name=$${idx} and r.archived_at is null and ${pred} and (r.name ilike $1 or r.number ilike $1) order by r.updated_at desc limit 6)`);
    }
    if (!parts.length) return [];
    const { rows } = await db.query<{ object_api_name: string }>(`${parts.join(' union all ')}`, params);
    return rows.slice(0, 40).map((r) => ({ ...r, label: reg.get(r.object_api_name).label, icon: reg.get(r.object_api_name).icon, color: reg.get(r.object_api_name).color }));
  });

  /* ---------- analytics (certified metrics + widgets) ---------- */
  async function runQuery(ctx: Ctx, w: { object: string; aggregate: 'count' | 'sum' | 'avg' | 'min' | 'max'; field?: string; groupBy?: string; filter?: string; limit?: number }) {
    const def = reg.get(w.object);
    if (svc.scope(ctx, w.object, 'read') === 'none') return { restricted: true, value: null, groups: [] };
    for (const k of [w.field, w.groupBy]) {
      const f = k ? def.fields.find((x) => x.key === k) : null;
      if (f && !canSeeField(ctx.perms, f)) return { restricted: true, value: null, groups: [] };
    }
    const params: unknown[] = [w.object];
    const pred = svc.readPredicate(ctx, w.object, params);
    const { rows } = await db.query<RecordRow>(`select r.* from records r where object_api_name=$1 and archived_at is null and ${pred}`, params);
    const filtered = rows.filter((r) => !w.filter || test(w.filter, { ...r.data, status: r.status, owner_id: r.owner_id, id: r.id }, true, false));
    let currency: string | undefined;
    const num = (r: RecordRow) => {
      if (w.aggregate === 'count') return 1;
      const v = r.data[w.field ?? ''];
      if (v && typeof v === 'object' && 'amount_minor' in v) {
        currency = currency ?? (v as unknown as { currency: string }).currency;
        const m = v as { amount_minor: number; currency: string };
        // naive FX for reporting in INR (Phase 8 brings FX translation)
        return (m.amount_minor / 100) * (m.currency === 'USD' ? 85 : m.currency === 'GBP' ? 108 : m.currency === 'EUR' ? 92 : m.currency === 'AED' ? 23 : 1);
      }
      return Number(v ?? NaN);
    };
    const agg = (rs: RecordRow[]) => {
      const vals = rs.map(num).filter((n) => !Number.isNaN(n));
      switch (w.aggregate) {
        case 'count':
          return rs.length;
        case 'sum':
          return vals.reduce((s, n) => s + n, 0);
        case 'avg':
          return vals.length ? vals.reduce((s, n) => s + n, 0) / vals.length : 0;
        case 'min':
          return vals.length ? Math.min(...vals) : 0;
        case 'max':
          return vals.length ? Math.max(...vals) : 0;
      }
    };
    const field = w.field ? def.fields.find((f) => f.key === w.field) : undefined;
    const isMoney = !!currency || field?.type === 'money' || field?.formulaType === 'money';
    const lineage = { metric: `${w.aggregate}(${w.object}.${w.field ?? '*'})`, filter: w.filter ?? null, records: filtered.length, sampleIds: filtered.slice(0, 20).map((r) => r.id) };
    if (!w.groupBy) return { value: agg(filtered), isMoney, currency: isMoney ? 'INR' : undefined, lineage };
    const groups = new Map<string, RecordRow[]>();
    for (const r of filtered) {
      const g = w.groupBy === 'status' ? r.status : r.data[w.groupBy];
      const key = Array.isArray(g) ? g.join(', ') : g == null ? '—' : String(g);
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const gf = def.fields.find((f) => f.key === w.groupBy);
    let labels: Record<string, { label: string; color?: string }> = {};
    if (w.groupBy === 'status') labels = Object.fromEntries((def.workflow?.states ?? []).map((s) => [s.key, { label: s.label, color: s.color }]));
    else if (gf?.options) labels = Object.fromEntries(gf.options.map((o) => [o.value, { label: o.label, color: o.color }]));
    else if (gf?.type === 'lookup' || gf?.type === 'user') {
      const ids = [...groups.keys()].filter((k) => k !== '—');
      const { rows: names } = gf.type === 'lookup' ? await db.query<{ id: string; name: string }>('select id, name from records where id = any($1::uuid[])', [ids]) : await db.query<{ id: string; name: string }>('select id, name from users where id = any($1::uuid[])', [ids]);
      labels = Object.fromEntries(names.map((n) => [n.id, { label: n.name }]));
    }
    const order = w.groupBy === 'status' ? (def.workflow?.states ?? []).map((s) => s.key) : gf?.options?.map((o) => o.value) ?? [];
    const out = [...groups.entries()].map(([k, rs]) => ({ key: k, label: labels[k]?.label ?? k, color: labels[k]?.color, value: agg(rs), count: rs.length }));
    out.sort((a, b) => (order.length ? (order.indexOf(a.key) + 1 || 999) - (order.indexOf(b.key) + 1 || 999) : b.value - a.value));
    return { groups: out.slice(0, w.limit ?? 12), isMoney, currency: isMoney ? 'INR' : undefined, lineage };
  }
  app.post('/api/v1/analytics/query', async (req) => runQuery(req.ctx, req.body as never));
  app.get('/api/v1/dashboards', async (req) => {
    const { rows } = await db.query<{ id: string; name: string; roles: string[]; owner_id: string; widgets: unknown[] }>('select * from dashboards order by created_at');
    return rows.filter((b) => req.ctx.perms.admin || b.owner_id === req.ctx.principal.id || b.roles.some((r) => req.ctx.principal.roles.includes(r)));
  });
  app.post('/api/v1/dashboards', async (req) => {
    const b = req.body as { name: string; widgets?: unknown[]; roles?: string[] };
    const id = uuidv7();
    await db.query('insert into dashboards (id, name, owner_id, roles, widgets) values ($1,$2,$3,$4,$5)', [id, b.name || 'Untitled dashboard', req.ctx.principal.id, b.roles ?? [], JSON.stringify(b.widgets ?? [])]);
    return { id };
  });
  app.put('/api/v1/dashboards/:id', async (req) => {
    const { id } = req.params as { id: string };
    const b = req.body as { name: string; widgets: unknown[]; roles?: string[] };
    const { rows } = await db.query<{ owner_id: string }>('select owner_id from dashboards where id=$1', [id]);
    if (!rows[0]) throw notFound('Dashboard');
    if (rows[0].owner_id !== req.ctx.principal.id && !req.ctx.perms.admin) throw deny(req.ctx, 'update', 'Only the owner can edit this dashboard');
    await db.query('update dashboards set name=$2, widgets=$3, roles=coalesce($4, roles), updated_at=now() where id=$1', [id, b.name, JSON.stringify(b.widgets), b.roles ?? null]);
    return { ok: true };
  });
  app.delete('/api/v1/dashboards/:id', async (req) => {
    const { id } = req.params as { id: string };
    const { rows } = await db.query<{ owner_id: string }>('select owner_id from dashboards where id=$1', [id]);
    if (!rows[0]) throw notFound('Dashboard');
    if (rows[0].owner_id !== req.ctx.principal.id && !req.ctx.perms.admin) throw deny(req.ctx, 'delete', 'Only the owner can delete this dashboard');
    await db.query('delete from dashboards where id=$1', [id]);
    return { ok: true };
  });

  /* ---------- audit, events, access log ---------- */
  const canAudit = (ctx: Ctx) => ctx.perms.admin || ctx.principal.roles.includes('auditor') || ctx.principal.roles.includes('controller');
  app.get('/api/v1/audit', async (req) => {
    if (!canAudit(req.ctx)) throw deny(req.ctx, 'read', 'Audit explorer requires admin, auditor or controller');
    const qs = req.query as { object?: string; action?: string; actor?: string; limit?: string; before?: string };
    const params: unknown[] = [];
    const where = ['true'];
    if (qs.object) where.push(`a.object_api_name = $${params.push(qs.object)}`);
    if (qs.action) where.push(`a.action ilike $${params.push(`${qs.action}%`)}`);
    if (qs.actor) where.push(`a.actor_id = $${params.push(qs.actor)}`);
    if (qs.before) where.push(`a.id < $${params.push(Number(qs.before))}`);
    params.push(Math.min(Number(qs.limit ?? 100), 500));
    const { rows } = await db.query(
      `select a.id, a.at, a.day, a.action, a.object_api_name, a.record_id, a.record_name, a.before, a.after, a.meta, a.channel, a.request_id, a.hash, a.prev_hash, u.name as actor_name, u.avatar_color as actor_color, ob.name as on_behalf_name
         from audit_log a left join users u on u.id=a.actor_id left join users ob on ob.id=a.on_behalf_of where ${where.join(' and ')} order by a.id desc limit $${params.length}`,
      params,
    );
    return rows;
  });
  app.get('/api/v1/audit/verify', async (req) => {
    if (!canAudit(req.ctx)) throw deny(req.ctx, 'read', 'Audit verification requires admin or auditor');
    const { day } = req.query as { day?: string };
    const { rows } = await db.query<{ day: string }>("select distinct to_char(day, 'YYYY-MM-DD') as day from audit_log order by 1 desc limit 31");
    const days = day ? [day] : rows.map((r) => r.day);
    const out = [];
    for (const d of days) out.push({ day: d, ...(await verifyAuditChain(db, d)) });
    return out;
  });
  app.get('/api/v1/events', async (req) => {
    if (!canAudit(req.ctx)) throw deny(req.ctx, 'read', 'Event log requires admin');
    const { rows } = await db.query('select o.*, u.name as actor_name from outbox o left join users u on u.id=o.actor order by occurred_at desc limit 200');
    return rows;
  });
  app.get('/api/v1/access-log', async (req) => {
    if (!canAudit(req.ctx)) throw deny(req.ctx, 'read', 'Access log requires admin or auditor');
    const { rows } = await db.query('select l.*, u.name as actor_name from access_log l left join users u on u.id=l.actor_id order by l.id desc limit 200');
    return rows;
  });
  app.get('/api/v1/admin/health', async (req) => {
    requireAdmin(req.ctx);
    const issues = [];
    const { validateObjectDef } = await import('@scos/kernel');
    for (const d of reg.all()) for (const i of validateObjectDef(d, reg.map())) issues.push({ object: d.apiName, ...i });
    const counts = await db.query<{ object_api_name: string; c: number }>('select object_api_name, count(*)::int c from records where archived_at is null group by 1');
    const ev = await db.query<{ pending: number; failed: number; total: number }>("select count(*) filter (where published_at is null)::int pending, count(*) filter (where last_error is not null)::int failed, count(*)::int total from outbox");
    const au = await db.query<{ c: number }>('select count(*)::int c from audit_log');
    const drafts = await db.query<{ api_name: string }>('select api_name from object_defs where draft is not null');
    return { issues, records: Object.fromEntries(counts.rows.map((r) => [r.object_api_name, r.c])), events: ev.rows[0], auditRows: au.rows[0].c, drafts: drafts.rows.map((r) => r.api_name), db: db.kind };
  });

  if (opts.relay !== false) startRelay(db, app.log);
  app.addHook('onClose', async () => {
    await db.close().catch(() => {});
  });

  return { app, reg, svc, db };
}

export function hashToken(t: string) {
  return createHash('sha256').update(t).digest('hex');
}
export type { FieldDef };
