import { useEffect, useState } from 'react';
import { formatMoney } from '../../../shared/money.mjs';
import { receiptNo } from '../../../shared/pricing.mjs';
import { Header } from '../components/Header.jsx';
import { Thumb } from '../components/Thumb.jsx';
import { Icon } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { formatTime, KIND_LABEL, METHOD_LABEL } from '../lib/format.js';

const CARDS = [
  { key: 'netMinor', label: 'Net sales', icon: 'cash', format: formatMoney },
  { key: 'orders', label: 'Orders', icon: 'sales', format: String },
  { key: 'items', label: 'Items sold', icon: 'inventory', format: String },
  { key: 'averageMinor', label: 'Average order', icon: 'checkout', format: formatMoney },
];

function Change({ now, before }) {
  if (before <= 0) return <small>Nothing by this time yesterday</small>;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return <small>Same as this time yesterday</small>;
  return (
    <small>
      <b className={percent > 0 ? 'up' : 'down'}>{percent > 0 ? '↑' : '↓'} {Math.abs(percent)}%</b> on this time yesterday
    </small>
  );
}

export function Dashboard({ user, onSell, onOpenSales, onOpenInventory, notify }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    Promise.all([
      api('reports.dashboard'),
      api('sales.list', { limit: 6, beforeId: null }),
      api('catalog.list'),
    ]).then(
      ([report, recent, products]) => {
        if (!current) return;
        const low = products
          .filter((p) => p.isActive && p.stockQty <= p.lowStockThreshold)
          .sort((a, b) => a.stockQty - b.stockQty)
          .slice(0, 6);
        setData({ ...report, recent, low });
      },
      (e) => current && notify(e.message),
    );
    return () => { current = false; };
  }, [notify]);

  return (
    <div className="page">
      <Header title={`Welcome back, ${user.displayName.split(' ')[0]}`} subtitle="How the store is doing today">
        <button type="button" className="primary" onClick={onSell}><Icon name="plus" />New sale</button>
      </Header>
      {data && (
        <div className="dashboard">
          <div className="stats">
            {CARDS.map((card) => (
              <article key={card.key} className="card stat">
                <span className="stat-icon"><Icon name={card.icon} /></span>
                <div>
                  <h2>{card.label}</h2>
                  <strong>{card.format(data.today[card.key])}</strong>
                  <Change now={data.today[card.key]} before={data.yesterday[card.key]} />
                </div>
              </article>
            ))}
          </div>
          <section className="card">
            <header><h2>Top sellers today</h2></header>
            <ul className="mini-list">
              {data.topProducts.map((p) => (
                <li key={p.id}>
                  <Thumb product={p} />
                  <span>{p.name}<small>{p.qty} sold</small></span>
                  <b>{formatMoney(p.netMinor)}</b>
                </li>
              ))}
            </ul>
            {data.topProducts.length === 0 && <p className="empty">No sales yet today.</p>}
          </section>
          <section className="card">
            <header><h2>Latest receipts</h2><button type="button" className="link" onClick={onOpenSales}>All sales</button></header>
            <ul className="mini-list">
              {data.recent.map((s) => (
                <li key={s.id}>
                  <span>
                    {KIND_LABEL[s.kind]} {receiptNo(s.id)}
                    <small>{formatTime(s.createdAt)} · {s.methods.map((m) => METHOD_LABEL[m]).join(', ') || 'No payment'}</small>
                  </span>
                  <b>{formatMoney(s.totalMinor)}</b>
                </li>
              ))}
            </ul>
            {data.recent.length === 0 && <p className="empty">Completed sales show up here.</p>}
          </section>
          <section className="card">
            <header><h2>Running low</h2><button type="button" className="link" onClick={onOpenInventory}>Inventory</button></header>
            <ul className="mini-list">
              {data.low.map((p) => (
                <li key={p.id}>
                  <Thumb product={p} />
                  <span>{p.name}<small>Warns at {p.lowStockThreshold}</small></span>
                  <span className="low">{p.stockQty === 0 ? 'Sold out' : `${p.stockQty} left`}</span>
                </li>
              ))}
            </ul>
            {data.low.length === 0 && <p className="empty">Everything is well stocked.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
