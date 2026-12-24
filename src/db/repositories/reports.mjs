export function reportsRepository(db) {
  // Voids cancel their sale, so they reduce both the amount and the count.
  const totals = db.prepare(
    `SELECT COALESCE(SUM(total_minor), 0) AS netMinor,
            COALESCE(SUM(CASE WHEN kind IN ('sale', 'void') THEN total_minor END), 0) AS salesMinor,
            COALESCE(SUM(CASE kind WHEN 'sale' THEN 1 WHEN 'void' THEN -1 ELSE 0 END), 0) AS orders
     FROM sales WHERE created_at >= @from AND created_at < @to`,
  );
  const items = db.prepare(
    `SELECT COALESCE(SUM(l.qty), 0) AS items
     FROM sales s JOIN sale_lines l ON l.sale_id = s.id
     WHERE s.created_at >= @from AND s.created_at < @to`,
  );
  const topProducts = db.prepare(
    `SELECT p.id, p.name, p.icon, SUM(l.qty) AS qty, SUM(l.net_minor) AS netMinor,
            (SELECT updated_at FROM product_photos f WHERE f.product_id = p.id) AS photoVersion
     FROM sales s JOIN sale_lines l ON l.sale_id = s.id JOIN products p ON p.id = l.product_id
     WHERE s.created_at >= @from AND s.created_at < @to
     GROUP BY p.id HAVING SUM(l.qty) > 0
     ORDER BY qty DESC, netMinor DESC LIMIT 6`,
  );
  return {
    totals: (range) => ({ ...totals.get(range), ...items.get(range) }),
    topProducts: (range) => topProducts.all(range),
  };
}
