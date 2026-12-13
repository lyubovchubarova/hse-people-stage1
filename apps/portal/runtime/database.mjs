import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  chmodSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
export function openDatabase(dataDir) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  chmodSync(dataDir, 0o700);
  const sqlite = new DatabaseSync(join(dataDir, "people.sqlite"));
  sqlite.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
  );
  chmodSync(join(dataDir, "people.sqlite"), 0o600);
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS runtime_migrations(name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);",
  );
  const directory = new URL("../drizzle/", import.meta.url);
  for (const name of readdirSync(directory)
    .filter((x) => x.endsWith(".sql"))
    .sort())
    if (
      !sqlite
        .prepare("SELECT name FROM runtime_migrations WHERE name=?")
        .get(name)
    ) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        sqlite.exec(readFileSync(new URL(name, directory), "utf8"));
        sqlite
          .prepare("INSERT INTO runtime_migrations VALUES(?,?)")
          .run(name, Date.now());
        sqlite.exec("COMMIT");
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    }
  sqlite.exec(`CREATE TABLE IF NOT EXISTS runtime_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS runtime_accounts(member_id TEXT PRIMARY KEY REFERENCES people_members(id),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS runtime_sessions(token_hash TEXT PRIMARY KEY,member_id TEXT,csrf TEXT NOT NULL,expires_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS runtime_jobs(id TEXT PRIMARY KEY,request_id TEXT NOT NULL,principal_id TEXT NOT NULL,request_version INTEGER NOT NULL,snapshot_hash TEXT NOT NULL,snapshot_json TEXT NOT NULL,mode TEXT NOT NULL,status TEXT NOT NULL,result_json TEXT,error TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS runtime_jobs_principal ON runtime_jobs(principal_id,status);
 CREATE TABLE IF NOT EXISTS runtime_agent_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,job_id TEXT NOT NULL,principal_id TEXT NOT NULL,event_json TEXT NOT NULL,created_at INTEGER NOT NULL);`);
  if (
    !sqlite
      .prepare("PRAGMA table_info(runtime_jobs)")
      .all()
      .some((column) => column.name === "lease_expires")
  )
    sqlite.exec(
      "ALTER TABLE runtime_jobs ADD COLUMN lease_expires INTEGER NOT NULL DEFAULT 0",
    );
  const db = {
    sqlite,
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...v) {
          values = v.map((x) => (x === undefined ? null : x));
          return this;
        },
        first() {
          return stmt.get(...values) || null;
        },
        all() {
          return { results: stmt.all(...values) };
        },
        run() {
          const r = stmt.run(...values);
          return { success: true, meta: { changes: Number(r.changes) } };
        },
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map((stmt) => stmt.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    transaction(fn) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = fn();
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    close() {
      sqlite.close();
    },
  };
  return db;
}
