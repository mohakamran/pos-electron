import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRegister, errorOf } from './helpers.mjs';

let pos;
beforeEach(() => { pos = createRegister(); });

describe('checkout', () => {
  it('records the sale, splits tenders, gives change and moves stock', () => {
    const before = pos.product('RB-001').stockQty;
    const { sale, replayed } = pos.services.sales.checkout(
      pos.cashier,
      pos.request([['RB-001', 2], ['AL-001', 1]], [
        { method: 'qr', amountMinor: 200 },
        { method: 'cash', amountMinor: 1000 },
      ]),
    );
    expect(replayed).toBe(false);
    expect(sale).toMatchObject({ kind: 'sale', subtotalMinor: 518, taxMinor: 46, totalMinor: 564 });
    expect(sale.payments).toEqual([
      { method: 'qr', amountMinor: 200, tenderedMinor: 200, changeMinor: 0 },
      { method: 'cash', amountMinor: 364, tenderedMinor: 1000, changeMinor: 636 },
    ]);
    expect(pos.product('RB-001').stockQty).toBe(before - 2);
  });

  it('rolls back everything when a later line is out of stock', () => {
    const request = pos.request([['RB-001', 1], ['HH-004', 3]]); // two masks in stock
    const before = pos.snapshot();
    const error = errorOf(() => pos.services.sales.checkout(pos.cashier, request));
    expect(error.code).toBe('INSUFFICIENT_STOCK');
    expect(error.details.items[0]).toMatchObject({ available: 2, requested: 3 });
    expect(pos.snapshot()).toEqual(before);
  });

  it('counts the same product across lines against one stock figure', () => {
    const before = pos.snapshot();
    const error = errorOf(() =>
      pos.services.sales.checkout(pos.cashier, pos.request([['HH-004', 1], ['HH-004', 2]])));
    expect(error.details.items[0]).toMatchObject({ available: 2, requested: 3 });
    expect(pos.snapshot()).toEqual(before);
  });

  it('rolls back when storage fails halfway through', () => {
    const request = pos.request([['RB-001', 1], ['RB-002', 1]]);
    const before = pos.snapshot();
    const real = pos.store.products.moveStock;
    let calls = 0;
    pos.store.products.moveStock = (args) => {
      if (++calls === 2) throw new Error('disk failure');
      return real(args);
    };
    expect(() => pos.services.sales.checkout(pos.cashier, request)).toThrow('disk failure');
    expect(pos.snapshot()).toEqual(before);

    pos.store.products.moveStock = real;
    expect(pos.services.sales.checkout(pos.cashier, request).replayed).toBe(false);
  });

  it('charges once when the same request is retried', () => {
    const request = pos.request([['DR-001', 3]]);
    const first = pos.services.sales.checkout(pos.cashier, request);
    const after = pos.snapshot();
    const second = pos.services.sales.checkout(pos.cashier, request);
    expect(second).toEqual({ replayed: true, sale: first.sale });
    expect(pos.snapshot()).toEqual(after);
  });

  it('refuses a reused key with a different cart', () => {
    const request = pos.request([['DR-001', 1]]);
    const { sale } = pos.services.sales.checkout(pos.cashier, request);
    const other = { ...pos.request([['DR-001', 2]]), clientTxnUuid: request.clientTxnUuid };
    const error = errorOf(() => pos.services.sales.checkout(pos.cashier, other));
    expect(error).toMatchObject({ code: 'IDEMPOTENCY_CONFLICT', details: { saleId: sale.id } });
  });

  it('rejects a stale total, a wrong payment and a closed register', () => {
    const request = pos.request([['DR-001', 1]]);
    const code = (r) => errorOf(() => pos.services.sales.checkout(pos.cashier, r)).code;
    expect(code({ ...request, expectedTotalMinor: 1 })).toBe('TOTAL_CHANGED');
    expect(code({ ...request, tenders: [] })).toBe('PAYMENT_MISMATCH');
    const closed = createRegister({ openShift: false });
    expect(errorOf(() => closed.services.sales.checkout(closed.cashier, closed.request([['DR-001', 1]]))).code)
      .toBe('NO_OPEN_SHIFT');
  });
});

