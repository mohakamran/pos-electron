import { createHash } from 'node:crypto';
import { AppError } from '../../shared/errors.mjs';
import { mulDiv } from '../../shared/money.mjs';
import { priceCart, receiptNo, settleTenders } from '../../shared/pricing.mjs';

const hashRequest = (kind, request) =>
  createHash('sha256').update(JSON.stringify([kind, request])).digest('hex');

const negate = (n) => (n === 0 ? 0 : -n);

export function salesService({ store, shifts, now }) {
  function requireShift() {
    const shift = store.shifts.findOpen();
    if (!shift) throw new AppError('NO_OPEN_SHIFT', 'Open a shift before taking or refunding payments.');
    return shift;
  }

  function requireSale(saleId) {
    const sale = store.sales.get(saleId);
    if (!sale) throw new AppError('NOT_FOUND', 'That receipt does not exist.');
    return sale;
  }

  /**
   * Runs a ledger write at most once per client UUID. A retry of the same
   * request returns the stored result; reusing the UUID for a different
   * request is refused. The lookup shares the write's transaction, and the
   * UNIQUE constraint on client_txn_uuid backs it up.
   */
  function once(kind, request, write) {
    const requestHash = hashRequest(kind, request);
    return store.transact(() => {
      const existing = store.sales.byUuid(request.clientTxnUuid);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(
            'IDEMPOTENCY_CONFLICT',
            `This transaction already went through as ${receiptNo(existing.id)}. Check that receipt before charging again.`,
            { saleId: existing.id },
          );
        }
        return { replayed: true, sale: store.sales.get(existing.id) };
      }
      const saleId = write({ requestHash, at: new Date(now()).toISOString() });
      return { replayed: false, sale: store.sales.get(saleId) };
    });
  }

  function checkout(actor, request) {
    return once('sale', request, ({ requestHash, at }) => {
      const shift = requireShift();
      const items = request.lines.map(({ productId, qty, discount }) => {
        const product = store.products.byId(productId);
        if (!product?.isActive) {
          throw new AppError('NOT_FOUND', `${product?.name ?? 'An item'} is no longer for sale.`, { productId });
        }
        return {
          productId,
          sku: product.sku,
          name: product.name,
          unitPriceMinor: product.priceMinor,
          taxRateBps: product.taxRateBps,
          qty,
          discount,
        };
      });

      const cart = priceCart(items);
      if (cart.totalMinor !== request.expectedTotalMinor) {
        throw new AppError('TOTAL_CHANGED', 'A price changed while this cart was open. Check the new total.', {
          totalMinor: cart.totalMinor,
        });
      }
      const settlement = settleTenders(cart.totalMinor, request.tenders);
      if (settlement.status !== 'settled') {
        throw new AppError(
          'PAYMENT_MISMATCH',
          settlement.status === 'short'
            ? 'The payments do not cover the total.'
            : 'The payments are more than the total. Only cash can be over.',
          { remainingMinor: settlement.remainingMinor },
        );
      }

      const saleId = store.sales.insert({
        header: {
          clientTxnUuid: request.clientTxnUuid,
          requestHash,
          kind: 'sale',
          originalSaleId: null,
          shiftId: shift.id,
          userId: actor.id,
          discountMinor: cart.discountMinor,
          subtotalMinor: cart.subtotalMinor,
          taxMinor: cart.taxMinor,
          totalMinor: cart.totalMinor,
          reason: null,
          at,
        },
        // `discount` and `grossMinor` are inputs to pricing, not columns.
        lines: cart.lines.map(({ discount: _discount, grossMinor: _gross, ...line }) => line),
        taxes: cart.taxes,
        payments: settlement.payments,
      });

      // One movement per product, even when a product is on several lines.
      for (const [productId, group] of Map.groupBy(items, (item) => item.productId)) {
        const requested = group.reduce((sum, item) => sum + item.qty, 0);
        const left = store.products.moveStock({
          productId, delta: -requested, reason: 'sale', saleId, userId: actor.id, at,
        });
        if (left === null) {
          const { name, stockQty: available } = store.products.byId(productId);
          throw new AppError('INSUFFICIENT_STOCK', `Only ${available} of ${name} in stock.`, {
            items: [{ productId, name, available, requested }],
          });
        }
      }
      return saleId;
    });
  }

  /**
   * Works out a reversal. Amounts are derived cumulatively (what should have
   * been refunded after this one, minus what already was), so any sequence of
   * partial refunds adds up to exactly the original sale and never more.
   */
  function computeRefund(sale, requested) {
    if (sale.kind !== 'sale') throw new AppError('NOT_REFUNDABLE', 'Only a sale can be refunded.');

    const byId = new Map(sale.lines.map((line) => [line.id, line]));
    const lines = requested.map(({ saleLineId, qty }) => {
      const line = byId.get(saleLineId);
      if (!line) throw new AppError('NOT_FOUND', 'That item is not on this receipt.');
      const refundable = line.qty - line.refundedQty;
      if (qty > refundable) {
        throw new AppError('NOT_REFUNDABLE', `Only ${refundable} of ${line.name} left to refund.`, {
          saleLineId, refundable,
        });
      }
      const netMinor = mulDiv(line.netMinor, line.refundedQty + qty, line.qty) - line.refundedNetMinor;
      return {
        originalLineId: line.id,
        productId: line.productId,
        sku: line.sku,
        name: line.name,
        qty,
        unitPriceMinor: line.unitPriceMinor,
        discountMinor: qty * line.unitPriceMinor - netMinor,
        netMinor,
        taxRateBps: line.taxRateBps,
      };
    });

    const alreadyTaxed = new Map(store.sales.refundedTaxes(sale.id).map((t) => [t.taxRateBps, t]));
    const taxes = sale.taxes.flatMap((bucket) => {
      const inBucket = lines.filter((line) => line.taxRateBps === bucket.taxRateBps);
      if (inBucket.length === 0) return [];
      const taxableMinor = inBucket.reduce((sum, line) => sum + line.netMinor, 0);
      const before = alreadyTaxed.get(bucket.taxRateBps) ?? { taxableMinor: 0, taxMinor: 0 };
      const cumulativeTax = bucket.taxableMinor === 0
        ? 0
        : mulDiv(bucket.taxMinor, before.taxableMinor + taxableMinor, bucket.taxableMinor);
      return [{ taxRateBps: bucket.taxRateBps, taxableMinor, taxMinor: cumulativeTax - before.taxMinor }];
    });

    const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
    const subtotalMinor = sum(lines, 'netMinor');
    const taxMinor = sum(taxes, 'taxMinor');
    const totalMinor = subtotalMinor + taxMinor;

    // Money goes back the way it came: electronic tenders first, then cash.
    const alreadyPaid = new Map(store.sales.refundedPayments(sale.id).map((p) => [p.method, p.amountMinor]));
    const payments = [];
    let owed = totalMinor;
    for (const method of ['card', 'qr', 'cash']) {
      const paid = sum(sale.payments.filter((p) => p.method === method), 'amountMinor');
      const amountMinor = Math.min(owed, paid - (alreadyPaid.get(method) ?? 0));
      if (amountMinor > 0) {
        payments.push({ method, amountMinor });
        owed -= amountMinor;
      }
    }
    if (owed !== 0) throw new Error(`Refund of sale ${sale.id} does not balance`);

    return { lines, taxes, payments, discountMinor: sum(lines, 'discountMinor'), subtotalMinor, taxMinor, totalMinor };
  }

  function writeReversal(actor, { kind, sale, refund, shift, restock, request, requestHash, at }) {
    const cashOut = refund.payments.find((p) => p.method === 'cash')?.amountMinor ?? 0;
    if (cashOut > shifts.expectedCash(shift)) {
      throw new AppError('INSUFFICIENT_DRAWER_CASH', 'There is not enough cash in the drawer for this refund.');
    }
    const saleId = store.sales.insert({
      header: {
        clientTxnUuid: request.clientTxnUuid,
        requestHash,
        kind,
        originalSaleId: sale.id,
        shiftId: shift.id,
        userId: actor.id,
        discountMinor: negate(refund.discountMinor),
        subtotalMinor: negate(refund.subtotalMinor),
        taxMinor: negate(refund.taxMinor),
        totalMinor: negate(refund.totalMinor),
        reason: request.reason,
        at,
      },
      lines: refund.lines.map((line) => ({
        ...line,
        qty: -line.qty,
        discountMinor: negate(line.discountMinor),
        netMinor: negate(line.netMinor),
      })),
      taxes: refund.taxes.map((t) => ({
        taxRateBps: t.taxRateBps,
        taxableMinor: negate(t.taxableMinor),
        taxMinor: negate(t.taxMinor),
      })),
      payments: refund.payments.map((p) => ({
        method: p.method,
        amountMinor: -p.amountMinor,
        tenderedMinor: -p.amountMinor,
        changeMinor: 0,
      })),
    });
    if (restock) {
      for (const line of refund.lines) {
        store.products.moveStock({
          productId: line.productId, delta: line.qty, reason: kind, saleId, userId: actor.id, at,
        });
      }
    }
    store.audit({
      userId: actor.id,
      action: `sale.${kind}`,
      entity: 'sale',
      entityId: sale.id,
      detail: { reversalId: saleId, totalMinor: refund.totalMinor, restock, reason: request.reason },
      at,
    });
    return saleId;
  }

  return {
    checkout,
    list: (query) => store.sales.list(query),
    get: ({ saleId }) => requireSale(saleId),
    quoteRefund: ({ saleId, lines }) => computeRefund(requireSale(saleId), lines),

    refund: (actor, request) =>
      once('refund', request, ({ requestHash, at }) => {
        const shift = requireShift();
        const sale = requireSale(request.saleId);
        const refund = computeRefund(sale, request.lines);
        return writeReversal(actor, {
          kind: 'refund', sale, refund, shift, restock: request.restock, request, requestHash, at,
        });
      }),

    /** Reverses a whole sale from the current shift, before any refund of it. */
    void: (actor, request) =>
      once('void', request, ({ requestHash, at }) => {
        const shift = requireShift();
        const sale = requireSale(request.saleId);
        if (sale.kind !== 'sale') throw new AppError('NOT_REFUNDABLE', 'Only a sale can be voided.');
        if (sale.reversals.length > 0) {
          throw new AppError('NOT_REFUNDABLE', 'This sale has already been voided or refunded.');
        }
        if (sale.shiftId !== shift.id) {
          throw new AppError('NOT_REFUNDABLE', 'This sale is from an earlier shift. Refund it instead.');
        }
        const refund = computeRefund(sale, sale.lines.map((l) => ({ saleLineId: l.id, qty: l.qty })));
        return writeReversal(actor, {
          kind: 'void', sale, refund, shift, restock: true, request, requestHash, at,
        });
      }),
  };
}
