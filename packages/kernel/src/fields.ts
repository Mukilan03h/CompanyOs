/**
 * Field type registry, value coercion and record validation (KRN-META-02/03/05).
 * Shared by the API (authoritative) and the web form renderer (instant feedback).
 */
import { evaluate, test, type Ctx } from './expr.ts';
import { isMoney, toMinor } from './money.ts';
import type { FieldDef, FieldType, ObjectDef } from './types.ts';

export const FIELD_TYPES: { type: FieldType; label: string; icon: string; group: string; description: string }[] = [
  { type: 'text', label: 'Text', icon: 'Type', group: 'Basic', description: 'Single line of text' },
  { type: 'long_text', label: 'Long text', icon: 'AlignLeft', group: 'Basic', description: 'Multi-line notes' },
  { type: 'rich_text', label: 'Rich text', icon: 'FileText', group: 'Basic', description: 'Formatted content' },
  { type: 'integer', label: 'Integer', icon: 'Hash', group: 'Number', description: 'Whole number' },
  { type: 'decimal', label: 'Decimal', icon: 'Sigma', group: 'Number', description: 'Number with decimals' },
  { type: 'money', label: 'Money', icon: 'IndianRupee', group: 'Number', description: 'Amount + currency, stored in minor units' },
  { type: 'percent', label: 'Percent', icon: 'Percent', group: 'Number', description: 'Percentage value' },
  { type: 'rating', label: 'Rating', icon: 'Star', group: 'Number', description: '1–5 stars' },
  { type: 'duration', label: 'Duration', icon: 'Timer', group: 'Number', description: 'Hours' },
  { type: 'boolean', label: 'Checkbox', icon: 'ToggleRight', group: 'Basic', description: 'Yes / no' },
  { type: 'date', label: 'Date', icon: 'Calendar', group: 'Date', description: 'Calendar date' },
  { type: 'datetime', label: 'Date & time', icon: 'CalendarClock', group: 'Date', description: 'Timestamp' },
  { type: 'email', label: 'Email', icon: 'Mail', group: 'Contact', description: 'Validated email address' },
  { type: 'phone', label: 'Phone', icon: 'Phone', group: 'Contact', description: 'Phone number' },
  { type: 'url', label: 'URL', icon: 'Link', group: 'Contact', description: 'Web link' },
  { type: 'address', label: 'Address', icon: 'MapPin', group: 'Contact', description: 'Postal address' },
  { type: 'select', label: 'Picklist', icon: 'ListChecks', group: 'Choice', description: 'One of a list of values' },
  { type: 'multiselect', label: 'Multi-select', icon: 'ListTodo', group: 'Choice', description: 'Several values' },
  { type: 'tags', label: 'Tags', icon: 'Tags', group: 'Choice', description: 'Free-form tags' },
  { type: 'color', label: 'Color', icon: 'Palette', group: 'Choice', description: 'Colour swatch' },
  { type: 'user', label: 'User', icon: 'UserRound', group: 'Relation', description: 'Reference to a person' },
  { type: 'lookup', label: 'Lookup', icon: 'Link2', group: 'Relation', description: 'Reference to another record' },
  { type: 'formula', label: 'Formula', icon: 'FunctionSquare', group: 'Computed', description: 'Computed from an expression' },
  { type: 'rollup', label: 'Roll-up', icon: 'Layers', group: 'Computed', description: 'Count/sum over related records' },
  { type: 'autonumber', label: 'Auto number', icon: 'ListOrdered', group: 'Computed', description: 'Sequence number' },
  { type: 'json', label: 'JSON', icon: 'Braces', group: 'Advanced', description: 'Structured data (admin only)' },
];

