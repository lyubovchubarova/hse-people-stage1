import { openDatabase } from "./database.mjs";
import { passwordHash, need } from "./auth.mjs";
import { Store } from "../server/store.mjs";
export const DEMO_PASSWORD = "People-Demo-2027!";
export async function seedDemo({
  dataDir,
  password = DEMO_PASSWORD,
  ifEmpty = false,
} = {}) {
  const db = openDatabase(dataDir);
  try {
    const initialized = db.sqlite
      .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
      .get();
    if (initialized) {
      need(
        ifEmpty && initialized.value === "synthetic-demo",
        409,
        "Данные уже инициализированы",
      );
      return { initialized: true, already_initialized: true };
    }
    const store = new Store(db);
    await store.initialize({
      id: "local:owner",
      email: "admin@example.test",
      name: "Администратор демо",
    });
    const hashed = passwordHash(password);
    db.transaction(() => {
      for (const m of db.sqlite.prepare("SELECT * FROM people_members").all()) {
        db.sqlite
          .prepare("UPDATE people_members SET subject=? WHERE id=?")
          .run("local:" + m.id, m.id);
        db.sqlite
          .prepare("INSERT INTO runtime_accounts VALUES(?,?,?,?)")
          .run(m.id, m.email, hashed, Date.now());
      }
      db.sqlite
        .prepare("INSERT INTO runtime_settings VALUES(?,?)")
        .run("initialized", "synthetic-demo");
    });
    return {
      initialized: true,
      accounts: db.sqlite
        .prepare("SELECT email FROM runtime_accounts")
        .all()
        .map((x) => x.email),
    };
  } finally {
    db.close();
  }
}
export function initAdmin({
  dataDir,
  email,
  password,
  name = "Администратор",
} = {}) {
  const db = openDatabase(dataDir);
  try {
    need(
      !db.sqlite
        .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
        .get(),
      409,
      "Данные уже инициализированы",
    );
    const hashed = passwordHash(password);
    need(
      typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      400,
      "Некорректный email",
    );
    db.transaction(() => {
      db.sqlite
        .prepare(
          `INSERT INTO people_members(id,subject,email,name,role,department,title,city,status,is_demo,created_at) VALUES('owner','local:owner',?,?, 'admin','HR','Администратор','Москва','active',0,?)`,
        )
        .run(email.toLowerCase(), name, new Date().toISOString());
      db.sqlite
        .prepare("INSERT INTO runtime_accounts VALUES(?,?,?,?)")
        .run("owner", email.toLowerCase(), hashed, Date.now());
      db.sqlite
        .prepare("INSERT INTO runtime_settings VALUES(?,?)")
        .run("initialized", "local");
    });
    return { initialized: true };
  } finally {
    db.close();
  }
}
