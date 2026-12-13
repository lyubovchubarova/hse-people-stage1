import { DatabaseSync } from "node:sqlite";

import { readFileSync, readdirSync } from "node:fs";

export function database(path = ":memory:") {
  const sqlite = new DatabaseSync(path);
  if (
    !sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'people_members'",
      )
      .get()
  )
    for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
      .filter((x) => x.endsWith(".sql"))
      .sort())
      sqlite.exec(
        readFileSync(new URL("../drizzle/" + name, import.meta.url), "utf8"),
      );
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...v) {
          values = v;
          return this;
        },
        async first() {
          return stmt.get(...values) || null;
        },
        async all() {
          return {
            results: stmt.all(...values),
          };
        },
        async run() {
          const r = stmt.run(...values);
          return {
            success: true,
            meta: {
              changes: Number(r.changes),
            },
          };
        },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const stmt of statements) out.push(await stmt.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    close() {
      sqlite.close();
    },
  };
  return db;
}