describe('refunds and voids', () => {
  const sell = (rows, tenders) => pos.services.sales.checkout(pos.cashier, pos.request(rows, tenders)).sale;
  const refund = (sale, lines, restock = true) =>
    pos.services.sales.refund(pos.manager, {
      clientTxnUuid: randomUUID(), saleId: sale.id, lines, restock, reason: 'Customer return',
    }).sale;

  it('partial refunds add up to exactly the original sale', () => {
    // 7 x 151 with 10% off gives awkward per-unit net and tax.
    const sale = sell([['DR-001', 7, { type: 'percent', bps: 1000 }], ['AL-002', 3]]);
    const [tea, sour] = sale.lines;
    const parts = [
      ...Array.from({ length: 7 }, () => refund(sale, [{ saleLineId: tea.id, qty: 1 }])),
      refund(sale, [{ saleLineId: sour.id, qty: 2 }]),
      refund(sale, [{ saleLineId: sour.id, qty: 1 }]),
    ];
    for (const key of ['totalMinor', 'taxMinor', 'subtotalMinor', 'discountMinor']) {
      expect(parts.reduce((sum, p) => sum + p[key], 0)).toBe(-sale[key]);
    }
    expect(errorOf(() => refund(sale, [{ saleLineId: tea.id, qty: 1 }])).code).toBe('NOT_REFUNDABLE');
  });

  it('returns electronic tenders first, then cash', () => {
    const sale = sell([['HH-005', 1]], [{ method: 'card', amountMinor: 1000 }, { method: 'cash', amountMinor: 500 }]);
    const reversal = refund(sale, [{ saleLineId: sale.lines[0].id, qty: 1 }]);
    expect(reversal.payments.map((p) => [p.method, p.amountMinor])).toEqual([['card', -1000], ['cash', -408]]);
  });

  it('restocks only when asked', () => {
    const stock = pos.product('CH-004').stockQty;
    const sale = sell([['CH-004', 2]]);
    const line = { saleLineId: sale.lines[0].id, qty: 1 };
    refund(sale, [line], false);
    expect(pos.product('CH-004').stockQty).toBe(stock - 2);
    refund(sale, [line], true);
    expect(pos.product('CH-004').stockQty).toBe(stock - 1);
  });

  it('voids once, keeps the original row, and nets to zero', () => {
    const sale = sell([['RB-004', 1], ['AL-001', 2]]);
    const request = { clientTxnUuid: randomUUID(), saleId: sale.id, reason: 'Rung up twice' };
    const reversal = pos.services.sales.void(pos.manager, request).sale;
    expect(reversal).toMatchObject({ kind: 'void', originalSaleId: sale.id, totalMinor: -sale.totalMinor });
    expect(pos.services.sales.void(pos.manager, request).replayed).toBe(true);
    expect(errorOf(() => pos.services.sales.void(pos.manager, { ...request, clientTxnUuid: randomUUID() })).code)
      .toBe('NOT_REFUNDABLE');
    expect(pos.db.prepare('SELECT SUM(total_minor) FROM sales').pluck().get()).toBe(0);
    expect(pos.services.sales.get({ saleId: sale.id }).totalMinor).toBe(sale.totalMinor);
  });

  it('will not pay out more cash than the drawer holds, or void an earlier shift', () => {
    const sale = sell([['HH-005', 1]]);
    const { id: shiftId } = pos.services.shifts.current();
    pos.services.shifts.close(pos.cashier, { shiftId, countedCashMinor: 0, note: null });
    pos.services.shifts.open(pos.cashier, { startingFloatMinor: 100 });
    expect(errorOf(() => refund(sale, [{ saleLineId: sale.lines[0].id, qty: 1 }])).code).toBe('INSUFFICIENT_DRAWER_CASH');
    const voided = errorOf(() =>
      pos.services.sales.void(pos.manager, { clientTxnUuid: randomUUID(), saleId: sale.id, reason: 'x' }));
    expect(voided.code).toBe('NOT_REFUNDABLE');
  });

  it('cannot delete or edit ledger rows, even with raw SQL', () => {
    sell([['RB-001', 1]]);
    for (const sql of [
      'DELETE FROM sales', 'UPDATE sales SET reason = NULL', 'DELETE FROM sale_lines', 'DELETE FROM payments',
      'UPDATE payments SET method = method', 'DELETE FROM stock_movements', 'DELETE FROM audit_log',
    ]) {
      expect(() => pos.db.prepare(sql).run()).toThrow(/append-only/);
    }
  });
});

describe('shifts', () => {
  it('expects float + cash sales - change - cash refunds', () => {
    pos.services.sales.checkout(pos.cashier, pos.request([['DR-001', 1]], [{ method: 'cash', amountMinor: 1000 }])); // 163
    pos.services.sales.checkout(pos.cashier, pos.request([['HF-004', 1]], [{ method: 'card', amountMinor: 108 }]));
    const { sale } = pos.services.sales.checkout(pos.cashier, pos.request([['HF-004', 2]])); // 216
    pos.services.sales.void(pos.manager, { clientTxnUuid: randomUUID(), saleId: sale.id, reason: 'x' });

    const shift = pos.services.shifts.current();
    expect(shift).toMatchObject({ expectedCashMinor: 10_163, tenders: { cash: 163, card: 108, qr: 0 }, netMinor: 271 });
    const closed = pos.services.shifts.close(pos.cashier, { shiftId: shift.id, countedCashMinor: 10_150, note: null });
    expect(closed).toMatchObject({ status: 'closed', varianceMinor: -13, expectedCashMinor: 10_163 });
    expect(pos.services.shifts.current()).toBeNull();
  });

  it('allows one open shift, enforced by the database too', () => {
    expect(errorOf(() => pos.services.shifts.open(pos.manager, { startingFloatMinor: 0 })).code).toBe('SHIFT_ALREADY_OPEN');
    expect(() => pos.store.shifts.insert({ userId: 1, startingFloatMinor: 0, at: 'x' })).toThrow(/UNIQUE/);
  });
});
