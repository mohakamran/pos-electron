import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../../../shared/money.mjs';
import { DiscountDialog } from '../components/DiscountDialog.jsx';
import { Header } from '../components/Header.jsx';
import { Thumb } from '../components/Thumb.jsx';
import { Icon, Row } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { cartReducer, priceOf, quantityOf } from '../lib/cart.js';
import { hasMod, shortcut } from '../lib/keys.js';

const MAX_QTY = 999;

/** "3*DR-001" means three of DR-001. */
function parseScan(text) {
  const match = /^(\d{1,3})\s*[*x]\s*(.+)$/i.exec(text.trim());
  return match && Number(match[1]) > 0 ? { qty: Number(match[1]), code: match[2] } : { qty: 1, code: text.trim() };
}

export function Checkout({ user, cart, dispatch, shift, categories, stockVersion, searchRef, onPay, onOpenShift, notify }) {
  const [text, setText] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [products, setProducts] = useState([]);
  const [highlight, setHighlight] = useState(0);
  const [discounting, setDiscounting] = useState(null);
  const scanning = useRef(Promise.resolve());

  const query = parseScan(text).code;
  const priced = priceOf(cart);

  useEffect(() => {
    let current = true;
    api('catalog.search', { query: query.slice(0, 64), categoryId, limit: 60 }).then(
      (list) => current && setProducts(list),
      (e) => current && notify(e.message),
    );
    return () => { current = false; };
  }, [query, categoryId, stockVersion, notify]);

  // A scanner is a keyboard: send stray digits and letters to the scan field.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1 || event.key === ' ') return;
      if (document.querySelector('dialog[open]') || event.target.matches('input, textarea, select')) return;
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [searchRef]);

  // Scans resolve asynchronously. Everything typed after one waits its turn and
  // then acts on this ref, which is current even before React re-renders.
  const cartRef = useRef(cart);
  useEffect(() => { cartRef.current = cart; }, [cart]);

  // The line just scanned or chosen must be visible, however long the order.
  const selectedRef = useRef(null);
  useEffect(() => { selectedRef.current?.scrollIntoView({ block: 'nearest' }); }, [cart.selected, cart.lines]);

  function apply(action) {
    cartRef.current = cartReducer(cartRef.current, action);
    dispatch(action);
  }

  function enqueue(task) {
    scanning.current = scanning.current.then(task);
  }

  const withSelected = (task) => enqueue(() => {
    const line = cartRef.current.lines.find((l) => l.key === cartRef.current.selected);
    if (line) task(line);
  });

  function add(product, qty = 1) {
    const total = quantityOf(cartRef.current, product.id) + qty;
    if (total > product.stockQty) {
      notify(product.stockQty === 0 ? `${product.name} is sold out.` : `Only ${product.stockQty} of ${product.name} in stock.`);
      return;
    }
    if (total > MAX_QTY) return;
    apply({ type: 'add', key: crypto.randomUUID(), product, qty });
  }

  function changeQty(line, qty) {
    if (qty < 1) return;
    const others = quantityOf(cartRef.current, line.product.id) - line.qty;
    if (others + qty > line.product.stockQty || qty > MAX_QTY) {
      notify(`Only ${line.product.stockQty} of ${line.product.name} in stock.`);
      return;
    }
    apply({ type: 'setQty', key: line.key, qty });
  }

  async function resolveScan(raw, position) {
    const { qty, code } = parseScan(raw);
    try {
      const exact = await api('catalog.lookup', { code: code.slice(0, 32) });
      if (exact) return add(exact, qty);
      // An unknown barcode must never fall through to a fuzzy match.
      if (/^\d{8,}$/.test(code)) return notify(`No product has barcode ${code}.`);
      const matches = await api('catalog.search', { query: code.slice(0, 64), categoryId, limit: 60 });
      const match = matches[position] ?? matches[0];
      if (match) return add(match, qty);
      notify(`Nothing matches “${code}”.`);
    } catch (e) {
      notify(e.message);
    }
  }

  function onScanKeyDown(event) {
    const empty = text === '';
    if (event.key === 'Enter' && !hasMod(event)) {
      event.preventDefault();
      if (query) {
        // Chained so rapid scans land in the order they were read.
        const position = highlight;
        enqueue(() => resolveScan(text, position));
        setText('');
        setHighlight(0);
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      if (empty) enqueue(() => apply({ type: 'moveSelection', by }));
      else setHighlight(Math.min(Math.max(highlight + by, 0), Math.max(products.length - 1, 0)));
    } else if (event.key === 'Escape') {
      setText('');
      setHighlight(0);
    } else if (empty && (event.key === '+' || event.key === '-')) {
      event.preventDefault();
      const by = event.key === '+' ? 1 : -1;
      withSelected((line) => changeQty(line, line.qty + by));
    } else if (empty && event.key === 'Backspace' && hasMod(event) && !event.shiftKey) {
      event.preventDefault();
      withSelected((line) => apply({ type: 'remove', key: line.key }));
    } else if (event.key === 'd' && hasMod(event)) {
      event.preventDefault();
      withSelected((line) => setDiscounting(line.key));
    }
  }

  const discountLine = cart.lines.find((l) => l.key === discounting);

  const selectedLine = cart.lines.find((l) => l.key === cart.selected);
  const refocus = () => searchRef.current?.focus();

  return (
    <div className="page">
      <Header title={`Welcome, ${user.displayName.split(' ')[0]}`} subtitle="Scan an item or pick one below">
        <div className="scan">
          <Icon name="search" />
          <input
            ref={searchRef}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setHighlight(0);
            }}
            onKeyDown={onScanKeyDown}
            placeholder="Barcode, SKU or name"
            aria-label="Scan or search"
            spellCheck={false}
            autoFocus
          />
          <kbd>{shortcut('K')}</kbd>
        </div>
      </Header>

      <div className="checkout">
        <section className="catalog" aria-label="Products">
          <div className="pills" role="tablist" aria-label="Categories">
            {[{ id: null, name: 'All', icon: 'all' }, ...categories].map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
                <Icon name={c.icon} />{c.name}
              </button>
            ))}
          </div>
          <div className="tiles">
            {products.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className={query && i === highlight ? 'tile highlight' : 'tile'}
                disabled={p.stockQty === 0}
                onClick={() => {
                  enqueue(() => add(p));
                  refocus();
                }}
              >
                <Thumb product={p} className="tile-photo" />
                {p.stockQty <= p.lowStockThreshold && (
                  <span className="low">{p.stockQty === 0 ? 'Sold out' : `${p.stockQty} left`}</span>
                )}
                <span className="tile-name">{p.name}</span>
                <span className="tile-foot">
                  <b>{formatMoney(p.priceMinor)}</b>
                  <span className="tile-add"><Icon name="plus" /></span>
                </span>
              </button>
            ))}
            {products.length === 0 && query && <p className="empty">Nothing matches “{query}”.</p>}
          </div>
        </section>

        <section className="cart card" aria-label="Current order">
          <header>
            <h2>Current order</h2>
            {cart.lines.length > 0 && <span className="count">{cart.lines.reduce((sum, l) => sum + l.qty, 0)} items</span>}
          </header>
          <ul className="cart-lines">
            {cart.lines.map((line, i) => {
              const { grossMinor, netMinor } = priced.lines[i];
              const { name } = line.product;
              return (
                <li
                  key={line.key}
                  ref={line.key === cart.selected ? selectedRef : undefined}
                  className={line.key === cart.selected ? 'selected' : ''}
                  onClick={() => apply({ type: 'select', key: line.key })}
                >
                  <Thumb product={line.product} />
                  <div className="line-main">
                    <div className="row"><span>{name}</span><b>{formatMoney(netMinor)}</b></div>
                    <div className="line-foot">
                      <small>
                        {formatMoney(line.product.priceMinor)} · {line.product.taxRateBps / 100}%
                        {line.discount && <em>{formatMoney(grossMinor - netMinor)} off</em>}
                      </small>
                      <span className="stepper">
                        <button type="button" aria-label={`One fewer ${name}`} disabled={line.qty === 1} onClick={() => changeQty(line, line.qty - 1)}><Icon name="minus" /></button>
                        <output aria-label={`Quantity of ${name}`}>{line.qty}</output>
                        <button type="button" aria-label={`One more ${name}`} onClick={() => changeQty(line, line.qty + 1)}><Icon name="plus" /></button>
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove ${name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          apply({ type: 'remove', key: line.key });
                          refocus();
                        }}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {cart.lines.length === 0 && (
            <div className="cart-empty">
              <Icon name="checkout" />
              <p>No items yet</p>
              <dl>
                <div><dt><kbd>3*DR-001</kbd></dt><dd>add three at once</dd></div>
                <div><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>choose a line</dd></div>
                <div><dt><kbd>+</kbd> <kbd>−</kbd></dt><dd>change quantity</dd></div>
                <div><dt><kbd>{shortcut('D')}</kbd></dt><dd>discount the line</dd></div>
                <div><dt><kbd>{shortcut('Backspace')}</kbd></dt><dd>remove the line</dd></div>
              </dl>
            </div>
          )}
          <footer>
            <div className="quick-actions">
              <button type="button" disabled={!selectedLine} onClick={() => setDiscounting(selectedLine.key)}>
                <Icon name="tag" />Discount
              </button>
              <button type="button" disabled={cart.lines.length === 0} onClick={() => { apply({ type: 'reset' }); refocus(); }}>
                <Icon name="trash" />Clear
              </button>
              <button type="button" onClick={onOpenShift}><Icon name="shift" />Shift</button>
            </div>
            <div className="totals">
              <Row label="Subtotal" value={formatMoney(priced.subtotalMinor + priced.discountMinor)} />
              {priced.discountMinor > 0 && <Row label="Discounts" value={formatMoney(-priced.discountMinor)} />}
              {priced.taxes.map((t) => (
                <Row key={t.taxRateBps} label={`Tax ${t.taxRateBps / 100}%`} value={formatMoney(t.taxMinor)} />
              ))}
              <div className="total"><span>Total</span><output>{formatMoney(priced.totalMinor)}</output></div>
            </div>
            {shift ? (
              <button type="button" className="pay" disabled={cart.lines.length === 0} onClick={onPay}>
                <span>Pay</span><b>{formatMoney(priced.totalMinor)}</b><kbd>{shortcut('Enter')}</kbd>
              </button>
            ) : (
              <button type="button" className="pay" onClick={onOpenShift}>Open a shift to sell</button>
            )}
          </footer>
        </section>
      </div>

      {discountLine && (
        <DiscountDialog
          line={discountLine}
          onClose={() => setDiscounting(null)}
          onApply={(discount) => {
            dispatch({ type: 'setDiscount', key: discountLine.key, discount });
            setDiscounting(null);
          }}
        />
      )}
    </div>
  );
}
