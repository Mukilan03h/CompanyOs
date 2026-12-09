import { describe, expect, it } from 'vitest';
import { evaluate, test as t, check, identifiers, renderTemplate, ExprError } from '../src/expr.ts';

describe('expression engine (KRN-META-05)', () => {
  const ctx = { amount: 5500000, stage: 'proposal', discount_pct: 22, tags: ['a', 'b'], account: { id: 'x', name: 'Globex', industry: 'Retail' }, empty: null };
  it('evaluates arithmetic and precedence', () => {
    expect(evaluate('1 + 2 * 3', {})).toBe(7);
    expect(evaluate('(1 + 2) * 3', {})).toBe(9);
    expect(evaluate('10 / 4', {})).toBe(2.5);
    expect(evaluate('10 / 0', {})).toBe(0);
  });
  it('compares and combines', () => {
    expect(t('amount > 5000000 && stage == "proposal"', ctx)).toBe(true);
    expect(t('discount_pct > 20 and stage == "proposal"', ctx)).toBe(true);
    expect(t('discount_pct <= 20 or stage != "proposal"', ctx)).toBe(false);
    expect(evaluate('discount_pct > 20 ? "CEO" : "SM"', ctx)).toBe('CEO');
  });
  it('supports member access, in, functions', () => {
    expect(evaluate('account.industry', ctx)).toBe('Retail');
    expect(t('account.industry in ["Retail", "Fintech"]', ctx)).toBe(true);
    expect(t('"c" not in tags', ctx)).toBe(true);
    expect(t('isBlank(empty)', ctx)).toBe(true);
    expect(evaluate('missing.deep.path', ctx)).toBe(null);
    expect(evaluate('round(10 / 3, 2)', {})).toBe(3.33);
    expect(evaluate('len(tags)', ctx)).toBe(2);
    expect(evaluate('daysBetween("2026-01-01", "2026-01-31")', {})).toBe(30);
    expect(evaluate('"Q-" + 5', {})).toBe('Q-5');
  });
  it('treats money as major units', () => {
    expect(t('price > 1000', { price: { amount_minor: 150000, currency: 'INR' } })).toBe(true);
  });
  it('is sandboxed', () => {
    expect(() => evaluate('constructor', {})).toThrow(ExprError);
    expect(() => evaluate('account.__proto__', ctx)).toThrow(ExprError);
    expect(() => evaluate('process.exit(1)', {})).toThrow(ExprError);
    expect(evaluate('toString', {})).toBe(null);
    expect(() => evaluate('eval("1")', {})).toThrow(/Unknown function/);
  });
  it('reports syntax errors and identifiers', () => {
    expect(check('a + ').ok).toBe(false);
    expect(check('"abc').ok).toBe(false);
    expect(identifiers('amount > 5 && changed("stage") && account.industry == x').sort()).toEqual(['account', 'amount', 'stage', 'x']);
  });
  it('changed() detects field changes against $old', () => {
    expect(t('changed("stage")', { stage: 'won', $old: { stage: 'lost' } })).toBe(true);
    expect(t('changed("stage")', { stage: 'won', $old: { stage: 'won' } })).toBe(false);
  });
  it('renders templates', () => {
    expect(renderTemplate('Hi {{account}} — {{round(discount_pct,0)}}%', ctx)).toBe('Hi Globex — 22%');
  });
});
