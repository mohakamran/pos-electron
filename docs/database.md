# Database

One SQLite file, `pos.db`, opened only by the main process.

| System | Location |
| --- | --- |
| macOS | `~/Library/Application Support/Konbini POS/` |
| Windows | `%APPDATA%\Konbini POS\` |

Recent commits sit in `pos.db-wal` until SQLite folds them in. To back up, quit the app first, or copy all the `pos.db*` files together.

## Tables

```mermaid
erDiagram
  categories ||--o{ products : groups
  tax_rates ||--o{ products : taxes
  products ||--o{ product_barcodes : has
  products ||--o| product_photos : has
  products ||--o{ stock_movements : records
  shifts ||--o{ sales : contains
  users ||--o{ sales : makes
  sales ||--o{ sale_lines : has
  sales ||--o{ sale_taxes : has
  sales ||--o{ payments : has
  sales |o--o{ sales : reverses
  products ||--o{ sale_lines : "sold as"
```

| Table | Holds |
| --- | --- |
| `users` | Staff, with salted PIN hashes and lockout state |
| `tax_rates` | Tax rates in basis points (800 is 8%) |
| `categories` | Product groups and their icon |
| `products` | Catalogue, price, stock level and low-stock threshold |
| `product_barcodes` | Barcode to product. A product can have several |
| `shifts` | Opening float, counted cash and variance |
| `sales` | The ledger: sales, refunds and voids |
| `sale_lines` | Items on each entry, with name and price as they were at the time |
| `sale_taxes` | Tax per rate for each entry |
| `payments` | Cash, card and QR amounts, with change given |
| `stock_movements` | Every stock change, with reason, person and resulting level |
| `audit_log` | Sign-ins, catalogue edits, refunds and shift events |
| `product_photos` | One resized JPEG per product |
| `schema_migrations` | Which migrations have run, with checksums |

Money is an integer in minor units. Times are ISO-8601 text in UTC. Refunds and voids are rows in `sales` with negative amounts that point at the original through `original_sale_id`, so adding up the table always gives the net figure.

`sales`, `sale_lines`, `sale_taxes`, `payments`, `stock_movements` and `audit_log` are append-only. Triggers reject any `UPDATE` or `DELETE`.

## Indexes

| Index | On |
| --- | --- |
| `ux_products_sku` | `products (sku)` |
| `ix_products_category` | `products (category_id, is_active, name)` |
| `ix_product_barcodes_product` | `product_barcodes (product_id, barcode)` |
| `ux_shifts_single_open` | `shifts (status)` |
| `ix_sales_created_at` | `sales (created_at DESC, id DESC, kind, total_minor)` |
| `ix_sales_shift` | `sales (shift_id, kind, total_minor, tax_minor, discount_minor)` |
| `ix_sales_original` | `sales (original_sale_id)` |
| `ix_sale_lines_original` | `sale_lines (original_line_id, qty, discount_minor, net_minor)` |
| `ix_payments_sale` | `payments (sale_id, method, amount_minor)` |
| `ix_stock_movements_product` | `stock_movements (product_id, id DESC)` |
| `ix_audit_log_created_at` | `audit_log (created_at DESC)` |

Barcode lookup needs no extra index: `product_barcodes` is a `WITHOUT ROWID` table keyed by barcode. The tests check the query plans for barcode, SKU, sale and date lookups.

## Connection settings

| Setting | Value | Reason |
| --- | --- | --- |
| `journal_mode` | `WAL` | Reads are not blocked by a write |
| `foreign_keys` | `ON` | SQLite leaves them off by default |
| `busy_timeout` | `5000` | Wait for a lock instead of failing at once |
| `synchronous` | `FULL` | A finished sale survives a power cut |
| `fullfsync` | `ON` | Flushes the drive cache on macOS. No effect on Windows |

## Migrations

Files in `src/db/migrations/` run in number order, each in its own transaction, when the app starts. To change the schema, add the next number, such as `005_customers.sql`. Never edit a file that has shipped: the checksum would no longer match and the app would refuse to start.

## Encrypting the database

`better-sqlite3-multiple-ciphers` has the same API. Swap the import in `src/db/driver.mjs` and issue the `key` pragma first. Nothing else changes, except that an existing database has to be converted.

## Coming from MySQL

- **One writer at a time.** There are no row locks. `BEGIN IMMEDIATE` takes the write lock up front, and `busy_timeout` makes others wait up to 5 seconds.
- **Foreign keys are off by default** and are set per connection. `driver.mjs` turns them on.
- **Types are loose** unless a table is `STRICT`. All of these are.
- **No `DECIMAL` or `DATETIME`.** Money is integers and times are ISO-8601 UTC text, which sorts correctly.
- **WAL can lose the last commits on power failure** under `synchronous = NORMAL`. This app uses `FULL`, plus `fullfsync` on macOS.
- **`ALTER TABLE` is limited.** Changing a column's type or constraints means rebuilding the table.
- **`LIKE '%x%'` cannot use an index.** That is fine for a few thousand products. Past that, use FTS5.
- **Never put the file on a network share.** WAL needs shared memory on one machine. Several registers need a server database.
