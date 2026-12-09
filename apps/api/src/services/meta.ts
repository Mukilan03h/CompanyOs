/**
 * Configuration lifecycle (KRN-CFG-01..04, KRN-META-04/07): drafts, validation, publish,
 * immutable versions, rollback, packages and impact analysis.
 */
import { diffDefs, findReferences, slugify, validateObjectDef, type ObjectDef } from '@scos/kernel';
import { uuidv7, type Q } from '../db.ts';
import { ApiError, audit, emit, notFound, type Ctx, type Registry } from '../core.ts';

export async function saveDraft(q: Q, ctx: Ctx, reg: Registry, def: ObjectDef) {
  const all = new Map(reg.map());
  all.set(def.apiName, def);
  const issues = validateObjectDef(def, all);
  await q.query('update object_defs set draft=$2, updated_at=now() where api_name=$1', [def.apiName, JSON.stringify(def)]);
  return { issues };
}

export async function discardDraft(q: Q, api: string) {
  await q.query('update object_defs set draft=null where api_name=$1', [api]);
}

/** KRN-META-07: block removing or retyping fields that hold data. */
async function inUseChecks(q: Q, reg: Registry, prev: ObjectDef, next: ObjectDef) {
  const errors: { field?: string; message: string }[] = [];
  for (const f of prev.fields) {
    if (['formula', 'rollup'].includes(f.type)) continue;
    const nf = next.fields.find((x) => x.key === f.key);
    if (nf && nf.type === f.type) continue;
    const { rows } = await q.query<{ c: number }>(
      "select count(*)::int as c from records where object_api_name=$1 and archived_at is null and data ? $2 and data->>$2 is not null",
      [prev.apiName, f.key],
    );
    if (rows[0].c > 0) {
      const refs = findReferences([...reg.all().filter((d) => d.apiName !== next.apiName), next], prev.apiName, f.key);
      errors.push({
        field: f.key,
        message: `${nf ? `Changing the type of` : 'Deleting'} "${f.label}" is blocked: ${rows[0].c} record(s) hold data${refs.length ? `; referenced by ${refs.map((r) => r.where).join(', ')}` : ''}. Deactivate it from layouts instead.`,
      });
    }
  }
  if (prev.workflow && next.workflow) {
    for (const s of prev.workflow.states) {
      if (next.workflow.states.some((x) => x.key === s.key)) continue;
      const { rows } = await q.query<{ c: number }>('select count(*)::int as c from records where object_api_name=$1 and status=$2 and archived_at is null', [prev.apiName, s.key]);
      if (rows[0].c > 0)
        errors.push({ message: `State "${s.label}" holds ${rows[0].c} record(s). Records keep their workflow version; migrate them before deleting the state, or keep it.` });
    }
  }
  return errors;
}

export async function publish(q: Q, ctx: Ctx, reg: Registry, api: string, note?: string, defOverride?: ObjectDef) {
  const { rows } = await q.query<{ published: ObjectDef; draft: ObjectDef | null; published_version: number }>('select * from object_defs where api_name=$1 for update', [api]);
  const row = rows[0];
  if (!row) throw notFound(`Object "${api}"`);
  const next = defOverride ?? row.draft;
  if (!next) throw new ApiError(422, 'no_draft', 'Nothing to publish — there is no draft');
  next.apiName = api;
  const all = new Map(reg.map());
  all.set(api, next);
  const issues = validateObjectDef(next, all);
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length) throw new ApiError(422, 'config_invalid', `Configuration has ${errors.length} error(s)`, errors.map((e) => ({ field: e.path, message: e.message })));
  const blocked = await inUseChecks(q, reg, row.published, next);
  if (blocked.length) throw new ApiError(422, 'field_in_use', blocked[0].message, blocked);
  const version = row.published_version + 1;
  await q.query('insert into config_versions (id, object_api_name, version, definition, note, published_by) values ($1,$2,$3,$4,$5,$6)', [
    uuidv7(),
    api,
    version,
    JSON.stringify(next),
    note ?? null,
    ctx.principal.id,
  ]);
  await q.query('update object_defs set published=$2, published_version=$3, draft=null, updated_at=now() where api_name=$1', [api, JSON.stringify(next), version]);
  const diff = diffDefs(row.published, next);
  await audit(q, ctx, { action: 'config.publish', object: api, meta: { version, note: note ?? null, changes: diff.slice(0, 50).map((d) => `${d.change} ${d.path}`) } });
  await emit(q, ctx, 'config.object.published', { type: 'object_def' }, { api_name: api, version });
  return { version, diff, warnings: issues.filter((i) => i.level === 'warning') };
}

