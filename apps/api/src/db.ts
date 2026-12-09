/**
 * Database adapter. Production / staging use PostgreSQL 16 via `pg` (DATABASE_URL).
 * Local dev and tests fall back to embedded PGlite (real Postgres compiled to WASM) so the
 * whole system runs with zero infrastructure. See docs/adr/ADR-003.
 */
import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export interface Q {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
export interface Db extends Q {
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: 'pg' | 'pglite';
}

export async function openDb(opts: { url?: string; dataDir?: string; memory?: boolean } = {}): Promise<Db> {
  const url = opts.url ?? process.env.DATABASE_URL;
  if (url && !opts.memory) {
    const pg = (await import('pg')).default;
    // BIGINT -> number (all money values are well inside 2^53)
    pg.types.setTypeParser(20, (v: string) => Number(v));
    pg.types.setTypeParser(1700, (v: string) => Number(v));
    const pool = new pg.Pool({ connectionString: url, max: 10 });
    return {
      kind: 'pg',
      query: (sql, params) => pool.query(sql, params as unknown[]) as never,
      exec: async (sql) => {
        await pool.query(sql);
      },
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const r = await fn({ query: (s, p) => c.query(s, p as unknown[]) as never });
          await c.query('COMMIT');
          return r;
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  let dir: string | undefined;
  if (!opts.memory) {
    dir = opts.dataDir ?? process.env.PGLITE_DIR ?? '.data/pglite';
    mkdirSync(dir, { recursive: true });
  }
  const db = dir ? new PGlite(dir) : new PGlite();
  await db.waitReady;
  const norm = (rows: Record<string, unknown>[]) =>
    rows.map((r) => {
      for (const k in r) if (typeof r[k] === 'bigint') r[k] = Number(r[k]);
      return r;
    });
  return {
    kind: 'pglite',
    query: async (sql, params) => ({ rows: norm((await db.query(sql, params)).rows as Record<string, unknown>[]) }) as never,
    exec: async (sql) => {
      await db.exec(sql);
    },
    tx: (fn) => db.transaction((t) => fn({ query: async (s, p) => ({ rows: norm((await t.query(s, p)).rows as Record<string, unknown>[]) }) as never })),
    close: () => db.close(),
  };
}

/** UUID v7: time-ordered ids (PRD 6.1). */
export function uuidv7(): string {
  const ts = BigInt(Date.now());
  const b = randomBytes(16);
  b[0] = Number((ts >> 40n) & 0xffn);
  b[1] = Number((ts >> 32n) & 0xffn);
  b[2] = Number((ts >> 24n) & 0xffn);
  b[3] = Number((ts >> 16n) & 0xffn);
  b[4] = Number((ts >> 8n) & 0xffn);
  b[5] = Number(ts & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const SCHEMA = /* sql */ `
create table if not exists schema_version (version int primary key, applied_at timestamptz default now());

create table if not exists legal_entities (
  id uuid primary key,
  name text not null,
  legal_name text not null,
  country char(2) not null,
  state text,
  base_currency char(3) not null,
  fy_start_month int not null default 4,
  gstin text, pan text, tan text,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key,
  email text unique not null,
  name text not null,
  title text,
  avatar_color text,
  manager_id uuid references users(id),
  roles text[] not null default '{}',
  legal_entity_ids uuid[] not null default '{}',
  account_id uuid,
  kind text not null default 'user',
  timezone text not null default 'Asia/Kolkata',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists roles (
  key text primary key,
  def jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists object_defs (
  api_name text primary key,
  published jsonb not null,
  draft jsonb,
  published_version int not null,
  is_system boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists config_versions (
  id uuid primary key,
  object_api_name text not null,
  version int not null,
  definition jsonb not null,
  note text,
  published_by uuid,
  published_at timestamptz not null default now(),
  unique (object_api_name, version)
);

create table if not exists records (
  id uuid primary key,
  object_api_name text not null,
  legal_entity_id uuid references legal_entities(id),
  number text,
  name text not null,
  status text,
  workflow_version int,
  owner_id uuid references users(id),
  account_id uuid,
  pending_approval_id uuid,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  archived_at timestamptz
);
create index if not exists records_object_idx on records (object_api_name, updated_at desc);
create index if not exists records_owner_idx on records (owner_id);
create index if not exists records_account_idx on records (account_id);
create index if not exists records_data_idx on records using gin (data jsonb_path_ops);
create unique index if not exists records_number_uq on records (object_api_name, number) where number is not null;

create table if not exists sequences (
  key text primary key,
  next_value bigint not null
);

create table if not exists approvals (
  id uuid primary key,
  record_id uuid not null references records(id),
  object_api_name text not null,
  transition_key text not null,
  policy_id text not null,
  policy jsonb not null,
  status text not null default 'pending',
  current_step int not null default 0,
  requested_by uuid not null references users(id),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  snapshot_hash text not null,
  comment text
);
create index if not exists approvals_record_idx on approvals (record_id);

create table if not exists approval_tasks (
  id uuid primary key,
  approval_id uuid not null references approvals(id),
  step_index int not null,
  step_name text not null,
  approver_id uuid not null references users(id),
  status text not null default 'pending',
  decided_at timestamptz,
  decided_by uuid,
  comment text,
  channel text
);
create index if not exists approval_tasks_approver_idx on approval_tasks (approver_id, status);

create table if not exists delegations (
  id uuid primary key,
  from_user uuid not null references users(id),
  to_user uuid not null references users(id),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  day date not null default current_date,
  actor_id uuid,
  on_behalf_of uuid,
  action text not null,
  object_api_name text,
  record_id uuid,
  record_name text,
  before jsonb,
  after jsonb,
  meta jsonb,
  request_id text,
  channel text,
  prev_hash text not null,
  hash text not null
);
create index if not exists audit_record_idx on audit_log (record_id, id desc);
create index if not exists audit_day_idx on audit_log (day, id);

create table if not exists access_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  object_api_name text,
  record_id uuid,
  decision text not null,
  reason text,
  request_id text
);

create table if not exists outbox (
  event_id uuid primary key,
  type text not null,
  version int not null default 1,
  occurred_at timestamptz not null default now(),
  actor uuid,
  legal_entity_id uuid,
  aggregate_type text,
  aggregate_id uuid,
  correlation_id text,
  causation_id text,
  payload jsonb not null,
  published_at timestamptz,
  attempts int not null default 0,
  last_error text
);
create index if not exists outbox_unpublished_idx on outbox (occurred_at) where published_at is null;

create table if not exists webhook_subscriptions (
  id uuid primary key,
  event_pattern text not null,
  url text not null,
  secret_ref text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key,
  user_id uuid not null references users(id),
  kind text not null default 'info',
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists comments (
  id uuid primary key,
  record_id uuid not null references records(id),
  author_id uuid not null references users(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists automation_runs (
  rule_id text not null,
  record_id uuid not null,
  once_key text not null,
  created_record_id uuid,
  at timestamptz not null default now(),
  primary key (rule_id, record_id, once_key)
);

create table if not exists dashboards (
  id uuid primary key,
  name text not null,
  owner_id uuid references users(id),
  roles text[] not null default '{}',
  widgets jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists idempotency_keys (
  key text not null,
  principal_id uuid not null,
  response jsonb not null,
  status int not null,
  created_at timestamptz not null default now(),
  primary key (key, principal_id)
);

create table if not exists period_locks (
  legal_entity_id uuid not null,
  period char(7) not null,
  locked_at timestamptz not null default now(),
  locked_by uuid,
  primary key (legal_entity_id, period)
);

-- Hard invariant #8: audit records are append-only for every role.
create or replace function scos_block_mutation() returns trigger as $$
begin
  raise exception 'audit_log is append-only (% blocked)', tg_op;
end;
$$ language plpgsql;
drop trigger if exists audit_no_update on audit_log;
create trigger audit_no_update before update or delete on audit_log for each row execute function scos_block_mutation();
drop trigger if exists access_no_update on access_log;
create trigger access_no_update before update or delete on access_log for each row execute function scos_block_mutation();
`;

export async function migrate(db: Db) {
  await db.exec(SCHEMA);
  await db.query('insert into schema_version (version) values (1) on conflict do nothing');
}
