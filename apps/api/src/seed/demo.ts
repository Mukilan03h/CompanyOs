/**
 * Installation + reproducible demo tenant (PRD §16.3). Everything goes through the service
 * layer so audit, events, roll-ups, numbering and automations behave exactly as in production.
 */
import { uuidv7, type Db } from '../db.ts';
import { systemCtx, type Ctx, type Registry } from '../core.ts';
import { installObject } from '../services/meta.ts';
import type { RecordService } from '../services/records.ts';
import { STANDARD_OBJECTS } from './metadata.ts';
import { DEFAULT_ROLES } from './roles.ts';

export const SYSTEM_USER = '00000000-0000-7000-8000-000000000000';

/** Deterministic PRNG (mulberry32) so the demo tenant is reproducible. */
function rng(seed = 20261209) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function install(db: Db, reg: Registry) {
  const { rows } = await db.query<{ c: number }>('select count(*)::int as c from object_defs');
  if (rows[0].c > 0) return false;
  await db.tx(async (q) => {
    for (const def of STANDARD_OBJECTS) await installObject(q, def, true, null);
    for (const r of DEFAULT_ROLES) await q.query('insert into roles (key, def) values ($1,$2) on conflict do nothing', [r.key, JSON.stringify(r)]);
    await q.query(
      `insert into users (id, email, name, title, roles, kind, avatar_color) values ($1,'system@scos.local','System','Automation',$2,'service','#64748b') on conflict do nothing`,
      [SYSTEM_USER, ['system_admin']],
    );
  });
  await reg.load();
  return true;
}

const PEOPLE: { key: string; name: string; email: string; title: string; roles: string[]; color: string; manager?: string; worker?: { role: string; seniority: string; location: string; dept: string; skills: string[]; cost: number } }[] = [
  { key: 'admin', name: 'Aarav Mehta', email: 'aarav@acme.dev', title: 'Business Systems Admin', roles: ['system_admin'], color: '#ef4444' },
  { key: 'ceo', name: 'Priya Raman', email: 'priya@acme.dev', title: 'Chief Executive Officer', roles: ['exec'], color: '#f59e0b' },
  { key: 'cfo', name: 'Vikram Shah', email: 'vikram@acme.dev', title: 'Chief Financial Officer', roles: ['exec', 'controller'], color: '#eab308', manager: 'ceo' },
  { key: 'salesmgr', name: 'Neha Iyer', email: 'neha@acme.dev', title: 'Head of Sales', roles: ['sales_manager'], color: '#a855f7', manager: 'ceo' },
  { key: 'rep', name: 'Rohan Kapoor', email: 'rohan@acme.dev', title: 'Account Executive', roles: ['sales_rep'], color: '#8b5cf6', manager: 'salesmgr' },
  { key: 'rep2', name: 'Tara Bose', email: 'tara@acme.dev', title: 'Account Executive', roles: ['sales_rep'], color: '#c084fc', manager: 'salesmgr' },
  { key: 'architect', name: 'Arjun Nair', email: 'arjun@acme.dev', title: 'Solution Architect', roles: ['solution_architect'], color: '#14b8a6', manager: 'dh', worker: { role: 'architect', seniority: 'lead', location: 'bengaluru', dept: 'engineering', skills: ['Architecture', 'AWS', 'Node.js'], cost: 3100 } },
  { key: 'legal', name: 'Kavya Menon', email: 'kavya@acme.dev', title: 'Legal Counsel', roles: ['legal'], color: '#64748b', manager: 'ceo' },
  { key: 'dh', name: 'Sanjay Gupta', email: 'sanjay@acme.dev', title: 'VP Delivery', roles: ['delivery_head'], color: '#10b981', manager: 'ceo' },
  { key: 'pm', name: 'Ananya Das', email: 'ananya@acme.dev', title: 'Project Manager', roles: ['project_manager'], color: '#22c55e', manager: 'dh', worker: { role: 'project_manager', seniority: 'senior', location: 'bengaluru', dept: 'delivery', skills: ['Agile', 'Scrum', 'Stakeholder mgmt'], cost: 2300 } },
  { key: 'pm2', name: 'Rahul Verma', email: 'rahul@acme.dev', title: 'Project Manager', roles: ['project_manager'], color: '#4ade80', manager: 'dh', worker: { role: 'project_manager', seniority: 'senior', location: 'pune', dept: 'delivery', skills: ['Agile', 'Fintech'], cost: 2200 } },
  { key: 'rm', name: 'Meera Pillai', email: 'meera@acme.dev', title: 'Resource Manager', roles: ['resource_manager'], color: '#0ea5e9', manager: 'dh' },
  { key: 'lm', name: 'Farah Khan', email: 'farah@acme.dev', title: 'Engineering Manager', roles: ['line_manager'], color: '#84cc16', manager: 'dh', worker: { role: 'tech_lead', seniority: 'lead', location: 'bengaluru', dept: 'engineering', skills: ['React', 'Node.js', 'PostgreSQL'], cost: 2600 } },
  { key: 'dev1', name: 'Karthik Reddy', email: 'karthik@acme.dev', title: 'Senior Engineer', roles: ['consultant'], color: '#06b6d4', manager: 'lm', worker: { role: 'senior_engineer', seniority: 'senior', location: 'bengaluru', dept: 'engineering', skills: ['React', 'TypeScript', 'Node.js'], cost: 1750 } },
  { key: 'dev2', name: 'Divya Joshi', email: 'divya@acme.dev', title: 'Senior Engineer', roles: ['consultant'], color: '#22d3ee', manager: 'lm', worker: { role: 'senior_engineer', seniority: 'senior', location: 'pune', dept: 'engineering', skills: ['Java', 'Spring', 'Kafka'], cost: 1700 } },
  { key: 'qa', name: 'Ishaan Malhotra', email: 'ishaan@acme.dev', title: 'QA Engineer (contractor)', roles: ['consultant'], color: '#67e8f9', manager: 'lm', worker: { role: 'qa_engineer', seniority: 'mid', location: 'chennai', dept: 'quality', skills: ['Playwright', 'Test automation'], cost: 1000 } },
  { key: 'billing', name: 'Sunita Rao', email: 'sunita@acme.dev', title: 'Billing Specialist', roles: ['billing_specialist'], color: '#0d9488', manager: 'cfo' },
  { key: 'controller', name: 'Deepak Jain', email: 'deepak@acme.dev', title: 'Finance Controller', roles: ['controller'], color: '#0369a1', manager: 'cfo' },
  { key: 'auditor', name: 'Leela Krishnan', email: 'leela@acme.dev', title: 'Internal Auditor', roles: ['auditor'], color: '#78716c', manager: 'cfo' },
];

