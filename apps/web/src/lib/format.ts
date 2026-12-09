import { formatMoney, type FieldDef } from '@scos/kernel';

export const isMoneyVal = (v: unknown): v is { amount_minor: number; currency: string } => !!v && typeof v === 'object' && 'amount_minor' in (v as object);

export function fmtMoney(v: unknown, compact = false) {
  if (!isMoneyVal(v)) return '—';
  return formatMoney(v, { compact });
}
export function fmtCompactINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
export function fmtNum(n: unknown, digits = 2) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(Number(n));
}
export function fmtDate(v: unknown, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!v) return '—';
  const d = new Date(String(v).length === 10 ? `${v}T00:00:00` : String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', opts);
}
export function fmtRelative(v: unknown) {
  if (!v) return '';
  const d = new Date(String(v)).getTime();
  const s = Math.round((Date.now() - d) / 1000);
  const abs = Math.abs(s);
  const r = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60) return r.format(-s, 'second');
  if (abs < 3600) return r.format(-Math.round(s / 60), 'minute');
  if (abs < 86400) return r.format(-Math.round(s / 3600), 'hour');
  if (abs < 86400 * 30) return r.format(-Math.round(s / 86400), 'day');
  return fmtDate(v);
}
export function initials(name?: string) {
  return (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}
export function plainValue(f: FieldDef | undefined, v: unknown): string {
  if (v == null || v === '') return '—';
  if (isMoneyVal(v)) return fmtMoney(v);
  if (!f) return String(v);
  if (f.type === 'percent' || f.formulaType === 'percent') return `${fmtNum(v, 1)}%`;
  if (f.type === 'date' || f.formulaType === 'date') return fmtDate(v);
  if (f.type === 'boolean' || f.formulaType === 'boolean') return v ? 'Yes' : 'No';
  if (f.options) {
    if (Array.isArray(v)) return v.map((x) => f.options!.find((o) => o.value === x)?.label ?? x).join(', ');
    return f.options.find((o) => o.value === v)?.label ?? String(v);
  }
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'number') return fmtNum(v);
  return String(v);
}
export const cn = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
