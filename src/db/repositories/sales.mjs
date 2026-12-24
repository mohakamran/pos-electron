export function salesRepository(db) {
  const insertSale = db.prepare(
    `INSERT INTO sales (client_txn_uuid, request_hash, kind, original_sale_id, shift_id, user_id,
                        discount_minor, subtotal_minor, tax_minor, total_minor, reason, created_at)
     VALUES (@clientTxnUuid, @requestHash, @kind, @originalSaleId, @shiftId, @userId,
             @discountMinor, @subtotalMinor, @taxMinor, @totalMinor, @reason, @at)`,
  );
  const insertLine = db.prepare(
    `INSERT INTO sale_lines (sale_id, line_no, original_line_id, product_id, sku, name, qty,
                             unit_price_minor, discount_minor, net_minor, tax_rate_bps)
     VALUES (@saleId, @lineNo, @originalLineId, @productId, @sku, @name, @qty,
             @unitPriceMinor, @discountMinor, @netMinor, @taxRateBps)`,
  );
  const insertTax = db.prepare(
    `INSERT INTO sale_taxes (sale_id, tax_rate_bps, taxable_minor, tax_minor)
     VALUES (@saleId, @taxRateBps, @taxableMinor, @taxMinor)`,
  );
  const insertPayment = db.prepare(
    `INSERT INTO payments (sale_id, method, amount_minor, tendered_minor, change_minor)
     VALUES (@saleId, @method, @amountMinor, @tenderedMinor, @changeMinor)`,
  );
  const byUuid = db.prepare(
    'SELECT id, request_hash AS requestHash FROM sales WHERE client_txn_uuid = ?',
  );
  const byId = db.prepare(
    `SELECT s.id, s.kind, s.original_sale_id AS originalSaleId, s.shift_id AS shiftId,
            s.discount_minor AS discountMinor, s.subtotal_minor AS subtotalMinor,
            s.tax_minor AS taxMinor, s.total_minor AS totalMinor, s.reason,
            s.created_at AS createdAt, u.display_name AS cashierName
     FROM sales s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
  );
  // Reversal rows are negative, so quantities still refundable are a plain sum.
  const lines = db.prepare(
    `SELECT l.id, l.product_id AS productId, l.sku, l.name, l.qty, l.unit_price_minor AS unitPriceMinor,
            l.discount_minor AS discountMinor, l.net_minor AS netMinor, l.tax_rate_bps AS taxRateBps,
            -COALESCE((SELECT SUM(r.qty) FROM sale_lines r WHERE r.original_line_id = l.id), 0) AS refundedQty,
            -COALESCE((SELECT SUM(r.net_minor) FROM sale_lines r WHERE r.original_line_id = l.id), 0) AS refundedNetMinor
     FROM sale_lines l WHERE l.sale_id = ? ORDER BY l.line_no`,
  );
  const taxes = db.prepare(
    `SELECT t.tax_rate_bps AS taxRateBps, t.taxable_minor AS taxableMinor, t.tax_minor AS taxMinor
     FROM sale_taxes t WHERE t.sale_id = ? ORDER BY t.tax_rate_bps`,
  );
  const refundedTaxes = db.prepare(
    `SELECT t.tax_rate_bps AS taxRateBps, -SUM(t.taxable_minor) AS taxableMinor, -SUM(t.tax_minor) AS taxMinor
     FROM sales s JOIN sale_taxes t ON t.sale_id = s.id
     WHERE s.original_sale_id = ? GROUP BY t.tax_rate_bps`,
  );
  const payments = db.prepare(
    `SELECT method, amount_minor AS amountMinor, tendered_minor AS tenderedMinor,
            change_minor AS changeMinor
     FROM payments WHERE sale_id = ? ORDER BY id`,
  );
  const refundedPayments = db.prepare(
    `SELECT p.method, -SUM(p.amount_minor) AS amountMinor
     FROM sales s JOIN payments p ON p.sale_id = s.id
     WHERE s.original_sale_id = ? GROUP BY p.method`,
  );
  const reversals = db.prepare(
    `SELECT id, kind, total_minor AS totalMinor, created_at AS createdAt
     FROM sales WHERE original_sale_id = ? ORDER BY id`,
  );
  const list = db.prepare(
    `SELECT s.id, s.kind, s.original_sale_id AS originalSaleId, s.total_minor AS totalMinor,
            s.created_at AS createdAt, u.display_name AS cashierName,
            (SELECT SUM(l.qty) FROM sale_lines l WHERE l.sale_id = s.id) AS itemCount,
            (SELECT group_concat(p.method, ',') FROM payments p WHERE p.sale_id = s.id) AS methods,
            -COALESCE((SELECT SUM(r.total_minor) FROM sales r WHERE r.original_sale_id = s.id), 0) AS refundedMinor
     FROM sales s JOIN users u ON u.id = s.user_id
     WHERE @beforeId IS NULL OR s.id < @beforeId
     ORDER BY s.id DESC LIMIT @limit`,
  );

  return {
    byUuid: (uuid) => byUuid.get(uuid),
    /** Writes header, lines, tax buckets and payments. Call inside a transaction. */
    insert: ({ header, lines: rows, taxes: buckets, payments: tenders }) => {
      const saleId = insertSale.run(header).lastInsertRowid;
      rows.forEach((row, i) => insertLine.run({ originalLineId: null, ...row, saleId, lineNo: i + 1 }));
      for (const bucket of buckets) insertTax.run({ ...bucket, saleId });
      for (const tender of tenders) insertPayment.run({ ...tender, saleId });
      return saleId;
    },
    get: (saleId) => {
      const sale = byId.get(saleId);
      if (!sale) return undefined;
      return {
        ...sale,
        lines: lines.all(saleId),
        taxes: taxes.all(saleId),
        payments: payments.all(saleId),
        reversals: reversals.all(saleId),
      };
    },
    refundedTaxes: (saleId) => refundedTaxes.all(saleId),
    refundedPayments: (saleId) => refundedPayments.all(saleId),
    list: ({ limit, beforeId }) =>
      list.all({ limit, beforeId }).map((s) => ({ ...s, methods: s.methods ? s.methods.split(',') : [] })),
  };
}
