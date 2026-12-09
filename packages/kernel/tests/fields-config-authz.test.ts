import { describe, expect, it } from 'vitest';
import { applyFormulas, coerce, FieldError, formatNumberPattern, validateFields } from '../src/fields.ts';
import { diffDefs, findReferences, validateObjectDef } from '../src/config.ts';
import { effectivePermissions, scopeAllows, canSeeField } from '../src/authz.ts';
import type { ObjectDef, RoleDef } from '../src/types.ts';

const def: ObjectDef = {
  apiName: 'deal', label: 'Deal', pluralLabel: 'Deals', icon: 'Box', color: '#000', area: 'custom', nameField: 'name',
  fields: [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'amount', label: 'Amount', type: 'money' },
    { key: 'discount', label: 'Discount', type: 'percent', max: 100 },
    { key: 'net', label: 'Net', type: 'formula', formula: 'amount * (1 - discount / 100)' },
    { key: 'reason', label: 'Reason', type: 'text', requiredWhen: 'discount > 10' },
    { key: 'kind', label: 'Kind', type: 'select', options: [{ value: 'a', label: 'A' }] },
  ],
  layout: { sections: [{ id: 's', title: 'Main', fields: ['name', 'amount', 'discount', 'reason'] }] },
  workflow: { initial: 'draft', states: [{ key: 'draft', label: 'Draft', category: 'draft' }, { key: 'won', label: 'Won', category: 'done' }], transitions: [{ key: 'win', label: 'Win', from: ['draft'], to: 'won', guard: 'discount < 50' }] },
};

describe('fields', () => {
  it('coerces values per type', () => {
    expect(coerce(def.fields[1], 1500.5)).toEqual({ amount_minor: 150050, currency: 'INR' });
    expect(coerce(def.fields[1], { amount: '2,000', currency: 'usd' })).toEqual({ amount_minor: 200000, currency: 'USD' });
    expect(() => coerce(def.fields[5], 'zzz')).toThrow(FieldError);
    expect(() => coerce({ key: 'e', label: 'E', type: 'email' }, 'nope')).toThrow(/email/);
    expect(coerce({ key: 'd', label: 'D', type: 'date' }, '2026-03-01T10:00:00Z')).toBe('2026-03-01');
  });
  it('validates required, requiredWhen and max', () => {
    const issues = validateFields(def, { discount: 120 }, {});
    expect(issues.map((i) => i.field).sort()).toEqual(['discount', 'name', 'reason']);
    expect(validateFields(def, { name: 'x', discount: 5 }, {})).toEqual([]);
  });
  it('computes formulas', () => {
    expect(applyFormulas(def, { amount: { amount_minor: 100000, currency: 'INR' }, discount: 10 }, {}).net).toBe(900);
  });
  it('formats number patterns with Indian FY', () => {
    expect(formatNumberPattern('INV/{FY}/{SEQ:5}', 7, new Date('2026-02-10'))).toBe('INV/25-26/00007');
    expect(formatNumberPattern('PRJ-{YYYY}-{SEQ:4}', 42, new Date('2026-05-10'))).toBe('PRJ-2026-0042');
  });
});

describe('config validation & impact graph (KRN-CFG-02/04)', () => {
  it('accepts a valid definition', () => {
    expect(validateObjectDef(def, new Map([['deal', def]])).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('rejects bad expressions, keys and missing states', () => {
    const bad: ObjectDef = { ...def, fields: [...def.fields, { key: 'Bad Key', label: 'x', type: 'formula', formula: '1 +' }], workflow: { ...def.workflow!, transitions: [{ key: 't', label: 't', from: ['draft'], to: 'nowhere' }] } };
    const msgs = validateObjectDef(bad, new Map()).map((i) => i.message).join('|');
    expect(msgs).toMatch(/lower_snake_case/);
    expect(msgs).toMatch(/Invalid expression/);
    expect(msgs).toMatch(/nowhere/);
  });
  it('finds every reference to a field', () => {
    const refs = findReferences([def], 'deal', 'discount');
    expect(refs.map((r) => r.kind).sort()).toEqual(['condition', 'formula', 'layout', 'workflow']);
  });
  it('diffs versions', () => {
    const d2 = { ...def, fields: def.fields.filter((f) => f.key !== 'reason') };
    expect(diffDefs(def, d2)).toContainEqual(expect.objectContaining({ path: 'fields.reason', change: 'removed' }));
  });
});

describe('authorization (KRN-AUTHZ-01/03/06)', () => {
  const roles: RoleDef[] = [
    { key: 'rep', label: 'Rep', objects: { deal: { read: 'own', create: true, update: 'own' }, '*': { read: 'all' } } },
    { key: 'viewer', label: 'Viewer', objects: { deal: { read: 'team' } }, deny: [{ object: 'secret', action: 'read' }] },
  ];
  it('merges roles by widest scope and denies by default', () => {
    const p = effectivePermissions(roles);
    expect(p.scope('deal', 'read')).toBe('team');
    expect(p.scope('deal', 'delete')).toBe('none');
    expect(p.scope('other', 'read')).toBe('all');
    expect(p.scope('secret', 'read')).toBe('none');
    expect(p.scope('deal', 'configure')).toBe('none');
  });
  it('checks record scope', () => {
    expect(scopeAllows('own', { id: 'u1' }, { owner_id: 'u1' })).toBe(true);
    expect(scopeAllows('own', { id: 'u1' }, { owner_id: 'u2' })).toBe(false);
    expect(scopeAllows('team', { id: 'u1', teamIds: ['u2'] }, { owner_id: 'u2' })).toBe(true);
    expect(scopeAllows('account', { id: 'p', accountId: 'A' }, { account_id: 'B' })).toBe(false);
  });
  it('hides sensitive fields unless the class is granted', () => {
    const p = effectivePermissions(roles);
    expect(canSeeField(p, { key: 'salary', label: 'S', type: 'money', sensitivity: 'compensation' })).toBe(false);
    expect(canSeeField(effectivePermissions([{ key: 'hr', label: 'HR', objects: {}, fieldClasses: ['compensation'] }]), { key: 'salary', label: 'S', type: 'money', sensitivity: 'compensation' })).toBe(true);
  });
});
