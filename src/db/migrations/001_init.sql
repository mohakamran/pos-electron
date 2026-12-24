-- Money is INTEGER minor units everywhere. Timestamps are ISO-8601 UTC TEXT.
-- STRICT makes SQLite enforce column types the way MySQL strict mode does.

CREATE TABLE users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  username        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  display_name    TEXT    NOT NULL,
  role            TEXT    NOT NULL CHECK (role IN ('cashier', 'manager')),
  pin_salt        BLOB    NOT NULL,
  pin_hash        BLOB    NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until    TEXT,
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at      TEXT    NOT NULL
) STRICT;

CREATE TABLE tax_rates (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  code     TEXT    NOT NULL UNIQUE,
  name     TEXT    NOT NULL,
  rate_bps INTEGER NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000)
) STRICT;

CREATE TABLE categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE products (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  sku                 TEXT    NOT NULL COLLATE NOCASE,
  name                TEXT    NOT NULL,
  category_id         INTEGER NOT NULL REFERENCES categories (id),
  tax_rate_id         INTEGER NOT NULL REFERENCES tax_rates (id),
  price_minor         INTEGER NOT NULL CHECK (price_minor >= 0),
  stock_qty           INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL
) STRICT;

-- WITHOUT ROWID: the primary key *is* the table, so a scan is one B-tree probe.
CREATE TABLE product_barcodes (
  barcode    TEXT    NOT NULL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products (id)
) STRICT, WITHOUT ROWID;

CREATE TABLE shifts (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  status               TEXT    NOT NULL CHECK (status IN ('open', 'closed')),
  opened_by            INTEGER NOT NULL REFERENCES users (id),
  opened_at            TEXT    NOT NULL,
  starting_float_minor INTEGER NOT NULL CHECK (starting_float_minor >= 0),
  closed_by            INTEGER REFERENCES users (id),
  closed_at            TEXT,
  expected_cash_minor  INTEGER,
  counted_cash_minor   INTEGER CHECK (counted_cash_minor >= 0),
  variance_minor       INTEGER,
  note                 TEXT,
  CHECK (
    (status = 'open' AND closed_at IS NULL) OR
    (status = 'closed' AND closed_by IS NOT NULL AND closed_at IS NOT NULL
      AND variance_minor = counted_cash_minor - expected_cash_minor)
  )
) STRICT;

-- One ledger for sales and their reversals. Reversals carry negative amounts
-- and point at the sale they reverse, so SUM() over the table is always net.
CREATE TABLE sales (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  client_txn_uuid  TEXT    NOT NULL UNIQUE,
  request_hash     TEXT    NOT NULL,
  kind             TEXT    NOT NULL CHECK (kind IN ('sale', 'refund', 'void')),
  original_sale_id INTEGER REFERENCES sales (id),
  shift_id         INTEGER NOT NULL REFERENCES shifts (id),
  user_id          INTEGER NOT NULL REFERENCES users (id),
  discount_minor   INTEGER NOT NULL,
  subtotal_minor   INTEGER NOT NULL,
  tax_minor        INTEGER NOT NULL,
  total_minor      INTEGER NOT NULL,
  reason           TEXT,
  created_at       TEXT    NOT NULL,
  CHECK (total_minor = subtotal_minor + tax_minor),
  CHECK (
    (kind = 'sale' AND original_sale_id IS NULL AND total_minor >= 0) OR
    (kind <> 'sale' AND original_sale_id IS NOT NULL AND total_minor <= 0 AND reason IS NOT NULL)
  )
) STRICT;

CREATE TABLE sale_lines (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id          INTEGER NOT NULL REFERENCES sales (id),
  line_no          INTEGER NOT NULL,
  original_line_id INTEGER REFERENCES sale_lines (id),
  product_id       INTEGER NOT NULL REFERENCES products (id),
  sku              TEXT    NOT NULL,
  name             TEXT    NOT NULL,
  qty              INTEGER NOT NULL CHECK (qty <> 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor   INTEGER NOT NULL,
  net_minor        INTEGER NOT NULL,
  tax_rate_bps     INTEGER NOT NULL,
  UNIQUE (sale_id, line_no),
  CHECK (net_minor = qty * unit_price_minor - discount_minor)
) STRICT;

CREATE TABLE sale_taxes (
  sale_id       INTEGER NOT NULL REFERENCES sales (id),
  tax_rate_bps  INTEGER NOT NULL,
  taxable_minor INTEGER NOT NULL,
  tax_minor     INTEGER NOT NULL,
  PRIMARY KEY (sale_id, tax_rate_bps)
) STRICT, WITHOUT ROWID;

CREATE TABLE payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id        INTEGER NOT NULL REFERENCES sales (id),
  method         TEXT    NOT NULL CHECK (method IN ('cash', 'card', 'qr')),
  amount_minor   INTEGER NOT NULL CHECK (amount_minor <> 0),
  tendered_minor INTEGER NOT NULL,
  change_minor   INTEGER NOT NULL DEFAULT 0 CHECK (change_minor >= 0),
  CHECK (amount_minor = tendered_minor - change_minor),
  CHECK (method = 'cash' OR change_minor = 0)
) STRICT;

CREATE TABLE stock_movements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products (id),
  delta      INTEGER NOT NULL CHECK (delta <> 0),
  qty_after  INTEGER NOT NULL CHECK (qty_after >= 0),
  reason     TEXT    NOT NULL CHECK (reason IN
    ('opening', 'sale', 'refund', 'void', 'delivery', 'waste', 'theft', 'count')),
  sale_id    INTEGER REFERENCES sales (id),
  user_id    INTEGER REFERENCES users (id),
  note       TEXT,
  created_at TEXT    NOT NULL
) STRICT;

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users (id),
  action     TEXT    NOT NULL,
  entity     TEXT    NOT NULL,
  entity_id  INTEGER,
  detail     TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(detail)),
  created_at TEXT    NOT NULL
) STRICT;
