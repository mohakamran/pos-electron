import { useState } from 'react';
import { formatMoney, parseMoney } from '../../../shared/money.mjs';
import { receiptNo, settleTenders } from '../../../shared/pricing.mjs';
import { api } from '../lib/api.js';
import { METHOD_LABEL } from '../lib/format.js';
import { Dialog, ErrorText, Icon, MoneyInput } from './ui.jsx';

const METHODS = ['cash', 'card', 'qr'];
const NOTES = [1000, 5000, 10_000];

const quickCash = (due) => [...new Set([due, ...NOTES.map((note) => Math.ceil(due / note) * note)])];

export function PaymentDialog({ cart, totalMinor, onPaid, onTotalChanged, onClose }) {
  const [tenders, setTenders] = useState([]);
  const [method, setMethod] = useState('cash');
  const [text, setText] = useState(String(totalMinor));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const due = settleTenders(totalMinor, tenders).remainingMinor;
  const amountMinor = parseMoney(text);
  const draft = amountMinor > 0 ? [{ method, amountMinor }] : [];
  const preview = settleTenders(totalMinor, [...tenders, ...draft]);

  function chooseMethod(next) {
    setMethod(next);
    if (next !== 'cash') setText(String(due));
  }

  function onKeyDown(event) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    chooseMethod(METHODS[(METHODS.indexOf(method) + step + METHODS.length) % METHODS.length]);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (preview.status === 'short') {
      setTenders([...tenders, ...draft]);
      setText(String(preview.remainingMinor));
      return;
    }
    setBusy(true);
    try {
      const { sale } = await api('sales.checkout', {
        clientTxnUuid: cart.txnUuid,
        expectedTotalMinor: totalMinor,
        lines: cart.lines.map((l) => ({ productId: l.product.id, qty: l.qty, discount: l.discount })),
        tenders: [...tenders, ...draft],
      });
      onPaid(sale);
    } catch (e) {
      if (e.code === 'TOTAL_CHANGED') onTotalChanged(e.message);
      else setError(e);
      setBusy(false);
    }
  }

  async function openExisting() {
    onPaid(await api('sales.get', { saleId: error.details.saleId }));
  }

  let label = 'Complete sale';
  if (preview.status === 'short') label = `Add ${METHOD_LABEL[method]}, ${formatMoney(preview.remainingMinor)} left`;
  if (preview.changeMinor > 0) label = `Complete sale, ${formatMoney(preview.changeMinor)} change`;
  const invalid = amountMinor === null || preview.status === 'overpaid' || (preview.status === 'short' && draft.length === 0);

  return (
    <Dialog title="Take payment" onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="stack">
        <div className="pay-total">
          <span>{tenders.length ? 'Left to pay' : 'Total'}</span>
          <output className="num">{formatMoney(due)}</output>
        </div>

        {tenders.length > 0 && (
          <ul className="tenders">
            {tenders.map((t, i) => (
              <li key={i}>
                <span>{METHOD_LABEL[t.method]}</span>
                <span className="num">{formatMoney(t.amountMinor)}</span>
                <button
                  type="button"
                  className="link"
                  disabled={busy}
                  onClick={() => {
                    const rest = tenders.filter((_, j) => j !== i);
                    setTenders(rest);
                    setText(String(settleTenders(totalMinor, rest).remainingMinor));
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="segmented" role="radiogroup" aria-label="Payment method">
          {METHODS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={m === method} onClick={() => chooseMethod(m)}>
              <Icon name={m} />{METHOD_LABEL[m]}
            </button>
          ))}
        </div>

        <MoneyInput
          value={text}
          onChange={setText}
          onKeyDown={onKeyDown}
          onFocus={(event) => event.target.select()}
          aria-label="Amount"
          data-autofocus
        />

        {method === 'cash' && due > 0 && (
          <div className="quick-cash">
            {quickCash(due).map((amount) => (
              <button key={amount} type="button" onClick={() => setText(String(amount))}>
                {amount === due ? 'Exact' : formatMoney(amount)}
              </button>
            ))}
          </div>
        )}

        {preview.status === 'overpaid' && (
          <ErrorText>That is more than the {formatMoney(due)} due. Only cash can go over.</ErrorText>
        )}
        <ErrorText>{error?.message}</ErrorText>
        {error?.code === 'IDEMPOTENCY_CONFLICT' && (
          <button type="button" onClick={openExisting}>Open {receiptNo(error.details.saleId)}</button>
        )}

        <button type="submit" className="pay" disabled={busy || invalid}>{label}</button>
        <p className="hint">
          <kbd>↑</kbd> <kbd>↓</kbd> change method · <kbd>↩</kbd> confirm. Card and QR are simulated in this demo.
        </p>
      </form>
    </Dialog>
  );
}
