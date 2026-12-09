/**
 * Standard objects seeded as METADATA (not code). Admins can edit every field, layout,
 * workflow, approval policy and rule below from the Admin console; only the 🔒 locked
 * states carry invariants. Mirrors PRD §6.3 and §7.
 */
import type { Action, ApprovalPolicy, DecisionTable, FieldDef, ObjectDef, RuleDef, SelectOption, StateDef, TransitionDef } from '@scos/kernel';

type O = Partial<FieldDef>;
const fd = (type: FieldDef['type']) => (key: string, label: string, o: O = {}): FieldDef => ({ key, label, type, ...o });
const text = fd('text');
const long = fd('long_text');
const int = fd('integer');
const dec = fd('decimal');
const money = fd('money');
const pct = fd('percent');
const bool = fd('boolean');
const date = fd('date');
const email = fd('email');
const phone = fd('phone');
const url = fd('url');
const user = fd('user');
const tags = fd('tags');
const opts = (xs: (string | [string, string, string?])[]): SelectOption[] =>
  xs.map((x) => (Array.isArray(x) ? { value: x[0], label: x[1], color: x[2] } : { value: x.toLowerCase().replace(/[^a-z0-9]+/g, '_'), label: x }));
const select = (key: string, label: string, options: (string | [string, string, string?])[], o: O = {}): FieldDef => ({ key, label, type: 'select', options: opts(options), ...o });
const multi = (key: string, label: string, options: (string | [string, string, string?])[], o: O = {}): FieldDef => ({ key, label, type: 'multiselect', options: opts(options), ...o });
const lookup = (key: string, label: string, object: string, o: O = {}): FieldDef => ({ key, label, type: 'lookup', lookupObject: object, ...o });
const formula = (key: string, label: string, expr: string, formulaType: FieldDef['formulaType'] = 'number', o: O = {}): FieldDef => ({ key, label, type: 'formula', formula: expr, formulaType, readOnly: true, ...o });
const rollup = (key: string, label: string, object: string, via: string, aggregate: 'count' | 'sum' | 'min' | 'max' | 'avg', field?: string, where?: string, o: O = {}): FieldDef => ({
  key,
  label,
  type: 'rollup',
  rollup: { object, via, aggregate, field, where },
  readOnly: true,
  ...o,
});
const st = (key: string, label: string, category: StateDef['category'], color: string, o: Partial<StateDef> = {}): StateDef => ({ key, label, category, color, ...o });
const tr = (key: string, label: string, from: string[], to: string, o: Partial<TransitionDef> = {}): TransitionDef => ({ key, label, from, to, ...o });
const sec = (id: string, title: string, fields: string[], columns: 1 | 2 | 3 = 2, o: object = {}) => ({ id, title, fields, columns, ...o });
const rule = (r: Omit<RuleDef, 'active'> & { active?: boolean }): RuleDef => ({ active: true, ...r });
const fin = { sensitivity: 'financial' as const };

/** Lay out states left→right for the visual workflow designer. */
function grid(states: StateDef[], cols = 4): StateDef[] {
  return states.map((s, i) => ({ ...s, x: s.x ?? (i % cols) * 250, y: s.y ?? Math.floor(i / cols) * 150 }));
}

const INDUSTRIES = ['Retail', 'Fintech', 'Healthcare', 'Manufacturing', 'SaaS', 'Logistics', 'Education', 'Media'];
const COUNTRIES: [string, string][] = [
  ['IN', 'India'],
  ['US', 'United States'],
  ['GB', 'United Kingdom'],
  ['AE', 'UAE'],
  ['SG', 'Singapore'],
  ['DE', 'Germany'],
];
const STATES: [string, string][] = [
  ['KA', 'Karnataka'],
  ['MH', 'Maharashtra'],
  ['TN', 'Tamil Nadu'],
  ['TG', 'Telangana'],
  ['DL', 'Delhi'],
  ['GJ', 'Gujarat'],
  ['KL', 'Kerala'],
  ['WB', 'West Bengal'],
  ['UP', 'Uttar Pradesh'],
  ['HR', 'Haryana'],
];
const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AED', 'SGD'].map((c) => [c, c] as [string, string]);
const ROLES = ['Engineer', 'Senior Engineer', 'Tech Lead', 'QA Engineer', 'Project Manager', 'Designer', 'Architect', 'DevOps Engineer'];
const LOCATIONS = ['Bengaluru', 'Pune', 'Chennai', 'Remote US'];
const SENIORITY: [string, string, string][] = [
  ['junior', 'Junior', '#94a3b8'],
  ['mid', 'Mid', '#60a5fa'],
  ['senior', 'Senior', '#a78bfa'],
  ['lead', 'Lead', '#f472b6'],
];
const GSTIN = '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$';

/* -------------------------------------------------------------------------- */
/* Rate card decision table (KRN-RULE-02, CPQ-01)                              */
/* -------------------------------------------------------------------------- */
const base: Record<string, [number, number]> = {
  engineer: [1100, 2400],
  senior_engineer: [1700, 3600],
  tech_lead: [2400, 4800],
  qa_engineer: [950, 2100],
  project_manager: [2200, 4500],
  designer: [1300, 2900],
  architect: [3000, 6200],
  devops_engineer: [1600, 3400],
};
const rateCard: DecisionTable = {
  id: 'rate_card',
  name: 'India Standard 2026 (INR / hour)',
  inputs: [
    { key: 'role', label: 'Role' },
    { key: 'location', label: 'Location' },
  ],
  outputs: [
    { key: 'cost_rate', label: 'Cost rate', type: 'number' },
    { key: 'bill_rate', label: 'Bill rate', type: 'number' },
  ],
  rows: [
    ...Object.entries(base).map(([role, [c, b]]) => ({ match: { role, location: 'remote_us' }, result: { cost_rate: Math.round(c * 2.6), bill_rate: Math.round(b * 2.4) } })),
    ...Object.entries(base).map(([role, [c, b]]) => ({ match: { role, location: '*' }, result: { cost_rate: c, bill_rate: b } })),
  ],
};

/* -------------------------------------------------------------------------- */
/* Account                                                                     */
/* -------------------------------------------------------------------------- */
const account: ObjectDef = {
  apiName: 'account',
  label: 'Account',
  pluralLabel: 'Accounts',
  icon: 'Building2',
  color: '#6366f1',
  area: 'customers',
  description: 'Customers, prospects and partners — the Account 360 (CRM-06).',
  nameField: 'name',
  system: true,
  portalVisible: true,
  kanbanField: 'industry',
  fields: [
    text('name', 'Account name', { required: true, unique: true, inList: true, system: true }),
    text('legal_name', 'Legal name'),
    select('type', 'Type', [['customer', 'Customer', '#10b981'], ['prospect', 'Prospect', '#f59e0b'], ['partner', 'Partner', '#6366f1']], { required: true, inList: true, defaultValue: '"prospect"' }),
    select('industry', 'Industry', INDUSTRIES, { inList: true }),
    select('country', 'Country', COUNTRIES, { required: true, defaultValue: '"IN"', inList: true }),
    select('state', 'State (GST)', STATES, { visibleWhen: 'country == "IN"', requiredWhen: 'country == "IN"' }),
    text('gstin', 'GSTIN', { visibleWhen: 'country == "IN"', pattern: GSTIN, patternMessage: 'GSTIN must be 15 characters, e.g. 27AAPFU0939F1ZV', helpText: 'Validated against the GSTIN format' }),
    text('pan', 'PAN', { visibleWhen: 'country == "IN"', pattern: '^[A-Z]{5}[0-9]{4}[A-Z]$', patternMessage: 'PAN must look like AAPFU0939F' }),
    select('tax_treatment', 'Tax treatment', [['domestic', 'Domestic (B2B)', '#0ea5e9'], ['sez', 'SEZ', '#a855f7'], ['export_lut', 'Export under LUT', '#22c55e'], ['overseas', 'Overseas', '#64748b']], {
      defaultValue: 'country == "IN" ? "domestic" : "export_lut"',
    }),
    select('currency', 'Billing currency', CURRENCIES, { defaultValue: 'country == "IN" ? "INR" : "USD"' }),
    int('payment_terms_days', 'Payment terms (days)', { defaultValue: '30', min: 0, max: 180 }),
    money('credit_limit', 'Credit limit'),
    url('website', 'Website'),
    user('account_manager', 'Account manager', { defaultValue: '$user.id', inList: true }),
    long('notes', 'Notes'),
    rollup('open_pipeline', 'Open pipeline', 'opportunity', 'account', 'sum', 'amount', 'status not in ["won", "lost"]', { inList: true }),
    rollup('won_value', 'Won (lifetime)', 'opportunity', 'account', 'sum', 'amount', 'status == "won"'),
    rollup('active_projects', 'Active projects', 'project', 'account', 'count', undefined, 'status in ["planned", "active"]'),
    rollup('billed_total', 'Billed', 'invoice', 'account', 'sum', 'total', 'status in ["issued", "partially_paid", "paid"]'),
    rollup('outstanding', 'Outstanding AR', 'invoice', 'account', 'sum', 'balance_due', 'status in ["issued", "partially_paid"]', { inList: true }),
  ],
  layout: {
    sections: [
      sec('main', 'Company', ['name', 'legal_name', 'type', 'industry', 'website', 'account_manager']),
      sec('tax', 'Location & tax', ['country', 'state', 'gstin', 'pan', 'tax_treatment', 'currency', 'payment_terms_days', 'credit_limit']),
      sec('k', 'Account 360', ['open_pipeline', 'won_value', 'active_projects', 'billed_total', 'outstanding'], 3),
      sec('notes', 'Notes', ['notes'], 1),
    ],
  },
  listColumns: ['name', 'type', 'industry', 'country', 'account_manager', 'open_pipeline', 'outstanding'],
  metrics: [
    { label: 'Open pipeline', expr: 'open_pipeline', format: 'money' },
    { label: 'Won', expr: 'won_value', format: 'money' },
    { label: 'Outstanding', expr: 'outstanding', format: 'money' },
    { label: 'Active projects', expr: 'active_projects', format: 'number' },
  ],
  rules: [
    rule({
      id: 'gstin_required',
      name: 'GSTIN required for domestic B2B',
      kind: 'validation',
      trigger: 'save',
      condition: '!(country == "IN" && tax_treatment == "domestic" && type == "customer") || notBlank(gstin)',
      message: 'GSTIN is required for domestic Indian customers',
      field: 'gstin',
    }),
  ],
};

