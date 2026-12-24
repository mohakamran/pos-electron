import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createRegister } from './helpers.mjs';

it('compares today with yesterday up to the same time, net of refunds and voids', () => {
  const pos = createRegister();
  const at = (day, hour) => { pos.clock.ms = new Date(2026, 0, day, hour).getTime(); };
  const sell = (rows) => pos.services.sales.checkout(pos.cashier, pos.request(rows)).sale;

  at(14, 10);
  sell([['HF-004', 1]]); // 108
  at(14, 20);
  sell([['HF-004', 5]]); // after "this time yesterday", so not compared
  at(15, 9);
  sell([['HF-004', 2]]); // 216
  const refunded = sell([['DR-003', 2]]); // 233
  const voided = sell([['AL-001', 1]]);
  pos.services.sales.void(pos.manager, { clientTxnUuid: randomUUID(), saleId: voided.id, reason: 'x' });
  pos.services.sales.refund(pos.manager, {
    clientTxnUuid: randomUUID(), saleId: refunded.id, restock: true, reason: 'x',
    lines: [{ saleLineId: refunded.lines[0].id, qty: 1 }],
  });
  at(15, 12);

  const report = pos.services.reports.dashboard();
  expect(refunded.totalMinor).toBe(233);
  expect(report.yesterday).toEqual({ netMinor: 108, orders: 1, items: 1, averageMinor: 108 });
  // Refund of one of two: 117 back. Average is per order before refunds: 449 / 2.
  expect(report.today).toEqual({ netMinor: 332, orders: 2, items: 3, averageMinor: 225 });
  expect(report.topProducts.map((p) => [p.name, p.qty])).toEqual([['Hash Brown', 2], ['Mineral Water 550 ml', 1]]);
});

it('stores, replaces and removes a photo with an audit trail', () => {
  const pos = createRegister();
  const { id } = pos.product('RB-001');
  expect(pos.product('RB-001').photoVersion).toBeNull();
  pos.services.catalog.setPhoto(pos.manager, { productId: id, jpeg: Buffer.from([1]) });
  pos.services.catalog.setPhoto(pos.manager, { productId: id, jpeg: Buffer.from([2]) });
  expect(pos.services.catalog.photo(id)).toEqual(Buffer.from([2]));
  expect(pos.product('RB-001').photoVersion).toBeTruthy();
  pos.services.catalog.removePhoto(pos.manager, { productId: id });
  expect(pos.services.catalog.photo(id)).toBeUndefined();
  expect(pos.db.prepare("SELECT COUNT(*) FROM audit_log WHERE action LIKE 'photo.%'").pluck().get()).toBe(3);
});
