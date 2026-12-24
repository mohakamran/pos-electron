import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { formatMoney } from '../../shared/money.mjs';
import { PaymentDialog } from './components/PaymentDialog.jsx';
import { Receipt, ReceiptActions } from './components/Receipt.jsx';
import { ShiftDrawer } from './components/ShiftDrawer.jsx';
import { Dialog, Icon } from './components/ui.jsx';
import { api } from './lib/api.js';
import { cartReducer, newCart, priceOf } from './lib/cart.js';
import { formatTime } from './lib/format.js';
import { shortcut } from './lib/keys.js';
import { Checkout } from './screens/Checkout.jsx';
import { Dashboard } from './screens/Dashboard.jsx';
import { Inventory } from './screens/Inventory.jsx';
import { Login } from './screens/Login.jsx';
import { Sales } from './screens/Sales.jsx';

const SCREENS = [
  ['dashboard', 'Dashboard', '1'],
  ['checkout', 'Checkout', '2'],
  ['sales', 'Sales', '3'],
  ['inventory', 'Inventory', '4'],
];

export function App() {
  const [user, setUser] = useState(undefined);
  const [cart, dispatch] = useReducer(cartReducer, undefined, newCart);

  useEffect(() => {
    api('auth.current').then(setUser, () => setUser(null));
  }, []);

  if (user === undefined) return null;
  if (user === null) return <Login onLogin={setUser} />;
  return <Register user={user} cart={cart} dispatch={dispatch} onLock={() => setUser(null)} />;
}

function Register({ user, cart, dispatch, onLock }) {
  const [screen, setScreen] = useState('checkout');
  const [dialog, setDialog] = useState(null); // 'pay' | 'shift' | null
  const [paidSale, setPaidSale] = useState(null);
  const [shift, setShift] = useState(null);
  const [meta, setMeta] = useState(null);
  const [stockVersion, setStockVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);

  const notify = useCallback((message) => setToast({ message }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshShift = useCallback(
    () => api('shifts.current').then(setShift, (e) => notify(e.message)),
    [notify],
  );
  useEffect(() => {
    refreshShift();
    api('catalog.meta').then(setMeta, (e) => notify(e.message));
  }, [refreshShift, notify]);

  const ledgerChanged = () => {
    setStockVersion((v) => v + 1);
    refreshShift();
  };

  const lock = async () => {
    await window.pos.auth.logout();
    onLock();
  };

  function onMenu(command) {
    if (command === 'lock') return lock();
    if (document.querySelector('dialog[open]')) return undefined;
    switch (command) {
      case 'search':
        setScreen('checkout');
        // The field may only exist after the screen change has rendered.
        return requestAnimationFrame(() => searchRef.current?.select());
      case 'pay':
        if (screen !== 'checkout' || cart.lines.length === 0) return undefined;
        return setDialog(shift ? 'pay' : 'shift');
      case 'clear':
        return screen === 'checkout' ? dispatch({ type: 'reset' }) : undefined;
      case 'shift':
        return setDialog('shift');
      default:
        return setScreen(command);
    }
  }
  const menuHandler = useRef(onMenu);
  useEffect(() => { menuHandler.current = onMenu; });
  useEffect(() => window.pos.onMenuCommand((command) => menuHandler.current(command)), []);

  async function refreshCart(message) {
    setDialog(null);
    notify(message);
    try {
      const fresh = await Promise.all(cart.lines.map((l) => api('catalog.lookup', { code: l.product.sku })));
      dispatch({ type: 'refresh', products: new Map(fresh.filter(Boolean).map((p) => [p.id, p])) });
    } catch (e) {
      notify(e.message);
    }
  }

  const change = paidSale?.payments.find((p) => p.changeMinor > 0)?.changeMinor;

  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand drag"><Icon name="store" />Konbini POS</div>
        {SCREENS.map(([key, label, keys]) => (
          <button key={key} type="button" aria-current={screen === key ? 'page' : undefined} onClick={() => setScreen(key)}>
            <Icon name={key} />{label}<kbd>{shortcut(keys)}</kbd>
          </button>
        ))}
        <button type="button" onClick={() => setDialog('shift')}>
          <Icon name="shift" />Shift<kbd>{shortcut('5')}</kbd>
        </button>
        <div className="sidebar-foot">
          <p className={shift ? 'shift-state open' : 'shift-state'}>
            {shift ? `Shift open since ${formatTime(shift.openedAt)}` : 'No shift open'}
          </p>
          <div className="user-card">
            <span className="avatar" aria-hidden="true">{user.displayName.split(' ').map((part) => part[0]).join('')}</span>
            <span><strong>{user.displayName}</strong>{user.role === 'manager' ? 'Manager' : 'Cashier'}</span>
            <button type="button" className="icon-button" onClick={lock} aria-label="Lock register" title={`Lock (${shortcut('L')})`}>
              <Icon name="lock" />
            </button>
          </div>
        </div>
      </nav>

      <main className="content">
        {screen === 'checkout' && meta && (
          <Checkout
            user={user}
            cart={cart}
            dispatch={dispatch}
            shift={shift}
            categories={meta.categories}
            stockVersion={stockVersion}
            searchRef={searchRef}
            onPay={() => setDialog('pay')}
            onOpenShift={() => setDialog('shift')}
            notify={notify}
          />
        )}
        {screen === 'dashboard' && (
          <Dashboard
            user={user}
            onSell={() => setScreen('checkout')}
            onOpenSales={() => setScreen('sales')}
            onOpenInventory={() => setScreen('inventory')}
            notify={notify}
          />
        )}
        {screen === 'sales' && <Sales user={user} shift={shift} onLedgerChange={ledgerChanged} notify={notify} />}
        {screen === 'inventory' && meta && (
          <Inventory user={user} meta={meta} onStockChange={ledgerChanged} notify={notify} />
        )}
      </main>

      {dialog === 'pay' && (
        <PaymentDialog
          cart={cart}
          totalMinor={priceOf(cart).totalMinor}
          onClose={() => setDialog(null)}
          onTotalChanged={refreshCart}
          onPaid={(sale) => {
            setDialog(null);
            setPaidSale(sale);
            dispatch({ type: 'reset' });
            ledgerChanged();
          }}
        />
      )}
      {dialog === 'shift' && <ShiftDrawer shift={shift} onChange={setShift} onClose={() => setDialog(null)} />}
      {paidSale && (
        <Dialog title="Sale complete" onClose={() => setPaidSale(null)}>
          <div className="stack">
            <div className="pay-total">
              <span>Change due</span>
              <output className="num">{formatMoney(change ?? 0)}</output>
            </div>
            <button type="button" className="primary large" data-autofocus onClick={() => setPaidSale(null)}>
              Next customer <kbd>↩</kbd>
            </button>
            <ReceiptActions sale={paidSale} />
            <Receipt sale={paidSale} />
          </div>
        </Dialog>
      )}
      {toast && <div className="toast" role="status">{toast.message}</div>}
    </div>
  );
}
