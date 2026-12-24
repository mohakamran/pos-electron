import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/driver.mjs';
import { loadMigrations, migrate } from '../src/db/migrate.mjs';
import { DEMO_USERS } from '../src/db/seed.mjs';
import { LOCKOUT_MS, MAX_ATTEMPTS } from '../src/main/services/auth.mjs';
import { createRegister, errorOf } from './helpers.mjs';

describe('connection', () => {
  it('applies the required pragmas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pos-db-'));
    const db = openDatabase(join(dir, 'pos.db'));
    const read = (name) => db.pragma(name, { simple: true });
    expect([read('journal_mode'), read('foreign_keys'), read('busy_timeout'), read('synchronous')]).toEqual(['wal', 1, 5000, 2]);
    db.close();
    rmSync(dir, { recursive: true });
  });
});

describe('migrations', () => {
  it('runs once, in order, and records each version', () => {
    const db = openDatabase(':memory:');
    expect(migrate(db)).toEqual([1, 2, 3, 4]);
    expect(migrate(db)).toEqual([]);
  });
  it('reads the same checksums from a Windows checkout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pos-crlf-'));
    writeFileSync(join(dir, '001_a.sql'), 'SELECT 1;\nSELECT 2;\n');
    const [unix] = loadMigrations(dir);
    writeFileSync(join(dir, '001_a.sql'), 'SELECT 1;\r\nSELECT 2;\r\n');
    expect(loadMigrations(dir)).toEqual([unix]);
    rmSync(dir, { recursive: true });
  });
  it('rolls back a failing migration completely', () => {
    const db = openDatabase(':memory:');
    const bad = { version: 1, name: 'bad', checksum: 'x', sql: 'CREATE TABLE a (id INTEGER); SELECT nope;' };
    expect(() => migrate(db, [bad])).toThrow();
    expect(db.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name = 'a'").pluck().get()).toBe(0);
    expect(db.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get()).toBe(0);
  });
  it('detects edited migrations and databases from a newer app', () => {
    const db = openDatabase(':memory:');
    const all = loadMigrations();
    migrate(db, all);
    expect(() => migrate(db, [{ ...all[0], checksum: 'edited' }, ...all.slice(1)])).toThrow(/edited/);
    expect(() => migrate(db, all.slice(0, 2))).toThrow(/does not know/);
  });
});

describe('queries', () => {
  const { db, services, manager, product } = createRegister();
  const plan = (sql) => {
    const statement = 'EXPLAIN QUERY PLAN ' + sql;
    return db.prepare(statement).all().map((r) => r.detail).join('\n');
  };

  it('uses an index on every hot path', () => {
    expect(plan("SELECT product_id FROM product_barcodes WHERE barcode = 'x'")).toMatch(/USING PRIMARY KEY/);
    expect(plan("SELECT * FROM products WHERE sku = 'x'")).toMatch(/ux_products_sku/);
    expect(plan('SELECT * FROM sale_lines WHERE sale_id = 1')).toMatch(/SEARCH .*USING INDEX/);
    expect(plan('SELECT method, amount_minor FROM payments WHERE sale_id = 1')).toMatch(/COVERING INDEX ix_payments_sale/);
    expect(plan("SELECT id, total_minor FROM sales WHERE created_at > 'x'")).toMatch(/COVERING INDEX ix_sales_created_at/);
  });

  it('treats hostile input as data', () => {
    const count = () => db.prepare('SELECT COUNT(*) FROM products').pluck().get();
    const before = count();
    const search = (query) => services.catalog.search({ query, categoryId: null, limit: 100 });
    expect(search("'; DROP TABLE products; --")).toEqual([]);
    expect(services.catalog.lookup({ code: "x' OR '1'='1" })).toBeNull();
    expect(search('%')).toEqual([]);
    expect(search('_')).toEqual([]);
    expect(count()).toBe(before);
  });

  it('finds products by barcode, SKU in any case, and partial name', () => {
    const tea = product('dr-001');
    const { barcodes } = services.catalog.list().find((p) => p.id === tea.id);
    expect(product(barcodes[0])).toEqual(tea);
    expect(services.catalog.search({ query: 'green', categoryId: null, limit: 5 })).toEqual([tea]);
  });

  it('audits stock changes and refuses to go negative', () => {
    const { id, stockQty } = product('SN-001');
    const adjust = (delta) => services.catalog.adjustStock(manager, { productId: id, delta, reason: 'waste', note: null });
    expect(adjust(-2).stockQty).toBe(stockQty - 2);
    expect(services.catalog.movements({ productId: id })[0]).toMatchObject({ delta: -2, reason: 'waste', userName: manager.displayName });
    expect(errorOf(() => adjust(-1000)).code).toBe('INSUFFICIENT_STOCK');
  });

  it('rejects a duplicate SKU without leaving a half-saved product', () => {
    const p = product('SN-002');
    const input = {
      id: p.id, sku: 'SN-003', name: 'Changed', categoryId: p.categoryId, taxRateId: p.taxRateId,
      priceMinor: 1, lowStockThreshold: 0, icon: '🍫', isActive: true, barcodes: [],
    };
    expect(errorOf(() => services.catalog.save(manager, input)).code).toBe('CONFLICT');
    expect(product('SN-002')).toEqual(p);
  });
});

describe('PIN sign-in', () => {
  it('verifies against salted hashes and never returns them', () => {
    const { db, services, manager } = createRegister();
    const user = services.auth.login({ userId: manager.id, pin: DEMO_USERS.find((u) => u.role === 'manager').pin });
    expect(Object.keys(user).sort()).toEqual(['displayName', 'id', 'role']);
    const salts = db.prepare('SELECT hex(pin_salt) FROM users').pluck().all();
    expect(new Set(salts).size).toBe(salts.length);
  });
  it('locks out after repeated failures, then recovers', () => {
    const { services, manager, clock } = createRegister();
    const { pin } = DEMO_USERS.find((u) => u.role === 'manager');
    const attempt = (value) => errorOf(() => services.auth.login({ userId: manager.id, pin: value })).code;
    for (let i = 0; i < MAX_ATTEMPTS; i++) expect(attempt('9999')).toBe('INVALID_PIN');
    expect(attempt(pin)).toBe('LOCKED_OUT');
    clock.ms += LOCKOUT_MS + 1;
    expect(services.auth.login({ userId: manager.id, pin }).id).toBe(manager.id);
  });
});