/* -------------------------------------------------------------------------- */
const contact: ObjectDef = {
  apiName: 'contact',
  label: 'Contact',
  pluralLabel: 'Contacts',
  icon: 'Contact',
  color: '#0ea5e9',
  area: 'customers',
  recordName: 'concat(first_name, " ", last_name)',
  system: true,
  fields: [
    lookup('account', 'Account', 'account', { required: true, inList: true }),
    text('first_name', 'First name', { required: true, personalData: 'identity' }),
    text('last_name', 'Last name', { personalData: 'identity' }),
    email('email', 'Email', { inList: true, unique: true, personalData: 'contact' }),
    phone('phone', 'Phone', { personalData: 'contact' }),
    text('title', 'Job title', { inList: true }),
    multi('roles', 'Roles', [['billing', 'Billing', '#f59e0b'], ['technical', 'Technical', '#3b82f6'], ['sponsor', 'Sponsor', '#a855f7'], ['approver', 'Approver', '#10b981']], { inList: true }),
    bool('portal_access', 'Customer portal access'),
  ],
  layout: { sections: [sec('main', 'Contact', ['first_name', 'last_name', 'account', 'title', 'email', 'phone', 'roles', 'portal_access'])] },
  listColumns: ['account', 'title', 'email', 'roles'],
};

/* -------------------------------------------------------------------------- */
const lead: ObjectDef = {
  apiName: 'lead',
  label: 'Lead',
  pluralLabel: 'Leads',
  icon: 'Sparkles',
  color: '#f59e0b',
  area: 'customers',
  recordName: 'concat(company, " — ", first_name, " ", last_name)',
  numberPattern: 'LD-{SEQ:5}',
  system: true,
  fields: [
    text('company', 'Company', { required: true, inList: true }),
    text('first_name', 'First name', { required: true }),
    text('last_name', 'Last name'),
    email('email', 'Email', { unique: true, helpText: 'Duplicate detection runs on email (CRM-01)' }),
    phone('phone', 'Phone'),
    select('source', 'Source', [['web', 'Website', '#3b82f6'], ['referral', 'Referral', '#10b981'], ['event', 'Event', '#a855f7'], ['outbound', 'Outbound', '#f97316'], ['partner', 'Partner', '#14b8a6'], ['email', 'Email-to-lead', '#64748b']], {
      required: true,
      inList: true,
    }),
    select('industry', 'Industry', INDUSTRIES, { inList: true }),
    select('country', 'Country', COUNTRIES, { defaultValue: '"IN"' }),
    select('state', 'State', STATES, { visibleWhen: 'country == "IN"', requiredWhen: 'country == "IN" && status == "qualified"' }),
    money('budget', 'Indicative budget'),
    formula(
      'score',
      'Lead score',
      'min(100, (source == "referral" ? 35 : source == "partner" ? 25 : 10) + (notBlank(email) ? 10 : 0) + (industry in ["fintech", "healthcare", "saas"] ? 20 : 10) + (budget >= 5000000 ? 35 : budget >= 1000000 ? 20 : 5))',
      'number',
      { inList: true, helpText: 'Configurable scoring formula' },
    ),
    select('disqualify_reason', 'Disqualification reason', ['No budget', 'No fit', 'Competitor', 'Unresponsive', 'Duplicate'], { visibleWhen: 'status == "disqualified"' }),
    lookup('converted_account', 'Converted account', 'account', { readOnly: true, visibleWhen: 'notBlank(converted_account)' }),
    lookup('converted_opportunity', 'Converted opportunity', 'opportunity', { readOnly: true, visibleWhen: 'notBlank(converted_opportunity)' }),
    long('notes', 'Notes'),
  ],
  layout: {
    sections: [
      sec('main', 'Lead', ['company', 'first_name', 'last_name', 'email', 'phone', 'source', 'industry', 'country', 'state', 'budget', 'score']),
      sec('out', 'Outcome', ['disqualify_reason', 'converted_account', 'converted_opportunity']),
      sec('n', 'Notes', ['notes'], 1),
    ],
  },
  listColumns: ['company', 'source', 'industry', 'score', 'status'],
  workflow: {
    initial: 'new',
    states: grid([
      st('new', 'New', 'draft', '#64748b'),
      st('working', 'Working', 'active', '#3b82f6'),
      st('qualified', 'Qualified', 'active', '#8b5cf6'),
      st('converted', 'Converted', 'done', '#10b981', { locked: true }),
      st('disqualified', 'Disqualified', 'lost', '#ef4444', { x: 500, y: 160 }),
    ]),
    transitions: [
      tr('start', 'Start working', ['new'], 'working', { variant: 'primary' }),
      tr('qualify', 'Qualify', ['new', 'working'], 'qualified', { guard: 'notBlank(email)', guardMessage: 'Add an email before qualifying', variant: 'primary' }),
      tr('convert', 'Convert', ['qualified'], 'converted', {
        variant: 'success',
        actions: [
          { type: 'create_record', object: 'account', as: 'acct', onceKey: 'id', values: { name: 'company', industry: 'industry', country: 'country', state: 'state', type: '"prospect"', account_manager: 'owner_id' } },
          { type: 'create_record', object: 'contact', as: 'ct', onceKey: 'id', values: { account: '$created.acct.id', first_name: 'first_name', last_name: 'last_name', email: 'email', phone: 'phone', roles: '["sponsor"]' } },
          {
            type: 'create_record',
            object: 'opportunity',
            as: 'opp',
            onceKey: 'id',
            values: { account: '$created.acct.id', name: 'company + " — New engagement"', amount: 'coalesce(budget, 0)', close_date: 'addDays(today(), 60)', type: '"new"', delivery_model: '"fixed"', primary_contact: '$created.ct.id' },
          },
          { type: 'set_field', field: 'converted_account', value: '$created.acct.id' },
          { type: 'set_field', field: 'converted_opportunity', value: '$created.opp.id' },
          { type: 'notify', to: { kind: 'owner' }, title: 'Lead converted: {{company}}', body: 'Account, contact and opportunity created in one step.' },
        ],
      }),
      tr('disqualify', 'Disqualify', ['new', 'working', 'qualified'], 'disqualified', { requiredFields: ['disqualify_reason'], requireComment: true, variant: 'danger' }),
      tr('reopen', 'Reopen', ['disqualified'], 'working', { variant: 'neutral' }),
    ],
  },
  rules: [],
};

