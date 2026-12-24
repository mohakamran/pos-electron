import { useCallback, useEffect, useState } from 'react';
import { formatMoney, parseMoney } from '../../../shared/money.mjs';
import { Header } from '../components/Header.jsx';
import { Thumb } from '../components/Thumb.jsx';
import { Dialog, ErrorText, Field, Icon, MoneyInput } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';

const REASONS = { delivery: 'Delivery', waste: 'Waste', theft: 'Theft', count: 'Stock count' };
const MOVEMENT = { ...REASONS, opening: 'Opening stock', sale: 'Sale', refund: 'Refund', void: 'Void' };
const FILTERS = [['all', 'All'], ['low', 'Low stock'], ['inactive', 'Not for sale']];

const isLow = (p) => p.isActive && p.stockQty <= p.lowStockThreshold;

export function Inventory({ user, meta, onStockChange, notify }) {
  const [products, setProducts] = useState([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [adjusting, setAdjusting] = useState(null);
  const isManager = user.role === 'manager';

  const load = useCallback(
    () => api('catalog.list').then(setProducts, (e) => notify(e.message)),
    [notify],
  );
  useEffect(() => { load(); }, [load]);

  const needle = query.trim().toLowerCase();
  const visible = products.filter((p) =>
    (filter === 'all' || (filter === 'low' ? isLow(p) : !p.isActive)) &&
    (!needle || `${p.name} ${p.sku} ${p.barcodes.join(' ')}`.toLowerCase().includes(needle)));

  const saved = () => {
    setEditing(null);
    setAdjusting(null);
    onStockChange();
    load();
  };

  return (
    <div className="page">
      <Header title="Inventory" subtitle={`${products.length} products`}>
        <div className="segmented compact" role="radiogroup" aria-label="Filter">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={filter === key} onClick={() => setFilter(key)}>
              {label}{key === 'low' && ` (${products.filter(isLow).length})`}
            </button>
          ))}
        </div>
        <input type="search" placeholder="Filter by name, SKU or barcode" aria-label="Filter products" value={query} onChange={(e) => setQuery(e.target.value)} />
        {isManager && <button type="button" className="primary" onClick={() => setEditing({})}><Icon name="plus" />Add product</button>}
      </Header>
      <div className="card table-card"><div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>SKU</th><th>Product</th><th>Category</th><th>Barcode</th>
              <th className="right">Tax</th><th className="right">Price</th><th className="right">In stock</th><th />
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id}>
                <td className="num">{p.sku}</td>
                <td><span className="product-cell"><Thumb product={p} />{p.name}</span>{!p.isActive && <small> (not for sale)</small>}</td>
                <td>{p.categoryName}</td>
                <td className="num">{p.barcodes.join(', ')}</td>
                <td className="right num">{p.taxRateBps / 100}%</td>
                <td className="right num">{formatMoney(p.priceMinor)}</td>
                <td className="right num">{isLow(p) ? <span className="low">{p.stockQty}</span> : p.stockQty}</td>
                <td className="right row-actions">
                  <button type="button" className="link" onClick={() => setAdjusting(p)}>{isManager ? 'Stock' : 'History'}</button>
                  {isManager && <button type="button" className="link" onClick={() => setEditing(p)}>Edit</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p className="empty">No products match.</p>}
      </div></div>
      {editing && <ProductDialog product={editing} meta={meta} onSaved={saved} onClose={() => setEditing(null)} />}
      {adjusting && <StockDialog product={adjusting} canAdjust={isManager} onSaved={saved} onClose={() => setAdjusting(null)} />}
    </div>
  );
}

