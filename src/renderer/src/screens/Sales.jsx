import { useEffect, useState } from 'react';
import { formatMoney } from '../../../shared/money.mjs';
import { receiptNo } from '../../../shared/pricing.mjs';
import { Header } from '../components/Header.jsx';
import { Receipt, ReceiptActions } from '../components/Receipt.jsx';
import { ReversalDialog } from '../components/ReversalDialog.jsx';
import { Icon } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { formatDateTime, KIND_LABEL, METHOD_LABEL } from '../lib/format.js';

const PAGE = 50;

function status(sale) {
  if (sale.kind !== 'sale') return `${KIND_LABEL[sale.kind]} of ${receiptNo(sale.originalSaleId)}`;
  if (sale.refundedMinor === 0) return 'Paid';
  return sale.refundedMinor === sale.totalMinor ? 'Reversed' : 'Part refunded';
}

export function Sales({ user, shift, onLedgerChange, notify }) {
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [sale, setSale] = useState(null);
  const [reversing, setReversing] = useState(null);

  useEffect(() => {
    let current = true;
    (async () => {
      try {
        const list = await api('sales.list', { limit: PAGE, beforeId: null });
        const latest = list[0] ? await api('sales.get', { saleId: list[0].id }) : null;
        if (!current) return;
        setRows(list);
        setMore(list.length === PAGE);
        setSale(latest);
      } catch (e) {
        if (current) notify(e.message);
      }
    })();
    return () => { current = false; };
  }, [notify]);

  const attempt = async (action) => {
    try {
      await action();
    } catch (e) {
      notify(e.message);
    }
  };

  const open = (saleId) => attempt(async () => setSale(await api('sales.get', { saleId })));
  const loadMore = () => attempt(async () => {
    const list = await api('sales.list', { limit: PAGE, beforeId: rows.at(-1).id });
    setRows([...rows, ...list]);
    setMore(list.length === PAGE);
  });
  const onReversed = (reversal) => {
    setReversing(null);
    setSale(reversal);
    onLedgerChange();
    attempt(async () => setRows(await api('sales.list', { limit: PAGE, beforeId: null })));
  };

  const isManager = user.role === 'manager';
  const refundable = sale?.kind === 'sale' && sale.lines.some((l) => l.refundedQty < l.qty);
  const voidable = refundable && sale.reversals.length === 0 && sale.shiftId === shift?.id;

  return (
    <div className="page">
    <Header title="Sales" subtitle="Receipts, refunds and voids" />
    <div className="split">
      <section className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Receipt</th><th>Time</th><th>Cashier</th><th>Paid with</th><th>Status</th><th className="right">Total</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} aria-selected={row.id === sale?.id} onClick={() => open(row.id)}>
                  <td><button type="button" className="link num">{receiptNo(row.id)}</button></td>
                  <td>{formatDateTime(row.createdAt)}</td>
                  <td>{row.cashierName}</td>
                  <td>{row.methods.map((m) => METHOD_LABEL[m]).join(', ')}</td>
                  <td><span className={`badge ${row.kind === 'sale' && row.refundedMinor === 0 ? 'good' : ''}`}>{status(row)}</span></td>
                  <td className="right num">{formatMoney(row.totalMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="empty">No sales yet. Completed sales show up here.</p>}
          {more && <button type="button" className="load-more" onClick={loadMore}>Load older sales</button>}
        </div>
      </section>

      {sale && (
        <aside className="detail-pane">
          <Receipt sale={sale} />
          {sale.reversals.map((r) => (
            <button key={r.id} type="button" className="link" onClick={() => open(r.id)}>
              {KIND_LABEL[r.kind]} {receiptNo(r.id)}, {formatMoney(r.totalMinor)}
            </button>
          ))}
          <ReceiptActions sale={sale} />
          {refundable && (
            <>
              <div className="button-pair">
                <button type="button" disabled={!isManager || !shift} onClick={() => setReversing('refund')}><Icon name="refund" />Refund…</button>
                <button type="button" disabled={!isManager || !voidable} onClick={() => setReversing('void')}><Icon name="close" />Void…</button>
              </div>
              {!isManager && <p className="hint">Refunds and voids need a manager to sign in.</p>}
              {isManager && !shift && <p className="hint">Open a shift to refund this sale.</p>}
            </>
          )}
        </aside>
      )}
      {reversing && (
        <ReversalDialog sale={sale} kind={reversing} onDone={onReversed} onClose={() => setReversing(null)} />
      )}
    </div>
    </div>
  );
}