/* -------------------------------------------------------------------------- */
const opportunity: ObjectDef = {
  apiName: 'opportunity',
  label: 'Opportunity',
  pluralLabel: 'Opportunities',
  icon: 'Target',
  color: '#8b5cf6',
  area: 'customers',
  nameField: 'name',
  numberPattern: 'OPP-{YYYY}-{SEQ:4}',
  system: true,
  portalVisible: false,
  calendarField: 'close_date',
  fields: [
    text('name', 'Opportunity name', { required: true, inList: true }),
    lookup('account', 'Account', 'account', { required: true, inList: true }),
    lookup('primary_contact', 'Primary contact', 'contact'),
    select('type', 'Type', [['new', 'New business', '#6366f1'], ['expansion', 'Expansion', '#10b981'], ['renewal', 'Renewal', '#0ea5e9'], ['cr', 'Change request', '#f59e0b']], { defaultValue: '"new"' }),
    money('amount', 'Amount', { required: true, inList: true }),
    date('close_date', 'Expected close', { required: true, inList: true }),
    formula('probability', 'Probability', 'status == "discovery" ? 10 : status == "solutioning" ? 25 : status == "proposal" ? 50 : status == "negotiation" ? 75 : status == "won" ? 100 : 0', 'percent', {
      helpText: 'Stage probabilities — edit this formula to change defaults (CRM-04)',
    }),
    formula('weighted_amount', 'Weighted amount', 'amount * probability / 100', 'money', { inList: true }),
    select('forecast_category', 'Forecast category', [['pipeline', 'Pipeline', '#64748b'], ['best_case', 'Best case', '#3b82f6'], ['commit', 'Commit', '#10b981']], { defaultValue: '"pipeline"' }),
    select('delivery_model', 'Delivery model', [['fixed', 'Fixed price', '#6366f1'], ['tm', 'Time & materials', '#0ea5e9'], ['milestone', 'Milestone', '#a855f7'], ['retainer', 'Retainer', '#14b8a6'], ['hybrid', 'Hybrid', '#f59e0b']], {
      required: true,
      defaultValue: '"fixed"',
    }),
    date('est_start_date', 'Estimated start'),
    rollup('est_hours', 'Estimated hours', 'estimate_line', 'opportunity', 'sum', 'hours'),
    rollup('est_cost', 'Estimated cost', 'estimate_line', 'opportunity', 'sum', 'total_cost', undefined, fin),
    rollup('est_price', 'Estimated price', 'estimate_line', 'opportunity', 'sum', 'total_price'),
    formula('est_margin_pct', 'Estimated margin', 'est_price > 0 ? round((est_price - est_cost) / est_price * 100, 1) : null', 'percent', fin),
    rollup('team_size', 'Estimate lines', 'estimate_line', 'opportunity', 'count'),
    select('loss_reason', 'Loss reason', ['Price', 'Timing', 'Competitor', 'No decision', 'Scope fit'], { visibleWhen: 'status == "lost"' }),
    text('competitor', 'Main competitor'),
    long('next_step', 'Next step'),
  ],
  layout: {
    sections: [
      sec('main', 'Opportunity', ['name', 'account', 'primary_contact', 'type', 'amount', 'close_date', 'forecast_category', 'delivery_model', 'est_start_date', 'competitor']),
      sec('est', 'Estimate & margin (CPQ-04)', ['est_hours', 'est_price', 'est_cost', 'est_margin_pct', 'probability', 'weighted_amount'], 3),
      sec('lost', 'Closed lost', ['loss_reason'], 2, { visibleWhen: 'status == "lost"' }),
      sec('next', 'Next step', ['next_step'], 1),
    ],
  },
  listColumns: ['name', 'account', 'amount', 'close_date', 'weighted_amount', 'status'],
  metrics: [
    { label: 'Amount', expr: 'amount', format: 'money' },
    { label: 'Weighted', expr: 'weighted_amount', format: 'money' },
    { label: 'Est. margin', expr: 'est_margin_pct', format: 'percent' },
    { label: 'Close', expr: 'close_date', format: 'date' },
  ],
  workflow: {
    initial: 'discovery',
    states: grid(
      [
        st('discovery', 'Discovery', 'open', '#64748b', { weight: 10 }),
        st('solutioning', 'Solutioning', 'active', '#3b82f6', { weight: 25 }),
        st('proposal', 'Proposal', 'active', '#8b5cf6', { weight: 50 }),
        st('negotiation', 'Negotiation', 'active', '#f59e0b', { weight: 75 }),
        st('won', 'Closed won', 'done', '#10b981', { weight: 100 }),
        st('lost', 'Closed lost', 'lost', '#ef4444', { weight: 0 }),
      ],
      4,
    ),
    transitions: [
      tr('solution', 'Start solutioning', ['discovery'], 'solutioning', { variant: 'primary' }),
      tr('propose', 'Send proposal', ['solutioning'], 'proposal', { variant: 'primary', guard: 'amount > 0', guardMessage: 'Set an amount before proposing' }),
      tr('negotiate', 'Negotiate', ['proposal'], 'negotiation', { variant: 'primary' }),
      tr('win', 'Close won', ['discovery', 'solutioning', 'proposal', 'negotiation'], 'won', { variant: 'success', guard: 'amount > 0', guardMessage: 'Amount must be set' }),
      tr('lose', 'Close lost', ['discovery', 'solutioning', 'proposal', 'negotiation'], 'lost', { variant: 'danger', requiredFields: ['loss_reason'], requireComment: true }),
      tr('reopen', 'Reopen', ['lost'], 'discovery', { variant: 'neutral' }),
    ],
  },
  rules: [
    rule({
      id: 'closed_won_orchestration',
      name: 'Closed-won orchestration (PRJ-01)',
      description: 'Creates the project, three milestones, staffing requests from estimate lines and notifies RM + billing. Idempotent.',
      kind: 'automation',
      trigger: 'enter:won',
      condition: 'true',
      actions: [
        {
          type: 'create_record',
          object: 'project',
          as: 'prj',
          onceKey: 'id',
          values: {
            name: 'name',
            account: 'account',
            opportunity: 'id',
            billing_type: 'delivery_model',
            contract_value: 'amount',
            budget: 'est_price > 0 ? est_price : amount',
            budget_cost: 'est_cost > 0 ? est_cost : amount * 0.6',
            bill_rate: '3600',
            start_date: 'coalesce(est_start_date, today())',
            end_date: 'addDays(coalesce(est_start_date, today()), 84)',
          },
        },
        {
          type: 'create_record',
          object: 'milestone',
          onceKey: 'id',
          forEach: '["Discovery & design", "Build & integrate", "UAT & go-live"]',
          values: {
            project: '$created.prj.id',
            name: '$item',
            sequence: '$index + 1',
            billing_amount: 'amount * [0.2, 0.5, 0.3][$index]',
            due_date: 'addDays(coalesce(est_start_date, today()), [21, 63, 84][$index])',
            acceptance_required: 'true',
          },
        },
        {
          type: 'create_record',
          object: 'resource_request',
          onceKey: 'id',
          forEach: '$related.estimate_line',
          values: {
            project: '$created.prj.id',
            role: '$item.role',
            seniority: '$item.seniority',
            location: '$item.location',
            hours: '$item.hours',
            bill_rate: '$item.bill_rate',
            start_date: 'coalesce(est_start_date, today())',
            end_date: 'addDays(coalesce(est_start_date, today()), 84)',
            allocation_pct: '100',
          },
        },
        { type: 'notify', to: { kind: 'role', value: 'resource_manager' }, title: 'Staffing needed: {{name}}', body: 'Closed-won orchestration created resource requests.' },
        { type: 'notify', to: { kind: 'role', value: 'billing_specialist' }, title: 'New billing plan: {{name}}', body: 'Milestone billing plan created from the won deal.' },
        { type: 'emit_event', event: 'crm.opportunity.won' },
      ],
    }),
    rule({
      id: 'close_date_future',
      name: 'Close date not in the past for open deals',
      kind: 'validation',
      trigger: 'create',
      condition: 'status in ["won", "lost"] || isBlank(close_date) || close_date >= addDays(today(), -1)',
      message: 'Expected close date cannot be in the past',
      field: 'close_date',
    }),
  ],
};

/* -------------------------------------------------------------------------- */
const estimate_line: ObjectDef = {
  apiName: 'estimate_line',
  label: 'Estimate line',
  pluralLabel: 'Estimate lines',
  icon: 'Calculator',
  color: '#14b8a6',
  area: 'customers',
  recordName: 'concat(role, " · ", hours, "h")',
  system: true,
  decisionTables: [rateCard],
  fields: [
    lookup('opportunity', 'Opportunity', 'opportunity', { required: true, inList: true }),
    select('role', 'Role', ROLES, { required: true, inList: true }),
    select('seniority', 'Seniority', SENIORITY, { defaultValue: '"mid"' }),
    select('location', 'Location', LOCATIONS, { required: true, defaultValue: '"bengaluru"', inList: true }),
    select('phase', 'Phase', ['Discovery', 'Build', 'UAT', 'Hypercare']),
    dec('hours', 'Hours', { required: true, min: 1, inList: true }),
    formula('cost_rate', 'Cost rate / h', 'decide("rate_card", "cost_rate", role, location)', 'money', { ...fin, helpText: 'Resolved from the rate-card decision table' }),
    formula('bill_rate', 'Bill rate / h', 'decide("rate_card", "bill_rate", role, location)', 'money', { inList: true }),
    formula('total_cost', 'Total cost', 'hours * cost_rate', 'money', { ...fin, inList: true }),
    formula('total_price', 'Total price', 'hours * bill_rate', 'money', { inList: true }),
    formula('margin_pct', 'Margin', 'total_price > 0 ? round((total_price - total_cost) / total_price * 100, 1) : 0', 'percent', fin),
  ],
  layout: { sections: [sec('main', 'Line', ['opportunity', 'role', 'seniority', 'location', 'phase', 'hours']), sec('calc', 'Rates (from rate card)', ['cost_rate', 'bill_rate', 'total_cost', 'total_price', 'margin_pct'], 3)] },
  listColumns: ['opportunity', 'role', 'location', 'hours', 'bill_rate', 'total_price', 'total_cost'],
};

