// Pure pricing rules. Main uses them as the authority; the renderer uses the
// same code for its live preview, so the two cannot drift apart.
import { mulDiv } from './money.mjs';

export const BPS = 10_000;

export function priceLine({ unitPriceMinor, qty, discount }) {
  const gross = unitPriceMinor * qty;
  let discountMinor = 0;
  if (discount?.type === 'percent') discountMinor = mulDiv(gross, discount.bps, BPS);
  if (discount?.type === 'amount') discountMinor = Math.min(discount.minor, gross);
  return { grossMinor: gross, discountMinor, netMinor: gross - discountMinor };
}

/**
 * Prices are tax-exclusive. Tax is rounded once per rate on the bucket total,
 * not per line, so a receipt never accumulates per-line rounding error.
 */
export function priceCart(items) {
  const lines = items.map((item) => ({ ...item, ...priceLine(item) }));
  const buckets = new Map();
  for (const line of lines) {
    buckets.set(line.taxRateBps, (buckets.get(line.taxRateBps) ?? 0) + line.netMinor);
  }
  const taxes = [...buckets]
    .sort(([a], [b]) => a - b)
    .map(([taxRateBps, taxableMinor]) => ({
      taxRateBps,
      taxableMinor,
      taxMinor: mulDiv(taxableMinor, taxRateBps, BPS),
    }));
  const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
  const subtotalMinor = sum(lines, 'netMinor');
  const taxMinor = sum(taxes, 'taxMinor');
  return {
    lines,
    taxes,
    discountMinor: sum(lines, 'discountMinor'),
    subtotalMinor,
    taxMinor,
    totalMinor: subtotalMinor + taxMinor,
  };
}

/**
 * Applies tenders to a total. Card and QR are charged exactly; only cash can
 * exceed what is due, and only the excess cash comes back as change.
 */
export function settleTenders(totalMinor, tenders) {
  const given = { cash: 0, card: 0, qr: 0 };
  for (const t of tenders) given[t.method] += t.amountMinor;

  const cashDue = totalMinor - given.card - given.qr;
  if (cashDue < 0) return { status: 'overpaid', remainingMinor: 0, changeMinor: 0, payments: [] };
  if (given.cash < cashDue) {
    return { status: 'short', remainingMinor: cashDue - given.cash, changeMinor: 0, payments: [] };
  }
  if (given.cash > 0 && cashDue === 0) {
    return { status: 'overpaid', remainingMinor: 0, changeMinor: 0, payments: [] };
  }

  const changeMinor = given.cash - cashDue;
  const payments = [];
  for (const method of ['card', 'qr']) {
    if (given[method] > 0) {
      payments.push({ method, amountMinor: given[method], tenderedMinor: given[method], changeMinor: 0 });
    }
  }
  if (given.cash > 0) {
    payments.push({ method: 'cash', amountMinor: cashDue, tenderedMinor: given.cash, changeMinor });
  }
  return { status: 'settled', remainingMinor: 0, changeMinor, payments };
}

export const receiptNo = (saleId) => `R-${String(saleId).padStart(6, '0')}`;
