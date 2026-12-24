import { z } from 'zod';

const MAX_MONEY = 100_000_000;

const id = z.int().positive();
const money = z.int().min(0).max(MAX_MONEY);
const qty = z.int().min(1).max(999);
const text = (max) => z.string().trim().min(1).max(max);
const none = z.undefined();

export const pin = z.string().regex(/^\d{4,8}$/, 'PIN must be 4 to 8 digits');
export const barcode = z.string().regex(/^\d{8,14}$/, 'Barcode must be 8 to 14 digits');
const sku = z.string().trim().regex(/^[A-Za-z0-9-]{2,24}$/, 'SKU can use letters, digits and hyphens');

const discount = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('percent'), bps: z.int().min(1).max(10_000) }),
  z.strictObject({ type: z.literal('amount'), minor: z.int().min(1).max(MAX_MONEY) }),
]);

// Prices are deliberately absent: main reads them from the database.
// expectedTotalMinor lets main reject a cart whose on-screen total is stale.
const checkout = z.strictObject({
  clientTxnUuid: z.uuid(),
  expectedTotalMinor: money,
  lines: z
    .array(z.strictObject({ productId: id, qty, discount: discount.nullable() }))
    .min(1)
    .max(200),
  tenders: z
    .array(
      z.strictObject({
        method: z.enum(['cash', 'card', 'qr']),
        amountMinor: z.int().min(1).max(MAX_MONEY),
      }),
    )
    .max(10),
});

const refundLines = z
  .array(z.strictObject({ saleLineId: id, qty }))
  .min(1)
  .max(200)
  .refine((lines) => new Set(lines.map((l) => l.saleLineId)).size === lines.length, 'Duplicate line');

export const schemas = Object.freeze({
  'auth.users': none,
  'auth.current': none,
  'auth.login': z.strictObject({ userId: id, pin }),
  'auth.logout': none,

  'catalog.meta': none,
  'catalog.lookup': z.strictObject({ code: text(32) }),
  'catalog.search': z.strictObject({
    query: z.string().trim().max(64),
    categoryId: id.nullable(),
    limit: z.int().min(1).max(100),
  }),
  'catalog.list': none,
  'catalog.save': z.strictObject({
    id: id.nullable(),
    sku,
    name: text(80),
    categoryId: id,
    taxRateId: id,
    priceMinor: z.int().min(0).max(10_000_000),
    lowStockThreshold: z.int().min(0).max(100_000),
    icon: z.string().trim().min(1).max(16),
    isActive: z.boolean(),
    barcodes: z
      .array(barcode)
      .max(10)
      .refine((list) => new Set(list).size === list.length, 'Duplicate barcode'),
  }),
  'catalog.adjustStock': z.strictObject({
    productId: id,
    delta: z.int().min(-100_000).max(100_000).refine((n) => n !== 0, 'Enter a quantity other than 0'),
    reason: z.enum(['delivery', 'waste', 'theft', 'count']),
    note: z.string().trim().max(200).nullable(),
  }),
  'catalog.movements': z.strictObject({ productId: id }),
  'catalog.choosePhoto': z.strictObject({ productId: id }),
  'catalog.removePhoto': z.strictObject({ productId: id }),

  'sales.checkout': checkout,
  'sales.list': z.strictObject({ limit: z.int().min(1).max(200), beforeId: id.nullable() }),
  'sales.get': z.strictObject({ saleId: id }),
  'sales.quoteRefund': z.strictObject({ saleId: id, lines: refundLines }),
  'sales.refund': z.strictObject({
    clientTxnUuid: z.uuid(),
    saleId: id,
    lines: refundLines,
    restock: z.boolean(),
    reason: text(200),
  }),
  'sales.void': z.strictObject({ clientTxnUuid: z.uuid(), saleId: id, reason: text(200) }),

  'shifts.current': none,
  'shifts.open': z.strictObject({ startingFloatMinor: money }),
  'shifts.close': z.strictObject({
    shiftId: id,
    countedCashMinor: money,
    note: z.string().trim().max(200).nullable(),
  }),

  'reports.dashboard': none,

  'receipts.print': z.strictObject({ saleId: id }),
  'receipts.exportPdf': z.strictObject({ saleId: id }),
});
