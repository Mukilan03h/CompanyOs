/**
 * E2E-01 Lead to staffed project (PRD §9) — runs against the API with the real kernel.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, U } from './helpers.ts';

let env: Awaited<ReturnType<typeof boot>>;
beforeAll(async () => {
  env = await boot();
});
afterAll(async () => env?.close());

describe('E2E-01 lead → staffed project', () => {
  const s: Record<string, any> = {};

  it('1. rep qualifies and converts a lead (CRM-02) → account, contact, opportunity in one step', async () => {
    const rep = env.as(U.rep);
    const lead = await rep.post('/api/v1/objects/lead/records', { company: 'Globex Retail West', first_name: 'Lina', last_name: 'Shah', email: 'lina@globexwest.example', source: 'referral', industry: 'retail', country: 'IN', state: 'MH', budget: 4800000 });
    expect(lead.status).toBe(201);
    expect(lead.body.data.score).toBeGreaterThan(50);
    expect((await rep.post(`/api/v1/objects/lead/records/${lead.body.id}/actions/qualify`)).status).toBe(200);
    const conv = await rep.post(`/api/v1/objects/lead/records/${lead.body.id}/actions/convert`);
    expect(conv.status).toBe(200);
    expect(conv.body.record.status).toBe('converted');
    s.account = conv.body.record.data.converted_account;
    s.opp = conv.body.record.data.converted_opportunity;
    expect(s.account).toBeTruthy();
    expect(s.opp).toBeTruthy();
    const acc = await rep.get(`/api/v1/objects/account/records/${s.account}`);
    expect(acc.body.record.name).toBe('Globex Retail West');
    const rel = await rep.get(`/api/v1/objects/account/records/${s.account}/related`);
    expect(rel.body.find((r: any) => r.object === 'contact').total).toBe(1);
    // converting twice is rejected by the workflow
    expect((await rep.post(`/api/v1/objects/lead/records/${lead.body.id}/actions/convert`)).status).toBe(409);
  });

  it('2. architect builds an estimate; cost/price/margin come from the rate-card decision table', async () => {
    const sa = env.as(U.architect);
    const lines: [string, string, number][] = [
      ['senior_engineer', 'bengaluru', 480],
      ['senior_engineer', 'bengaluru', 480],
      ['qa_engineer', 'bengaluru', 480],
      ['project_manager', 'bengaluru', 480],
    ];
    for (const [role, location, hours] of lines) {
      const r = await sa.post('/api/v1/objects/estimate_line/records', { opportunity: s.opp, role, location, hours, seniority: 'senior' });
      expect(r.status).toBe(201);
    }
    const opp = await sa.get(`/api/v1/objects/opportunity/records/${s.opp}`);
    // 480h × (3600 + 3600 + 2100 + 4500) = 66,24,000 price; cost 480 × (1700+1700+950+2200) = 31,44,000
    expect(opp.body.record.data.est_price.amount_minor).toBe(662400000);
    expect(opp.body.record.data.est_cost.amount_minor).toBe(314400000);
    expect(opp.body.record.data.est_margin_pct).toBeCloseTo(52.5, 1);
  });

  it('3. a 22% discount routes to Sales Manager AND CEO; the rep cannot approve (four-eyes)', async () => {
    const rep = env.as(U.rep);
    await rep.patch(`/api/v1/objects/opportunity/records/${s.opp}`, { amount: 5200000 });
    const q = await rep.post('/api/v1/objects/quote/records', { opportunity: s.opp, discount_pct: 22, discount_reason: 'Strategic logo' });
    expect(q.status).toBe(201);
    expect(q.body.data.list_price.amount_minor).toBe(662400000);
    s.quote = q.body.id;
    const sub = await rep.post(`/api/v1/objects/quote/records/${s.quote}/actions/submit`, { comment: 'please approve' });
    expect(sub.status).toBe(200);
    expect(sub.body.approval.status).toBe('pending');
    const detail = await rep.get(`/api/v1/objects/quote/records/${s.quote}`);
    const policy = detail.body.approvals[0];
    const steps = new Set(policy.tasks.map((t: any) => t.step_name));
    expect([...steps].some((x: any) => x.startsWith('Sales Manager'))).toBe(true);
    expect(policy.policy.applicableSteps.map((i: number) => policy.policy.steps[i].id)).toEqual(['sm', 'ceo', 'cfo']);
    // rep has no task; trying to decide someone else's task is denied
    const task = policy.tasks[0];
    const denied = await rep.post(`/api/v1/approvals/tasks/${task.id}/decide`, { decision: 'approve' });
    expect(denied.status).toBe(403);
    // edits while pending are blocked by the workflow lock on transitions
    expect((await rep.post(`/api/v1/objects/quote/records/${s.quote}/actions/send`)).status).toBe(409);
  });

  it('4. approvals complete, customer accepts in the portal → closed-won orchestration runs exactly once', async () => {
    for (const who of [U.salesmgr, U.ceo, U.cfo]) {
      const inbox = await env.as(who).get('/api/v1/approvals/inbox');
      const t = inbox.body.find((x: any) => x.record_id === s.quote);
      expect(t, `inbox of ${who}`).toBeTruthy();
      const d = await env.as(who).post(`/api/v1/approvals/tasks/${t.task_id}/decide`, { decision: 'approve', comment: 'ok' });
      expect(d.status).toBe(200);
    }
    const q = await env.as(U.rep).get(`/api/v1/objects/quote/records/${s.quote}`);
    expect(q.body.record.status).toBe('approved');
    expect((await env.as(U.rep).post(`/api/v1/objects/quote/records/${s.quote}/actions/send`)).status).toBe(200);

    // portal user from another account cannot see it; make the account the customer's by linking a portal user
    const { rows } = await env.db.query<{ id: string }>("select id from users where email=$1", [U.customer]);
    await env.db.query('update users set account_id=$2 where id=$1', [rows[0].id, s.account]);
    const cust = env.as(U.customer);
    await new Promise((r) => setTimeout(r, 16000)); // principal cache TTL
    const acc = await cust.post(`/api/v1/objects/quote/records/${s.quote}/actions/accept`);
    expect(acc.status).toBe(200);
    const opp = await env.as(U.rep).get(`/api/v1/objects/opportunity/records/${s.opp}`);
    expect(opp.body.record.status).toBe('won');
    const projects = await env.db.query<{ id: string }>("select id from records where object_api_name='project' and data->>'opportunity'=$1", [s.opp]);
    expect(projects.rows.length).toBe(1);
    s.project = projects.rows[0].id;
    const ms = await env.db.query("select id from records where object_api_name='milestone' and data->>'project'=$1", [s.project]);
    expect(ms.rows.length).toBe(3);
    const rr = await env.db.query("select id from records where object_api_name='resource_request' and data->>'project'=$1", [s.project]);
    expect(rr.rows.length).toBe(4);
    const proj = await env.as(U.dh).get(`/api/v1/objects/project/records/${s.project}`);
    expect(proj.body.record.data.budget.amount_minor).toBe(662400000);
    // re-running the orchestration creates nothing new (idempotent)
    const { svc, reg, db } = env;
    const { systemCtx } = await import('../src/core.ts');
    const rec = await db.tx((q) => svc.load(q, s.opp));
    await db.tx((q) => svc.runAutomations(q, systemCtx(db, reg), reg.get('opportunity'), rec, ['enter:won'], undefined, 1));
    const again = await env.db.query("select id from records where object_api_name='project' and data->>'opportunity'=$1", [s.opp]);
    expect(again.rows.length).toBe(1);
    const ms2 = await env.db.query("select id from records where object_api_name='milestone' and data->>'project'=$1", [s.project]);
    expect(ms2.rows.length).toBe(3);
  });

  it('5. RM books matching workers → allocation shows on the worker, project staffing updates', async () => {
    const pm = env.as(U.dh);
    await pm.patch(`/api/v1/objects/project/records/${s.project}`, { pm: (await env.db.query<{ id: string }>('select id from users where email=$1', [U.pm])).rows[0].id });
    const rm = env.as(U.rm);
    const reqs = await rm.get(`/api/v1/objects/resource_request/records?filter[project]=${s.project}`);
    expect(reqs.body.total).toBe(4);
    const workers = await rm.get('/api/v1/objects/worker/records?q=Karthik');
    s.worker = workers.body.items[0].id;
    const before = workers.body.items[0].data.allocation_pct ?? 0;
    const req = reqs.body.items.find((r: any) => r.data.role === 'senior_engineer');
    expect((await rm.patch(`/api/v1/objects/resource_request/records/${req.id}`, { fulfilled_by: s.worker, allocation_pct: 50 })).status).toBe(200);
    expect((await rm.post(`/api/v1/objects/resource_request/records/${req.id}/actions/propose`)).status).toBe(200);
    expect((await rm.post(`/api/v1/objects/resource_request/records/${req.id}/actions/confirm`)).status).toBe(200);
    const w = await rm.get(`/api/v1/objects/worker/records/${s.worker}`);
    expect(w.body.record.data.allocation_pct).toBe(before + 50);
    const p = await env.as(U.dh).get(`/api/v1/objects/project/records/${s.project}`);
    expect(p.body.record.data.staffed_fte).toBe(50);
  });

  it('6. consultant submits 40h, PM approves → cost actuals with snapshot rates, entries locked', async () => {
    const dev = env.as(U.dev1);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date(Date.now() - (i + 1) * 86400000).toISOString().slice(0, 10);
      const r = await dev.post('/api/v1/objects/time_entry/records', { project: s.project, work_date: d, hours: 8, notes: 'Checkout build' });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.data.worker).toBe(s.worker); // defaulted from $user.worker_id
      ids.push(r.body.id);
      expect((await dev.post(`/api/v1/objects/time_entry/records/${r.body.id}/actions/submit`)).status).toBe(200);
    }
    // the consultant cannot approve their own time
    expect((await dev.post(`/api/v1/objects/time_entry/records/${ids[0]}/actions/approve`)).status).toBe(403);
    const pm = env.as(U.pm);
    for (const id of ids) expect((await pm.post(`/api/v1/objects/time_entry/records/${id}/actions/approve`)).status).toBe(200);
    const te = await pm.get(`/api/v1/objects/time_entry/records/${ids[0]}`);
    expect(te.body.record.status).toBe('approved');
    expect(te.body.record.data.cost.amount_minor).toBe(8 * 1750 * 100);
    expect(te.body.record.data.bill_amount.amount_minor).toBe(8 * 3600 * 100);
    expect(te.body.permissions.locked).toBe(true);
    // invariant #7: approved time cannot be edited
    expect((await env.as(U.dev1).patch(`/api/v1/objects/time_entry/records/${ids[0]}`, { hours: 9 })).status).toBe(423);
    const p = await env.as(U.dh).get(`/api/v1/objects/project/records/${s.project}`);
    expect(p.body.record.data.hours_logged).toBe(40);
    expect(p.body.record.data.labor_cost.amount_minor).toBe(40 * 1750 * 100);
  });
});
