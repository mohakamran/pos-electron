// Money is always an integer count of minor units. JPY has no minor unit, so
// 1 = one yen; changing CURRENCY is the only edit needed for a 2-decimal currency.
export const CURRENCY = { code: 'JPY', locale: 'en-JP', decimals: 0 };

const formatter = new Intl.NumberFormat(CURRENCY.locale, {
  style: 'currency',
  currency: CURRENCY.code,
  currencyDisplay: 'narrowSymbol',
  minimumFractionDigits: CURRENCY.decimals,
  maximumFractionDigits: CURRENCY.decimals,
});

/** Display only: this is the one place an amount is divided. */
export function formatMoney(minor) {
  return formatter.format(minor / 10 ** CURRENCY.decimals);
}

/** Parses operator input ("1,280") to minor units without float arithmetic. Null if invalid. */
export function parseMoney(text) {
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(String(text).replace(/[,\s]/g, ''));
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > CURRENCY.decimals) return null;
  return Number(match[1] + fraction.padEnd(CURRENCY.decimals, '0'));
}

/** round-half-up(a * b / divisor) for non-negative integers, exact at any size. */
export function mulDiv(a, b, divisor) {
  for (const n of [a, b, divisor]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`Expected a non-negative integer, got ${n}`);
  }
  if (divisor === 0) throw new RangeError('Division by zero');
  const d = BigInt(divisor);
  return Number((2n * BigInt(a) * BigInt(b) + d) / (2n * d));
}
