/**
 * Default roles (PRD §2). Seeded as editable permission sets; system_owner/system_admin are protected.
 */
import type { ObjectPermission, RoleDef } from '@scos/kernel';

const ALL: ObjectPermission = { read: 'all', create: true, update: 'all', delete: 'all', transition: 'all', export: true, approve: true };
const RW: ObjectPermission = { read: 'all', create: true, update: 'all', transition: 'all', export: true };
const R: ObjectPermission = { read: 'all' };
const OWN: ObjectPermission = { read: 'own', create: true, update: 'own', delete: 'own', transition: 'own' };
const TEAM_APPROVE: ObjectPermission = { read: 'team', update: 'none', transition: 'team' };

const CRM = ['lead', 'account', 'contact', 'opportunity', 'estimate_line', 'quote', 'contract'];
const WORK = ['project', 'milestone', 'raid_item', 'change_request', 'resource_request', 'booking'];
const MONEY = ['time_entry', 'expense', 'invoice', 'payment'];
const on = (objs: string[], p: ObjectPermission) => Object.fromEntries(objs.map((o) => [o, p]));

export const DEFAULT_ROLES: RoleDef[] = [
  {
    key: 'system_admin',
    label: 'System admin',
    description: 'Configures objects, fields, forms, workflows, roles and integrations',
    system: true,
    admin: true,
    mfaRequired: true,
    color: '#ef4444',
    home: 'admin',
    objects: { '*': ALL },
    fieldClasses: ['financial'],
  },
  {
    key: 'exec',
    label: 'Executive (CEO / CFO / COO)',
    description: 'Company cockpit, approves large deals and discounts',
    mfaRequired: true,
    color: '#f59e0b',
    home: 'cockpit',
    objects: { '*': { read: 'all', transition: 'all', export: true, approve: true } },
    fieldClasses: ['financial', 'compensation'],
  },
  {
    key: 'sales_rep',
    label: 'Sales rep',
    description: 'Manages leads, opportunities and quotes',
    color: '#8b5cf6',
    home: 'sales',
    objects: { lead: OWN, opportunity: OWN, quote: OWN, account: { read: 'all', create: true, update: 'all' }, contact: RW, estimate_line: RW, contract: R, project: R, '*': { read: 'none' } },
    fieldClasses: ['financial'],
  },
  {
    key: 'sales_manager',
    label: 'Sales manager',
    description: 'Approves discounts, owns the forecast',
    color: '#a855f7',
    home: 'sales',
    objects: { ...on(CRM, RW), project: R, invoice: R },
    fieldClasses: ['financial'],
  },
  {
    key: 'solution_architect',
    label: 'Solution architect',
    description: 'Builds estimates and skill mix',
    color: '#14b8a6',
    home: 'sales',
    objects: { estimate_line: ALL, opportunity: { read: 'all', update: 'all' }, account: R, quote: R, worker: R, project: R },
    fieldClasses: ['financial'],
  },
  {
    key: 'legal',
    label: 'Legal counsel',
    description: 'Reviews contracts and clause deviations',
    color: '#64748b',
    home: 'approvals',
    objects: { contract: ALL, account: R, opportunity: R, quote: R },
  },
  {
    key: 'delivery_head',
    label: 'Delivery head',
    description: 'Portfolio health, approves low-margin deals',
    color: '#10b981',
    home: 'delivery',
    objects: { ...on(WORK, ALL), ...on(['account', 'opportunity', 'quote', 'contract', 'estimate_line'], R), worker: R, time_entry: { read: 'all', transition: 'all' }, expense: { read: 'all', transition: 'all' }, invoice: R },
    fieldClasses: ['financial'],
  },
  {
    key: 'project_manager',
    label: 'Project manager',
    description: 'Plans, staffs and tracks projects; approves time',
    color: '#22c55e',
    home: 'delivery',
    objects: {
      project: { read: 'own', update: 'own', transition: 'own', create: true },
      milestone: RW,
      raid_item: ALL,
      change_request: RW,
      resource_request: RW,
      booking: R,
      worker: R,
      account: R,
      time_entry: { read: 'all', transition: 'all' },
      expense: { read: 'all', transition: 'all' },
    },
    fieldClasses: ['financial'],
  },
  {
    key: 'resource_manager',
    label: 'Resource manager',
    description: 'Matches demand to supply and books people',
    color: '#0ea5e9',
    home: 'resources',
    objects: { resource_request: ALL, booking: ALL, worker: RW, project: R, account: R },
  },
  {
    key: 'consultant',
    label: 'Consultant',
    description: 'Logs time and expenses, sees assignments',
    color: '#06b6d4',
    home: 'my-work',
    objects: { time_entry: OWN, expense: OWN, project: R, milestone: R, raid_item: { read: 'all', create: true }, worker: R, booking: R, account: R },
  },
  {
    key: 'line_manager',
    label: 'Line manager',
    description: 'Approves time, expenses and leave for direct reports',
    color: '#84cc16',
    home: 'approvals',
    objects: { time_entry: TEAM_APPROVE, expense: TEAM_APPROVE, worker: R, project: R, booking: R },
  },
  {
    key: 'billing_specialist',
    label: 'Billing specialist',
    description: 'Reviews billing events and issues invoices',
    color: '#0d9488',
    home: 'finance',
    objects: { invoice: ALL, payment: ALL, time_entry: R, expense: { read: 'all', transition: 'all' }, project: R, milestone: { read: 'all', transition: 'all' }, account: R, contract: R },
    fieldClasses: ['financial'],
  },
  {
    key: 'controller',
    label: 'Finance controller',
    description: 'Project financials, period close, AR',
    mfaRequired: true,
    color: '#0369a1',
    home: 'finance',
    objects: { ...on(MONEY, ALL), project: { read: 'all', transition: 'all' }, milestone: R, account: R, contract: R, worker: R, opportunity: R, quote: R },
    fieldClasses: ['financial', 'compensation', 'bank', 'tax_id'],
  },
  {
    key: 'auditor',
    label: 'Auditor',
    description: 'Read-only access to records and audit trail',
    color: '#78716c',
    home: 'audit',
    objects: { '*': { read: 'all', export: true } },
    fieldClasses: ['financial'],
  },
  {
    key: 'customer_user',
    label: 'Customer (portal)',
    description: 'Client stakeholder in the customer portal',
    portal: true,
    color: '#e11d48',
    home: 'portal',
    objects: {
      account: { read: 'account' },
      project: { read: 'account' },
      milestone: { read: 'account', transition: 'account' },
      quote: { read: 'account', transition: 'account' },
      change_request: { read: 'account', transition: 'account' },
      invoice: { read: 'account' },
      payment: { read: 'account' },
      contract: { read: 'account' },
    },
  },
  {
    key: 'vendor_user',
    label: 'Vendor (portal, Phase 3)',
    description: 'Subcontractor portal — enabled with procure-to-pay',
    portal: true,
    color: '#a16207',
    home: 'portal',
    objects: {},
  },
];