export const COMPUTED_TYPES: FieldType[] = ['formula', 'rollup', 'autonumber'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;
const PHONE = /^[+()\-.\s0-9]{6,20}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class FieldError extends Error {
  constructor(
    public field: string,
    message: string,
  ) {
    super(message);
  }
}

export function isEmpty(v: unknown) {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Coerce an incoming raw value to the stored representation; throws FieldError on bad input. */
export function coerce(f: FieldDef, raw: unknown, defaultCurrency = 'INR'): unknown {
  if (isEmpty(raw)) return null;
  const bad = (m: string) => new FieldError(f.key, m);
  switch (f.type) {
    case 'text':
    case 'long_text':
    case 'rich_text':
    case 'phone':
    case 'email':
    case 'url':
    case 'color': {
      const s = String(raw).trim();
      if (f.type === 'email' && !EMAIL.test(s)) throw bad('Enter a valid email address');
      if (f.type === 'url' && !URL_RE.test(s)) throw bad('Enter a valid URL starting with http(s)://');
      if (f.type === 'phone' && !PHONE.test(s)) throw bad('Enter a valid phone number');
      if (f.maxLength && s.length > f.maxLength) throw bad(`Maximum ${f.maxLength} characters`);
      return s;
    }
    case 'integer':
    case 'rating': {
      const n = Number(raw);
      if (!Number.isInteger(n)) throw bad('Enter a whole number');
      return n;
    }
    case 'decimal':
    case 'percent':
    case 'duration': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, ''));
      if (!Number.isFinite(n)) throw bad('Enter a number');
      return Math.round(n * 10000) / 10000;
    }
    case 'money': {
      if (isMoney(raw)) return { amount_minor: raw.amount_minor, currency: (raw.currency || f.currency || defaultCurrency).toUpperCase() };
      if (typeof raw === 'object' && raw && 'amount' in raw) {
        const r = raw as { amount: number | string; currency?: string };
        if (isEmpty(r.amount)) return null;
        const cur = (r.currency || f.currency || defaultCurrency).toUpperCase();
        return { amount_minor: toMinor(r.amount, cur), currency: cur };
      }
      const cur = f.currency || defaultCurrency;
      try {
        return { amount_minor: toMinor(raw as number, cur), currency: cur };
      } catch {
        throw bad('Enter an amount');
      }
    }
    case 'boolean':
      return raw === true || raw === 'true' || raw === 1 || raw === '1' || raw === 'yes';
    case 'date': {
      const s = String(raw).slice(0, 10);
      if (!DATE.test(s) || Number.isNaN(new Date(s).getTime())) throw bad('Enter a valid date');
      return s;
    }
    case 'datetime': {
      const d = new Date(String(raw));
      if (Number.isNaN(d.getTime())) throw bad('Enter a valid date and time');
      return d.toISOString();
    }
    case 'select': {
      const s = String(raw);
      const opt = f.options?.find((o) => o.value === s);
      if (!opt) throw bad(`"${s}" is not a valid option`);
      return s;
    }
    case 'multiselect':
    case 'tags': {
      const arr = Array.isArray(raw) ? raw.map(String) : String(raw).split(',').map((s) => s.trim()).filter(Boolean);
      if (f.type === 'multiselect') for (const s of arr) if (!f.options?.some((o) => o.value === s)) throw bad(`"${s}" is not a valid option`);
      return [...new Set(arr)];
    }
    case 'user':
    case 'lookup': {
      const s = typeof raw === 'object' && raw && 'id' in raw ? String((raw as { id: unknown }).id) : String(raw);
      if (!/^[0-9a-f-]{36}$/i.test(s)) throw bad('Select a valid record');
      return s;
    }
    case 'address':
      if (typeof raw === 'string') return { line1: raw };
      if (typeof raw !== 'object') throw bad('Invalid address');
      return raw;
    case 'json':
      if (typeof raw === 'string') {
        try {
          return JSON.parse(raw);
        } catch {
          throw bad('Invalid JSON');
        }
      }
      return raw;
    default:
      return raw;
  }
}

/** Build the expression context for a record: its data, status and helpers. */
export function recordContext(
  data: Record<string, unknown>,
  extra: { status?: string | null; id?: string; number?: string | null; owner_id?: string | null; $user?: unknown; $old?: unknown; [k: string]: unknown } = {},
): Ctx {
  return { ...data, ...extra };
}

/**
 * Merge fresh record data over an expression context without clobbering expanded lookups
 * (ctx.account = {id, name, …} must survive data.account = "<id>").
 */
export function mergeCtx(ctx: Ctx, data: Record<string, unknown>): Ctx {
  const out: Ctx = { ...ctx };
  for (const [k, v] of Object.entries(data)) {
    const c = ctx[k];
    if (typeof v === 'string' && c && typeof c === 'object' && !Array.isArray(c) && (c as { id?: unknown }).id === v) continue;
    out[k] = v;
  }
  return out;
}