/* -------------------------------------------------------------------------- */
const quoteApproval: ApprovalPolicy = {
  id: 'quote_approval',
  name: 'Quote discount & margin approval (CPQ-05)',
  voidOnChangeOf: ['list_price', 'discount_pct', 'est_cost'],
  voidToState: 'draft',
  steps: [
    { id: 'sm', name: 'Sales Manager — discount > 10%', when: 'discount_pct > 10', mode: 'any', approvers: [{ kind: 'role', value: 'sales_manager' }] },
    { id: 'ceo', name: 'CEO — discount > 20%', when: 'discount_pct > 20', mode: 'any', approvers: [{ kind: 'role', value: 'exec' }] },
    { id: 'dh', name: 'Delivery Head — margin < 35%', when: 'margin_pct != null && margin_pct < 35', mode: 'any', approvers: [{ kind: 'role', value: 'delivery_head' }] },
    { id: 'cfo', name: 'CFO — total > ₹50,00,000', when: 'net_amount > 5000000', mode: 'any', approvers: [{ kind: 'role', value: 'controller' }] },
  ],
};
const quote: ObjectDef = {
  apiName: 'quote',
  label: 'Quote',
  pluralLabel: 'Quotes',
  icon: 'FileSignature',
  color: '#ec4899',
  area: 'customers',
  recordName: 'concat("Quote · ", opportunity.name)',
  numberPattern: 'QT-{YYYY}-{SEQ:4}',
  system: true,
  portalVisible: true,
  fields: [
    lookup('opportunity', 'Opportunity', 'opportunity', { required: true, inList: true }),
    lookup('account', 'Account', 'account', { defaultValue: 'opportunity.account', inList: true }),
    date('valid_until', 'Valid until', { defaultValue: 'addDays(today(), 30)', inList: true }),
    money('list_price', 'List price (rate card)', { required: true, defaultValue: 'opportunity.est_price > 0 ? opportunity.est_price : opportunity.amount' }),
    pct('discount_pct', 'Discount', { min: 0, max: 100, defaultValue: '0', inList: true }),
    formula('discount_amount', 'Discount amount', 'list_price * discount_pct / 100', 'money'),
    formula('net_amount', 'Net amount', 'list_price - discount_amount', 'money', { inList: true }),
    money('est_cost', 'Estimated delivery cost', { ...fin, defaultValue: 'opportunity.est_cost' }),
    formula('margin_pct', 'Gross margin', 'net_amount > 0 ? round((net_amount - est_cost) / net_amount * 100, 1) : null', 'percent', { ...fin, inList: true }),
    select('payment_terms', 'Payment terms', [['net15', 'Net 15'], ['net30', 'Net 30'], ['net45', 'Net 45'], ['net60', 'Net 60']], { defaultValue: '"net30"' }),
    text('discount_reason', 'Discount justification', { requiredWhen: 'discount_pct > 10' }),
    long('terms', 'Scope & terms'),
  ],
  layout: {
    sections: [
      sec('main', 'Quote', ['opportunity', 'account', 'valid_until', 'payment_terms']),
      sec('price', 'Pricing & margin (live)', ['list_price', 'discount_pct', 'discount_amount', 'net_amount', 'est_cost', 'margin_pct'], 3),
      sec('j', 'Justification', ['discount_reason', 'terms'], 1),
    ],
  },
  listColumns: ['opportunity', 'account', 'net_amount', 'discount_pct', 'margin_pct', 'status'],
  metrics: [
    { label: 'Net', expr: 'net_amount', format: 'money' },
    { label: 'Discount', expr: 'discount_pct', format: 'percent' },
    { label: 'Margin', expr: 'margin_pct', format: 'percent' },
    { label: 'Valid until', expr: 'valid_until', format: 'date' },
  ],
  approvalPolicies: [quoteApproval],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('approved', 'Approved', 'active', '#8b5cf6'),
      st('sent', 'Sent', 'waiting', '#0ea5e9'),
      st('accepted', 'Accepted', 'done', '#10b981', { locked: true }),
      st('rejected', 'Rejected', 'lost', '#ef4444', { x: 500, y: 160 }),
      st('expired', 'Expired', 'lost', '#94a3b8', { x: 750, y: 160 }),
    ]),
    transitions: [
      tr('submit', 'Submit for approval', ['draft'], 'approved', { approvalPolicy: 'quote_approval', variant: 'primary' }),
      tr('send', 'Send to customer', ['approved'], 'sent', {
        variant: 'primary',
        actions: [{ type: 'notify', to: { kind: 'role', value: 'customer_user' }, title: 'New quote to review', body: 'Quote {{number}} is ready for your acceptance.' }],
      }),
      tr('accept', 'Accept quote', ['sent'], 'accepted', {
        variant: 'success',
        roles: ['customer_user', 'sales_rep', 'sales_manager'],
        actions: [
          { type: 'run_transition', via: 'opportunity', transition: 'win' },
          { type: 'notify', to: { kind: 'owner' }, title: '🎉 Quote accepted: {{opportunity.name}}', body: 'The opportunity has been closed won.' },
        ],
      }),
      tr('decline', 'Decline', ['sent'], 'rejected', { variant: 'danger', requireComment: true, roles: ['customer_user', 'sales_rep', 'sales_manager'] }),
      tr('expire', 'Mark expired', ['sent'], 'expired', { variant: 'neutral' }),
      tr('revise', 'Revise', ['approved', 'rejected', 'expired'], 'draft', { variant: 'neutral' }),
    ],
  },
  rules: [],
};

/* -------------------------------------------------------------------------- */
const contract: ObjectDef = {
  apiName: 'contract',
  label: 'Contract',
  pluralLabel: 'Contracts',
  icon: 'ScrollText',
  color: '#a855f7',
  area: 'customers',
  recordName: 'concat(upper(type), " — ", account.name)',
  numberPattern: 'CTR-{YYYY}-{SEQ:4}',
  system: true,
  portalVisible: true,
  fields: [
    lookup('account', 'Account', 'account', { required: true, inList: true }),
    select('type', 'Type', [['nda', 'NDA'], ['msa', 'MSA'], ['sow', 'SOW'], ['cr', 'Change request'], ['dpa', 'DPA'], ['vendor', 'Vendor agreement']], { required: true, inList: true }),
    lookup('parent_contract', 'Parent MSA', 'contract', { visibleWhen: 'type in ["sow", "cr"]', requiredWhen: 'type in ["sow", "cr"]' }),
    lookup('opportunity', 'Opportunity', 'opportunity'),
    lookup('quote', 'Quote', 'quote'),
    date('effective_date', 'Effective date', { inList: true }),
    date('end_date', 'End date', { inList: true }),
    money('value', 'Contract value', { inList: true }),
    int('payment_terms_days', 'Payment terms (days)', { defaultValue: 'coalesce(account.payment_terms_days, 30)' }),
    text('liability_cap', 'Liability cap', { defaultValue: '"1x fees paid in prior 12 months"' }),
    select('ip_ownership', 'IP ownership', [['client', 'Client owns'], ['company', 'We own'], ['shared', 'Shared']], { defaultValue: '"client"' }),
    bool('non_solicit', 'Non-solicit clause', { defaultValue: 'true' }),
    bool('auto_renew', 'Auto renew'),
    url('signed_document', 'Signed document'),
    formula('has_deviation', 'Clause deviation', 'payment_terms_days > 45 || ip_ownership != "client" || !non_solicit || !contains(liability_cap, "1x")', 'boolean', {
      helpText: 'Deviations require Legal approval (CON-04)',
    }),
    formula('days_to_expiry', 'Days to expiry', 'isBlank(end_date) ? null : daysBetween(today(), end_date)', 'number'),
  ],
  layout: {
    sections: [
      sec('main', 'Contract', ['account', 'type', 'parent_contract', 'opportunity', 'quote', 'value']),
      sec('terms', 'Key terms', ['effective_date', 'end_date', 'payment_terms_days', 'liability_cap', 'ip_ownership', 'non_solicit', 'auto_renew', 'has_deviation', 'days_to_expiry']),
      sec('doc', 'Document', ['signed_document'], 1),
    ],
  },
  listColumns: ['account', 'type', 'value', 'effective_date', 'end_date', 'status'],
  approvalPolicies: [
    { id: 'legal_review', name: 'Legal review of deviations', steps: [{ id: 'legal', name: 'Legal — clause deviation', when: 'has_deviation', mode: 'any', approvers: [{ kind: 'role', value: 'legal' }] }], voidOnChangeOf: ['payment_terms_days', 'ip_ownership', 'liability_cap', 'non_solicit'], voidToState: 'internal_review' },
  ],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('internal_review', 'Internal review', 'active', '#3b82f6'),
      st('sent', 'Sent', 'waiting', '#0ea5e9'),
      st('negotiation', 'Negotiation', 'active', '#f59e0b'),
      st('signed', 'Signed', 'done', '#10b981'),
      st('active', 'Active', 'done', '#22c55e'),
      st('expired', 'Expired', 'lost', '#94a3b8'),
      st('terminated', 'Terminated', 'lost', '#ef4444'),
    ]),
    transitions: [
      tr('review', 'Send to internal review', ['draft'], 'internal_review', { variant: 'primary' }),
      tr('send', 'Send for signature', ['internal_review', 'negotiation'], 'sent', { approvalPolicy: 'legal_review', variant: 'primary' }),
      tr('negotiate', 'Customer redlines', ['sent'], 'negotiation', { variant: 'neutral' }),
      tr('sign', 'Mark signed', ['sent'], 'signed', { variant: 'success', requiredFields: ['effective_date'] }),
      tr('activate', 'Activate', ['signed'], 'active', { variant: 'success' }),
      tr('expire', 'Expire', ['active'], 'expired', { variant: 'neutral' }),
      tr('terminate', 'Terminate', ['active', 'signed'], 'terminated', { variant: 'danger', requireComment: true }),
    ],
  },
};

