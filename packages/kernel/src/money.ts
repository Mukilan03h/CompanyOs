/**
 * Money is integer minor units + ISO 4217 currency code. Never floats at rest (hard invariant #2).
 * Rounding uses banker's rounding (round half to even) only at defined points.
 */
import type { MoneyValue } from './types.ts';

const EXPONENT: Record<string, number> = { JPY: 0, KRW: 0, KWD: 3, BHD: 3, OMR: 3 };

export const exponent = (currency: string) => EXPONENT[currency?.toUpperCase()] ?? 2;

/** Round half to even. Works on scaled values with a small epsilon for float noise. */
export function bankersRound(x: number): number {
  const r = Math.round(x);
  const diff = Math.abs(x % 1);
  if (Math.abs(diff - 0.5) < 1e-9) {
    const f = Math.floor(x);
    return f % 2 === 0 ? f : f + 1;
  }
  return r;
}

export function toMinor(major: number | string, currency: string): number {
  const n = typeof major === 'string' ? Number(major.replace(/[, ]/g, '')) : major;
  if (!Number.isFinite(n)) throw new Error(`Invalid amount "${major}"`);
  // scale via string math to avoid 0.1*100 = 10.000000000000002 noise
  const scaled = Number((n * 10 ** exponent(currency)).toPrecision(15));
  return bankersRound(scaled);
}

export const toMajor = (minor: number, currency: string) => minor / 10 ** exponent(currency);

export function money(major: number | string, currency = 'INR'): MoneyValue {
  return { amount_minor: toMinor(major, currency), currency: currency.toUpperCase() };
}

export function isMoney(v: unknown): v is MoneyValue {
  return !!v && typeof v === 'object' && 'amount_minor' in v && Number.isInteger((v as MoneyValue).amount_minor);
}

export function addMoney(a: MoneyValue, b: MoneyValue): MoneyValue {
  if (a.currency !== b.currency) throw new Error(`Currency mismatch ${a.currency} vs ${b.currency}`);
  return { amount_minor: a.amount_minor + b.amount_minor, currency: a.currency };
}

/** Multiply by a rate (e.g. tax 18%) with banker's rounding to minor units. */
export function multiplyMoney(a: MoneyValue, factor: number): MoneyValue {
  return { amount_minor: bankersRound(a.amount_minor * factor), currency: a.currency };
}

/** Split an amount into n parts that always sum back to the original (allocation). */
export function allocate(a: MoneyValue, ratios: number[]): MoneyValue[] {
  const total = ratios.reduce((s, r) => s + r, 0);
  if (total <= 0) throw new Error('Ratios must sum to > 0');
  const parts = ratios.map((r) => Math.floor((a.amount_minor * r) / total));
  let rest = a.amount_minor - parts.reduce((s, p) => s + p, 0);
  for (let i = 0; rest > 0; i = (i + 1) % parts.length, rest--) parts[i]++;
  return parts.map((p) => ({ amount_minor: p, currency: a.currency }));
}

export function formatMoney(v: MoneyValue | null | undefined, opts: { compact?: boolean } = {}): string {
  if (!v) return '—';
  const cur = v.currency || 'INR';
  const locale = cur === 'INR' ? 'en-IN' : 'en-US';
  const major = toMajor(v.amount_minor, cur);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: cur,
      notation: opts.compact ? 'compact' : 'standard',
      maximumFractionDigits: opts.compact ? 1 : exponent(cur),
      minimumFractionDigits: opts.compact ? 0 : Math.min(exponent(cur), major % 1 === 0 ? 0 : exponent(cur)),
    }).format(major);
  } catch {
    return `${cur} ${major.toFixed(exponent(cur))}`;
  }
}

export function formatNumber(n: number | null | undefined, currency = 'INR', compact = false): string {
  if (n == null || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: 2,
  }).format(n);
}
