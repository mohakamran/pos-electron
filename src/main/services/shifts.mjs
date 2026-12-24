import { AppError } from '../../shared/errors.mjs';

export function shiftsService({ store, now }) {
  const timestamp = () => new Date(now()).toISOString();

  function tenderTotals(shiftId) {
    const totals = { cash: 0, card: 0, qr: 0 };
    for (const row of store.shifts.tenders(shiftId)) totals[row.method] = row.amountMinor;
    return totals;
  }

  const expectedCash = (shift) => shift.startingFloatMinor + tenderTotals(shift.id).cash;

  function summarize(shift) {
    const byKind = Object.fromEntries(store.shifts.totals(shift.id).map((row) => [row.kind, row]));
    const get = (kind) => byKind[kind] ?? { count: 0, totalMinor: 0, taxMinor: 0 };
    const kinds = [get('sale'), get('refund'), get('void')];
    return {
      ...shift,
      expectedCashMinor: shift.status === 'closed' ? shift.expectedCashMinor : expectedCash(shift),
      tenders: tenderTotals(shift.id),
      saleCount: kinds[0].count,
      salesMinor: kinds[0].totalMinor,
      reversalCount: kinds[1].count + kinds[2].count,
      reversalsMinor: kinds[1].totalMinor + kinds[2].totalMinor,
      netMinor: kinds.reduce((sum, k) => sum + k.totalMinor, 0),
      taxMinor: kinds.reduce((sum, k) => sum + k.taxMinor, 0),
    };
  }

  return {
    expectedCash,
    current: () => {
      const shift = store.shifts.findOpen();
      return shift ? summarize(shift) : null;
    },
    open: (actor, { startingFloatMinor }) =>
      store.transact(() => {
        if (store.shifts.findOpen()) throw new AppError('SHIFT_ALREADY_OPEN', 'A shift is already open.');
        const at = timestamp();
        const id = store.shifts.insert({ userId: actor.id, startingFloatMinor, at });
        store.audit({
          userId: actor.id, action: 'shift.open', entity: 'shift', entityId: id, detail: { startingFloatMinor }, at,
        });
        return summarize(store.shifts.byId(id));
      }),
    close: (actor, { shiftId, countedCashMinor, note }) =>
      store.transact(() => {
        const shift = store.shifts.findOpen();
        if (shift?.id !== shiftId) throw new AppError('NO_OPEN_SHIFT', 'That shift is not open.');
        const at = timestamp();
        // Computed inside the transaction so a sale cannot land in between.
        const expected = expectedCash(shift);
        store.shifts.close({ shiftId, userId: actor.id, at, expected, counted: countedCashMinor, note });
        store.audit({
          userId: actor.id,
          action: 'shift.close',
          entity: 'shift',
          entityId: shiftId,
          detail: { expected, counted: countedCashMinor, variance: countedCashMinor - expected },
          at,
        });
        return summarize(store.shifts.byId(shiftId));
      }),
  };
}