/* -------------------------------------------------------------------------- */
const project: ObjectDef = {
  apiName: 'project',
  label: 'Project',
  pluralLabel: 'Projects',
  icon: 'FolderKanban',
  color: '#10b981',
  area: 'work',
  nameField: 'name',
  numberPattern: 'PRJ-{YYYY}-{SEQ:4}',
  system: true,
  portalVisible: true,
  kanbanField: 'health',
  calendarField: 'end_date',
  fields: [
    text('name', 'Project name', { required: true, inList: true }),
    lookup('account', 'Account', 'account', { inList: true }),
    lookup('opportunity', 'Opportunity', 'opportunity'),
    lookup('contract', 'SOW / contract', 'contract'),
    select('project_type', 'Project type', [['customer', 'Customer'], ['internal', 'Internal'], ['presales', 'Pre-sales']], { defaultValue: '"customer"' }),
    select('billing_type', 'Billing model', [['fixed', 'Fixed price', '#6366f1'], ['tm', 'Time & materials', '#0ea5e9'], ['milestone', 'Milestone', '#a855f7'], ['retainer', 'Retainer', '#14b8a6'], ['hybrid', 'Hybrid', '#f59e0b'], ['internal', 'Internal', '#64748b']], {
      required: true,
      inList: true,
      defaultValue: '"fixed"',
    }),
    user('pm', 'Project manager', { inList: true }),
    user('delivery_head', 'Delivery head'),
    date('start_date', 'Start'),
    date('end_date', 'End', { inList: true }),
    money('contract_value', 'Contract value'),
    money('budget', 'Revenue budget'),
    money('budget_cost', 'Cost budget', fin),
    money('bill_rate', 'Blended bill rate / h', { defaultValue: '3600' }),
    bool('customer_visible', 'Visible in customer portal', { defaultValue: 'true' }),
    rollup('milestones_total', 'Milestones', 'milestone', 'project', 'count'),
    rollup('milestones_done', 'Milestones accepted', 'milestone', 'project', 'count', undefined, 'status in ["accepted", "billed"]'),
    formula('progress_pct', 'Progress', 'milestones_total > 0 ? round(milestones_done / milestones_total * 100, 0) : 0', 'percent', { inList: true }),
    rollup('hours_logged', 'Approved hours', 'time_entry', 'project', 'sum', 'hours', 'status == "approved"'),
    rollup('labor_cost', 'Labor cost', 'time_entry', 'project', 'sum', 'cost', 'status == "approved"', fin),
    rollup('expense_cost', 'Expense cost', 'expense', 'project', 'sum', 'amount', 'status in ["finance_approved", "reimbursed"]', fin),
    formula('total_cost', 'Total cost', 'labor_cost + expense_cost', 'money', fin),
    rollup('billable_value', 'Approved billable value', 'time_entry', 'project', 'sum', 'bill_amount', 'status == "approved"'),
    rollup('billed', 'Billed', 'invoice', 'project', 'sum', 'subtotal', 'status in ["issued", "partially_paid", "paid"]'),
    formula('revenue', 'Revenue recognised', 'billing_type == "tm" ? billable_value : budget * progress_pct / 100', 'money', { helpText: 'T&M as delivered; fixed by % complete (FIN-03)' }),
    formula('unbilled_wip', 'Unbilled WIP', 'max(revenue - billed, 0)', 'money', fin),
    formula('margin_pct', 'Margin', 'revenue > 0 ? round((revenue - total_cost) / revenue * 100, 1) : (budget > 0 ? round((budget - budget_cost) / budget * 100, 1) : null)', 'percent', { ...fin, inList: true }),
    formula('burn_pct', 'Budget burn', 'budget_cost > 0 ? round(total_cost / budget_cost * 100, 0) : 0', 'percent', fin),
    rollup('open_risks', 'Open high risks', 'raid_item', 'project', 'count', undefined, 'type == "risk" && severity in ["high", "critical"] && status != "closed"'),
    rollup('staffed_fte', 'Booked FTE %', 'booking', 'project', 'sum', 'allocation_pct', 'status == "confirmed"'),
    formula(
      'health',
      'Health',
      'status in ["draft", "closed"] ? "green" : (open_risks >= 2 || burn_pct > progress_pct + 25 || (margin_pct != null && margin_pct < 15)) ? "red" : (open_risks >= 1 || burn_pct > progress_pct + 10 || (margin_pct != null && margin_pct < 30)) ? "amber" : "green"',
      'text',
      { options: opts([['green', 'On track', '#10b981'], ['amber', 'At risk', '#f59e0b'], ['red', 'Off track', '#ef4444']]), inList: true, helpText: 'Certified health formula (PRJ-09)' },
    ),
    long('summary', 'Status summary'),
  ],
  layout: {
    sections: [
      sec('main', 'Project', ['name', 'account', 'opportunity', 'contract', 'project_type', 'billing_type', 'pm', 'delivery_head', 'start_date', 'end_date', 'customer_visible']),
      sec('fin', 'Financials (FIN-01..06)', ['contract_value', 'budget', 'budget_cost', 'bill_rate', 'revenue', 'billed', 'unbilled_wip', 'labor_cost', 'expense_cost', 'total_cost', 'margin_pct', 'burn_pct'], 3),
      sec('progress', 'Delivery', ['milestones_total', 'milestones_done', 'progress_pct', 'hours_logged', 'billable_value', 'staffed_fte', 'open_risks', 'health'], 3),
      sec('s', 'Status summary', ['summary'], 1),
    ],
  },
  listColumns: ['name', 'account', 'billing_type', 'pm', 'progress_pct', 'margin_pct', 'health', 'status'],
  metrics: [
    { label: 'Contract value', expr: 'contract_value', format: 'money' },
    { label: 'Margin', expr: 'margin_pct', format: 'percent' },
    { label: 'Burn', expr: 'burn_pct', format: 'percent' },
    { label: 'Progress', expr: 'progress_pct', format: 'percent' },
  ],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('planned', 'Planned', 'open', '#3b82f6'),
      st('active', 'Active', 'active', '#10b981'),
      st('on_hold', 'On hold', 'waiting', '#f59e0b'),
      st('closing', 'Closing', 'active', '#8b5cf6'),
      st('closed', 'Closed', 'done', '#334155', { locked: true }),
    ]),
    transitions: [
      tr('plan', 'Plan', ['draft'], 'planned', { variant: 'primary', requiredFields: ['pm'] }),
      tr('start', 'Start delivery', ['planned'], 'active', { variant: 'success' }),
      tr('hold', 'Put on hold', ['active'], 'on_hold', { variant: 'neutral', requireComment: true }),
      tr('resume', 'Resume', ['on_hold'], 'active', { variant: 'primary' }),
      tr('close_out', 'Start closing', ['active'], 'closing', { variant: 'primary' }),
      tr('close', 'Close project', ['closing'], 'closed', { variant: 'danger', guard: 'unbilled_wip <= 0 || hasRole("controller")', guardMessage: 'Unbilled WIP must be billed or written off before closing' }),
    ],
  },
  rules: [
    rule({
      id: 'project_pm_notify',
      name: 'Notify PM when assigned',
      kind: 'automation',
      trigger: 'save',
      condition: 'notBlank(pm) && changed("pm")',
      actions: [{ type: 'notify', to: { kind: 'field', value: 'pm' }, title: 'You are PM on {{name}}', body: 'Review milestones, staffing and the budget.' }],
    }),
  ],
};

/* -------------------------------------------------------------------------- */
const milestone: ObjectDef = {
  apiName: 'milestone',
  label: 'Milestone',
  pluralLabel: 'Milestones',
  icon: 'Flag',
  color: '#22c55e',
  area: 'work',
  nameField: 'name',
  system: true,
  portalVisible: true,
  calendarField: 'due_date',
  fields: [
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    lookup('account', 'Account', 'account', { defaultValue: 'project.account', readOnly: true }),
    text('name', 'Milestone', { required: true, inList: true }),
    int('sequence', '#'),
    date('due_date', 'Due date', { inList: true }),
    money('billing_amount', 'Billing amount', { inList: true }),
    bool('acceptance_required', 'Customer acceptance required', { defaultValue: 'true' }),
    long('acceptance_comment', 'Acceptance comment'),
    formula('overdue', 'Overdue', 'notBlank(due_date) && due_date < today() && status in ["planned", "in_progress"]', 'boolean', { inList: true }),
  ],
  layout: { sections: [sec('main', 'Milestone', ['project', 'account', 'name', 'sequence', 'due_date', 'billing_amount', 'acceptance_required', 'overdue']), sec('acc', 'Acceptance', ['acceptance_comment'], 1)] },
  listColumns: ['project', 'name', 'due_date', 'billing_amount', 'overdue', 'status'],
  workflow: {
    initial: 'planned',
    states: grid([
      st('planned', 'Planned', 'open', '#64748b'),
      st('in_progress', 'In progress', 'active', '#3b82f6'),
      st('delivered', 'Delivered', 'waiting', '#8b5cf6'),
      st('accepted', 'Accepted', 'done', '#10b981'),
      st('billed', 'Billed', 'done', '#0f766e', { locked: true }),
      st('rejected', 'Rejected', 'lost', '#ef4444', { x: 500, y: 160 }),
    ]),
    transitions: [
      tr('start', 'Start', ['planned'], 'in_progress', { variant: 'primary' }),
      tr('deliver', 'Mark delivered', ['in_progress'], 'delivered', { variant: 'primary', actions: [{ type: 'notify', to: { kind: 'role', value: 'customer_user' }, title: 'Deliverable ready for acceptance', body: '{{name}} on {{project.name}}' }] }),
      tr('accept', 'Accept deliverable', ['delivered'], 'accepted', {
        variant: 'success',
        roles: ['customer_user', 'project_manager', 'delivery_head'],
        actions: [
          {
            type: 'create_record',
            object: 'invoice',
            onceKey: 'id',
            values: { account: 'account', project: 'project', milestone: 'id', description: '"Milestone: " + name', subtotal: 'billing_amount' },
          },
          { type: 'notify', to: { kind: 'role', value: 'billing_specialist' }, title: 'Milestone accepted — ready to bill', body: '{{name}} ({{project.name}})' },
          { type: 'emit_event', event: 'projects.deliverable.accepted' },
        ],
      }),
      tr('reject', 'Reject deliverable', ['delivered'], 'rejected', { variant: 'danger', requireComment: true, roles: ['customer_user', 'project_manager', 'delivery_head'] }),
      tr('rework', 'Rework', ['rejected'], 'in_progress', { variant: 'neutral' }),
      tr('mark_billed', 'Mark billed', ['accepted'], 'billed', { variant: 'neutral', roles: ['billing_specialist', 'controller'] }),
    ],
  },
};

/* -------------------------------------------------------------------------- */
const raid_item: ObjectDef = {
  apiName: 'raid_item',
  label: 'RAID item',
  pluralLabel: 'RAID log',
  icon: 'ShieldAlert',
  color: '#f97316',
  area: 'work',
  nameField: 'title',
  system: true,
  kanbanField: 'severity',
  fields: [
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    select('type', 'Type', [['risk', 'Risk', '#ef4444'], ['assumption', 'Assumption', '#3b82f6'], ['issue', 'Issue', '#f97316'], ['decision', 'Decision', '#8b5cf6']], { required: true, inList: true }),
    text('title', 'Title', { required: true, inList: true }),
    select('severity', 'Severity', [['low', 'Low', '#22c55e'], ['medium', 'Medium', '#eab308'], ['high', 'High', '#f97316'], ['critical', 'Critical', '#ef4444']], { required: true, inList: true, defaultValue: '"medium"' }),
    user('owner_user', 'Owner', { defaultValue: '$user.id' }),
    date('due_date', 'Due', { inList: true }),
    long('mitigation', 'Mitigation / resolution', { requiredWhen: 'severity in ["high", "critical"] && status != "open"' }),
  ],
  layout: { sections: [sec('main', 'Item', ['project', 'type', 'title', 'severity', 'owner_user', 'due_date']), sec('m', 'Mitigation', ['mitigation'], 1)] },
  listColumns: ['project', 'type', 'title', 'severity', 'due_date', 'status'],
  workflow: {
    initial: 'open',
    states: grid([st('open', 'Open', 'open', '#ef4444'), st('mitigating', 'Mitigating', 'active', '#f59e0b'), st('closed', 'Closed', 'done', '#10b981')]),
    transitions: [
      tr('mitigate', 'Start mitigation', ['open'], 'mitigating', { variant: 'primary' }),
      tr('close', 'Close', ['open', 'mitigating'], 'closed', { variant: 'success' }),
      tr('reopen', 'Reopen', ['closed'], 'open', { variant: 'neutral' }),
    ],
  },
  rules: [
    rule({
      id: 'escalate_critical',
      name: 'Escalate critical risks to delivery head',
      kind: 'automation',
      trigger: 'save',
      condition: 'severity == "critical" && changed("severity")',
      actions: [{ type: 'notify', to: { kind: 'role', value: 'delivery_head' }, title: '⚠ Critical {{type}} on {{project.name}}', body: '{{title}}' }],
    }),
  ],
};