/** Recompute formula fields in dependency-safe order (iterates to fix-point, max 5 passes). */
export function applyFormulas(def: ObjectDef, data: Record<string, unknown>, ctx: Ctx): Record<string, unknown> {
  const formulas = def.fields.filter((f) => f.type === 'formula' && f.formula);
  if (!formulas.length) return data;
  const out = { ...data };
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const f of formulas) {
      let v: unknown;
      try {
        v = evaluate(f.formula!, mergeCtx(ctx, out));
      } catch {
        v = null;
      }
      if (typeof v === 'number') v = Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null;
      if (f.formulaType === 'money' && typeof v === 'number') v = { amount_minor: Math.round(v * 100), currency: f.currency || (typeof out.currency === 'string' && /^[A-Z]{3}$/.test(out.currency) ? out.currency : 'INR') };
      if (JSON.stringify(out[f.key]) !== JSON.stringify(v)) {
        out[f.key] = v;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

export interface ValidationIssue {
  field?: string;
  message: string;
  rule?: string;
}

/** Field-level validation: required, requiredWhen, min/max, pattern. Rules are evaluated separately. */
export function validateFields(def: ObjectDef, data: Record<string, unknown>, ctx: Ctx): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const full = mergeCtx(ctx, data);
  for (const f of def.fields) {
    if (COMPUTED_TYPES.includes(f.type)) continue;
    const visible = test(f.visibleWhen, full, true, true);
    const v = data[f.key];
    const req = f.required || (f.requiredWhen ? test(f.requiredWhen, full, false, false) : false);
    if (req && visible && isEmpty(v) && !(f.type === 'money' && isMoney(v))) {
      issues.push({ field: f.key, message: `${f.label} is required` });
      continue;
    }
    if (isEmpty(v)) continue;
    const n = f.type === 'money' && isMoney(v) ? v.amount_minor / 100 : typeof v === 'number' ? v : null;
    if (n != null && f.min != null && n < f.min) issues.push({ field: f.key, message: `${f.label} must be at least ${f.min}` });
    if (n != null && f.max != null && n > f.max) issues.push({ field: f.key, message: `${f.label} must be at most ${f.max}` });
    if (f.type === 'rating' && typeof v === 'number' && (v < 1 || v > 5)) issues.push({ field: f.key, message: `${f.label} must be 1–5` });
    if (f.pattern && typeof v === 'string') {
      try {
        if (!new RegExp(f.pattern).test(v)) issues.push({ field: f.key, message: f.patternMessage || `${f.label} has an invalid format` });
      } catch {
        /* bad admin pattern is caught at config validation */
      }
    }
  }
  return issues;
}

export function recordName(def: ObjectDef, data: Record<string, unknown>, ctx: Ctx = {}): string {
  if (def.recordName) {
    try {
      const v = evaluate(def.recordName, mergeCtx(ctx, data));
      if (v != null && String(v).trim()) return String(v).trim();
    } catch {
      /* fall through */
    }
  }
  const key = def.nameField || def.fields.find((f) => f.type === 'text')?.key;
  const v = key ? data[key] : null;
  return v == null || v === '' ? 'Untitled' : String(v);
}

export function fieldByKey(def: ObjectDef, key: string) {
  return def.fields.find((f) => f.key === key);
}

export function slugify(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'field';
}

/** Format "PRJ-{YYYY}-{SEQ:4}" / "INV/{FY}/{SEQ:5}" patterns. FY is Indian Apr–Mar by default. */
export function formatNumberPattern(pattern: string, seq: number, date = new Date(), fyStartMonth = 4): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const fyStart = m >= fyStartMonth ? y : y - 1;
  const fy = fyStartMonth === 1 ? String(y) : `${String(fyStart).slice(2)}-${String(fyStart + 1).slice(2)}`;
  return pattern
    .replace('{YYYY}', String(y))
    .replace('{YY}', String(y).slice(2))
    .replace('{MM}', String(m).padStart(2, '0'))
    .replace('{FY}', fy)
    .replace(/\{SEQ(?::(\d+))?\}/, (_, w) => String(seq).padStart(Number(w || 1), '0'));
}

export function fyKey(date = new Date(), fyStartMonth = 4): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  return String(m >= fyStartMonth ? y : y - 1);
}