const EXTRA_WORKERS: [string, string, string, string, string, string[], number][] = [
  ['Aditya Kulkarni', 'engineer', 'mid', 'pune', 'engineering', ['React', 'TypeScript'], 1150],
  ['Sneha Patil', 'engineer', 'junior', 'pune', 'engineering', ['Python', 'Django'], 900],
  ['Manish Tiwari', 'senior_engineer', 'senior', 'bengaluru', 'engineering', ['Go', 'Kubernetes'], 1800],
  ['Pooja Hegde', 'designer', 'mid', 'bengaluru', 'design', ['Figma', 'UX research'], 1300],
  ['Rakesh Yadav', 'devops_engineer', 'senior', 'chennai', 'engineering', ['AWS', 'Terraform', 'Kubernetes'], 1650],
  ['Nisha Agarwal', 'qa_engineer', 'mid', 'chennai', 'quality', ['Selenium', 'API testing'], 950],
  ['Siddharth Rao', 'tech_lead', 'lead', 'bengaluru', 'engineering', ['Java', 'Microservices'], 2450],
  ['Ayesha Siddiqui', 'engineer', 'mid', 'bengaluru', 'engineering', ['Flutter', 'Firebase'], 1100],
  ['Gaurav Sinha', 'senior_engineer', 'senior', 'pune', 'engineering', ['.NET', 'Azure'], 1750],
  ['Lakshmi Narayanan', 'engineer', 'junior', 'chennai', 'engineering', ['React', 'Node.js'], 850],
  ['Ethan Brooks', 'senior_engineer', 'senior', 'remote_us', 'engineering', ['React', 'GraphQL'], 4500],
  ['Ritu Saxena', 'designer', 'senior', 'pune', 'design', ['Design systems', 'Figma'], 1600],
];

const ACCOUNTS: [string, string, string, string | null, string | null][] = [
  // name, industry, country, state, gstin
  ['Globex Retail', 'retail', 'IN', 'MH', '27AAPFG0939F1ZV'],
  ['Initech Payments', 'fintech', 'IN', 'KA', '29AACCI1234K1Z2'],
  ['Lumen Health Systems', 'healthcare', 'IN', 'TN', '33AABCL5678M1Z9'],
  ['Kestrel Logistics', 'logistics', 'IN', 'TG', '36AADCK2345L1Z4'],
  ['Saffron Foods', 'retail', 'IN', 'GJ', '24AAECS3456N1Z1'],
  ['Brightpath Learning', 'education', 'IN', 'DL', '07AAFCB4567P1Z8'],
  ['Orbital Media', 'media', 'IN', 'KA', '29AAGCO5678Q1Z6'],
  ['Vantage Manufacturing', 'manufacturing', 'IN', 'MH', '27AAHCV6789R1Z3'],
  ['Tidewater Capital', 'fintech', 'US', null, null],
  ['Nimbus Analytics', 'saas', 'US', null, null],
  ['Atlas Insurance', 'fintech', 'GB', null, null],
  ['Coral Bank', 'fintech', 'AE', null, null],
];

