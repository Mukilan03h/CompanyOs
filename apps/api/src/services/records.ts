/**
 * Generic record service: the only write path for business records (PRD §0 rule 2).
 * Enforces authorization, field coercion, validation rules, workflow (KRN-WF-01/02),
 * approvals, automations, roll-ups, audit and outbox events — all driven by metadata.
 */
import { createHash } from 'node:crypto';
import {
  applyFormulas,
  mergeCtx,
  canSeeField,
  coerce,
  COMPUTED_TYPES,
  evaluate,
  FieldError,
  isEmpty,
  recordName,
  renderTemplate,
  scopeAllows,
  test,
  truthy,
  validateFields,
  type Action,
  type FieldDef,
  type ObjectDef,
  type RuleDef,
  type Scope,
  type TransitionDef,
} from '@scos/kernel';
import { uuidv7, type Q } from '../db.ts';
import { ApiError, audit, deny, emit, nextNumber, notFound, notify, type Ctx, type Registry } from '../core.ts';

export interface RecordRow {
  id: string;
  object_api_name: string;
  legal_entity_id: string | null;
  number: string | null;
  name: string;
  status: string | null;
  workflow_version: number | null;
  owner_id: string | null;
  account_id: string | null;
  pending_approval_id: string | null;
  data: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
  version: number;
  archived_at: string | null;
}

const COLS = 'id, object_api_name, legal_entity_id, number, name, status, workflow_version, owner_id, account_id, pending_approval_id, data, created_at, created_by, updated_at, updated_by, version, archived_at';

const MAX_DEPTH = 6;

export class RecordService {
  constructor(public reg: Registry) {}

  /* -------------------------------- authorization -------------------------------- */

  scope(ctx: Ctx, object: string, action: 'read' | 'update' | 'delete' | 'transition'): Scope {
    if (ctx.system) return 'all';
    return ctx.perms.scope(object, action);
  }

  teamIds(ctx: Ctx) {
    return ctx.principal.teamIds ?? [];
  }

  /** KRN-AUTHZ-07: compile the read policy to a SQL predicate. */
  readPredicate(ctx: Ctx, object: string, params: unknown[], alias = 'r'): string {
    const s = this.scope(ctx, object, 'read');
    switch (s) {
      case 'all':
        return 'true';
      case 'own':
        params.push(ctx.principal.id);
        return `${alias}.owner_id = $${params.length}`;
      case 'team':
        params.push([ctx.principal.id, ...this.teamIds(ctx)]);
        return `${alias}.owner_id = any($${params.length}::uuid[])`;
      case 'account':
        if (!ctx.principal.accountId) return 'false';
        params.push(ctx.principal.accountId);
        return `(${alias}.account_id = $${params.length} or ${alias}.id = $${params.length})`;
      default:
        return 'false';
    }
  }

  assertRecordAccess(ctx: Ctx, rec: RecordRow, action: 'read' | 'update' | 'delete' | 'transition') {
    const s = this.scope(ctx, rec.object_api_name, action);
    if (!scopeAllows(s, { id: ctx.principal.id, accountId: ctx.principal.accountId, teamIds: this.teamIds(ctx) }, { owner_id: rec.owner_id, account_id: rec.account_id, id: rec.id }))
      throw deny(ctx, action, `No ${action} access to this ${rec.object_api_name}`, rec.object_api_name, rec.id);
  }

  visibleFields(ctx: Ctx, def: ObjectDef): FieldDef[] {
    if (ctx.system) return def.fields;
    return def.fields.filter((f) => canSeeField(ctx.perms, f));
  }

  /** Strip fields the principal may not see (KRN-AUTHZ-03). */
  shape(ctx: Ctx, def: ObjectDef, rec: RecordRow) {
    const data: Record<string, unknown> = {};
    for (const f of this.visibleFields(ctx, def)) if (rec.data[f.key] !== undefined) data[f.key] = rec.data[f.key];
    return { ...rec, data };
  }

  /* -------------------------------- reads -------------------------------- */

  async load(q: Q, id: string, forUpdate = false): Promise<RecordRow> {
    const { rows } = await q.query<RecordRow>(`select ${COLS} from records where id=$1 ${forUpdate ? 'for update' : ''}`, [id]);
    if (!rows[0] || rows[0].archived_at) throw notFound();
    return rows[0];
  }

  async get(q: Q, ctx: Ctx, object: string, id: string) {
    const rec = await this.load(q, id);
    if (rec.object_api_name !== object) throw notFound();
    if (this.scope(ctx, object, 'read') === 'none') throw deny(ctx, 'read', `No read access to ${object}`, object, id);
    this.assertRecordAccess(ctx, rec, 'read');
    return rec;
  }

