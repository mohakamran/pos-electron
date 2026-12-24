import { formatMoney } from '../shared/money.mjs';
import { receiptNo } from '../shared/pricing.mjs';

const METHOD = { cash: 'Cash', card: 'Card', qr: 'QR / IC' };
const TITLE = { sale: 'Receipt', refund: 'Refund', void: 'Void' };

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const row = (label, value, className = '') =>
  `<div class="row ${className}"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`;

/** Self-contained 80 mm receipt. Loaded in a window with JavaScript disabled. */
export function receiptHtml(sale) {
  const lines = sale.lines
    .map((line) => {
      const discount = line.discountMinor === 0 ? '' : row('  Discount', formatMoney(-line.discountMinor), 'sub');
      return (
        row(line.name, formatMoney(line.qty * line.unitPriceMinor)) +
        `<div class="sub">${line.qty} × ${escapeHtml(formatMoney(line.unitPriceMinor))}${line.taxRateBps === 800 ? ' *' : ''}</div>` +
        discount
      );
    })
    .join('');
  const taxes = sale.taxes
    .map((t) => row(`Tax ${t.taxRateBps / 100}% on ${formatMoney(t.taxableMinor)}`, formatMoney(t.taxMinor)))
    .join('');
  const payments = sale.payments
    .map((p) =>
      row(METHOD[p.method], formatMoney(p.tenderedMinor)) +
      (p.changeMinor > 0 ? row('Change', formatMoney(p.changeMinor)) : ''))
    .join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${receiptNo(sale.id)}</title><style>
  @page { margin: 0 }
  body { margin: 0; padding: 5mm; width: 70mm; font: 11px/1.45 "SF Mono", Menlo, monospace; color: #000 }
  h1 { font: 600 15px -apple-system, sans-serif; text-align: center; margin: 0 }
  .center { text-align: center } .sub { font-size: 10px; color: #444 }
  .row { display: flex; justify-content: space-between; gap: 8px }
  .row span:last-child { white-space: nowrap }
  .total { font-size: 15px; font-weight: 700 }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0 }
</style></head><body>
<h1>Konbini POS</h1>
<div class="center">${TITLE[sale.kind]} ${receiptNo(sale.id)}</div>
<div class="center sub">${escapeHtml(new Date(sale.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))} · ${escapeHtml(sale.cashierName)}</div>
${sale.originalSaleId ? `<div class="center sub">Reverses ${receiptNo(sale.originalSaleId)}: ${escapeHtml(sale.reason)}</div>` : ''}
<hr>${lines}<hr>
${row('Subtotal', formatMoney(sale.subtotalMinor))}${taxes}
${row('Total', formatMoney(sale.totalMinor), 'total')}<hr>
${payments}<hr>
<div class="center sub">* reduced tax rate</div>
</body></html>`;
}
