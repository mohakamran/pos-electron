import { describe, expect, it } from 'vitest';
import { mulDiv, parseMoney } from '../src/shared/money.mjs';
import { priceCart, settleTenders } from '../src/shared/pricing.mjs';

const item = (unitPriceMinor, qty, taxRateBps, discount = null) => ({ unitPriceMinor, qty, taxRateBps, discount });

describe('mulDiv', () => {
  it('rounds exact halves up', () => {
    expect(mulDiv(5, 1000, 10_000)).toBe(1); // 0.5
    expect(mulDiv(4, 1000, 10_000)).toBe(0); // 0.4
    expect(mulDiv(15, 1000, 10_000)).toBe(2); // 1.5
  });
  it('is exact where float multiplication is not', () => {
    // 1.005 * 100 is 100.49999999999999 in floating point.
    expect(Math.round(1.005 * 100)).toBe(100);
    expect(mulDiv(1005, 100, 1000)).toBe(101);
    expect(mulDiv(9_007_199_254_740_991, 10_000, 10_000)).toBe(9_007_199_254_740_991);
  });
  it('rejects floats and negatives', () => {
    expect(() => mulDiv(1.5, 1, 1)).toThrow(RangeError);
    expect(() => mulDiv(-1, 1, 1)).toThrow(RangeError);
  });
});

describe('priceCart', () => {
  it('rounds tax once per bucket, not per line', () => {
    // Per line: 3 x round(5 * 10%) = 3. Per bucket: round(15 * 10%) = 2.
    const cart = priceCart([item(5, 1, 1000), item(5, 1, 1000), item(5, 1, 1000)]);
    expect(cart.taxMinor).toBe(2);
  });
  it('keeps 8% and 10% in separate buckets', () => {
    const cart = priceCart([item(150, 2, 800), item(218, 1, 1000), item(130, 1, 800)]);
    expect(cart.taxes).toEqual([
      { taxRateBps: 800, taxableMinor: 430, taxMinor: 34 }, // 34.4
      { taxRateBps: 1000, taxableMinor: 218, taxMinor: 22 }, // 21.8
    ]);
    expect(cart).toMatchObject({ subtotalMinor: 648, taxMinor: 56, totalMinor: 704 });
  });
  it('taxes the discounted amount and never goes below zero', () => {
    const cart = priceCart([
      item(333, 1, 800, { type: 'percent', bps: 1500 }), // 49.95 -> 50 off
      item(100, 1, 1000, { type: 'amount', minor: 999 }),
    ]);
    expect(cart.lines.map((l) => l.netMinor)).toEqual([283, 0]);
    expect(cart.discountMinor).toBe(150);
    expect(cart.taxMinor).toBe(23); // 22.64
  });
});

describe('settleTenders', () => {
  it('gives change only from cash, after the other tenders', () => {
    const result = settleTenders(1000, [
      { method: 'card', amountMinor: 400 },
      { method: 'cash', amountMinor: 1000 },
    ]);
    expect(result).toEqual({
      status: 'settled',
      remainingMinor: 0,
      changeMinor: 400,
      payments: [
        { method: 'card', amountMinor: 400, tenderedMinor: 400, changeMinor: 0 },
        { method: 'cash', amountMinor: 600, tenderedMinor: 1000, changeMinor: 400 },
      ],
    });
  });
  it('reports what is still due', () => {
    expect(settleTenders(1000, [{ method: 'qr', amountMinor: 300 }])).toMatchObject({ status: 'short', remainingMinor: 700 });
  });
  it('refuses to overcharge a card or take pointless cash', () => {
    expect(settleTenders(1000, [{ method: 'card', amountMinor: 1001 }]).status).toBe('overpaid');
    expect(settleTenders(1000, [{ method: 'card', amountMinor: 1000 }, { method: 'cash', amountMinor: 1 }]).status).toBe('overpaid');
  });
  it('settles a fully discounted sale with no tender', () => {
    expect(settleTenders(0, [])).toMatchObject({ status: 'settled', payments: [] });
  });
});

describe('parseMoney', () => {
  it('accepts whole yen only', () => {
    expect(parseMoney('1,280')).toBe(1280);
    for (const bad of ['', '-5', '1.5', 'abc', '1e3', '9999999999']) expect(parseMoney(bad)).toBeNull();
  });
});
