-- Completed ledger rows are append-only. Corrections are new reversing rows.

CREATE TRIGGER trg_sales_no_update BEFORE UPDATE ON sales
BEGIN
  SELECT RAISE(ABORT, 'sales is append-only');
END;

CREATE TRIGGER trg_sales_no_delete BEFORE DELETE ON sales
BEGIN
  SELECT RAISE(ABORT, 'sales is append-only');
END;

CREATE TRIGGER trg_sale_lines_no_update BEFORE UPDATE ON sale_lines
BEGIN
  SELECT RAISE(ABORT, 'sale_lines is append-only');
END;

CREATE TRIGGER trg_sale_lines_no_delete BEFORE DELETE ON sale_lines
BEGIN
  SELECT RAISE(ABORT, 'sale_lines is append-only');
END;

CREATE TRIGGER trg_sale_taxes_no_update BEFORE UPDATE ON sale_taxes
BEGIN
  SELECT RAISE(ABORT, 'sale_taxes is append-only');
END;

CREATE TRIGGER trg_sale_taxes_no_delete BEFORE DELETE ON sale_taxes
BEGIN
  SELECT RAISE(ABORT, 'sale_taxes is append-only');
END;

CREATE TRIGGER trg_payments_no_update BEFORE UPDATE ON payments
BEGIN
  SELECT RAISE(ABORT, 'payments is append-only');
END;

CREATE TRIGGER trg_payments_no_delete BEFORE DELETE ON payments
BEGIN
  SELECT RAISE(ABORT, 'payments is append-only');
END;

CREATE TRIGGER trg_stock_movements_no_update BEFORE UPDATE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;

CREATE TRIGGER trg_stock_movements_no_delete BEFORE DELETE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;

CREATE TRIGGER trg_audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER trg_audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
