import { useState } from 'react';
import { formatMoney, parseMoney } from '../../../shared/money.mjs';
import { priceLine } from '../../../shared/pricing.mjs';
import { Dialog, Field } from './ui.jsx';

export function DiscountDialog({ line, onApply, onClose }) {
  const [type, setType] = useState(line.discount?.type ?? 'percent');
  const [text, setText] = useState(() => {
    if (!line.discount) return '';
    return String(line.discount.type === 'percent' ? line.discount.bps / 100 : line.discount.minor);
  });

  const value = parseMoney(text);
  const gross = line.product.priceMinor * line.qty;
  const valid = value > 0 && value <= (type === 'percent' ? 100 : gross);
  const discount = type === 'percent' ? { type, bps: value * 100 } : { type, minor: value };
  const preview = valid ? priceLine({ unitPriceMinor: line.product.priceMinor, qty: line.qty, discount }) : null;

  return (
    <Dialog title={`Discount ${line.product.name}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onApply(discount);
        }}
      >
        <div className="segmented" role="radiogroup" aria-label="Discount type">
          {[['percent', 'Percent'], ['amount', 'Amount']].map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={type === key} onClick={() => setType(key)}>
              {label}
            </button>
          ))}
        </div>
        <Field
          label={type === 'percent' ? 'Percent off, 1 to 100' : `Amount off the line, up to ${formatMoney(gross)}`}
          hint={preview ? `Line becomes ${formatMoney(preview.netMinor)}` : `Line is ${formatMoney(gross)}`}
        >
          <input className="num" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} data-autofocus />
        </Field>
        <div className="button-pair">
          <button type="button" disabled={!line.discount} onClick={() => onApply(null)}>Remove discount</button>
          <button type="submit" className="primary" disabled={!valid}>Apply discount</button>
        </div>
      </form>
    </Dialog>
  );
}
