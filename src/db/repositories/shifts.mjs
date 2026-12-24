const FIELDS = `
  s.id, s.status, s.opened_at AS openedAt, s.starting_float_minor AS startingFloatMinor,
  s.closed_at AS closedAt, s.expected_cash_minor AS expectedCashMinor,
  s.counted_cash_minor AS countedCashMinor, s.variance_minor AS varianceMinor, s.note,
  u.display_name AS openedByName`;

const SQL = {
  open: 'SELECT ' + FIELDS + " FROM shifts s JOIN users u ON u.id = s.opened_by WHERE s.status = 'open'",
  byId: 'SELECT ' + FIELDS + ' FROM shifts s JOIN users u ON u.id = s.opened_by WHERE s.id = ?',
};

export function shiftsRepository(db) {
  const open = db.prepare(SQL.open);
  const byId = db.prepare(SQL.byId);
  const insert = db.prepare(
    `INSERT INTO shifts (status, opened_by, opened_at, starting_float_minor) VALUES ('open', ?, ?, ?)`,
  );
  const close = db.prepare(
    `UPDATE shifts SET status = 'closed', closed_by = @userId, closed_at = @at,
            expected_cash_minor = @expected, counted_cash_minor = @counted,
            variance_minor = @counted - @expected, note = @note
     WHERE id = @shiftId AND status = 'open'`,
  );
  const totals = db.prepare(
    `SELECT kind, COUNT(*) AS count, SUM(total_minor) AS totalMinor, SUM(tax_minor) AS taxMinor
     FROM sales WHERE shift_id = ? GROUP BY kind`,
  );
  const tenders = db.prepare(
    `SELECT p.method, SUM(p.amount_minor) AS amountMinor
     FROM sales s JOIN payments p ON p.sale_id = s.id
     WHERE s.shift_id = ? GROUP BY p.method`,
  );

  return {
    findOpen: () => open.get(),
    byId: (id) => byId.get(id),
    insert: ({ userId, startingFloatMinor, at }) => insert.run(userId, at, startingFloatMinor).lastInsertRowid,
    close: (args) => close.run(args).changes === 1,
    totals: (shiftId) => totals.all(shiftId),
    tenders: (shiftId) => tenders.all(shiftId),
  };
}