/* -------------------------------------------------------------------------- */
const change_request: ObjectDef = {
  apiName: 'change_request',
  label: 'Change request',
  pluralLabel: 'Change requests',
  icon: 'GitPullRequestArrow',
  color: '#eab308',
  area: 'work',
  nameField: 'title',
  numberPattern: 'CR-{YYYY}-{SEQ:4}',
  system: true,
  portalVisible: true,
  fields: [
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    lookup('account', 'Account', 'account', { defaultValue: 'project.account', readOnly: true }),
    user('pm', 'Project manager', { defaultValue: 'project.pm', readOnly: true }),
    text('title', 'Title', { required: true, inList: true }),
    long('scope', 'Scope change', { required: true }),
    dec('effort_delta_hours', 'Effort Δ (hours)', { inList: true }),
    money('price_delta', 'Price Δ', { inList: true }),
    int('schedule_delta_days', 'Schedule Δ (days)', { defaultValue: '0' }),
  ],
  layout: { sections: [sec('main', 'Change', ['project', 'account', 'pm', 'title', 'effort_delta_hours', 'price_delta', 'schedule_delta_days']), sec('s', 'Scope', ['scope'], 1)] },
  listColumns: ['project', 'title', 'price_delta', 'effort_delta_hours', 'status'],
  approvalPolicies: [
    {
      id: 'cr_internal',
      name: 'CR internal approval (PRJ-06)',
      steps: [
        { id: 'pm', name: 'Project manager', mode: 'any', approvers: [{ kind: 'field', value: 'pm' }] },
        { id: 'dh', name: 'Delivery head — price Δ > ₹5,00,000', when: 'price_delta > 500000', mode: 'any', approvers: [{ kind: 'role', value: 'delivery_head' }] },
      ],
      voidOnChangeOf: ['price_delta', 'effort_delta_hours', 'schedule_delta_days'],
      voidToState: 'draft',
    },
  ],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('internal_approved', 'Internally approved', 'waiting', '#3b82f6'),
      st('approved', 'Approved by customer', 'done', '#10b981', { locked: true }),
      st('rejected', 'Rejected', 'lost', '#ef4444'),
    ]),
    transitions: [
      tr('submit', 'Submit for approval', ['draft'], 'internal_approved', { approvalPolicy: 'cr_internal', variant: 'primary' }),
      tr('customer_approve', 'Customer approves', ['internal_approved'], 'approved', {
        variant: 'success',
        roles: ['customer_user', 'project_manager', 'delivery_head'],
        actions: [
          { type: 'update_parent', via: 'project', values: { budget: 'project.budget + price_delta', contract_value: 'project.contract_value + price_delta', end_date: 'addDays(project.end_date, coalesce(schedule_delta_days, 0))' } },
          { type: 'emit_event', event: 'projects.change_request.approved' },
        ],
      }),
      tr('reject', 'Reject', ['draft', 'internal_approved'], 'rejected', { variant: 'danger', requireComment: true }),
    ],
  },
};

/* -------------------------------------------------------------------------- */
const worker: ObjectDef = {
  apiName: 'worker',
  label: 'Worker',
  pluralLabel: 'People',
  icon: 'UserRound',
  color: '#06b6d4',
  area: 'people',
  nameField: 'name',
  numberPattern: 'EMP-{SEQ:4}',
  system: true,
  kanbanField: 'department',
  fields: [
    text('name', 'Full name', { required: true, inList: true }),
    email('email', 'Work email', { required: true, unique: true }),
    user('user', 'SCOS user'),
    select('worker_type', 'Type', [['employee', 'Employee', '#06b6d4'], ['contractor', 'Contractor', '#f59e0b']], { required: true, defaultValue: '"employee"', inList: true }),
    text('title', 'Title', { inList: true }),
    select('department', 'Department', ['Engineering', 'Quality', 'Delivery', 'Design', 'Sales', 'Finance'], { inList: true }),
    select('location', 'Location', LOCATIONS, { inList: true }),
    select('role', 'Delivery role', ROLES),
    select('seniority', 'Seniority', SENIORITY),
    tags('skills', 'Skills', { inList: true }),
    user('manager', 'Line manager'),
    date('start_date', 'Start date'),
    dec('standard_hours_per_day', 'Standard hours / day', { defaultValue: '8' }),
    money('cost_rate', 'Fully loaded cost / h', { sensitivity: 'compensation', helpText: 'Default = CTC × 1.3 / available hours (FIN-02)' }),
    money('annual_ctc', 'Annual CTC', { sensitivity: 'compensation', personalData: 'financial' }),
    text('bank_account', 'Bank account', { sensitivity: 'bank', personalData: 'financial' }),
    text('pan', 'PAN', { sensitivity: 'tax_id', personalData: 'identity' }),
    phone('personal_phone', 'Personal phone', { sensitivity: 'personal', personalData: 'contact' }),
    rollup('allocation_pct', 'Allocated', 'booking', 'worker', 'sum', 'allocation_pct', 'status == "confirmed" && type == "hard"', { inList: true }),
    formula('on_bench', 'On bench', 'allocation_pct < 20', 'boolean', { inList: true }),
  ],
  layout: {
    sections: [
      sec('main', 'Profile', ['name', 'email', 'user', 'worker_type', 'title', 'department', 'location', 'role', 'seniority', 'manager', 'start_date', 'standard_hours_per_day']),
      sec('skills', 'Skills & capacity', ['skills', 'allocation_pct', 'on_bench'], 3),
      sec('comp', 'Compensation (restricted)', ['cost_rate', 'annual_ctc', 'bank_account', 'pan', 'personal_phone']),
    ],
  },
  listColumns: ['name', 'title', 'department', 'location', 'skills', 'allocation_pct', 'on_bench'],
  workflow: {
    initial: 'active',
    states: grid([st('pre_hire', 'Pre-hire', 'draft', '#64748b'), st('active', 'Active', 'active', '#10b981'), st('notice', 'On notice', 'waiting', '#f59e0b'), st('exited', 'Exited', 'done', '#334155')]),
    transitions: [
      tr('join', 'Join', ['pre_hire'], 'active', { variant: 'success' }),
      tr('resign', 'Resignation', ['active'], 'notice', { variant: 'neutral', requireComment: true }),
      tr('exit', 'Exit', ['notice'], 'exited', { variant: 'danger' }),
    ],
  },
};

/* -------------------------------------------------------------------------- */
const resource_request: ObjectDef = {
  apiName: 'resource_request',
  label: 'Resource request',
  pluralLabel: 'Resource requests',
  icon: 'UserSearch',
  color: '#0ea5e9',
  area: 'work',
  recordName: 'concat(role, " · ", project.name)',
  numberPattern: 'RR-{SEQ:5}',
  system: true,
  fields: [
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    select('role', 'Role', ROLES, { required: true, inList: true }),
    select('seniority', 'Seniority', SENIORITY),
    select('location', 'Preferred location', LOCATIONS),
    tags('skills', 'Skills'),
    dec('hours', 'Hours'),
    date('start_date', 'Start', { inList: true }),
    date('end_date', 'End'),
    pct('allocation_pct', 'Allocation', { defaultValue: '100', min: 5, max: 100, inList: true }),
    money('bill_rate', 'Planned bill rate / h'),
    lookup('fulfilled_by', 'Proposed worker', 'worker', { inList: true }),
    formula('age_days', 'Age (days)', 'daysBetween(substr_created, today())', 'number'),
  ],
  layout: { sections: [sec('main', 'Demand', ['project', 'role', 'seniority', 'location', 'skills', 'hours', 'start_date', 'end_date', 'allocation_pct', 'bill_rate']), sec('f', 'Fulfilment', ['fulfilled_by'], 1)] },
  listColumns: ['project', 'role', 'start_date', 'allocation_pct', 'fulfilled_by', 'status'],
  workflow: {
    initial: 'open',
    states: grid([st('open', 'Open', 'open', '#f59e0b'), st('proposed', 'Proposed', 'waiting', '#3b82f6'), st('fulfilled', 'Fulfilled', 'done', '#10b981'), st('cancelled', 'Cancelled', 'lost', '#94a3b8')]),
    transitions: [
      tr('propose', 'Propose worker', ['open'], 'proposed', { variant: 'primary', requiredFields: ['fulfilled_by'] }),
      tr('confirm', 'Confirm & hard-book', ['proposed'], 'fulfilled', {
        variant: 'success',
        roles: ['resource_manager', 'delivery_head', 'project_manager'],
        actions: [
          {
            type: 'create_record',
            object: 'booking',
            onceKey: 'id',
            values: { worker: 'fulfilled_by', project: 'project', request: 'id', type: '"hard"', start_date: 'start_date', end_date: 'end_date', allocation_pct: 'allocation_pct', override_reason: '"From resource request"' },
          },
        ],
      }),
      tr('unpropose', 'Back to open', ['proposed'], 'open', { variant: 'neutral' }),
      tr('cancel', 'Cancel', ['open', 'proposed'], 'cancelled', { variant: 'danger' }),
    ],
  },
};
// remove helper formula that needs created_at support
resource_request.fields = resource_request.fields.filter((f) => f.key !== 'age_days');

