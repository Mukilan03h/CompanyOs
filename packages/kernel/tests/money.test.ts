import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allocate, bankersRound, formatMoney, money, multiplyMoney, toMinor } from '../src/money.ts';

describe('money (invariant #2)', () => {
  it('stores integer minor units', () => {
    expect(money(1234.56).amount_minor).toBe(123456);
    expect(toMinor(0.1 + 0.2, 'INR')).toBe(30);
    expect(toMinor(100, 'JPY')).toBe(100);
    expect(toMinor(1.2345, 'KWD')).toBe(1234);
  });
  it('banker rounds half to even', () => {
    expect(bankersRound(2.5)).toBe(2);
    expect(bankersRound(3.5)).toBe(4);
    expect(bankersRound(-2.5)).toBe(-2);
    expect(bankersRound(2.6)).toBe(3);
  });
  it('computes GST at 18% with banker rounding', () => {
    expect(multiplyMoney({ amount_minor: 1250, currency: 'INR' }, 0.18).amount_minor).toBe(225);
  });
  it('allocations always sum to the original (10k cases)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 12 }), (amt, ratios) => {
        const parts = allocate({ amount_minor: amt, currency: 'INR' }, ratios);
        return parts.reduce((s, p) => s + p.amount_minor, 0) === amt && parts.every((p) => Number.isInteger(p.amount_minor));
      }),
      { numRuns: 10000 },
    );
  });
  it('formats INR with Indian grouping', () => {
    expect(formatMoney({ amount_minor: 10000000, currency: 'INR' })).toContain('1,00,000');
  });
});
