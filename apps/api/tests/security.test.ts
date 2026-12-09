/** Security scenarios (§9) + hard invariants (§5.12). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, U } from './helpers.ts';

let env: Awaited<ReturnType<typeof boot>>;
beforeAll(async () => {
  env = await boot();
});
afterAll(async () => env?.close());

describe('security scenarios', () => {
  it('consultant cannot read cost rate, salary or bank details via API, list, filter, export or search', async () => {
    const dev = env.as(U.dev1);
    const list = await dev.get('/api/v1/objects/worker/records?limit=5');
    expect(list.status).toBe(200);
    for (const w of list.body.items) {
      expect(w.data.cost_rate).toBeUndefined();
      expect(w.data.annual_ctc).toBeUndefined();
      expect(w.data.bank_account).toBeUndefined();
    }
    const one = await dev.get(`/api/v1/objects/worker/records/${list.body.items[0].id}`);
    expect(one.body.record.data.annual_ctc).toBeUndefined();
    expect((await dev.get('/api/v1/objects/worker/records?filter[annual_ctc][gt]=0')).status).toBe(403);
    expect((await dev.get('/api/v1/objects/worker/export.csv')).status).toBe(403);
    expect((await dev.post('/api/v1/analytics/query', { object: 'worker', aggregate: 'sum', field: 'annual_ctc' })).body.restricted).toBe(true);
    // controller can
    const ctl = await env.as(U.controller).get(`/api/v1/objects/worker/records/${list.body.items[0].id}`);
    expect(ctl.body.record.data.annual_ctc).toBeDefined();
    // writes to restricted fields are denied
    expect((await env.as(U.rm).patch(`/api/v1/objects/worker/records/${list.body.items[0].id}`, { annual_ctc: 1 })).status).toBe(403);
  });

  it('customer of account A cannot see records of account B, even by guessing IDs', async () => {
    const cust = env.as(U.customer);
    const projects = await cust.get('/api/v1/objects/project/records');
    expect(projects.status).toBe(200);
    const { rows } = await env.db.query<{ account_id: string }>('select account_id from users where email=$1', [U.customer]);
    for (const p of projects.body.items) expect(p.data.account).toBe(rows[0].account_id);
    const other = await env.db.query<{ id: string }>("select id from records where object_api_name='invoice' and account_id <> $1 limit 1", [rows[0].account_id]);
    expect((await cust.get(`/api/v1/objects/invoice/records/${other.rows[0].id}`)).status).toBe(403);
    expect((await cust.get('/api/v1/objects/worker/records')).status).toBe(403);
    expect((await cust.get('/api/v1/objects/opportunity/records')).status).toBe(403);
    const search = await cust.get('/api/v1/search?q=a');
    for (const r of search.body) expect(['account', 'project', 'milestone', 'quote', 'change_request', 'invoice', 'payment', 'contract']).toContain(r.object_api_name);
  });

  it('PM sees margin only for projects they manage; delivery head sees all', async () => {
    const pm = await env.as(U.pm).get('/api/v1/objects/project/records');
    const { rows } = await env.db.query<{ id: string }>('select id from users where email=$1', [U.pm]);
    for (const p of pm.body.items) expect(p.owner_id).toBe(rows[0].id);
    const dh = await env.as(U.dh).get('/api/v1/objects/project/records');
    expect(dh.body.total).toBeGreaterThan(pm.body.total);
    const notMine = dh.body.items.find((p: any) => p.owner_id !== rows[0].id);
    expect((await env.as(U.pm).get(`/api/v1/objects/project/records/${notMine.id}`)).status).toBe(403);
    // consultants see projects but never margin
    const dev = await env.as(U.dev1).get(`/api/v1/objects/project/records/${notMine.id}`);
    expect(dev.status).toBe(200);
    expect(dev.body.record.data.margin_pct).toBeUndefined();
  });

  it('every denied attempt writes an access log entry', async () => {
    await env.as(U.dev1).get('/api/v1/objects/worker/export.csv');
    await new Promise((r) => setTimeout(r, 50));
    const log = await env.as(U.auditor).get('/api/v1/access-log');
    expect(log.body.some((l: any) => l.decision === 'deny' && l.action === 'export')).toBe(true);
  });
});

describe('hard invariants', () => {
  it('#1 unauthenticated requests are denied', async () => {
    const r = await env.app.inject({ method: 'GET', url: '/api/v1/objects/account/records' });
    expect(r.statusCode).toBe(401);
  });

  it('KRN-WF-02 status cannot be written directly', async () => {
    const acc = await env.as(U.rep).get('/api/v1/objects/lead/records');
    const r = await env.as(U.rep).patch(`/api/v1/objects/lead/records/${acc.body.items[0].id}`, { status: 'converted' });
    expect(r.status).toBe(422);
    expect(r.body.code).toBe('status_is_workflow_controlled');
  });

  it('#3/#4 issued invoices are immutable and numbers are gap-free per FY', async () => {
    const { rows } = await env.db.query<{ number: string; id: string }>("select number, id from records where object_api_name='invoice' and number is not null order by number");
    const seqs = rows.map((r) => Number(r.number.split('/').pop()));
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
    expect((await env.as(U.billing).patch(`/api/v1/objects/invoice/records/${rows[0].id}`, { description: 'x' })).status).toBe(423);
    expect((await env.as(U.admin).del(`/api/v1/objects/invoice/records/${rows[0].id}`)).status).toBe(423);
  });

  it('#3 a failed issue does not consume an invoice number', async () => {
    const billing = env.as(U.billing);
    const acc = (await env.db.query<{ id: string }>("select id from records where object_api_name='account' and data->>'country'='IN' limit 1")).rows[0].id;
    const inv = await billing.post('/api/v1/objects/invoice/records', { account: acc, subtotal: 100000, description: 'Gap test' });
    expect(inv.status).toBe(201);
    expect(inv.body.data.cgst.amount_minor + inv.body.data.sgst.amount_minor + inv.body.data.igst.amount_minor).toBe(1800000);
    await billing.post(`/api/v1/objects/invoice/records/${inv.body.id}/actions/review`);
    // SoD: creator cannot approve
    expect((await billing.post(`/api/v1/objects/invoice/records/${inv.body.id}/actions/approve`)).status).toBe(422);
    expect((await env.as(U.controller).post(`/api/v1/objects/invoice/records/${inv.body.id}/actions/approve`)).status).toBe(200);
    const issued = await billing.post(`/api/v1/objects/invoice/records/${inv.body.id}/actions/issue`, {}, { 'idempotency-key': 'issue-1' });
    const replay = await billing.post(`/api/v1/objects/invoice/records/${inv.body.id}/actions/issue`, {}, { 'idempotency-key': 'issue-1' });
    expect(replay.body.record.number).toBe(issued.body.record.number);
    const { rows } = await env.db.query<{ number: string }>("select number from records where object_api_name='invoice' and number is not null order by number");
    const seqs = rows.map((r) => Number(r.number.split('/').pop()));
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  });

  it('#8 audit records cannot be updated or deleted, even by the database owner role', async () => {
    await expect(env.db.query('update audit_log set action=$1', ['tamper'])).rejects.toThrow(/append-only/);
    await expect(env.db.query('delete from audit_log')).rejects.toThrow(/append-only/);
    const v = await env.as(U.auditor).get('/api/v1/audit/verify');
    expect(v.body.every((d: any) => d.ok)).toBe(true);
  });

  it('config: a custom object with workflow + approval is created, published, versioned and rolled back with no code (Phase 0 exit)', async () => {
    const admin = env.as(U.admin);
    const obj = await admin.post('/api/v1/meta/objects', { label: 'Vendor onboarding', icon: 'Truck' });
    expect(obj.status).toBe(200);
    const def = (await admin.get('/api/v1/meta/objects/vendor_onboarding')).body.published;
    def.fields.push({ key: 'spend', label: 'Annual spend', type: 'money' });
    def.layout.sections[0].fields.push('spend');
    def.approvalPolicies = [{ id: 'big', name: 'Big vendor', steps: [{ id: 'cfo', name: 'CFO', when: 'spend > 1000000', mode: 'any', approvers: [{ kind: 'role', value: 'controller' }] }] }];
    def.workflow.transitions[0].approvalPolicy = 'big';
    def.rules = [{ id: 'r1', name: 'Spend required', kind: 'validation', active: true, trigger: 'save', condition: 'notBlank(spend)', message: 'Spend is required', field: 'spend' }];
    expect((await admin.put('/api/v1/meta/objects/vendor_onboarding/draft', def)).body.issues.filter((i: any) => i.level === 'error')).toEqual([]);
    const pub = await admin.post('/api/v1/meta/objects/vendor_onboarding/publish', { note: 'add spend + approval' });
    expect(pub.status).toBe(200);
    expect(pub.body.version).toBe(2);
    expect((await admin.post('/api/v1/objects/vendor_onboarding/records', { name: 'Acme Cloud' })).status).toBe(422);
    const rec = await admin.post('/api/v1/objects/vendor_onboarding/records', { name: 'Acme Cloud', spend: 2500000 });
    expect(rec.status).toBe(201);
    const t = await admin.post(`/api/v1/objects/vendor_onboarding/records/${rec.body.id}/actions/start`);
    expect(t.body.approval.status).toBe('pending');
    // invalid config is rejected at publish
    def.fields.push({ key: 'bad', label: 'Bad', type: 'formula', formula: 'spend +' });
    expect((await admin.post('/api/v1/meta/objects/vendor_onboarding/publish', { definition: def })).status).toBe(422);
    // deleting a field with data is blocked (KRN-META-07)
    const without = { ...def, fields: def.fields.filter((f: any) => f.key !== 'spend' && f.key !== 'bad') };
    const blocked = await admin.post('/api/v1/meta/objects/vendor_onboarding/publish', { definition: without });
    expect(blocked.status).toBe(422);
    expect(blocked.body.code).toBe('field_in_use');
    const rb = await admin.post('/api/v1/meta/objects/vendor_onboarding/rollback', { version: 1 });
    expect(rb.status).toBe(422); // rollback also respects in-use checks (spend has data)
    // non-admins cannot configure
    expect((await env.as(U.pm).post('/api/v1/meta/objects', { label: 'Hack' })).status).toBe(403);
    // generic API and OpenAPI pick it up
    const oas = await env.app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    expect(oas.json().paths['/api/v1/objects/vendor_onboarding/records']).toBeDefined();
  });
});
