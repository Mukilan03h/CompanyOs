/**
 * Static validation and dependency analysis for metadata (KRN-CFG-02, KRN-CFG-04, KRN-META-07).
 */
import { check, identifiers } from './expr.ts';
import type { Action, ObjectDef } from './types.ts';

export interface ConfigIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

const KEY = /^[a-z][a-z0-9_]{0,62}$/;

function checkExpr(issues: ConfigIssue[], path: string, src?: string) {
  if (!src || !src.trim()) return;
  const r = check(src);
  if (!r.ok) issues.push({ level: 'error', path, message: `Invalid expression: ${r.error}` });
}

function checkActions(issues: ConfigIssue[], path: string, actions: Action[] | undefined, all: Map<string, ObjectDef>) {
  actions?.forEach((a, i) => {
    const p = `${path}.actions[${i}]`;
    if (a.type === 'set_field') checkExpr(issues, p, a.value);
    if (a.type === 'create_record') {
      if (!all.has(a.object)) issues.push({ level: 'error', path: p, message: `Unknown object "${a.object}"` });
      Object.entries(a.values).forEach(([k, v]) => checkExpr(issues, `${p}.values.${k}`, v));
      checkExpr(issues, `${p}.onceKey`, a.onceKey);
      checkExpr(issues, `${p}.forEach`, a.forEach);
    }
  });
}

export function validateObjectDef(def: ObjectDef, all: Map<string, ObjectDef>): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  if (!KEY.test(def.apiName)) issues.push({ level: 'error', path: 'apiName', message: 'API name must be lower_snake_case' });
  if (!def.label?.trim()) issues.push({ level: 'error', path: 'label', message: 'Label is required' });
  const keys = new Set<string>();
  def.fields.forEach((f, i) => {
    const p = `fields[${i}] ${f.key}`;
    if (!KEY.test(f.key)) issues.push({ level: 'error', path: p, message: 'Field key must be lower_snake_case' });
    if (['id', 'status', 'number', 'owner_id', 'created_at', 'updated_at', 'version'].includes(f.key))
      issues.push({ level: 'error', path: p, message: `"${f.key}" is reserved` });
    if (keys.has(f.key)) issues.push({ level: 'error', path: p, message: 'Duplicate field key' });
    keys.add(f.key);
    if ((f.type === 'select' || f.type === 'multiselect') && !f.options?.length)
      issues.push({ level: 'error', path: p, message: 'Picklist needs at least one option' });
    if (f.type === 'lookup' && (!f.lookupObject || !all.has(f.lookupObject)))
      issues.push({ level: 'error', path: p, message: `Lookup target "${f.lookupObject ?? ''}" does not exist` });
    if (f.type === 'formula') {
      if (!f.formula) issues.push({ level: 'error', path: p, message: 'Formula is empty' });
      checkExpr(issues, p, f.formula);
    }
    if (f.type === 'rollup') {
      const r = f.rollup;
      const child = r && all.get(r.object);
      if (!r || !child) issues.push({ level: 'error', path: p, message: 'Roll-up source object not found' });
      else if (!child.fields.some((cf) => cf.key === r.via)) issues.push({ level: 'error', path: p, message: `Roll-up link "${r.via}" not on ${r.object}` });
    }
    if (f.pattern) {
      try {
        new RegExp(f.pattern);
      } catch {
        issues.push({ level: 'error', path: p, message: 'Invalid regex pattern' });
      }
    }
    checkExpr(issues, `${p}.visibleWhen`, f.visibleWhen);
    checkExpr(issues, `${p}.requiredWhen`, f.requiredWhen);
    checkExpr(issues, `${p}.readOnlyWhen`, f.readOnlyWhen);
    checkExpr(issues, `${p}.defaultValue`, f.defaultValue);
  });
  def.layout.sections.forEach((s, i) => {
    s.fields.forEach((k) => {
      if (!keys.has(k)) issues.push({ level: 'warning', path: `layout.sections[${i}]`, message: `Layout references missing field "${k}"` });
    });
    checkExpr(issues, `layout.sections[${i}].visibleWhen`, s.visibleWhen);
  });
  const wf = def.workflow;
  if (wf) {
    const states = new Set(wf.states.map((s) => s.key));
    if (!states.has(wf.initial)) issues.push({ level: 'error', path: 'workflow.initial', message: 'Initial state does not exist' });
    const policies = new Set((def.approvalPolicies ?? []).map((p) => p.id));
    const tkeys = new Set<string>();
    wf.transitions.forEach((t, i) => {
      const p = `workflow.transitions[${i}] ${t.key}`;
      if (tkeys.has(t.key)) issues.push({ level: 'error', path: p, message: 'Duplicate transition key' });
      tkeys.add(t.key);
      if (!states.has(t.to)) issues.push({ level: 'error', path: p, message: `Target state "${t.to}" missing` });
      t.from.forEach((f) => f !== '*' && !states.has(f) && issues.push({ level: 'error', path: p, message: `Source state "${f}" missing` }));
      if (t.approvalPolicy && !policies.has(t.approvalPolicy)) issues.push({ level: 'error', path: p, message: `Approval policy "${t.approvalPolicy}" missing` });
      t.requiredFields?.forEach((k) => !keys.has(k) && issues.push({ level: 'error', path: p, message: `Required field "${k}" missing` }));
      checkExpr(issues, p, t.guard);
      checkActions(issues, p, t.actions, all);
    });
    const reachable = new Set([wf.initial]);
    for (let n = 0; n < wf.states.length; n++)
      wf.transitions.forEach((t) => {
        if (t.from.includes('*') || t.from.some((f) => reachable.has(f))) reachable.add(t.to);
      });
    wf.states.forEach((s) => !reachable.has(s.key) && issues.push({ level: 'warning', path: `workflow.states.${s.key}`, message: `State "${s.label}" is unreachable` }));
  }
  def.approvalPolicies?.forEach((pol, i) => {
    if (!pol.steps.length) issues.push({ level: 'error', path: `approvalPolicies[${i}]`, message: 'Policy has no steps' });
    pol.steps.forEach((s, j) => {
      checkExpr(issues, `approvalPolicies[${i}].steps[${j}]`, s.when);
      if (!s.approvers.length) issues.push({ level: 'error', path: `approvalPolicies[${i}].steps[${j}]`, message: 'Step has no approvers' });
    });
  });
  def.rules?.forEach((r, i) => {
    const p = `rules[${i}] ${r.name}`;
    checkExpr(issues, p, r.condition);
    if (r.kind === 'validation' && !r.message) issues.push({ level: 'warning', path: p, message: 'Validation rule without message' });
    checkActions(issues, p, r.actions, all);
  });
  checkExpr(issues, 'recordName', def.recordName);
  def.metrics?.forEach((m, i) => checkExpr(issues, `metrics[${i}]`, m.expr));
  return issues;
}

