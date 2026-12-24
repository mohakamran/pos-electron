const FIELDS = `
  p.id, p.sku, p.name, p.category_id AS categoryId, c.name AS categoryName,
  p.tax_rate_id AS taxRateId, t.rate_bps AS taxRateBps, p.price_minor AS priceMinor,
  p.stock_qty AS stockQty, p.low_stock_threshold AS lowStockThreshold, p.is_active AS isActive,
  p.icon, f.updated_at AS photoVersion`;
const JOINS = `
  JOIN categories c ON c.id = p.category_id
  JOIN tax_rates t ON t.id = p.tax_rate_id
  LEFT JOIN product_photos f ON f.product_id = p.id`;

const SQL = {
  byId: 'SELECT ' + FIELDS + ' FROM products p ' + JOINS + ' WHERE p.id = ?',
  byBarcode:
    'SELECT ' + FIELDS + ' FROM product_barcodes b JOIN products p ON p.id = b.product_id ' + JOINS +
    ' WHERE b.barcode = ? AND p.is_active = 1',
  bySku: 'SELECT ' + FIELDS + ' FROM products p ' + JOINS + ' WHERE p.sku = ? AND p.is_active = 1',
  search:
    'SELECT ' + FIELDS + ' FROM products p ' + JOINS + `
    WHERE p.is_active = 1
      AND (@categoryId IS NULL OR p.category_id = @categoryId)
      AND (p.name LIKE @contains ESCAPE '\\' OR p.sku LIKE @prefix ESCAPE '\\'
           OR p.id IN (SELECT product_id FROM product_barcodes WHERE barcode LIKE @prefix ESCAPE '\\'))
    ORDER BY p.name LIKE @prefix ESCAPE '\\' DESC, c.sort_order, p.sku
    LIMIT @limit`,
  list: 'SELECT ' + FIELDS + ' FROM products p ' + JOINS + ' ORDER BY c.sort_order, p.sku',
};

const toProduct = (row) => row && { ...row, isActive: row.isActive === 1 };
const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

export function productsRepository(db) {
  const byId = db.prepare(SQL.byId);
  const byBarcode = db.prepare(SQL.byBarcode);
  const bySku = db.prepare(SQL.bySku);
  const search = db.prepare(SQL.search);
  const list = db.prepare(SQL.list);
  const barcodes = db.prepare('SELECT barcode, product_id AS productId FROM product_barcodes ORDER BY barcode');
  const categories = db.prepare('SELECT id, name, icon FROM categories ORDER BY sort_order');
  const taxRates = db.prepare('SELECT id, name, rate_bps AS rateBps FROM tax_rates ORDER BY rate_bps');
  const insert = db.prepare(
    `INSERT INTO products (sku, name, category_id, tax_rate_id, price_minor, low_stock_threshold,
                           icon, is_active, created_at, updated_at)
     VALUES (@sku, @name, @categoryId, @taxRateId, @priceMinor, @lowStockThreshold, @icon, @isActive, @at, @at)`,
  );
  const update = db.prepare(
    `UPDATE products SET sku = @sku, name = @name, category_id = @categoryId, tax_rate_id = @taxRateId,
            price_minor = @priceMinor, low_stock_threshold = @lowStockThreshold,
            icon = @icon, is_active = @isActive, updated_at = @at
     WHERE id = @id`,
  );
  const clearBarcodes = db.prepare('DELETE FROM product_barcodes WHERE product_id = ?');
  const addBarcode = db.prepare('INSERT INTO product_barcodes (barcode, product_id) VALUES (?, ?)');
  // The stock check and the write are one statement, so there is no gap
  // between them for another connection to slip into.
  const changeStock = db.prepare(
    `UPDATE products SET stock_qty = stock_qty + @delta, updated_at = @at
     WHERE id = @id AND stock_qty + @delta >= 0
     RETURNING stock_qty AS stockQty`,
  );
  const addMovement = db.prepare(
    `INSERT INTO stock_movements (product_id, delta, qty_after, reason, sale_id, user_id, note, created_at)
     VALUES (@productId, @delta, @qtyAfter, @reason, @saleId, @userId, @note, @at)`,
  );
  const photo = db.prepare('SELECT jpeg FROM product_photos WHERE product_id = ?').pluck();
  const setPhoto = db.prepare(
    `INSERT INTO product_photos (product_id, jpeg, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (product_id) DO UPDATE SET jpeg = excluded.jpeg, updated_at = excluded.updated_at`,
  );
  const removePhoto = db.prepare('DELETE FROM product_photos WHERE product_id = ?');
  const movements = db.prepare(
    `SELECT m.id, m.delta, m.qty_after AS qtyAfter, m.reason, m.sale_id AS saleId, m.note,
            m.created_at AS createdAt, u.display_name AS userName
     FROM stock_movements m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.product_id = ? ORDER BY m.id DESC LIMIT 50`,
  );

  return {
    byId: (id) => toProduct(byId.get(id)),
    byCode: (code) => toProduct(byBarcode.get(code) ?? bySku.get(code)),
    search: ({ query, categoryId, limit }) => {
      const escaped = escapeLike(query);
      return search
        .all({ contains: `%${escaped}%`, prefix: `${escaped}%`, categoryId, limit })
        .map(toProduct);
    },
    list: () => {
      const codes = Map.groupBy(barcodes.all(), (b) => b.productId);
      return list.all().map((row) => ({
        ...toProduct(row),
        barcodes: (codes.get(row.id) ?? []).map((b) => b.barcode),
      }));
    },
    categories: () => categories.all(),
    taxRates: () => taxRates.all(),
    insert: (product, at) => insert.run({ ...product, isActive: Number(product.isActive), at }).lastInsertRowid,
    update: (product, at) => update.run({ ...product, isActive: Number(product.isActive), at }).changes === 1,
    replaceBarcodes: (productId, list_) => {
      clearBarcodes.run(productId);
      for (const code of list_) addBarcode.run(code, productId);
    },
    /**
     * Applies a stock change with its audit row. Returns the new quantity, or
     * null (nothing written) if it would take stock below zero.
     */
    moveStock: ({ productId, delta, reason, saleId = null, userId, note = null, at }) => {
      const row = changeStock.get({ id: productId, delta, at });
      if (!row) return null;
      addMovement.run({ productId, delta, qtyAfter: row.stockQty, reason, saleId, userId, note, at });
      return row.stockQty;
    },
    photo: (productId) => photo.get(productId),
    setPhoto: (productId, jpeg, at) => setPhoto.run(productId, jpeg, at),
    removePhoto: (productId) => removePhoto.run(productId),
    movements: (productId) => movements.all(productId),
  };
}