const d = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

export async function seedDemo(db: Db, reg: Registry, svc: RecordService) {
  const { rows } = await db.query<{ c: number }>("select count(*)::int as c from users where kind='user'");
  if (rows[0].c > 0) return false;
  const rand = rng();
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const sys = systemCtx(db, reg, { id: SYSTEM_USER });
  const users: Record<string, string> = {};

  await db.tx(async (q) => {
    const inEntity = uuidv7();
    const usEntity = uuidv7();
    await q.query(
      `insert into legal_entities (id, name, legal_name, country, state, base_currency, fy_start_month, gstin, pan, tan, address) values
       ($1,'Acme Software India','Acme Software Pvt Ltd','IN','KA','INR',4,'29AABCA1234D1Z5','AABCA1234D','BLRA12345B','4th Floor, Prestige Tech Park, Bengaluru 560103'),
       ($2,'Acme Software Inc','Acme Software Inc','US',null,'USD',1,null,null,null,'500 Market St, San Francisco CA')`,
      [inEntity, usEntity],
    );
    for (const p of PEOPLE) users[p.key] = uuidv7();
    for (const p of PEOPLE)
      await q.query('insert into users (id, email, name, title, roles, manager_id, avatar_color, legal_entity_ids) values ($1,$2,$3,$4,$5,null,$6,$7)', [users[p.key], p.email, p.name, p.title, p.roles, p.color, [inEntity]]);
    for (const p of PEOPLE) if (p.manager) await q.query('update users set manager_id=$2 where id=$1', [users[p.key], users[p.manager]]);
  });

  const as = (key: string): Ctx => {
    const person = PEOPLE.find((p) => p.key === key)!;
    const teamIds = PEOPLE.filter((p) => p.manager === key).map((p) => users[p.key]);
    return { ...systemCtx(db, reg, { id: users[key], name: person.name, roles: person.roles, teamIds, managerId: person.manager ? users[person.manager] : null }), system: false, channel: 'seed' };
  };
  const create = (object: string, data: Record<string, unknown>, ownerKey?: string, seedStatus?: string) =>
    db.tx((q) => svc.create(q, sys, object, { ...data, owner_id: ownerKey ? users[ownerKey] : SYSTEM_USER }, { seedStatus }));
  const move = (object: string, id: string, t: string, who = 'admin', comment?: string) => db.tx((q) => svc.transition(q, as(who), object, id, t, { comment, skipApproval: true }));

  /* ---------- workers ---------- */
  const workers: { id: string; name: string; cost: number; userKey?: string }[] = [];
  for (const p of PEOPLE.filter((x) => x.worker)) {
    const w = p.worker!;
    const r = await create('worker', {
      name: p.name,
      email: p.email,
      user: users[p.key],
      worker_type: p.key === 'qa' ? 'contractor' : 'employee',
      title: p.title,
      department: w.dept,
      location: w.location,
      role: w.role,
      seniority: w.seniority,
      skills: w.skills,
      manager: p.manager ? users[p.manager] : null,
      start_date: d(-400 - Math.floor(rand() * 900)),
      cost_rate: w.cost,
      annual_ctc: Math.round((w.cost * 1840) / 1.3 / 1000) * 1000,
      bank_account: `HDFC0001234 · XXXXXX${Math.floor(1000 + rand() * 8999)}`,
      pan: `ABCPK${Math.floor(1000 + rand() * 8999)}L`,
      personal_phone: `+91 98${Math.floor(10000000 + rand() * 89999999)}`,
    }, 'rm');
    workers.push({ id: r.id, name: p.name, cost: w.cost, userKey: p.key });
  }
  for (const [name, role, seniority, location, dept, skills, cost] of EXTRA_WORKERS) {
    const r = await create('worker', {
      name,
      email: `${name.toLowerCase().split(' ')[0]}@acme.dev`,
      worker_type: location === 'remote_us' ? 'contractor' : 'employee',
      title: role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      department: dept,
      location,
      role,
      seniority,
      skills,
      manager: users.lm,
      start_date: d(-200 - Math.floor(rand() * 1200)),
      cost_rate: cost,
      annual_ctc: Math.round((cost * 1840) / 1.3 / 1000) * 1000,
    }, 'rm');
    workers.push({ id: r.id, name, cost });
  }

  /* ---------- accounts & contacts ---------- */
  const accounts: { id: string; name: string; country: string }[] = [];
  const firstNames = ['Maria', 'Rajesh', 'Anjali', 'David', 'Fatima', 'Sameer', 'Olivia', 'Harish', 'Chloe', 'Imran', 'Nandini', 'James'];
  for (let i = 0; i < ACCOUNTS.length; i++) {
    const [name, industry, country, state, gstin] = ACCOUNTS[i];
    const r = await create('account', {
      name,
      legal_name: country === 'IN' ? `${name} Pvt Ltd` : `${name} ${country === 'GB' ? 'Ltd' : 'Inc'}`,
      type: i < 9 ? 'customer' : 'prospect',
      industry,
      country,
      state,
      gstin,
      website: `https://www.${name.toLowerCase().replace(/[^a-z]/g, '')}.example`,
      payment_terms_days: pick([30, 30, 45, 15]),
      account_manager: users[i % 2 ? 'rep2' : 'rep'],
    }, i % 2 ? 'rep2' : 'rep');
    accounts.push({ id: r.id, name, country });
    const fn = firstNames[i];
    await create('contact', { account: r.id, first_name: fn, last_name: pick(['Sharma', 'Lopez', 'Fernandes', 'Chen', 'Khan', 'Iyer', 'Smith']), email: `${fn.toLowerCase()}@${name.toLowerCase().replace(/[^a-z]/g, '')}.example`, title: pick(['CTO', 'VP Engineering', 'Head of Digital', 'Procurement Lead']), roles: ['sponsor', 'approver'], portal_access: i === 0 }, i % 2 ? 'rep2' : 'rep');
    await create('contact', { account: r.id, first_name: pick(firstNames), last_name: 'Accounts', email: `ap@${name.toLowerCase().replace(/[^a-z]/g, '')}.example`, title: 'Accounts Payable', roles: ['billing'] }, i % 2 ? 'rep2' : 'rep');
  }

  // customer portal user for Globex (separate realm in production — KRN-AUTH-02)
  const portalId = uuidv7();
  await db.query(`insert into users (id, email, name, title, roles, kind, account_id, avatar_color) values ($1,'maria@globexretail.example','Maria Lopez','CTO, Globex Retail',$2,'portal',$3,'#e11d48')`, [
    portalId,
    ['customer_user'],
    accounts[0].id,
  ]);

  /* ---------- leads ---------- */
  const leadSeeds: [string, string, string, string, number, string][] = [
    ['Zenith Motors', 'Aisha', 'referral', 'manufacturing', 6500000, 'qualified'],
    ['Peregrine Travel', 'Vivek', 'web', 'saas', 1800000, 'working'],
    ['Quartz Pharma', 'Rina', 'event', 'healthcare', 4200000, 'new'],
    ['Monsoon Apparel', 'Kabir', 'outbound', 'retail', 900000, 'new'],
    ['Helix Diagnostics', 'Shreya', 'partner', 'healthcare', 3000000, 'working'],
    ['Polar Freight', 'Arnav', 'web', 'logistics', 1200000, 'disqualified'],
    ['Cobalt Securities', 'Megha', 'referral', 'fintech', 7500000, 'qualified'],
    ['Lotus Schools', 'Varun', 'email', 'education', 600000, 'new'],
  ];
  for (const [company, first, source, industry, budget, status] of leadSeeds)
    await create('lead', { company, first_name: first, last_name: pick(['Menon', 'Gupta', 'Sethi', 'Rao']), email: `${first.toLowerCase()}@${company.toLowerCase().replace(/[^a-z]/g, '')}.example`, source, industry, country: 'IN', state: pick(['KA', 'MH', 'TN']), budget, disqualify_reason: status === 'disqualified' ? 'no_budget' : null }, pick(['rep', 'rep2']), status);

  /* ---------- opportunities ---------- */
  const oppStages = ['discovery', 'discovery', 'solutioning', 'solutioning', 'proposal', 'proposal', 'negotiation', 'negotiation', 'won', 'won', 'won', 'won', 'won', 'won', 'lost', 'lost', 'proposal', 'solutioning', 'negotiation', 'discovery'];
  const opps: { id: string; account: number; amount: number; stage: string; name: string; model: string }[] = [];
  const projectNames = ['Omnichannel Commerce Platform', 'Payments Gateway Modernisation', 'Patient Portal 2.0', 'Fleet Tracking Suite', 'Supply Chain Analytics', 'Learning Experience Platform', 'Video CMS Rebuild', 'Smart Factory MES', 'Trading Risk Dashboard', 'Data Platform on AWS', 'Claims Automation', 'Mobile Banking App'];
  for (let i = 0; i < oppStages.length; i++) {
    const ai = i % accounts.length;
    const stage = oppStages[i];
    const amount = Math.round((1500000 + rand() * 9000000) / 50000) * 50000;
    const name = `${accounts[ai].name.split(' ')[0]} — ${projectNames[i % projectNames.length]}`;
    const model = pick(['fixed', 'tm', 'milestone', 'fixed', 'retainer']);
    const r = await create(
      'opportunity',
      {
        name,
        account: accounts[ai].id,
        type: i % 5 === 0 ? 'expansion' : 'new',
        amount: accounts[ai].country === 'IN' ? amount : { amount: Math.round(amount / 85), currency: 'USD' },
        close_date: stage === 'won' || stage === 'lost' ? d(-10 - Math.floor(rand() * 150)) : d(10 + Math.floor(rand() * 120)),
        forecast_category: stage === 'negotiation' ? 'commit' : stage === 'proposal' ? 'best_case' : 'pipeline',
        delivery_model: model,
        est_start_date: d(-90 + Math.floor(rand() * 150)),
        loss_reason: stage === 'lost' ? pick(['price', 'competitor', 'timing']) : null,
        competitor: pick(['Infosys', 'In-house team', 'Thoughtworks', 'Freelancers', null]),
      },
      i % 2 ? 'rep2' : 'rep',
      stage,
    );
    opps.push({ id: r.id, account: ai, amount, stage, name, model });
  }

  /* ---------- estimate lines on open deals ---------- */
  const team: [string, string, number][] = [
    ['senior_engineer', 'bengaluru', 480],
    ['senior_engineer', 'pune', 480],
    ['qa_engineer', 'chennai', 400],
    ['project_manager', 'bengaluru', 240],
  ];
  for (const o of opps.filter((x) => ['solutioning', 'proposal', 'negotiation'].includes(x.stage)).slice(0, 6))
    for (const [role, location, hours] of team) await create('estimate_line', { opportunity: o.id, role, location, seniority: 'senior', hours, phase: 'build' }, 'architect');

  /* ---------- quotes ---------- */
  const negotiation = opps.filter((o) => o.stage === 'negotiation');
  const proposal = opps.filter((o) => o.stage === 'proposal');
  const q1 = await create('quote', { opportunity: negotiation[0].id, discount_pct: 22, discount_reason: 'Strategic logo in retail vertical', terms: 'Fixed-price build in 3 milestones.' }, 'rep');
  // E2E-01 step 3: rep submits a 22% discount → Sales Manager + CEO approvals (four-eyes)
  await db.tx((q) => svc.transition(q, as('rep'), 'quote', q1.id, 'submit', { comment: 'Customer asked for 22% to beat in-house estimate' }));
  const q2 = await create('quote', { opportunity: proposal[0].id, discount_pct: 5, terms: 'T&M with monthly cap.' }, 'rep2');
  await move('quote', q2.id, 'submit', 'rep2');
  await move('quote', q2.id, 'send', 'rep2');
  await create('quote', { opportunity: proposal[1]?.id ?? proposal[0].id, discount_pct: 12, discount_reason: 'Multi-year commitment' }, 'rep');

  /* ---------- contracts ---------- */
  for (const o of opps.filter((x) => x.stage === 'won').slice(0, 4)) {
    const msa = await create('contract', { account: accounts[o.account].id, type: 'msa', effective_date: d(-300), end_date: d(430), value: o.amount, opportunity: o.id }, 'legal', 'active');
    await create('contract', { account: accounts[o.account].id, type: 'sow', parent_contract: msa.id, effective_date: d(-60), end_date: d(120 - Math.floor(rand() * 200)), value: o.amount, opportunity: o.id, payment_terms_days: o.account === 1 ? 60 : 30 }, 'legal', 'signed');
  }

  /* ---------- projects for won deals ---------- */
  const pms = ['pm', 'pm2'];
  const projects: { id: string; name: string; workers: number[]; account: string; model: string; billRate: number }[] = [];
  const won = opps.filter((o) => o.stage === 'won');
  for (let i = 0; i < won.length; i++) {
    const o = won[i];
    const pmKey = pms[i % 2];
    const status = i === won.length - 1 ? 'planned' : i === 4 ? 'on_hold' : 'active';
    const billRate = accounts[o.account].country === 'IN' ? 3600 : 3600;
    const budgetCost = Math.round(o.amount * (0.52 + rand() * 0.2));
    const p = await create(
      'project',
      {
        name: projectNames[i % projectNames.length],
        account: accounts[o.account].id,
        opportunity: o.id,
        billing_type: o.model === 'retainer' ? 'retainer' : o.model,
        pm: users[pmKey],
        delivery_head: users.dh,
        start_date: d(-75 + i * 5),
        end_date: d(60 + i * 20),
        contract_value: o.amount,
        budget: o.amount,
        budget_cost: budgetCost,
        bill_rate: billRate,
        summary: 'Sprint cadence healthy. Next: UAT environment hand-off.',
      },
      pmKey,
      status,
    );
    const ws = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].sort(() => rand() - 0.5).slice(0, 3 + Math.floor(rand() * 2));
    projects.push({ id: p.id, name: projectNames[i % projectNames.length], workers: ws, account: accounts[o.account].id, model: o.model, billRate });
    const msNames = ['Discovery & design', 'Build & integrate', 'UAT & go-live'];
    for (let m = 0; m < 3; m++) {
      const mstatus = m === 0 ? (i % 3 === 0 ? 'accepted' : 'billed') : m === 1 ? (i % 2 ? 'delivered' : 'in_progress') : 'planned';
      await create('milestone', { project: p.id, name: msNames[m], sequence: m + 1, due_date: d(-40 + m * 45 + i * 3), billing_amount: Math.round(o.amount * [0.2, 0.5, 0.3][m]), acceptance_required: true }, pmKey, mstatus);
    }
    // bookings
    for (const wi of ws) await create('booking', { worker: workers[wi].id, project: p.id, type: 'hard', start_date: d(-75 + i * 5), end_date: d(60 + i * 20), allocation_pct: pick([50, 50, 100, 100, 100]), override_reason: 'Seed' }, 'rm');
    // RAID
    await create('raid_item', { project: p.id, type: 'risk', title: pick(['Third-party API rate limits', 'Key SME availability in UAT', 'Scope creep on reporting module', 'Data migration quality']), severity: pick(['medium', 'high', 'high', 'critical', 'low']), due_date: d(7 + Math.floor(rand() * 30)), owner_user: users[pmKey], mitigation: 'Weekly check-in with client architect.' }, pmKey, pick(['open', 'mitigating']));
    if (i % 2 === 0) await create('raid_item', { project: p.id, type: 'decision', title: 'Use PostgreSQL over MongoDB for core ledger', severity: 'low', owner_user: users.architect }, pmKey, 'closed');
  }

  /* ---------- time entries: 6 weeks, approved with rate snapshots ---------- */
  for (const p of projects.slice(0, won.length - 1)) {
    for (const wi of p.workers) {
      const w = workers[wi];
      for (let week = 6; week >= 1; week--) {
        for (const day of [1, 3]) {
          const hours = pick([6, 7, 8, 8, 8]);
          const billable = p.model !== 'internal';
          await create(
            'time_entry',
            {
              worker: w.id,
              project: p.id,
              work_date: d(-week * 7 + day),
              hours,
              billable,
              activity: pick(['development', 'development', 'testing', 'meetings']),
              notes: pick(['Checkout API + tests', 'Sprint review & demo', 'Fixed payment edge cases', 'Integration with ERP', 'Performance tuning']),
              bill_rate: p.billRate,
              cost_rate: w.cost,
              cost: hours * w.cost,
              bill_amount: billable ? hours * p.billRate : 0,
            },
            w.userKey ?? 'lm',
            'approved',
          );
        }
      }
    }
  }
  // pending timesheet for E2E: Karthik's week awaiting PM approval
  const karthik = workers.find((w) => w.userKey === 'dev1')!;
  const p0 = projects[0];
  for (let day = 0; day < 5; day++) {
    const t = await create('time_entry', { worker: karthik.id, project: p0.id, work_date: d(-6 + day), hours: 8, billable: true, activity: 'development', notes: 'Checkout service — sprint 7' }, 'dev1');
    await move('time_entry', t.id, 'submit', 'dev1');
  }

  /* ---------- expenses ---------- */
  const expSeeds: [string, string, number, string, string][] = [
    ['dev1', 'travel', 18500, 'Flight BLR→BOM for Globex workshop', 'finance_approved'],
    ['dev1', 'meals', 2400, 'Team dinner during go-live', 'submitted'],
    ['dev2', 'lodging', 12800, 'Hotel 2 nights, Pune', 'manager_approved'],
    ['qa', 'software', 4999, 'BrowserStack monthly', 'reimbursed'],
    ['pm', 'client_entertainment', 7600, 'Steering committee lunch', 'submitted'],
    ['lm', 'travel', 950, 'Cab to client site', 'draft'],
  ];
  for (const [who, category, amount, description, status] of expSeeds) {
    const w = workers.find((x) => x.userKey === who)!;
    await create('expense', { worker: w.id, project: projects[0].id, expense_date: d(-Math.floor(rand() * 25)), category, amount, billable: category === 'travel', receipt: 'https://receipts.example/r/' + Math.floor(rand() * 99999), description }, who, status);
  }

  /* ---------- invoices & payments (real transitions → gap-free numbers) ---------- */
  const invoiceMilestones = await db.query<{ id: string; data: { project: string; billing_amount: { amount_minor: number }; account: string } ; status: string; name: string }>(
    "select id, data, status, name from records where object_api_name='milestone' and status in ('billed') order by created_at",
  );
  let n = 0;
  for (const m of invoiceMilestones.rows) {
    n++;
    const inv = await create(
      'invoice',
      {
        account: m.data.account,
        project: m.data.project,
        description: `Milestone: ${m.name}`,
        invoice_date: d(-20 - n * 11),
        due_date: d(-20 - n * 11 + 30),
        subtotal: m.data.billing_amount.amount_minor / 100,
      },
      'billing',
    );
    await move('invoice', inv.id, 'review', 'billing');
    await move('invoice', inv.id, 'approve', 'controller');
    await move('invoice', inv.id, 'issue', 'billing');
    if (n % 3 !== 0) {
      const fresh = await db.tx((q) => svc.load(q, inv.id));
      const total = (fresh.data.total as { amount_minor: number }).amount_minor / 100;
      const sub = (fresh.data.subtotal as { amount_minor: number }).amount_minor / 100;
      const tds = Math.round(sub * 0.1);
      const full = n % 3 === 1;
      await create('payment', { invoice: inv.id, payment_date: d(-5 - n), amount: full ? total - tds : Math.round((total - tds) / 2), tds_withheld: tds, method: 'bank_transfer', reference: `UTR${Math.floor(100000000 + rand() * 899999999)}` }, 'billing');
    }
  }
  // accepted milestones → draft invoices created by automation already? (only when accepted via transition). Create one billing queue draft explicitly:
  const accepted = await db.query<{ id: string }>("select id from records where object_api_name='milestone' and status='delivered' order by created_at limit 1");
  if (accepted.rows[0]) await move('milestone', accepted.rows[0].id, 'accept', 'pm');

  /* ---------- change request awaiting approval ---------- */
  const cr = await create('change_request', { project: projects[0].id, title: 'Add loyalty points module', scope: 'Earn/burn loyalty points in checkout and a points ledger report.', effort_delta_hours: 320, price_delta: 1150000, schedule_delta_days: 14 }, 'pm');
  await db.tx((q) => svc.transition(q, as('pm'), 'change_request', cr.id, 'submit', { comment: 'Requested by Globex CMO' })).catch(() => {});

  /* ---------- resource requests: one open from pipeline ---------- */
  await create('resource_request', { project: projects[projects.length - 1].id, role: 'senior_engineer', seniority: 'senior', location: 'bengaluru', skills: ['React', 'Node.js'], hours: 480, start_date: d(14), end_date: d(98), allocation_pct: 100, bill_rate: 3600 }, 'pm');
  await create('resource_request', { project: projects[projects.length - 1].id, role: 'qa_engineer', seniority: 'mid', location: 'chennai', skills: ['Playwright'], hours: 400, start_date: d(21), end_date: d(98), allocation_pct: 100, bill_rate: 2100 }, 'pm');

  await seedDashboards(db, users);
  return true;
}