/* -------------------------------------------------------------------------- */
const booking: ObjectDef = {
  apiName: 'booking',
  label: 'Booking',
  pluralLabel: 'Bookings',
  icon: 'CalendarRange',
  color: '#3b82f6',
  area: 'work',
  recordName: 'concat(worker.name, " → ", project.name)',
  system: true,
  calendarField: 'start_date',
  fields: [
    lookup('worker', 'Worker', 'worker', { required: true, inList: true }),
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    lookup('request', 'Resource request', 'resource_request'),
    select('type', 'Type', [['soft', 'Soft (tentative)', '#94a3b8'], ['hard', 'Hard (confirmed)', '#3b82f6']], { required: true, defaultValue: '"soft"', inList: true }),
    date('start_date', 'Start', { required: true, inList: true }),
    date('end_date', 'End', { required: true, inList: true }),
    pct('allocation_pct', 'Allocation', { required: true, min: 5, max: 100, defaultValue: '100', inList: true }),
    text('override_reason', 'Over-allocation override reason'),
  ],
  layout: { sections: [sec('main', 'Booking', ['worker', 'project', 'request', 'type', 'start_date', 'end_date', 'allocation_pct', 'override_reason'])] },
  listColumns: ['worker', 'project', 'type', 'start_date', 'end_date', 'allocation_pct', 'status'],
  workflow: {
    initial: 'confirmed',
    states: grid([st('confirmed', 'Confirmed', 'active', '#3b82f6'), st('released', 'Released', 'done', '#94a3b8')]),
    transitions: [tr('release', 'Release', ['confirmed'], 'released', { variant: 'neutral' })],
  },
  rules: [
    rule({
      id: 'over_allocation',
      name: 'Over-allocation needs override (PSA-04)',
      kind: 'validation',
      trigger: 'create',
      condition: 'type != "hard" || coalesce(worker.allocation_pct, 0) + allocation_pct <= 100 || notBlank(override_reason)',
      message: '{{worker.name}} would be allocated {{coalesce(worker.allocation_pct, 0) + allocation_pct}}% — add an override reason',
      field: 'override_reason',
    }),
    rule({ id: 'dates', name: 'End after start', kind: 'validation', trigger: 'save', condition: 'end_date >= start_date', message: 'End date must be on or after the start date', field: 'end_date' }),
  ],
};

/* -------------------------------------------------------------------------- */
const fourEyes = { guard: '$user.id != owner_id', guardMessage: 'Four-eyes: you cannot approve your own submission' };
const time_entry: ObjectDef = {
  apiName: 'time_entry',
  label: 'Time entry',
  pluralLabel: 'Time',
  icon: 'Clock',
  color: '#f43f5e',
  area: 'money',
  recordName: 'concat(worker.name, " · ", work_date, " · ", hours, "h")',
  system: true,
  calendarField: 'work_date',
  fields: [
    lookup('worker', 'Worker', 'worker', { required: true, defaultValue: '$user.worker_id', inList: true }),
    lookup('project', 'Project', 'project', { required: true, inList: true }),
    date('work_date', 'Date', { required: true, defaultValue: 'today()', inList: true }),
    dec('hours', 'Hours', { required: true, min: 0.25, max: 16, inList: true, helpText: 'Max 16 h/day (TIM-03)' }),
    bool('billable', 'Billable', { defaultValue: 'project.billing_type != "internal"', inList: true }),
    select('activity', 'Activity', ['Development', 'Testing', 'Design', 'Meetings', 'Project management', 'Support'], { defaultValue: '"development"' }),
    long('notes', 'Notes', { requiredWhen: 'billable', helpText: 'Required for billable time' }),
    money('bill_rate', 'Bill rate snapshot', { defaultValue: 'project.bill_rate', readOnly: true }),
    money('cost_rate', 'Cost rate snapshot', { ...fin, readOnly: true }),
    money('cost', 'Cost', { ...fin, readOnly: true }),
    money('bill_amount', 'Billable amount', { readOnly: true }),
  ],
  layout: { sections: [sec('main', 'Time', ['worker', 'project', 'work_date', 'hours', 'billable', 'activity']), sec('n', 'Notes', ['notes'], 1), sec('snap', 'Snapshots (set on approval)', ['bill_rate', 'cost_rate', 'cost', 'bill_amount'], 2)] },
  listColumns: ['worker', 'project', 'work_date', 'hours', 'billable', 'status'],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('submitted', 'Submitted', 'waiting', '#3b82f6'),
      st('approved', 'Approved', 'done', '#10b981', { locked: true }),
      st('rejected', 'Rejected', 'lost', '#ef4444'),
    ]),
    transitions: [
      tr('submit', 'Submit', ['draft'], 'submitted', { variant: 'primary' }),
      tr('approve', 'Approve', ['submitted'], 'approved', {
        variant: 'success',
        roles: ['project_manager', 'line_manager', 'delivery_head'],
        ...fourEyes,
        actions: [
          { type: 'set_field', field: 'cost_rate', value: 'worker.cost_rate' },
          { type: 'set_field', field: 'cost', value: 'hours * worker.cost_rate' },
          { type: 'set_field', field: 'bill_amount', value: 'billable ? hours * bill_rate : 0' },
          { type: 'emit_event', event: 'time.entry.approved' },
        ],
      }),
      tr('reject', 'Reject', ['submitted'], 'rejected', { variant: 'danger', requireComment: true, roles: ['project_manager', 'line_manager', 'delivery_head'] }),
      tr('revise', 'Revise', ['rejected'], 'draft', { variant: 'neutral' }),
    ],
  },
  rules: [
    rule({
      id: 'no_time_closed',
      name: 'No time on closed projects (PRJ-03)',
      kind: 'validation',
      trigger: 'save',
      condition: 'isBlank(project) || project.status != "closed"',
      message: '{{project.name}} is closed — time cannot be logged',
      field: 'project',
    }),
    rule({ id: 'no_future', name: 'No future time', kind: 'validation', trigger: 'save', condition: 'work_date <= addDays(today(), 1)', message: 'Time cannot be logged in the future', field: 'work_date' }),
  ],
};

/* -------------------------------------------------------------------------- */
const expense: ObjectDef = {
  apiName: 'expense',
  label: 'Expense',
  pluralLabel: 'Expenses',
  icon: 'Wallet',
  color: '#d946ef',
  area: 'money',
  recordName: 'concat(category, " · ", worker.name)',
  numberPattern: 'EXP-{SEQ:5}',
  system: true,
  fields: [
    lookup('worker', 'Worker', 'worker', { required: true, defaultValue: '$user.worker_id', inList: true }),
    lookup('project', 'Project', 'project', { inList: true }),
    date('expense_date', 'Date', { required: true, defaultValue: 'today()', inList: true }),
    select('category', 'Category', ['Travel', 'Meals', 'Lodging', 'Software', 'Client entertainment', 'Other'], { required: true, inList: true }),
    money('amount', 'Amount', { required: true, inList: true }),
    money('gst_amount', 'GST in receipt'),
    bool('billable', 'Billable to client', { inList: true }),
    pct('markup_pct', 'Markup', { visibleWhen: 'billable', defaultValue: '0' }),
    url('receipt', 'Receipt link'),
    text('justification', 'Policy justification', { visibleWhen: 'category == "meals" && amount > 3000' }),
    long('description', 'Description'),
  ],
  layout: { sections: [sec('main', 'Expense', ['worker', 'project', 'expense_date', 'category', 'amount', 'gst_amount', 'billable', 'markup_pct', 'receipt', 'justification']), sec('d', 'Description', ['description'], 1)] },
  listColumns: ['worker', 'project', 'expense_date', 'category', 'amount', 'status'],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('submitted', 'Submitted', 'waiting', '#3b82f6'),
      st('manager_approved', 'Manager approved', 'active', '#8b5cf6'),
      st('finance_approved', 'Finance approved', 'done', '#10b981', { locked: true }),
      st('reimbursed', 'Reimbursed', 'done', '#0f766e', { locked: true }),
      st('rejected', 'Rejected', 'lost', '#ef4444'),
    ]),
    transitions: [
      tr('submit', 'Submit', ['draft'], 'submitted', { variant: 'primary' }),
      tr('manager_approve', 'Manager approve', ['submitted'], 'manager_approved', { variant: 'success', roles: ['line_manager', 'project_manager', 'delivery_head'], ...fourEyes }),
      tr('finance_approve', 'Finance approve', ['manager_approved'], 'finance_approved', { variant: 'success', roles: ['controller', 'billing_specialist'], ...fourEyes }),
      tr('reimburse', 'Mark reimbursed', ['finance_approved'], 'reimbursed', { variant: 'neutral', roles: ['controller'] }),
      tr('reject', 'Reject', ['submitted', 'manager_approved'], 'rejected', { variant: 'danger', requireComment: true }),
      tr('revise', 'Revise', ['rejected'], 'draft', { variant: 'neutral' }),
    ],
  },
  rules: [
    rule({ id: 'receipt_500', name: 'Receipt above ₹500 (EXP-02)', kind: 'validation', trigger: 'save', condition: 'amount <= 500 || notBlank(receipt)', message: 'A receipt is required for expenses above ₹500', field: 'receipt' }),
    rule({ id: 'meals_limit', name: 'Meals above ₹3,000 need justification', kind: 'validation', trigger: 'save', condition: 'category != "meals" || amount <= 3000 || notBlank(justification)', message: 'Meals above ₹3,000 need a policy justification', field: 'justification' }),
  ],
};

