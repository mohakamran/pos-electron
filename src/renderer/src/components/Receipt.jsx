import { useState } from 'react';
import { formatMoney } from '../../../shared/money.mjs';
import { receiptNo } from '../../../shared/pricing.mjs';
import { api } from '../lib/api.js';
import { formatDateTime, KIND_LABEL, METHOD_LABEL } from '../lib/format.js';
import { ErrorText, Icon, Row } from './ui.jsx';

export function Receipt({ sale }) {
  return (
    <article className="receipt" aria-label={`Receipt ${receiptNo(sale.id)}`}>
      <header>
        <strong>Konbini POS</strong>
        <span>{KIND_LABEL[sale.kind]} {receiptNo(sale.id)}</span>
        <span>{formatDateTime(sale.createdAt)} · {sale.cashierName}</span>
        {sale.originalSaleId && <span>Reverses {receiptNo(sale.originalSaleId)}: {sale.reason}</span>}
      </header>
      <ul>
        {sale.lines.map((line) => (
          <li key={line.id}>
            <Row label={line.name} value={formatMoney(line.qty * line.unitPriceMinor)} />
            <small>
              {line.qty} × {formatMoney(line.unitPriceMinor)} · {line.taxRateBps / 100}%
              {line.refundedQty > 0 && ` · ${line.refundedQty} refunded`}
            </small>
            {line.discountMinor !== 0 && <Row label="Discount" value={formatMoney(-line.discountMinor)} />}
          </li>
        ))}
      </ul>
      <section>
        <Row label="Subtotal" value={formatMoney(sale.subtotalMinor)} />
        {sale.taxes.map((t) => (
          <Row
            key={t.taxRateBps}
            label={`Tax ${t.taxRateBps / 100}% on ${formatMoney(t.taxableMinor)}`}
            value={formatMoney(t.taxMinor)}
          />
        ))}
        <Row strong label="Total" value={formatMoney(sale.totalMinor)} />
      </section>
      <section>
        {sale.payments.map((p) => (
          <div key={p.method}>
            <Row label={METHOD_LABEL[p.method]} value={formatMoney(p.tenderedMinor)} />
            {p.changeMinor > 0 && <Row label="Change" value={formatMoney(p.changeMinor)} />}
          </div>
        ))}
      </section>
    </article>
  );
}

export function ReceiptActions({ sale }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function run(channel) {
    setBusy(true);
    setError(null);
    try {
      await api(channel, { saleId: sale.id });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  return (
    <>
      <div className="button-pair">
        <button type="button" disabled={busy} onClick={() => run('receipts.print')}><Icon name="print" />Print…</button>
        <button type="button" disabled={busy} onClick={() => run('receipts.exportPdf')}><Icon name="save" />Save PDF…</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