export async function rollback(q: Q, ctx: Ctx, reg: Registry, api: string, toVersion: number) {
  const { rows } = await q.query<{ definition: ObjectDef }>('select definition from config_versions where object_api_name=$1 and version=$2', [api, toVersion]);
  if (!rows[0]) throw notFound(`Version ${toVersion}`);
  return publish(q, ctx, reg, api, `Rollback to v${toVersion}`, rows[0].definition);
}

export async function createObject(q: Q, ctx: Ctx, reg: Registry, input: { label: string; pluralLabel?: string; icon?: string; color?: string; area?: string; description?: string; withWorkflow?: boolean; apiName?: string; numberPattern?: string }) {
  const apiName = input.apiName ? slugify(input.apiName) : slugify(input.label);
  if (reg.has(apiName)) throw new ApiError(409, 'exists', `An object "${apiName}" already exists`);
  const def: ObjectDef = {
    apiName,
    label: input.label,
    pluralLabel: input.pluralLabel || `${input.label}s`,
    icon: input.icon || 'Box',
    color: input.color || '#8b5cf6',
    area: input.area || 'custom',
    description: input.description,
    nameField: 'name',
    numberPattern: input.numberPattern || undefined,
    numberOn: input.numberPattern ? 'create' : undefined,
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, inList: true },
      { key: 'description', label: 'Description', type: 'long_text' },
    ],
    layout: { sections: [{ id: 'main', title: 'Details', columns: 2, fields: ['name', 'description'] }] },
    listColumns: ['name'],
    rules: [],
    approvalPolicies: [],
    workflow:
      input.withWorkflow === false
        ? undefined
        : {
            initial: 'new',
            states: [
              { key: 'new', label: 'New', category: 'draft', color: '#64748b', x: 0, y: 0 },
              { key: 'in_progress', label: 'In progress', category: 'active', color: '#3b82f6', x: 260, y: 0 },
              { key: 'done', label: 'Done', category: 'done', color: '#10b981', x: 520, y: 0 },
            ],
            transitions: [
              { key: 'start', label: 'Start', from: ['new'], to: 'in_progress', variant: 'primary' },
              { key: 'complete', label: 'Complete', from: ['in_progress'], to: 'done', variant: 'success' },
              { key: 'reopen', label: 'Reopen', from: ['done'], to: 'in_progress', variant: 'neutral' },
            ],
          },
  };
  await installObject(q, def, false, ctx.principal.id);
  await audit(q, ctx, { action: 'config.object.created', object: apiName, meta: { label: def.label } });
  return def;
}

export async function installObject(q: Q, def: ObjectDef, system: boolean, by: string | null) {
  await q.query('insert into object_defs (api_name, published, published_version, is_system) values ($1,$2,1,$3) on conflict (api_name) do nothing', [def.apiName, JSON.stringify(def), system]);
  await q.query('insert into config_versions (id, object_api_name, version, definition, note, published_by) values ($1,$2,1,$3,$4,$5) on conflict do nothing', [
    uuidv7(),
    def.apiName,
    JSON.stringify(def),
    system ? 'Seeded standard object' : 'Created',
    by,
  ]);
}

export async function versions(q: Q, api: string) {
  const { rows } = await q.query(
    `select v.version, v.note, v.published_at, u.name as published_by_name,
            jsonb_array_length(v.definition->'fields') as field_count
       from config_versions v left join users u on u.id = v.published_by
      where object_api_name=$1 order by version desc`,
    [api],
  );
  return rows;
}

/** KRN-CFG-03: export a configuration package; import shows a diff and publishes on confirm. */
export async function exportPackage(q: Q, apis?: string[]) {
  const { rows } = await q.query<{ api_name: string; published: ObjectDef; published_version: number }>('select api_name, published, published_version from object_defs order by api_name');
  const roles = await q.query<{ key: string; def: unknown }>('select key, def from roles order by key');
  return {
    format: 'scos-config-package',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    objects: rows.filter((r) => !apis?.length || apis.includes(r.api_name)).map((r) => ({ version: r.published_version, definition: r.published })),
    roles: roles.rows.map((r) => r.def),
  };
}