/* -------------------------------------------------------------------------- */
const invoice: ObjectDef = {
  apiName: 'invoice',
  label: 'Invoice',
  pluralLabel: 'Invoices',
  icon: 'ReceiptText',
  color: '#0d9488',
  area: 'money',
  recordName: 'coalesce(number, "Draft") + " · " + coalesce(account.name, "")',
  numberPattern: 'INV/{FY}/{SEQ:5}',
  numberOn: 'action',
  gapFree: true,
  system: true,
  portalVisible: true,
  calendarField: 'due_date',
  fields: [
    lookup('account', 'Customer', 'account', { required: true, inList: true }),
    lookup('project', 'Project', 'project', { inList: true }),
    lookup('milestone', 'Milestone', 'milestone'),
    text('description', 'Description'),
    date('invoice_date', 'Invoice date', { required: true, defaultValue: 'today()', inList: true }),
    date('due_date', 'Due date', { defaultValue: 'addDays(today(), coalesce(account.payment_terms_days, 30))', inList: true }),
    select('currency', 'Currency', CURRENCIES, { defaultValue: 'coalesce(account.currency, "INR")' }),
    select('place_of_supply', 'Place of supply', [...STATES, ['OVERSEAS', 'Overseas (export)']], { defaultValue: 'account.country == "IN" ? account.state : "OVERSEAS"' }),
    select('tax_treatment', 'Tax treatment', [['domestic', 'Domestic (B2B)'], ['sez', 'SEZ'], ['export_lut', 'Export under LUT'], ['overseas', 'Overseas']], { defaultValue: 'coalesce(account.tax_treatment, "domestic")' }),
    text('sac_code', 'SAC code', { defaultValue: '"998314"' }),
    text('lut_reference', 'LUT reference', { visibleWhen: 'tax_treatment == "export_lut"', defaultValue: '"AD290426001234X (FY 2026-27)"' }),
    money('subtotal', 'Taxable value', { required: true, inList: true }),
    formula('tax_rate', 'GST rate', 'tax_treatment in ["export_lut", "overseas"] ? 0 : 18', 'percent', { helpText: 'Default IT services rate held in configuration (BIL-05)' }),
    formula('is_interstate', 'Inter-state supply', 'place_of_supply != "KA"', 'boolean', { helpText: 'Entity GSTIN state is Karnataka' }),
    formula('cgst', 'CGST', 'is_interstate || tax_rate == 0 ? 0 : subtotal * tax_rate / 200', 'money'),
    formula('sgst', 'SGST', 'is_interstate || tax_rate == 0 ? 0 : subtotal * tax_rate / 200', 'money'),
    formula('igst', 'IGST', 'is_interstate && tax_rate > 0 ? subtotal * tax_rate / 100 : 0', 'money'),
    formula('total', 'Invoice total', 'subtotal + cgst + sgst + igst', 'money', { inList: true }),
    rollup('amount_paid', 'Paid (incl. TDS)', 'payment', 'invoice', 'sum', 'applied'),
    formula('balance_due', 'Balance due', 'total - amount_paid', 'money', { inList: true }),
    formula('days_overdue', 'Days overdue', 'status in ["issued", "partially_paid"] && notBlank(due_date) ? max(daysBetween(due_date, today()), 0) : 0', 'number'),
    formula(
      'aging_bucket',
      'Aging',
      'days_overdue <= 0 ? "current" : days_overdue <= 30 ? "0_30" : days_overdue <= 60 ? "31_60" : days_overdue <= 90 ? "61_90" : "90_plus"',
      'text',
      { options: opts([['current', 'Current', '#10b981'], ['0_30', '0–30', '#84cc16'], ['31_60', '31–60', '#eab308'], ['61_90', '61–90', '#f97316'], ['90_plus', '90+', '#ef4444']]) },
    ),
    bool('disputed', 'Disputed (pauses dunning)'),
  ],
  layout: {
    sections: [
      sec('main', 'Invoice', ['account', 'project', 'milestone', 'description', 'invoice_date', 'due_date', 'currency']),
      sec('tax', 'GST (India pack)', ['place_of_supply', 'tax_treatment', 'sac_code', 'lut_reference', 'tax_rate', 'is_interstate']),
      sec('amt', 'Amounts', ['subtotal', 'cgst', 'sgst', 'igst', 'total', 'amount_paid', 'balance_due'], 3),
      sec('ar', 'Receivables', ['days_overdue', 'aging_bucket', 'disputed'], 3),
    ],
  },
  listColumns: ['account', 'invoice_date', 'due_date', 'total', 'balance_due', 'aging_bucket', 'status'],
  metrics: [
    { label: 'Total', expr: 'total', format: 'money' },
    { label: 'Balance due', expr: 'balance_due', format: 'money' },
    { label: 'GST', expr: 'cgst + sgst + igst', format: 'money' },
    { label: 'Due', expr: 'due_date', format: 'date' },
  ],
  workflow: {
    initial: 'draft',
    states: grid([
      st('draft', 'Draft', 'draft', '#64748b'),
      st('in_review', 'In review', 'waiting', '#3b82f6'),
      st('approved', 'Approved', 'active', '#8b5cf6'),
      st('issued', 'Issued', 'active', '#0ea5e9', { locked: true }),
      st('partially_paid', 'Partially paid', 'active', '#f59e0b', { locked: true }),
      st('paid', 'Paid', 'done', '#10b981', { locked: true }),
      st('cancelled', 'Cancelled', 'lost', '#ef4444', { locked: true }),
    ]),
    transitions: [
      tr('review', 'Send to review', ['draft'], 'in_review', { variant: 'primary', guard: 'subtotal > 0', guardMessage: 'Invoice needs a positive amount' }),
      tr('approve', 'Approve', ['in_review'], 'approved', { variant: 'success', roles: ['controller', 'billing_specialist'], guard: '$user.id != owner_id', guardMessage: 'Segregation of duties: the creator cannot approve this invoice' }),
      tr('issue', 'Issue invoice', ['approved'], 'issued', {
        variant: 'primary',
        roles: ['controller', 'billing_specialist'],
        actions: [
          { type: 'assign_number' },
          { type: 'run_transition', via: 'milestone', transition: 'mark_billed' },
          { type: 'emit_event', event: 'billing.invoice.issued' },
        ],
      }),
      tr('part_pay', 'Record part payment', ['issued'], 'partially_paid', { variant: 'neutral' }),
      tr('settle', 'Mark paid', ['issued', 'partially_paid'], 'paid', { variant: 'success', guard: 'balance_due <= 0', guardMessage: 'Balance is not fully paid' }),
      tr('cancel', 'Cancel draft', ['draft', 'in_review', 'approved'], 'cancelled', { variant: 'danger', requireComment: true }),
      tr('back', 'Back to draft', ['in_review', 'approved'], 'draft', { variant: 'neutral' }),
    ],
  },
};

/* -------------------------------------------------------------------------- */
const payment: ObjectDef = {
  apiName: 'payment',
  label: 'Payment',
  pluralLabel: 'Payments',
  icon: 'Banknote',
  color: '#16a34a',
  area: 'money',
  recordName: 'concat("Payment · ", invoice.number)',
  numberPattern: 'RCPT-{SEQ:5}',
  system: true,
  portalVisible: true,
  fields: [
    lookup('invoice', 'Invoice', 'invoice', { required: true, inList: true }),
    lookup('account', 'Customer', 'account', { defaultValue: 'invoice.account', readOnly: true, inList: true }),
    date('payment_date', 'Payment date', { required: true, defaultValue: 'today()', inList: true }),
    money('amount', 'Amount received', { required: true, inList: true }),
    money('tds_withheld', 'TDS withheld', { helpText: 'Recorded as TDS receivable (194J)' }),
    money('bank_charges', 'Bank charges'),
    formula('applied', 'Applied to invoice', 'amount + tds_withheld + bank_charges', 'money', { inList: true }),
    select('method', 'Method', ['Bank transfer', 'UPI', 'Card', 'Cheque', 'Razorpay', 'Stripe'], { defaultValue: '"bank_transfer"' }),
    text('reference', 'Reference / UTR'),
    dec('fx_rate', 'FX rate to INR'),
  ],
  layout: { sections: [sec('main', 'Payment', ['invoice', 'account', 'payment_date', 'method', 'reference', 'fx_rate']), sec('amt', 'Allocation', ['amount', 'tds_withheld', 'bank_charges', 'applied'], 2)] },
  listColumns: ['invoice', 'account', 'payment_date', 'amount', 'tds_withheld', 'applied'],
  rules: [
    rule({
      id: 'settle_invoice',
      name: 'Settle invoice when fully paid',
      kind: 'automation',
      trigger: 'create',
      condition: 'invoice.balance_due <= 0',
      actions: [{ type: 'run_transition', via: 'invoice', transition: 'settle' }, { type: 'emit_event', event: 'billing.payment.allocated' }],
    }),
    rule({
      id: 'part_pay_invoice',
      name: 'Mark invoice partially paid',
      kind: 'automation',
      trigger: 'create',
      condition: 'invoice.balance_due > 0',
      actions: [{ type: 'run_transition', via: 'invoice', transition: 'part_pay' }, { type: 'emit_event', event: 'billing.payment.allocated' }],
    }),
    rule({ id: 'not_over', name: 'No over-payment', kind: 'validation', trigger: 'create', condition: 'invoice.balance_due >= applied - 1', message: 'Payment exceeds the invoice balance ({{invoice.balance_due}})', field: 'amount' }),
  ],
};

export const STANDARD_OBJECTS: ObjectDef[] = [
  account,
  contact,
  lead,
  opportunity,
  estimate_line,
  quote,
  contract,
  project,
  milestone,
  raid_item,
  change_request,
  worker,
  resource_request,
  booking,
  time_entry,
  expense,
  invoice,
  payment,
];

export type { Action };
