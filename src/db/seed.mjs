// Demo data. The PINs below are demo-only credentials: change them before the
// app is used with real money.
import { hashPin } from '../main/security/pin.mjs';

export const DEMO_USERS = [
  { username: 'aiko', displayName: 'Aiko Tanaka', role: 'manager', pin: '2468' },
  { username: 'ren', displayName: 'Ren Sato', role: 'cashier', pin: '1357' },
];

const TAX_RATES = [
  { code: 'REDUCED', name: 'Reduced 8%', bps: 800 },
  { code: 'STANDARD', name: 'Standard 10%', bps: 1000 },
];

// Catalogue: [category, icon, tax code, [sku, name, price (JPY), stock, low-stock threshold, icon][]]
const CATALOGUE = [
  ['Rice & Bento', 'bento', 'REDUCED', [
    ['RB-001', 'Onigiri, Salmon', 150, 40, 12, '🍙'],
    ['RB-002', 'Onigiri, Tuna Mayo', 140, 45, 12, '🍙'],
    ['RB-003', 'Onigiri, Pickled Plum', 130, 30, 10, '🍙'],
    ['RB-004', 'Chicken Karaage Bento', 548, 14, 5, '🍱'],
    ['RB-005', 'Grilled Mackerel Bento', 598, 9, 5, '🐟'],
    ['RB-006', 'Inari Sushi, 4 pc', 298, 12, 4, '🍣'],
  ]],
  ['Bakery', 'bakery', 'REDUCED', [
    ['BK-001', 'Egg Salad Sandwich', 268, 22, 8, '🥪'],
    ['BK-002', 'Ham & Cheese Sandwich', 298, 18, 8, '🥪'],
    ['BK-003', 'Melon Pan', 138, 25, 8, '🍈'],
    ['BK-004', 'Curry Bread', 158, 16, 6, '🍛'],
    ['BK-005', 'Milk Bread, 6 slices', 188, 11, 4, '🍞'],
  ]],
  ['Hot Food', 'hot', 'REDUCED', [
    ['HF-001', 'Fried Chicken, Boneless', 220, 24, 8, '🍗'],
    ['HF-002', 'Pork Steamed Bun', 160, 18, 6, '🥟'],
    ['HF-003', 'American Dog', 130, 15, 5, '🌭'],
    ['HF-004', 'Hash Brown', 100, 20, 6, '🥔'],
  ]],
  ['Drinks', 'drinks', 'REDUCED', [
    ['DR-001', 'Green Tea 600 ml', 151, 60, 18, '🍵'],
    ['DR-002', 'Barley Tea 600 ml', 151, 48, 18, '🌾'],
    ['DR-003', 'Mineral Water 550 ml', 108, 72, 24, '💧'],
    ['DR-004', 'Black Coffee Can 185 g', 130, 55, 18, '☕'],
    ['DR-005', 'Cafe Latte 240 ml', 178, 26, 8, '🥛'],
    ['DR-006', 'Cola 500 ml', 167, 50, 18, '🥤'],
    ['DR-007', 'Sports Drink 500 ml', 158, 4, 12, '🧃'],
  ]],
  ['Snacks', 'snacks', 'REDUCED', [
    ['SN-001', 'Potato Chips, Lightly Salted', 168, 32, 10, '🍟'],
    ['SN-002', 'Chocolate Almonds', 238, 20, 6, '🍫'],
    ['SN-003', 'Rice Crackers, Soy', 198, 17, 6, '🍘'],
    ['SN-004', 'Gummies, Grape', 128, 28, 8, '🍇'],
    ['SN-005', 'Cup Noodles, Soy Sauce', 214, 36, 12, '🍜'],
  ]],
  ['Chilled', 'chilled', 'REDUCED', [
    ['CH-001', 'Custard Pudding', 158, 15, 6, '🍮'],
    ['CH-002', 'Plain Yogurt 400 g', 178, 10, 4, '🥣'],
    ['CH-003', 'Vanilla Ice Cream Cup', 298, 13, 5, '🍨'],
    ['CH-004', 'Whole Milk 1 L', 258, 12, 6, '🥛'],
  ]],
  ['Alcohol', 'alcohol', 'STANDARD', [
    ['AL-001', 'Draft Beer Can 350 ml', 218, 48, 12, '🍺'],
    ['AL-002', 'Lemon Sour 350 ml', 158, 36, 12, '🍋'],
    ['AL-003', 'Junmai Sake 300 ml', 598, 8, 3, '🍶'],
  ]],
  ['Household', 'household', 'STANDARD', [
    ['HH-001', 'AA Batteries, 4-pack', 498, 14, 4, '🔋'],
    ['HH-002', 'Pocket Tissues, 6-pack', 198, 24, 6, '🧻'],
    ['HH-003', 'Clear Umbrella 65 cm', 748, 11, 4, '☂️'],
    ['HH-004', 'Face Masks, 7-pack', 398, 2, 6, '😷'],
    ['HH-005', 'USB-C Cable 1 m', 1280, 6, 2, '🔌'],
    ['HH-006', 'Carrier Bag, Medium', 5, 400, 50, '🛍️'],
  ]],
];

/** EAN-13 in the 200 range, which GS1 reserves for in-store use, so no real product collides. */
export function inStoreEan13(n) {
  const body = `200${String(n).padStart(9, '0')}`;
  const sum = [...body].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
  return body + ((10 - (sum % 10)) % 10);
}

/** Seeds an empty database. Does nothing once any user exists. */
export function seed(db, now = () => Date.now()) {
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) return false;
  const at = new Date(now()).toISOString();

  db.transaction(() => {
    const addUser = db.prepare(
      `INSERT INTO users (username, display_name, role, pin_salt, pin_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const u of DEMO_USERS) {
      const { salt, hash } = hashPin(u.pin);
      addUser.run(u.username, u.displayName, u.role, salt, hash, at);
    }

    const addTax = db.prepare('INSERT INTO tax_rates (code, name, rate_bps) VALUES (?, ?, ?)');
    const taxIds = new Map(TAX_RATES.map((t) => [t.code, addTax.run(t.code, t.name, t.bps).lastInsertRowid]));

    const addCategory = db.prepare('INSERT INTO categories (name, icon, sort_order) VALUES (?, ?, ?)');
    const addProduct = db.prepare(
      `INSERT INTO products (sku, name, category_id, tax_rate_id, price_minor, stock_qty,
                             low_stock_threshold, icon, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const addBarcode = db.prepare('INSERT INTO product_barcodes (barcode, product_id) VALUES (?, ?)');
    const addMovement = db.prepare(
      `INSERT INTO stock_movements (product_id, delta, qty_after, reason, note, created_at)
       VALUES (?, ?, ?, 'opening', 'Demo seed', ?)`,
    );

    let n = 0;
    CATALOGUE.forEach(([category, categoryIcon, taxCode, items], order) => {
      const categoryId = addCategory.run(category, categoryIcon, order).lastInsertRowid;
      for (const [sku, name, price, stock, threshold, icon] of items) {
        const id = addProduct.run(
          sku, name, categoryId, taxIds.get(taxCode), price, stock, threshold, icon, at, at,
        ).lastInsertRowid;
        addBarcode.run(inStoreEan13(++n), id);
        addMovement.run(id, stock, stock, at);
      }
    });
  }).immediate();
  return true;
}