  /** Expand lookups/users one level so expressions can use `account.industry`, `pm.name`. */
  async expand(q: Q, def: ObjectDef, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const ids: string[] = [];
    const userIds: string[] = [];
    for (const f of def.fields) {
      const v = data[f.key];
      if (typeof v !== 'string') continue;
      if (f.type === 'lookup') ids.push(v);
      if (f.type === 'user') userIds.push(v);
    }
    const out: Record<string, unknown> = {};
    if (ids.length) {
      const { rows } = await q.query<RecordRow>(`select ${COLS} from records where id = any($1::uuid[])`, [ids]);
      const by = new Map(rows.map((r) => [r.id, r]));
      for (const f of def.fields)
        if (f.type === 'lookup' && typeof data[f.key] === 'string') {
          const r = by.get(data[f.key] as string);
          if (r) out[f.key] = { ...r.data, id: r.id, name: r.name, number: r.number, status: r.status, owner_id: r.owner_id };
        }
    }
    if (userIds.length) {
      const { rows } = await q.query<{ id: string; name: string; email: string; manager_id: string | null }>('select id, name, email, manager_id from users where id = any($1::uuid[])', [userIds]);
      const by = new Map(rows.map((r) => [r.id, r]));
      for (const f of def.fields) if (f.type === 'user' && typeof data[f.key] === 'string' && by.has(data[f.key] as string)) out[f.key] = by.get(data[f.key] as string);
    }
    return out;
  }

  private workerCache = new Map<string, string | null>();
  async workerOf(q: Q, userId: string): Promise<string | null> {
    if (this.workerCache.has(userId)) return this.workerCache.get(userId)!;
    const { rows } = await q.query<{ id: string }>("select id from records where object_api_name='worker' and archived_at is null and data->>'user' = $1 limit 1", [userId]);
    const id = rows[0]?.id ?? null;
    if (id) this.workerCache.set(userId, id);
    return id;
  }

  tables() {
    return this.reg.all().flatMap((d) => d.decisionTables ?? []);
  }

  async buildCtx(q: Q, ctx: Ctx, def: ObjectDef, rec: Partial<RecordRow> & { data: Record<string, unknown> }, old?: Record<string, unknown>) {
    const expanded = await this.expand(q, def, rec.data);
    return {
      ...rec.data,
      ...expanded,
      id: rec.id,
      number: rec.number,
      status: rec.status,
      owner_id: rec.owner_id,
      name: rec.name,
      $raw: rec.data,
      $user: { id: ctx.principal.id, name: ctx.principal.name, roles: ctx.principal.roles, manager_id: ctx.principal.managerId, worker_id: await this.workerOf(q, ctx.principal.id) },
      $old: old,
      $tables: this.tables(),
      $today: new Date().toISOString().slice(0, 10),
    } as Record<string, unknown>;
  }

  /* -------------------------------- writes -------------------------------- */

  /** Coerce user input against field definitions; rejects unknown, computed, hidden or read-only fields. */
  private applyInput(ctx: Ctx, def: ObjectDef, input: Record<string, unknown>, target: Record<string, unknown>, exprCtx: Record<string, unknown>, isCreate: boolean) {
    const errors: { field: string; message: string }[] = [];
    const cur = input.currency ?? target.currency;
    const entityCurrency = typeof cur === 'string' && /^[A-Z]{3}$/.test(cur) ? cur : 'INR';
    for (const [k, raw] of Object.entries(input)) {
      if (k === 'status') throw new ApiError(422, 'status_is_workflow_controlled', 'Status changes only through workflow transitions (KRN-WF-02)', [{ field: 'status', message: 'Use a transition' }]);
      if (['owner_id', 'legal_entity_id', 'id', 'number'].includes(k)) continue;
      const f = def.fields.find((x) => x.key === k);
      if (!f) {
        errors.push({ field: k, message: `Unknown field "${k}"` });
        continue;
      }
      if (COMPUTED_TYPES.includes(f.type)) continue;
      if (!ctx.system && !canSeeField(ctx.perms, f)) throw deny(ctx, 'update', `Field "${f.label}" is restricted (${f.sensitivity})`, def.apiName);
      if (!ctx.system && isCreate && f.readOnly) continue;
      if (!ctx.system && !isCreate && (f.readOnly || test(f.readOnlyWhen, exprCtx, false, false))) {
        if (JSON.stringify(target[k] ?? null) !== JSON.stringify(raw ?? null)) errors.push({ field: k, message: `${f.label} is read-only` });
        continue;
      }
      if (f.type === 'json' && !ctx.system && !ctx.perms.admin) {
        errors.push({ field: k, message: 'JSON fields are admin-only' });
        continue;
      }
      try {
        target[k] = coerce(f, raw, entityCurrency);
      } catch (e) {
        if (e instanceof FieldError) errors.push({ field: e.field, message: e.message });
        else throw e;
      }
    }
    if (errors.length) throw new ApiError(422, 'validation_failed', errors[0].message, errors);
  }

  private async validate(q: Q, ctx: Ctx, def: ObjectDef, data: Record<string, unknown>, exprCtx: Record<string, unknown>, trigger: 'create' | 'update', recordId?: string) {
    const issues = validateFields(def, data, exprCtx);
    for (const r of def.rules ?? []) {
      if (!r.active || r.kind !== 'validation') continue;
      if (!(r.trigger === 'save' || r.trigger === trigger)) continue;
      let ok: boolean;
      try {
        ok = truthy(evaluate(r.condition, exprCtx));
      } catch (e) {
        ok = false;
        r.message = `${r.message ?? r.name} (rule error: ${(e as Error).message})`;
      }
      if (!ok) issues.push({ field: r.field, message: renderTemplate(r.message || `Rule "${r.name}" failed`, exprCtx), rule: r.id });
    }
    for (const f of def.fields.filter((x) => x.unique && !isEmpty(data[x.key]))) {
      const { rows } = await q.query<{ id: string }>(
        `select id from records where object_api_name=$1 and archived_at is null and lower(data->>$2) = lower($3) and id <> $4 limit 1`,
        [def.apiName, f.key, String(data[f.key]), recordId ?? '00000000-0000-0000-0000-000000000000'],
      );
      if (rows.length) issues.push({ field: f.key, message: `${f.label} must be unique — "${data[f.key]}" already exists` });
    }
    if (issues.length) throw new ApiError(422, 'validation_failed', issues[0].message, issues);
  }

