import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db/driver.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { createStore } from '../src/db/repositories/index.mjs';
import { seed } from '../src/db/seed.mjs';
import { createServices } from '../src/main/services/index.mjs';
import { priceCart } from '../src/shared/pricing.mjs';

export function createRegister({ filename = ':memory:', openShift = true, startingFloatMinor = 10_000 } = {}) {
  const db = openDatabase(filename);
  migrate(db);
  seed(db);
  const clock = { ms: Date.parse('2026-01-15T03:00:00Z') };
  const store = createStore(db);
  const services = createServices({ store, now: () => clock.ms });
  const users = services.auth.users();
  const manager = users.find((u) => u.role === 'manager');
  const cashier = users.find((u) => u.role === 'cashier');
  if (openShift) services.shifts.open(cashier, { startingFloatMinor });

  const product = (sku) => services.catalog.lookup({ code: sku });

  /** Builds a valid checkout request from [sku, qty, discount?] rows. */
  function request(rows, tenders) {
    const items = rows.map(([sku, qty, discount = null]) => ({ product: product(sku), qty, discount }));
    const { totalMinor } = priceCart(
      items.map((i) => ({
        unitPriceMinor: i.product.priceMinor, taxRateBps: i.product.taxRateBps, qty: i.qty, discount: i.discount,
      })),
    );
    return {
      clientTxnUuid: randomUUID(),
      expectedTotalMinor: totalMinor,
      lines: items.map((i) => ({ productId: i.product.id, qty: i.qty, discount: i.discount })),
      tenders: tenders ?? [{ method: 'cash', amountMinor: totalMinor }],
    };
  }

  /** Row counts and stock of everything a checkout could touch. */
  const snapshot = () => ({
    sales: db.prepare('SELECT COUNT(*) FROM sales').pluck().get(),
    lines: db.prepare('SELECT COUNT(*) FROM sale_lines').pluck().get(),
    taxes: db.prepare('SELECT COUNT(*) FROM sale_taxes').pluck().get(),
    payments: db.prepare('SELECT COUNT(*) FROM payments').pluck().get(),
    movements: db.prepare('SELECT COUNT(*) FROM stock_movements').pluck().get(),
    audit: db.prepare('SELECT COUNT(*) FROM audit_log').pluck().get(),
    stock: db.prepare('SELECT SUM(stock_qty) FROM products').pluck().get(),
  });

  return { db, store, services, clock, manager, cashier, product, request, snapshot };
}

export function errorOf(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected a throw');
}
