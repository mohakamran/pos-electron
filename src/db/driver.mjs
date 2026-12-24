// The only module that imports a SQLite driver (enforced by ESLint).
//
// To add encryption at rest: install `better-sqlite3-multiple-ciphers`, change
// this import, and issue the `key` pragma as the first statement below. The
// API is identical, so repositories, services, IPC and UI stay untouched.
import Database from 'better-sqlite3';

export function openDatabase(filename) {
  const db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  // WAL defaults to synchronous=NORMAL in this build, which can lose the last
  // commits on power failure. A completed sale must survive that.
  db.pragma('synchronous = FULL');
  // macOS fsync() does not flush the drive cache unless this is on.
  db.pragma('fullfsync = ON');
  db.pragma('trusted_schema = OFF');
  return db;
}