export interface Reference {
  object: string;
  kind: 'layout' | 'formula' | 'rule' | 'workflow' | 'approval' | 'condition' | 'lookup' | 'rollup' | 'metric' | 'list';
  where: string;
}

const uses = (src: string | undefined, key: string) => {
  if (!src) return false;
  try {
    return identifiers(src).includes(key);
  } catch {
    return src.includes(key);
  }
};

/** Impact graph: every place that references `object.field` (or the object itself when field omitted). */
export function findReferences(all: ObjectDef[], object: string, field?: string): Reference[] {
  const refs: Reference[] = [];
  for (const d of all) {
    if (!field) {
      d.fields.forEach((f) => {
        if (f.type === 'lookup' && f.lookupObject === object && d.apiName !== object) refs.push({ object: d.apiName, kind: 'lookup', where: `Field ${f.label}` });
        if (f.type === 'rollup' && f.rollup?.object === object) refs.push({ object: d.apiName, kind: 'rollup', where: `Field ${f.label}` });
      });
      [...(d.rules ?? []).flatMap((r) => r.actions ?? []), ...(d.workflow?.transitions ?? []).flatMap((t) => t.actions ?? [])].forEach((a) => {
        if (a.type === 'create_record' && a.object === object && d.apiName !== object) refs.push({ object: d.apiName, kind: 'rule', where: `Creates ${object}` });
      });
      continue;
    }
    if (d.apiName === object) {
      d.layout.sections.forEach((s) => s.fields.includes(field) && refs.push({ object: d.apiName, kind: 'layout', where: `Section "${s.title}"` }));
      d.fields.forEach((f) => {
        if (f.key === field) return;
        if (uses(f.formula, field)) refs.push({ object: d.apiName, kind: 'formula', where: `Formula ${f.label}` });
        if ([f.visibleWhen, f.requiredWhen, f.readOnlyWhen, f.defaultValue].some((e) => uses(e, field)))
          refs.push({ object: d.apiName, kind: 'condition', where: `Conditions on ${f.label}` });
      });
      d.rules?.forEach((r) => {
        if (uses(r.condition, field) || r.field === field || r.actions?.some((a) => a.type === 'set_field' && (a.field === field || uses(a.value, field))))
          refs.push({ object: d.apiName, kind: 'rule', where: `Rule "${r.name}"` });
      });
      d.workflow?.transitions.forEach((t) => {
        if (uses(t.guard, field) || t.requiredFields?.includes(field) || t.actions?.some((a) => a.type === 'set_field' && (a.field === field || uses(a.value, field))))
          refs.push({ object: d.apiName, kind: 'workflow', where: `Transition "${t.label}"` });
      });
      d.approvalPolicies?.forEach((p) => {
        if (p.voidOnChangeOf?.includes(field) || p.steps.some((s) => uses(s.when, field) || s.approvers.some((a) => a.kind === 'field' && a.value === field)))
          refs.push({ object: d.apiName, kind: 'approval', where: `Policy "${p.name}"` });
      });
      d.metrics?.forEach((m) => uses(m.expr, field) && refs.push({ object: d.apiName, kind: 'metric', where: `Header metric ${m.label}` }));
      if (d.listColumns?.includes(field)) refs.push({ object: d.apiName, kind: 'list', where: 'List view columns' });
      if (d.nameField === field || uses(d.recordName, field)) refs.push({ object: d.apiName, kind: 'condition', where: 'Record name' });
    } else {
      d.fields.forEach((f) => {
        if (f.type === 'rollup' && f.rollup?.object === object && (f.rollup.field === field || f.rollup.via === field || uses(f.rollup.where, field)))
          refs.push({ object: d.apiName, kind: 'rollup', where: `Roll-up ${f.label}` });
      });
      [...(d.rules ?? []).flatMap((r) => (r.actions ?? []).map((a) => [r.name, a] as const)), ...(d.workflow?.transitions ?? []).flatMap((t) => (t.actions ?? []).map((a) => [t.label, a] as const))].forEach(([n, a]) => {
        if (a.type === 'create_record' && a.object === object && field in a.values) refs.push({ object: d.apiName, kind: 'rule', where: `"${n}" sets ${field}` });
      });
    }
  }
  return refs;
}

