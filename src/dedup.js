import initSqlJs from "sql.js";
import fs from "fs";

const SQL_INIT = initSqlJs();

export async function createStore(dbPath) {
  const SQL = await SQL_INIT;
  let db;
  if (dbPath === ":memory:" || !fs.existsSync(dbPath)) {
    db = new SQL.Database();
  } else {
    const buf = fs.readFileSync(dbPath);
    db = new SQL.Database(buf);
  }

  db.run(`CREATE TABLE IF NOT EXISTS incidents (
    fingerprint TEXT PRIMARY KEY,
    service_id TEXT,
    source TEXT,
    message TEXT,
    count INTEGER,
    status TEXT DEFAULT 'pending',
    pr_url TEXT,
    first_seen TEXT,
    last_seen TEXT
  )`);

  function save() {
    if (dbPath !== ":memory:") {
      fs.writeFileSync(dbPath, Buffer.from(db.export()));
    }
  }

  return {
    db,
    isKnown(fingerprint, dedupHours) {
      const cutoff = new Date(Date.now() - dedupHours * 3600 * 1000).toISOString();
      const res = db.exec(
        "SELECT 1 FROM incidents WHERE fingerprint = ? AND last_seen >= ?",
        [fingerprint, cutoff],
      );
      return res.length > 0 && res[0].values.length > 0;
    },
    markSeen(fingerprint, { serviceId, source, message, count }) {
      const now = new Date().toISOString();
      db.run(
        `INSERT INTO incidents (fingerprint, service_id, source, message, count, first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(fingerprint) DO UPDATE SET last_seen = excluded.last_seen, count = excluded.count`,
        [fingerprint, serviceId, source, message, count, now, now],
      );
      save();
    },
    updateStatus(fingerprint, status, prUrl = null) {
      db.run(
        "UPDATE incidents SET status = ?, pr_url = ? WHERE fingerprint = ?",
        [status, prUrl, fingerprint],
      );
      save();
    },
    listIncidents(limit = 50) {
      const res = db.exec(
        "SELECT * FROM incidents ORDER BY last_seen DESC LIMIT ?", [limit],
      );
      if (!res.length) return [];
      const [{ columns, values }] = res;
      return values.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
    },
  };
}
