import { productsRepository } from './products.mjs';
import { reportsRepository } from './reports.mjs';
import { salesRepository } from './sales.mjs';
import { shiftsRepository } from './shifts.mjs';
import { usersRepository } from './users.mjs';

/** Everything services may do with storage. Services never see the driver. */
export function createStore(db) {
  const addAudit = db.prepare(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  return {
    products: productsRepository(db),
    reports: reportsRepository(db),
    sales: salesRepository(db),
    shifts: shiftsRepository(db),
    users: usersRepository(db),
    audit: ({ userId = null, action, entity, entityId = null, detail = {}, at }) =>
      addAudit.run(userId, action, entity, entityId, JSON.stringify(detail), at),
    /**
     * Runs fn in a BEGIN IMMEDIATE transaction: the write lock is taken up
     * front, so reads inside fn cannot be invalidated before its writes.
     * Any throw rolls everything back.
     */
    transact: (fn) => db.transaction(fn).immediate(),
  };
}