/** Shallow structural diff between two definitions for the publish/diff view (KRN-CFG-03). */
export function diffDefs(a: ObjectDef | null, b: ObjectDef): { path: string; change: 'added' | 'removed' | 'changed'; from?: unknown; to?: unknown }[] {
  const out: { path: string; change: 'added' | 'removed' | 'changed'; from?: unknown; to?: unknown }[] = [];
  if (!a) return [{ path: b.apiName, change: 'added' }];
  const byKey = <T extends { key?: string; id?: string }>(xs: T[] | undefined) => new Map((xs ?? []).map((x) => [x.key ?? x.id ?? '', x]));
  const cmp = (label: string, xa: Map<string, unknown>, xb: Map<string, unknown>) => {
    for (const [k, v] of xb) {
      if (!xa.has(k)) out.push({ path: `${label}.${k}`, change: 'added', to: v });
      else if (JSON.stringify(xa.get(k)) !== JSON.stringify(v)) out.push({ path: `${label}.${k}`, change: 'changed', from: xa.get(k), to: v });
    }
    for (const [k, v] of xa) if (!xb.has(k)) out.push({ path: `${label}.${k}`, change: 'removed', from: v });
  };
  cmp('fields', byKey(a.fields), byKey(b.fields));
  cmp('states', byKey(a.workflow?.states), byKey(b.workflow?.states));
  cmp('transitions', byKey(a.workflow?.transitions), byKey(b.workflow?.transitions));
  cmp('approvalPolicies', byKey(a.approvalPolicies), byKey(b.approvalPolicies));
  cmp('rules', byKey(a.rules), byKey(b.rules));
  if (JSON.stringify(a.layout) !== JSON.stringify(b.layout)) out.push({ path: 'layout', change: 'changed' });
  for (const k of ['label', 'pluralLabel', 'icon', 'color', 'area', 'nameField', 'recordName', 'numberPattern', 'description'] as const)
    if (a[k] !== b[k]) out.push({ path: k, change: 'changed', from: a[k], to: b[k] });
  return out;
}