function ProductDialog({ product, meta, onSaved, onClose }) {
  const [form, setForm] = useState(() => ({
    sku: product.sku ?? '',
    name: product.name ?? '',
    categoryId: product.categoryId ?? meta.categories[0].id,
    taxRateId: product.taxRateId ?? meta.taxRates[0].id,
    price: String(product.priceMinor ?? ''),
    threshold: String(product.lowStockThreshold ?? 5),
    barcodes: (product.barcodes ?? []).join(' '),
    icon: product.icon ?? '🛒',
    isActive: product.isActive ?? true,
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const priceMinor = parseMoney(form.price);
  const lowStockThreshold = /^\d+$/.test(form.threshold) ? Number(form.threshold) : null;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('catalog.save', {
        id: product.id ?? null,
        sku: form.sku,
        name: form.name,
        categoryId: Number(form.categoryId),
        taxRateId: Number(form.taxRateId),
        priceMinor,
        lowStockThreshold,
        icon: form.icon,
        isActive: form.isActive,
        barcodes: form.barcodes.split(/[\s,]+/).filter(Boolean),
      });
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function changePhoto(channel) {
    setError(null);
    try {
      const result = await api(channel, { productId: product.id });
      if (result?.saved !== false) onSaved();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Dialog title={product.id ? `Edit ${product.name}` : 'Add product'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {product.id && (
          <div className="photo-row">
            <Thumb product={{ ...product, icon: form.icon }} className="photo-preview" />
            <button type="button" onClick={() => changePhoto('catalog.choosePhoto')}>
              <Icon name="image" />{product.photoVersion ? 'Replace photo…' : 'Add photo…'}
            </button>
            {product.photoVersion && (
              <button type="button" onClick={() => changePhoto('catalog.removePhoto')}>Remove photo</button>
            )}
          </div>
        )}
        <Field label="Name"><input value={form.name} onChange={set('name')} maxLength={80} required data-autofocus /></Field>
        <div className="field-pair">
          <Field label="SKU"><input className="num" value={form.sku} onChange={set('sku')} maxLength={24} required /></Field>
          <Field label="Price before tax"><MoneyInput value={form.price} onChange={(price) => setForm({ ...form, price })} /></Field>
        </div>
        <div className="field-pair">
          <Field label="Category">
            <select value={form.categoryId} onChange={set('categoryId')}>
              {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Tax rate">
            <select value={form.taxRateId} onChange={set('taxRateId')}>
              {meta.taxRates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="field-pair">
          <Field label="Barcodes, separated by spaces"><input className="num" value={form.barcodes} onChange={set('barcodes')} /></Field>
          <Field label="Warn at or below"><input className="num" inputMode="numeric" value={form.threshold} onChange={set('threshold')} /></Field>
        </div>
        <Field label="Icon, shown when there is no photo">
          <input value={form.icon} onChange={set('icon')} maxLength={16} required />
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          For sale
        </label>
        {!product.id && <p className="hint">New products start with no stock. After saving, use Stock to add a delivery and Edit to add a photo.</p>}
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="primary large" disabled={busy || priceMinor === null || lowStockThreshold === null}>
          Save product
        </button>
      </form>
    </Dialog>
  );
}

function StockDialog({ product, canAdjust, onSaved, onClose }) {
  const [movements, setMovements] = useState([]);
  const [direction, setDirection] = useState('in');
  const [text, setText] = useState('');
  const [reason, setReason] = useState('delivery');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('catalog.movements', { productId: product.id }).then(setMovements, (e) => setError(e.message));
  }, [product.id]);

  const qty = /^\d{1,5}$/.test(text) ? Number(text) : 0;
  const delta = direction === 'in' ? qty : -qty;
  const after = product.stockQty + delta;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('catalog.adjustStock', { productId: product.id, delta, reason, note: note.trim() || null });
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`${product.name}: ${product.stockQty} in stock`} onClose={onClose}>
      {canAdjust && (
        <form className="stack" onSubmit={submit}>
          <div className="segmented" role="radiogroup" aria-label="Direction">
            {[['in', 'Add'], ['out', 'Remove']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={direction === key}
                onClick={() => {
                  setDirection(key);
                  setReason(key === 'in' ? 'delivery' : 'waste');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="field-pair">
            <Field label="Quantity" hint={qty ? `Leaves ${after}` : undefined}>
              <input className="num" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} data-autofocus />
            </Field>
            <Field label="Reason">
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {Object.entries(REASONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Note (optional)"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
          <ErrorText>{after < 0 ? 'Stock cannot go below zero.' : error}</ErrorText>
          <button type="submit" className="primary large" disabled={busy || !qty || after < 0}>Save stock change</button>
        </form>
      )}
      <h3>History</h3>
      <ul className="movements">
        {movements.map((m) => (
          <li key={m.id}>
            <span>{MOVEMENT[m.reason]}<small>{formatDateTime(m.createdAt)}{m.userName && ` · ${m.userName}`}{m.note && ` · ${m.note}`}</small></span>
            <span className="num">{m.delta > 0 ? `+${m.delta}` : m.delta}</span>
            <span className="num">{m.qtyAfter}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