async function seedDashboards(db: Db, users: Record<string, string>) {
  const boards: { name: string; roles: string[]; widgets: unknown[] }[] = [
    {
      name: 'Company cockpit',
      roles: ['exec', 'system_admin', 'controller', 'auditor'],
      widgets: [
        { id: 'w1', type: 'kpi', title: 'Bookings (won)', object: 'opportunity', aggregate: 'sum', field: 'amount', filter: 'status == "won"', w: 1 },
        { id: 'w2', type: 'kpi', title: 'Open pipeline', object: 'opportunity', aggregate: 'sum', field: 'amount', filter: 'status not in ["won", "lost"]', w: 1 },
        { id: 'w3', type: 'kpi', title: 'Billed revenue', object: 'invoice', aggregate: 'sum', field: 'subtotal', filter: 'status in ["issued", "partially_paid", "paid"]', w: 1 },
        { id: 'w4', type: 'kpi', title: 'AR outstanding', object: 'invoice', aggregate: 'sum', field: 'balance_due', filter: 'status in ["issued", "partially_paid"]', w: 1 },
        { id: 'w5', type: 'bar', title: 'Pipeline by stage', object: 'opportunity', aggregate: 'sum', field: 'amount', groupBy: 'status', w: 2 },
        { id: 'w6', type: 'donut', title: 'Projects by health', object: 'project', aggregate: 'count', groupBy: 'health', w: 1 },
        { id: 'w7', type: 'donut', title: 'AR aging', object: 'invoice', aggregate: 'sum', field: 'balance_due', groupBy: 'aging_bucket', filter: 'status in ["issued", "partially_paid"]', w: 1 },
        { id: 'w8', type: 'bar', title: 'Approved hours by project', object: 'time_entry', aggregate: 'sum', field: 'hours', groupBy: 'project', filter: 'status == "approved"', w: 2 },
        { id: 'w9', type: 'kpi', title: 'Bench (people < 20% allocated)', object: 'worker', aggregate: 'count', filter: 'on_bench', w: 1 },
        { id: 'w10', type: 'kpi', title: 'Avg project margin %', object: 'project', aggregate: 'avg', field: 'margin_pct', filter: 'status == "active"', format: 'percent', w: 1 },
      ],
    },
    {
      name: 'Sales',
      roles: ['sales_rep', 'sales_manager', 'solution_architect'],
      widgets: [
        { id: 's1', type: 'kpi', title: 'Open pipeline', object: 'opportunity', aggregate: 'sum', field: 'amount', filter: 'status not in ["won", "lost"]', w: 1 },
        { id: 's2', type: 'kpi', title: 'Weighted pipeline', object: 'opportunity', aggregate: 'sum', field: 'weighted_amount', filter: 'status not in ["won", "lost"]', w: 1 },
        { id: 's3', type: 'kpi', title: 'Won', object: 'opportunity', aggregate: 'count', filter: 'status == "won"', w: 1 },
        { id: 's4', type: 'kpi', title: 'Open leads', object: 'lead', aggregate: 'count', filter: 'status in ["new", "working", "qualified"]', w: 1 },
        { id: 's5', type: 'bar', title: 'Pipeline by stage', object: 'opportunity', aggregate: 'sum', field: 'amount', groupBy: 'status', w: 2 },
        { id: 's6', type: 'donut', title: 'Forecast category', object: 'opportunity', aggregate: 'sum', field: 'amount', groupBy: 'forecast_category', filter: 'status not in ["won", "lost"]', w: 2 },
      ],
    },
    {
      name: 'Delivery portfolio',
      roles: ['delivery_head', 'project_manager', 'resource_manager', 'consultant', 'line_manager', 'legal'],
      widgets: [
        { id: 'd1', type: 'kpi', title: 'Active projects', object: 'project', aggregate: 'count', filter: 'status == "active"', w: 1 },
        { id: 'd2', type: 'kpi', title: 'Overdue milestones', object: 'milestone', aggregate: 'count', filter: 'overdue', w: 1 },
        { id: 'd3', type: 'kpi', title: 'Open resource requests', object: 'resource_request', aggregate: 'count', filter: 'status in ["open", "proposed"]', w: 1 },
        { id: 'd4', type: 'kpi', title: 'Open high risks', object: 'raid_item', aggregate: 'count', filter: 'type == "risk" && severity in ["high", "critical"] && status != "closed"', w: 1 },
        { id: 'd5', type: 'donut', title: 'Projects by health', object: 'project', aggregate: 'count', groupBy: 'health', w: 2 },
        { id: 'd6', type: 'bar', title: 'Approved hours by project', object: 'time_entry', aggregate: 'sum', field: 'hours', groupBy: 'project', filter: 'status == "approved"', w: 2 },
      ],
    },
    {
      name: 'Finance',
      roles: ['billing_specialist', 'controller'],
      widgets: [
        { id: 'f1', type: 'kpi', title: 'Invoices to issue', object: 'invoice', aggregate: 'count', filter: 'status in ["draft", "in_review", "approved"]', w: 1 },
        { id: 'f2', type: 'kpi', title: 'AR outstanding', object: 'invoice', aggregate: 'sum', field: 'balance_due', filter: 'status in ["issued", "partially_paid"]', w: 1 },
        { id: 'f3', type: 'kpi', title: 'Collected', object: 'payment', aggregate: 'sum', field: 'amount', w: 1 },
        { id: 'f4', type: 'kpi', title: 'TDS receivable', object: 'payment', aggregate: 'sum', field: 'tds_withheld', w: 1 },
        { id: 'f5', type: 'donut', title: 'AR aging', object: 'invoice', aggregate: 'sum', field: 'balance_due', groupBy: 'aging_bucket', filter: 'status in ["issued", "partially_paid"]', w: 2 },
        { id: 'f6', type: 'bar', title: 'Billed by customer', object: 'invoice', aggregate: 'sum', field: 'total', groupBy: 'account', filter: 'status in ["issued", "partially_paid", "paid"]', w: 2 },
      ],
    },
  ];
  for (const b of boards) await db.query('insert into dashboards (id, name, owner_id, roles, widgets) values ($1,$2,$3,$4,$5)', [uuidv7(), b.name, users.admin, b.roles, JSON.stringify(b.widgets)]);
}