  async create(q: Q, ctx: Ctx, object: string, input: Record<string, unknown>, opts: { depth?: number; seedStatus?: string; onBehalfOf?: string } = {}): Promise<RecordRow> {
    const def = this.reg.get(object);
    if (!ctx.system && ctx.perms.scope(object, 'create') === 'none')
      throw deny(ctx, 'create', `No create access to ${def.label}`, object);
    const data: Record<string, unknown> = {};
    const id = uuidv7();
    const owner = typeof input.owner_id === 'string' && (ctx.system || ctx.perms.scope(object, 'update') === 'all') ? input.owner_id : ctx.principal.id;
    let exprCtx = await this.buildCtx(q, ctx, def, { id, data, owner_id: owner });
    this.applyInput(ctx, def, input, data, exprCtx, true);
    // defaults (KRN-FORM-03)
    exprCtx = await this.buildCtx(q, ctx, def, { id, data, owner_id: owner });
    for (const f of def.fields) {
      if (f.defaultValue && isEmpty(data[f.key]) && !COMPUTED_TYPES.includes(f.type)) {
        try {
          const v = evaluate(f.defaultValue, exprCtx);
          if (!isEmpty(v)) data[f.key] = coerce(f, typeof v === 'object' && v && 'id' in v ? (v as { id: string }).id : v);
        } catch {
          /* ignore bad default */
        }
      }
    }
    const status = opts.seedStatus ?? def.workflow?.initial ?? null;
    exprCtx = await this.buildCtx(q, ctx, def, { id, data, owner_id: owner, status });
    this.alignCurrency(def, data, input);
    const computed = applyFormulas(def, data, exprCtx);
    Object.assign(data, computed);
    exprCtx = mergeCtx(exprCtx, data);
    await this.validate(q, ctx, def, data, exprCtx, 'create');
    const name = recordName(def, data, exprCtx);
    const number = def.numberOn !== 'action' ? await nextNumber(q, def, null) : null;
    const accountId = this.accountOf(def, id, data);
    const entity = await this.defaultEntity(q, ctx);
    await q.query(
      `insert into records (id, object_api_name, legal_entity_id, number, name, status, workflow_version, owner_id, account_id, data, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
      [id, object, entity, number, name, status, def.workflow ? this.reg.version(object) : null, owner, accountId, JSON.stringify(data), ctx.principal.id],
    );
    const rec = await this.load(q, id);
    await audit(q, ctx, { action: 'create', object, recordId: id, recordName: name, after: this.masked(def, data), onBehalfOf: opts.onBehalfOf });
    await emit(q, ctx, `records.${object}.created`, { type: object, id, legalEntityId: entity }, { id, number, name, status });
    await this.recomputeRollups(q, object, {}, data);
    await this.runAutomations(q, ctx, def, rec, ['create', 'save', ...(status && !opts.seedStatus ? [`enter:${status}`] : [])], undefined, (opts.depth ?? 0) + 1);
    return this.load(q, id);
  }

  async update(q: Q, ctx: Ctx, object: string, id: string, input: Record<string, unknown>, opts: { expectedVersion?: number; depth?: number; onBehalfOf?: string } = {}): Promise<RecordRow> {
    const def = this.reg.get(object);
    const rec = await this.load(q, id, true);
    if (rec.object_api_name !== object) throw notFound();
    if (!ctx.system) {
      if (this.scope(ctx, object, 'update') === 'none') throw deny(ctx, 'update', `No update access to ${def.label}`, object, id);
      this.assertRecordAccess(ctx, rec, 'update');
    }
    if (opts.expectedVersion != null && opts.expectedVersion !== rec.version)
      throw new ApiError(409, 'version_conflict', 'This record was changed by someone else. Reload and try again.', undefined, { current: rec.version });
    const wf = await this.reg.workflowFor(q, object, rec.workflow_version);
    const state = wf?.states.find((s) => s.key === rec.status);
    if (state?.locked && !ctx.system) throw new ApiError(423, 'record_locked', `${def.label} is locked in state "${state.label}". Use a correction or reversal instead.`);
    const old = rec.data;
    const data = { ...old };
    let exprCtx = await this.buildCtx(q, ctx, def, { ...rec, data }, old);
    this.applyInput(ctx, def, input, data, exprCtx, false);
    let newOwner = rec.owner_id;
    if (typeof input.owner_id === 'string' && input.owner_id !== rec.owner_id) {
      if (!ctx.system && this.scope(ctx, object, 'update') !== 'all') throw deny(ctx, 'update', 'Only users with full update access can reassign owners', object, id);
      newOwner = input.owner_id;
    }
    exprCtx = await this.buildCtx(q, ctx, def, { ...rec, owner_id: newOwner, data }, old);
    this.alignCurrency(def, data, input);
    const computed = applyFormulas(def, data, exprCtx);
    Object.assign(data, computed);
    exprCtx = mergeCtx(exprCtx, data);
    await this.validate(q, ctx, def, data, exprCtx, 'update', id);
    const changes = diffData(old, data);
    if (!changes.length && newOwner === rec.owner_id) return rec;
    let status = rec.status;
    let pending = rec.pending_approval_id;
    // KRN-APR-05: material change voids approval
    const voided = await this.voidApprovalsOnChange(q, ctx, def, rec, changes);
    if (voided) {
      status = voided.status;
      pending = null;
    }
    const name = recordName(def, data, exprCtx);
    await q.query(
      `update records set data=$2, name=$3, owner_id=$4, account_id=$5, status=$6, pending_approval_id=$7, updated_at=now(), updated_by=$8, version=version+1 where id=$1`,
      [id, JSON.stringify(data), name, newOwner, this.accountOf(def, id, data), status, pending, ctx.principal.id],
    );
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const k of changes) {
      before[k] = old[k] ?? null;
      after[k] = data[k] ?? null;
    }
    if (newOwner !== rec.owner_id) {
      before.owner_id = rec.owner_id;
      after.owner_id = newOwner;
    }
    await audit(q, ctx, { action: 'update', object, recordId: id, recordName: name, before: this.masked(def, before), after: this.masked(def, after), onBehalfOf: opts.onBehalfOf });
    await emit(q, ctx, `records.${object}.updated`, { type: object, id, legalEntityId: rec.legal_entity_id }, { id, changed: changes });
    await this.recomputeRollups(q, object, old, data);
    const fresh = await this.load(q, id);
    await this.runAutomations(q, ctx, def, fresh, ['update', 'save'], old, (opts.depth ?? 0) + 1);
    return this.load(q, id);
  }

  async remove(q: Q, ctx: Ctx, object: string, id: string) {
    const def = this.reg.get(object);
    const rec = await this.load(q, id, true);
    if (rec.object_api_name !== object) throw notFound();
    if (!ctx.system) {
      if (this.scope(ctx, object, 'delete') === 'none') throw deny(ctx, 'delete', `No delete access to ${def.label}`, object, id);
      this.assertRecordAccess(ctx, rec, 'delete');
    }
    const wf = await this.reg.workflowFor(q, object, rec.workflow_version);
    if (wf?.states.find((s) => s.key === rec.status)?.locked) throw new ApiError(423, 'record_locked', 'Locked records cannot be deleted');
    if (rec.number && def.gapFree) throw new ApiError(423, 'record_locked', 'Numbered financial documents cannot be deleted; issue a credit note instead');
    await q.query('update records set archived_at=now(), updated_by=$2, version=version+1 where id=$1', [id, ctx.principal.id]);
    await audit(q, ctx, { action: 'delete', object, recordId: id, recordName: rec.name, before: this.masked(def, rec.data) });
    await emit(q, ctx, `records.${object}.deleted`, { type: object, id }, { id });
    await this.recomputeRollups(q, object, rec.data, {});
  }

  /* -------------------------------- workflow -------------------------------- */

  async availableTransitions(q: Q, ctx: Ctx, rec: RecordRow): Promise<(TransitionDef & { allowed: boolean; reason?: string })[]> {
    const def = this.reg.get(rec.object_api_name);
    const wf = await this.reg.workflowFor(q, rec.object_api_name, rec.workflow_version);
    if (!wf) return [];
    const can = ctx.system || this.scope(ctx, def.apiName, 'transition') !== 'none';
    const exprCtx = await this.buildCtx(q, ctx, def, rec);
    return wf.transitions
      .filter((t) => t.from.includes('*') || t.from.includes(rec.status ?? ''))
      .filter((t) => ctx.system || (t.roles?.length ? t.roles.some((r) => ctx.principal.roles.includes(r)) : !ctx.perms.portal))
      .map((t) => {
        let allowed = can && !rec.pending_approval_id;
        let reason: string | undefined = rec.pending_approval_id ? 'Awaiting approval' : can ? undefined : 'No permission';
        if (allowed && t.guard && !test(t.guard, exprCtx, true, false)) {
          allowed = false;
          reason = renderTemplate(t.guardMessage, exprCtx) || 'Conditions not met';
        }
        return { ...t, allowed, reason };
      });
  }

  async transition(q: Q, ctx: Ctx, object: string, id: string, key: string, opts: { comment?: string; values?: Record<string, unknown>; depth?: number; skipApproval?: boolean } = {}) {
    const def = this.reg.get(object);
    let rec = await this.load(q, id, true);
    if (rec.object_api_name !== object) throw notFound();
    if (!ctx.system) {
      if (this.scope(ctx, object, 'transition') === 'none') throw deny(ctx, `transition:${key}`, `No permission to change ${def.label} status`, object, id);
      this.assertRecordAccess(ctx, rec, 'transition');
    }
    const wf = await this.reg.workflowFor(q, object, rec.workflow_version);
    const t = wf?.transitions.find((x) => x.key === key);
    if (!wf || !t) throw new ApiError(404, 'unknown_transition', `Transition "${key}" does not exist`);
    if (!(t.from.includes('*') || t.from.includes(rec.status ?? '')))
      throw new ApiError(409, 'invalid_transition', `Cannot "${t.label}" from state "${wf.states.find((s) => s.key === rec.status)?.label ?? rec.status}"`);
    if (rec.pending_approval_id) throw new ApiError(409, 'approval_pending', 'This record is awaiting approval');
    if (!ctx.system && ((t.roles?.length && !t.roles.some((r) => ctx.principal.roles.includes(r))) || (!t.roles?.length && ctx.perms.portal)))
      throw deny(ctx, `transition:${key}`, t.roles?.length ? `Only ${t.roles.join(', ')} can "${t.label}"` : `Portal users cannot "${t.label}"`, object, id);
    if (t.requireComment && !opts.comment?.trim()) throw new ApiError(422, 'comment_required', `A comment is required to "${t.label}"`, [{ field: 'comment', message: 'Required' }]);
    // Allow the transition dialog to set the required fields in the same action
    if (opts.values && Object.keys(opts.values).length) {
      await this.update(q, ctx, object, id, opts.values, { depth: opts.depth });
      rec = await this.load(q, id, true);
    }
    const exprCtx = await this.buildCtx(q, ctx, def, rec);
    if (t.guard && !test(t.guard, exprCtx, true, false)) throw new ApiError(422, 'guard_failed', renderTemplate(t.guardMessage, exprCtx) || `Conditions for "${t.label}" are not met`);
    const missing = (t.requiredFields ?? []).filter((k) => isEmpty(rec.data[k]));
    if (missing.length)
      throw new ApiError(
        422,
        'required_fields',
        `Fill ${missing.map((k) => def.fields.find((f) => f.key === k)?.label ?? k).join(', ')} before "${t.label}"`,
        missing.map((k) => ({ field: k, message: 'Required for this step' })),
      );
    if (t.approvalPolicy && !opts.skipApproval) {
      const policy = def.approvalPolicies?.find((p) => p.id === t.approvalPolicy);
      if (policy) {
        const { startApproval } = await import('./approvals.ts');
        const approval = await startApproval(this, q, ctx, def, rec, t, policy, exprCtx, opts.comment);
        if (approval) return { record: await this.load(q, id), approval };
      }
    }
    const record = await this.applyTransition(q, ctx, def, rec, t, { comment: opts.comment, depth: opts.depth });
    return { record, approval: null };
  }

  /** Commit a transition: set status, run its actions, audit, emit, run enter:<state> automations. */
  async applyTransition(q: Q, ctx: Ctx, def: ObjectDef, rec: RecordRow, t: TransitionDef, opts: { comment?: string; depth?: number; onBehalfOf?: string; approvalId?: string } = {}) {
    const from = rec.status;
    await q.query('update records set status=$2, pending_approval_id=null, updated_at=now(), updated_by=$3, version=version+1 where id=$1', [rec.id, t.to, ctx.principal.id]);
    let fresh = await this.load(q, rec.id);
    await this.runActions(q, ctx, def, fresh, t.actions ?? [], `transition:${t.key}`, opts.depth ?? 0);
    fresh = await this.load(q, rec.id);
    await audit(q, ctx, {
      action: 'transition',
      object: def.apiName,
      recordId: rec.id,
      recordName: fresh.name,
      before: { status: from },
      after: { status: t.to },
      meta: { transition: t.key, comment: opts.comment ?? null, approval_id: opts.approvalId ?? null },
      onBehalfOf: opts.onBehalfOf,
    });
    await emit(q, ctx, `records.${def.apiName}.status_changed`, { type: def.apiName, id: rec.id, legalEntityId: rec.legal_entity_id }, { id: rec.id, from, to: t.to, transition: t.key });
    await this.recomputeRollups(q, def.apiName, rec.data, fresh.data);
    await this.runAutomations(q, ctx, def, fresh, [`enter:${t.to}`], undefined, (opts.depth ?? 0) + 1);
    return this.load(q, rec.id);
  }

  /* -------------------------------- automations & actions -------------------------------- */

  async runAutomations(q: Q, ctx: Ctx, def: ObjectDef, rec: RecordRow, triggers: string[], old: Record<string, unknown> | undefined, depth: number) {
    if (depth > MAX_DEPTH) return;
    const rules = (def.rules ?? []).filter((r) => r.active && r.kind === 'automation' && triggers.includes(r.trigger));
    for (const rule of rules) {
      const current = await this.load(q, rec.id);
      const exprCtx = await this.buildCtx(q, ctx, def, current, old);
      if (!test(rule.condition, exprCtx, true, false)) continue;
      await this.runActions(q, ctx, def, current, rule.actions ?? [], rule.id, depth, rule);
    }
  }

  async runActions(q: Q, ctx: Ctx, def: ObjectDef, rec: RecordRow, actions: Action[], sourceId: string, depth: number, rule?: RuleDef) {
    if (!actions.length || depth > MAX_DEPTH) return;
    const sys: Ctx = { ...ctx, system: true };
    const created: Record<string, unknown> = {};
    const patch: Record<string, unknown> = {};
    for (const a of actions) {
      const current = await this.load(q, rec.id);
      const exprCtx = { ...(await this.buildCtx(q, ctx, def, { ...current, data: { ...current.data, ...patch } })), $created: created, $record: { ...current.data, id: current.id, name: current.name, number: current.number, status: current.status } };
      switch (a.type) {
        case 'set_field': {
          const f = def.fields.find((x) => x.key === a.field);
          if (!f) break;
          const v = evaluate(a.value, exprCtx);
          patch[a.field] = isEmpty(v) ? null : coerce(f, typeof v === 'object' && v && 'id' in v ? (v as { id: string }).id : v);
          // flush immediately so later actions see it
          await this.update(q, sys, def.apiName, rec.id, { [a.field]: patch[a.field] }, { depth: depth + 1, onBehalfOf: ctx.principal.id }).catch(async (e) => {
            if (e instanceof ApiError && e.code === 'record_locked') {
              // locked target states still accept system field updates from their own transition
              const d = { ...current.data, [a.field]: patch[a.field] };
              const computed = applyFormulas(def, d, { ...exprCtx, ...d });
              await q.query('update records set data=$2, updated_at=now() where id=$1', [rec.id, JSON.stringify({ ...d, ...computed })]);
              await audit(q, ctx, { action: 'update', object: def.apiName, recordId: rec.id, recordName: current.name, before: this.masked(def, { [a.field]: current.data[a.field] ?? null }), after: this.masked(def, { [a.field]: patch[a.field] }), meta: { via: sourceId } });
              await this.recomputeRollups(q, def.apiName, current.data, { ...d, ...computed });
            } else throw e;
          });
          break;
        }
        case 'assign_number': {
          if (current.number) break;
          const num = await nextNumber(q, def, current.legal_entity_id);
          const nm = recordName(def, current.data, { ...exprCtx, number: num });
          await q.query('update records set number=$2, name=$3 where id=$1', [rec.id, num, nm]);
          await audit(q, ctx, { action: 'assign_number', object: def.apiName, recordId: rec.id, recordName: current.name, after: { number: num } });
          break;
        }
        case 'notify': {
          const users = await this.resolveRecipients(q, def, current, a.to, ctx);
          // KRN-NTF-02: only notify people who can read the record
          const allowed: string[] = [];
          for (const u of users) if (await this.userCanRead(q, u, current)) allowed.push(u);
          await notify(q, allowed, { title: renderTemplate(a.title, exprCtx), body: renderTemplate(a.body, exprCtx), link: `/o/${def.apiName}/${rec.id}`, kind: 'workflow' });
          break;
        }
        case 'create_record': {
          const target = this.reg.get(a.object);
          let items: unknown[] = [null];
          if (a.forEach) {
            if (a.forEach.includes('$related')) Object.assign(exprCtx, { $related: await this.relatedData(q, def.apiName, rec.id) });
            const list = evaluate(a.forEach, exprCtx);
            items = Array.isArray(list) ? list : [];
          }
          for (let i = 0; i < items.length; i++) {
            const ictx = { ...exprCtx, $item: items[i], $index: i };
            if (a.onceKey) {
              const key = `${String(evaluate(a.onceKey, ictx))}#${i}`;
              const ins = await q.query('insert into automation_runs (rule_id, record_id, once_key) values ($1,$2,$3) on conflict do nothing returning rule_id', [`${sourceId}:${a.object}`, rec.id, key]);
              if (!ins.rows.length) continue; // idempotent: already created (PRJ-01)
            }
            const values: Record<string, unknown> = {};
            for (const [k, expr] of Object.entries(a.values)) {
              const v = evaluate(expr, ictx);
              values[k] = typeof v === 'object' && v && 'id' in v && !Array.isArray(v) ? (v as { id: string }).id : v;
            }
            if (!values.owner_id) values.owner_id = current.owner_id;
            const child = await this.create(q, sys, target.apiName, values, { depth: depth + 1, onBehalfOf: ctx.principal.id });
            if (a.onceKey) await q.query('update automation_runs set created_record_id=$1 where record_id=$2 and rule_id=$3 and created_record_id is null', [child.id, rec.id, `${sourceId}:${a.object}`]);
            if (a.as) created[a.as] = { ...child.data, id: child.id, name: child.name, number: child.number };
          }
          break;
        }
        case 'update_parent': {
          const parentId = current.data[a.via];
          const f = def.fields.find((x) => x.key === a.via);
          if (typeof parentId !== 'string' || !f?.lookupObject) break;
          const values: Record<string, unknown> = {};
          for (const [k, expr] of Object.entries(a.values)) values[k] = evaluate(expr, exprCtx);
          await this.update(q, sys, f.lookupObject, parentId, values, { depth: depth + 1, onBehalfOf: ctx.principal.id });
          break;
        }
        case 'run_transition': {
          const parentId = a.via === '$self' ? rec.id : current.data[a.via];
          const f = def.fields.find((x) => x.key === a.via);
          const obj = a.via === '$self' ? def.apiName : f?.lookupObject;
          if (typeof parentId !== 'string' || !obj) break;
          const parent = await this.load(q, parentId);
          const pwf = await this.reg.workflowFor(q, obj, parent.workflow_version);
          const t = pwf?.transitions.find((x) => x.key === a.transition);
          if (!t || !(t.from.includes('*') || t.from.includes(parent.status ?? ''))) break;
          await this.transition(q, sys, obj, parentId, a.transition, { depth: depth + 1, skipApproval: true });
          break;
        }
        case 'emit_event':
          await emit(q, ctx, a.event, { type: def.apiName, id: rec.id }, { id: rec.id, name: current.name, rule: rule?.id ?? sourceId });
          break;
        case 'webhook':
          await emit(q, ctx, 'webhook.requested', { type: def.apiName, id: rec.id }, { url: a.url, record: { id: rec.id, name: current.name, status: current.status } });
          break;
      }
    }
    if (rule) await audit(q, ctx, { action: 'automation', object: def.apiName, recordId: rec.id, recordName: rec.name, meta: { rule: rule.id, name: rule.name, actions: actions.map((x) => x.type) } });
  }

  async relatedData(q: Q, object: string, id: string) {
    const out: Record<string, unknown[]> = {};
    for (const d of this.reg.all()) {
      const links = d.fields.filter((f) => f.type === 'lookup' && f.lookupObject === object);
      if (!links.length) continue;
      const params: unknown[] = [d.apiName, id];
      const { rows } = await q.query<RecordRow>(
        `select ${COLS} from records where object_api_name=$1 and archived_at is null and (${links.map((l) => `data->>'${l.key.replace(/'/g, '')}' = $2`).join(' or ')}) order by created_at`,
        params,
      );
      out[d.apiName] = rows.map((r) => ({ ...r.data, id: r.id, name: r.name, number: r.number, status: r.status }));
    }
    return out;
  }

  async resolveRecipients(q: Q, def: ObjectDef, rec: RecordRow, to: { kind: string; value?: string }, ctx: Ctx): Promise<string[]> {
    switch (to.kind) {
      case 'owner':
        return rec.owner_id ? [rec.owner_id] : [];
      case 'user':
        return to.value ? [to.value] : [];
      case 'field': {
        const v = rec.data[to.value ?? ''];
        return typeof v === 'string' ? [v] : [];
      }
      case 'requester':
        return [ctx.principal.id];
      case 'manager': {
        const { rows } = await q.query<{ manager_id: string | null }>('select manager_id from users where id=$1', [rec.owner_id]);
        return rows[0]?.manager_id ? [rows[0].manager_id] : [];
      }
      case 'role': {
        const { rows } = await q.query<{ id: string }>('select id from users where $1 = any(roles) and active', [to.value]);
        return rows.map((r) => r.id);
      }
    }
    return [];
  }

  async userCanRead(q: Q, userId: string, rec: RecordRow): Promise<boolean> {
    const { rows } = await q.query<{ id: string; roles: string[]; account_id: string | null }>('select id, roles, account_id from users where id=$1 and active', [userId]);
    const u = rows[0];
    if (!u) return false;
    const perms = this.reg.perms(u.roles);
    const s = perms.scope(rec.object_api_name, 'read');
    if (s === 'team') {
      const team = await q.query<{ id: string }>('select id from users where manager_id=$1', [userId]);
      return scopeAllows(s, { id: userId, teamIds: team.rows.map((r) => r.id) }, rec);
    }
    return scopeAllows(s, { id: userId, accountId: u.account_id }, { owner_id: rec.owner_id, account_id: rec.account_id, id: rec.id });
  }

  /* -------------------------------- roll-ups -------------------------------- */

  async recomputeRollups(q: Q, childObject: string, oldData: Record<string, unknown>, newData: Record<string, unknown>) {
    for (const parentDef of this.reg.all()) {
      const rollups = parentDef.fields.filter((f) => f.type === 'rollup' && f.rollup?.object === childObject);
      if (!rollups.length) continue;
      const parentIds = new Set<string>();
      for (const f of rollups) {
        const via = f.rollup!.via;
        for (const d of [oldData, newData]) if (typeof d[via] === 'string') parentIds.add(d[via] as string);
      }
      for (const pid of parentIds) await this.refreshRollups(q, parentDef, pid);
    }
  }

  async refreshRollups(q: Q, parentDef: ObjectDef, pid: string) {
    const { rows: prow } = await q.query<RecordRow>(`select ${COLS} from records where id=$1 and object_api_name=$2`, [pid, parentDef.apiName]);
    const parent = prow[0];
    if (!parent) return;
    const data = { ...parent.data };
    for (const f of parentDef.fields.filter((x) => x.type === 'rollup' && x.rollup)) {
      const r = f.rollup!;
      const { rows } = await q.query<{ data: Record<string, unknown>; status: string | null; id: string }>(
        `select id, data, status from records where object_api_name=$1 and archived_at is null and data->>$2 = $3`,
        [r.object, r.via, pid],
      );
      const kids = rows.filter((k) => !r.where || test(r.where, { ...k.data, status: k.status, id: k.id }, true, false));
      const vals = kids.map((k) => k.data[r.field ?? '']).filter((v) => v != null);
      const isMoneyField = vals.some((v) => typeof v === 'object' && v !== null && 'amount_minor' in (v as object));
      const nums = vals.map((v) => (typeof v === 'object' && v && 'amount_minor' in v ? (v as { amount_minor: number }).amount_minor : Number(v))).filter((n) => !Number.isNaN(n));
      let result: number | null;
      switch (r.aggregate) {
        case 'count':
          result = kids.length;
          break;
        case 'sum':
          result = nums.reduce((s, n) => s + n, 0);
          break;
        case 'avg':
          result = nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : null;
          break;
        case 'min':
          result = nums.length ? Math.min(...nums) : null;
          break;
        case 'max':
          result = nums.length ? Math.max(...nums) : null;
          break;
      }
      if (isMoneyField || f.formulaType === 'money') {
        const cur = (vals.find((v) => typeof v === 'object' && v && 'currency' in (v as object)) as { currency?: string } | undefined)?.currency ?? f.currency ?? 'INR';
        data[f.key] = result == null ? null : { amount_minor: Math.round(result), currency: cur };
      } else data[f.key] = result == null ? null : Math.round(result * 10000) / 10000;
    }
    const ctxData = { ...data, ...(await this.expand(q, parentDef, data)), status: parent.status, id: parent.id, $tables: this.tables() };
    const computed = applyFormulas(parentDef, data, ctxData);
    const next = { ...data, ...computed };
    if (JSON.stringify(next) !== JSON.stringify(parent.data)) {
      await q.query('update records set data=$2, name=$3 where id=$1', [pid, JSON.stringify(next), recordName(parentDef, next, ctxData)]);
      // cascade: the parent may itself be a child in another roll-up
      await this.recomputeRollups(q, parentDef.apiName, parent.data, next);
    }
  }

  /* -------------------------------- approvals voiding -------------------------------- */

  private async voidApprovalsOnChange(q: Q, ctx: Ctx, def: ObjectDef, rec: RecordRow, changes: string[]): Promise<{ status: string | null } | null> {
    if (!changes.length || !def.approvalPolicies?.length) return null;
    for (const p of def.approvalPolicies) {
      const material = (p.voidOnChangeOf ?? []).filter((f) => changes.includes(f));
      if (!material.length) continue;
      if (rec.pending_approval_id) {
        await q.query("update approvals set status='voided', completed_at=now() where id=$1", [rec.pending_approval_id]);
        await q.query("update approval_tasks set status='skipped' where approval_id=$1 and status='pending'", [rec.pending_approval_id]);
        await audit(q, ctx, { action: 'approval.voided', object: def.apiName, recordId: rec.id, recordName: rec.name, meta: { approval_id: rec.pending_approval_id, fields: material } });
        return { status: rec.status };
      }
      const approvedStates = new Set((def.workflow?.transitions ?? []).filter((t) => t.approvalPolicy === p.id).map((t) => t.to));
      if (rec.status && approvedStates.has(rec.status) && p.voidToState) {
        await q.query("update approvals set status='voided' where record_id=$1 and policy_id=$2 and status='approved'", [rec.id, p.id]);
        await audit(q, ctx, { action: 'approval.voided', object: def.apiName, recordId: rec.id, recordName: rec.name, before: { status: rec.status }, after: { status: p.voidToState }, meta: { fields: material, policy: p.id } });
        await emit(q, ctx, `records.${def.apiName}.status_changed`, { type: def.apiName, id: rec.id }, { id: rec.id, from: rec.status, to: p.voidToState, reason: 'approval_voided' });
        return { status: p.voidToState };
      }
    }
    return null;
  }

  /* -------------------------------- helpers -------------------------------- */

  /** Money fields without an explicit currency follow the record's `currency` field. */
  alignCurrency(def: ObjectDef, data: Record<string, unknown>, input: Record<string, unknown>) {
    const cur = data.currency;
    if (typeof cur !== 'string' || !/^[A-Z]{3}$/.test(cur)) return;
    for (const f of def.fields) {
      if (f.type !== 'money' || f.currency) continue;
      const v = data[f.key] as { amount_minor: number; currency: string } | null;
      const raw = input[f.key] as { currency?: string } | undefined;
      if (v && v.currency !== cur && !(raw && typeof raw === 'object' && raw.currency)) data[f.key] = { ...v, currency: cur };
    }
  }

  masked(def: ObjectDef, data: Record<string, unknown>) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      const f = def.fields.find((x) => x.key === k);
      out[k] = f?.sensitivity && v != null ? '••••• (masked)' : v;
    }
    return out;
  }

  accountOf(def: ObjectDef, id: string, data: Record<string, unknown>): string | null {
    if (def.apiName === 'account') return id;
    const f = def.fields.find((x) => x.type === 'lookup' && x.lookupObject === 'account');
    const v = f ? data[f.key] : null;
    return typeof v === 'string' ? v : null;
  }

  private entityCache: string | null = null;
  async defaultEntity(q: Q, ctx: Ctx): Promise<string | null> {
    if (ctx.principal.activeEntityId) return ctx.principal.activeEntityId;
    if (this.entityCache) return this.entityCache;
    const { rows } = await q.query<{ id: string }>('select id from legal_entities order by created_at limit 1');
    this.entityCache = rows[0]?.id ?? null;
    return this.entityCache;
  }

  snapshotHash(rec: RecordRow) {
    return createHash('sha256').update(JSON.stringify({ id: rec.id, status: rec.status, data: rec.data, version: rec.version })).digest('hex');
  }
}

export function diffData(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
}
