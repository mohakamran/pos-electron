import { useState } from 'react';
import { formatMoney, parseMoney } from '../../../shared/money.mjs';
import { api } from '../lib/api.js';
import { formatDateTime, METHOD_LABEL } from '../lib/format.js';
import { Dialog, ErrorText, Field, MoneyInput, Row } from './ui.jsx';

const varianceText = (minor) => {
  if (minor === 0) return 'Exact';
  return `${formatMoney(Math.abs(minor))} ${minor < 0 ? 'short' : 'over'}`;
};

export function ShiftDrawer({ shift, onChange, onClose }) {
  const [closed, setClosed] = useState(null);
  return (
    <Dialog title="Shift" variant="drawer" onClose={onClose}>
      {closed && <ClosedSummary shift={closed} onDone={onClose} />}
      {!closed && shift && (
        <CloseShift
          shift={shift}
          onClosed={(result) => {
            setClosed(result);
            onChange(null);
          }}
        />
      )}
      {!closed && !shift && <OpenShift onOpened={(result) => { onChange(result); onClose(); }} />}
    </Dialog>
  );
}

function useSubmit(action) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return { submit, error, busy };
}

function OpenShift({ onOpened }) {
  const [text, setText] = useState('');
  const amount = parseMoney(text);
  const { submit, error, busy } = useSubmit(async () =>
    onOpened(await api('shifts.open', { startingFloatMinor: amount })));
  return (
    <form className="stack" onSubmit={submit}>
      <p>Count the cash in the drawer before the first sale.</p>
      <Field label="Starting float">
        <MoneyInput value={text} onChange={setText} data-autofocus />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button type="submit" className="primary large" disabled={busy || amount === null}>Open shift</button>
    </form>
  );
}

function Figures({ shift }) {
  return (
    <>
      <section className="figures">
        <Row label={`Sales (${shift.saleCount})`} value={formatMoney(shift.salesMinor)} />
        <Row label={`Refunds and voids (${shift.reversalCount})`} value={formatMoney(shift.reversalsMinor)} />
        <Row strong label="Net takings" value={formatMoney(shift.netMinor)} />
        <Row label="Of which tax" value={formatMoney(shift.taxMinor)} />
      </section>
      <section className="figures">
        {Object.entries(shift.tenders).map(([method, amount]) => (
          <Row key={method} label={METHOD_LABEL[method]} value={formatMoney(amount)} />
        ))}
      </section>
      <section className="figures">
        <Row label="Starting float" value={formatMoney(shift.startingFloatMinor)} />
        <Row strong label="Expected in drawer" value={formatMoney(shift.expectedCashMinor)} />
      </section>
    </>
  );
}

function CloseShift({ shift, onClosed }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const counted = parseMoney(text);
  const { submit, error, busy } = useSubmit(async () =>
    onClosed(await api('shifts.close', { shiftId: shift.id, countedCashMinor: counted, note: note.trim() || null })));
  return (
    <form className="stack" onSubmit={submit}>
      <p>Opened by {shift.openedByName}, {formatDateTime(shift.openedAt)}</p>
      <Figures shift={shift} />
      <Field label="Counted cash" hint={counted === null ? undefined : varianceText(counted - shift.expectedCashMinor)}>
        <MoneyInput value={text} onChange={setText} data-autofocus />
      </Field>
      <Field label="Note (optional)">
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button type="submit" className="primary large" disabled={busy || counted === null}>Close shift</button>
    </form>
  );
}

function ClosedSummary({ shift, onDone }) {
  return (
    <div className="stack">
      <p>Shift closed {formatDateTime(shift.closedAt)}</p>
      <Figures shift={shift} />
      <section className="figures">
        <Row label="Counted" value={formatMoney(shift.countedCashMinor)} />
        <Row strong label="Variance" value={varianceText(shift.varianceMinor)} />
      </section>
      <button type="button" className="primary large" onClick={onDone} autoFocus>Done</button>
    </div>
  );
}
