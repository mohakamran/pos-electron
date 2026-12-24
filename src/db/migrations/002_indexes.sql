CREATE UNIQUE INDEX ux_products_sku ON products (sku);
CREATE INDEX ix_products_category ON products (category_id, is_active, name);
CREATE INDEX ix_product_barcodes_product ON product_barcodes (product_id, barcode);

-- The register has one drawer, so at most one shift can be open.
CREATE UNIQUE INDEX ux_shifts_single_open ON shifts (status) WHERE status = 'open';

CREATE INDEX ix_sales_created_at ON sales (created_at DESC, id DESC, kind, total_minor);
CREATE INDEX ix_sales_shift ON sales (shift_id, kind, total_minor, tax_minor, discount_minor);
CREATE INDEX ix_sales_original ON sales (original_sale_id) WHERE original_sale_id IS NOT NULL;

-- sale_lines (sale_id, line_no) is already indexed by its UNIQUE constraint.
CREATE INDEX ix_sale_lines_original ON sale_lines (original_line_id, qty, discount_minor, net_minor)
  WHERE original_line_id IS NOT NULL;
CREATE INDEX ix_payments_sale ON payments (sale_id, method, amount_minor);

-- Ordered by id, not created_at, so history survives a system clock change.
CREATE INDEX ix_stock_movements_product ON stock_movements (product_id, id DESC);
CREATE INDEX ix_audit_log_created_at ON audit_log (created_at DESC);
