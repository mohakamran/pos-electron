import { useLayoutEffect, useRef } from 'react';
import { CURRENCY } from '../../../shared/money.mjs';

const PATHS = {
  all: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z',
  bento: 'M4 6h16v12H4zM12 6v12M12 12h8',
  bakery: 'M6 11a3.5 3.5 0 0 1 1-7h10a3.5 3.5 0 0 1 1 7v9H6zM10 9v3M14 9v3',
  hot: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2.5-5 0 2 1 3 2 3 1.5-2 1.5-6 1.5-9z',
  drinks: 'M6 8h12l-1.5 13h-9zM5 8h14M12 8l1-5h3',
  snacks: 'M12 3a9 9 0 1 0 9 9 4 4 0 0 1-5-4 4 4 0 0 1-4-5zM9 10v.01M9 15v.01M14 15v.01',
  chilled: 'M12 3v18M4.2 7.500l15.6 9M19.8 7.500l-15.6 9',
  alcohol: 'M6 7h9v13H6zM15 10h3v6h-3M9 11v5M12 11v5',
  household: 'M4 10h16l-2 10H6zM8 10l3-6M16 10l-3-6',
  card: 'M3 6h18v12H3zM3 10h18M6 15h4',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6v-2',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  save: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  refund: 'M8 6l-4 4 4 4M4 10h11a5 5 0 0 1 0 10H9',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9v.01',
  dashboard: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  cash: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 9v.01M18 15v.01',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5v.01',
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M10 20v-5h4v5',
  checkout: 'M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01',
  sales: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  inventory: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  shift: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4',
  close: 'M6 6l12 12M18 6L6 18',
};

export function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.tag} />
    </svg>
  );
}

/**
 * Native modal <dialog>: focus trapping, Esc and inert background come free.
 * Mark the first control with data-autofocus; React's autoFocus runs before
 * the dialog is open. The layout effect closes it while it is still in the
 * document, so the browser hands focus back to where it was.
 */
export function Dialog({ title, onClose, variant = 'sheet', children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={variant}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function MoneyInput({ value, onChange, ...props }) {
  return (
    <span className="money-input">
      <span aria-hidden="true">{CURRENCY.code === 'JPY' ? '¥' : CURRENCY.code}</span>
      <input
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    </span>
  );
}

export const ErrorText = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Row({ label, value, strong }) {
  return (
    <div className={strong ? 'row strong' : 'row'}>
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
