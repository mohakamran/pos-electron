import { useEffect, useState } from 'react';
import { formatMoney } from '../../../shared/money.mjs';
import { receiptNo } from '../../../shared/pricing.mjs';
import { api } from '../lib/api.js';
import { METHOD_LABEL } from '../lib/format.js';
import { Dialog, ErrorText, Field, Row } from './ui.jsx';

/** Refund (chosen quantities) or void (whole sale). Amounts always come from main. */
export function ReversalDialog({ sale, kind, onDone, onClose }) {
  const [txnUuid] = useState(() => crypto.randomUUID());
  const [quantities, setQuantities] = useState(() =>
    Object.fromEntries(sale.lines.map((l) => [l.id, kind === 'void' ? l.qty : 0])));
  const [restock, setRestock] = useState(true);
  const [reason, setReason] = useState('');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    const lines = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ saleLineId: Number(id), qty }));
    const request = lines.length ? api('sales.quoteRefund', { saleId: sale.id, lines }) : Promise.resolve(null);
    request.then(
      (result) => current && setQuote(result && { ...result, request: lines }),
      (e) => current && setError(e.message),
    );
    return () => { current = false; };
  }, [quantities, sale.id]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const common = { clientTxnUuid: txnUuid, saleId: sale.id, reason: reason.trim() };
    try {
      const result = kind === 'void'
        ? await api('sales.void', common)
        : await api('sales.refund', { ...common, lines: quote.request, restock });
      onDone(result.sale);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const verb = kind === 'void' ? 'Void' : 'Refund';
  return (
    <Dialog title={`${verb} ${receiptNo(sale.id)}`} onClose={() => !busy && onClose()}>
      <form className="stack" onSubmit={submit}>
        {kind === 'void' ? (
          <p>This reverses the whole sale and puts every item back in stock. The original receipt stays on record.</p>
        ) : (
          <ul className="refund-lines">
            {sale.lines.map((line) => {
              const max = line.qty - line.refundedQty;
              return (
                <li key={line.id}>
                  <span>{line.name}<small>{max} of {line.qty} can be refunded</small></span>
                  <input
                    type="number"
                    className="num"
                    min={0}
                    max={max}
                    step={1}
                    disabled={max === 0}
                    aria-label={`Quantity of ${line.name} to refund`}
                    value={quantities[line.id]}
                    onChange={(event) => {
                      const qty = Math.min(Math.max(Math.trunc(Number(event.target.value)) || 0, 0), max);
                      setQuantities({ ...quantities, [line.id]: qty });
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <Field label="Reason">
          <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} data-autofocus={kind === 'void' || undefined} />
        </Field>
        {kind === 'refund' && (
          <label className="check">
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
            Put items back in stock
          </label>
        )}
        {quote && (
          <div className="quote">
            {quote.payments.map((p) => (
              <Row key={p.method} label={`Back to ${METHOD_LABEL[p.method]}`} value={formatMoney(p.amountMinor)} />
            ))}
            <Row strong label="Refund, tax included" value={formatMoney(quote.totalMinor)} />
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="danger large" disabled={busy || !quote || !reason.trim()}>
          {quote ? `${verb} ${formatMoney(quote.totalMinor)}` : 'Choose items to refund'}
        </button>
      </form>
    </Dialog>
  );
}
