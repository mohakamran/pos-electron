export function usersRepository(db) {
  const listActive = db.prepare(
    `SELECT id, display_name AS displayName, role FROM users WHERE is_active = 1 ORDER BY display_name`,
  );
  const byId = db.prepare(
    `SELECT id, display_name AS displayName, role FROM users WHERE id = ? AND is_active = 1`,
  );
  const credentials = db.prepare(
    `SELECT id, pin_salt AS salt, pin_hash AS hash, failed_attempts AS failedAttempts,
            locked_until AS lockedUntil
     FROM users WHERE id = ? AND is_active = 1`,
  );
  const setFailures = db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?');

  return {
    listActive: () => listActive.all(),
    byId: (id) => byId.get(id),
    credentials: (id) => credentials.get(id),
    setFailures: (id, count, lockedUntil) => setFailures.run(count, lockedUntil, id),
  };
}
