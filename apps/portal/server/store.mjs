import { demoMembers, demoRecords } from "./seed.mjs";

import { now, requireThat, uid } from "./workflow.mjs";

const batches = new WeakMap();

export class Store {
  constructor(db) {
    this.db = db;
  }
  async one(sql, ...values) {
    return this.db
      .prepare(sql)
      .bind(...values)
      .first();
  }
  async all(sql, ...values) {
    return (
      await this.db
        .prepare(sql)
        .bind(...values)
        .all()
    ).results;
  }
  async run(sql, ...values) {
    return this.db
      .prepare(sql)
      .bind(...values)
      .run();
  }
  memberInsert(m) {
    const keys = [
      "id",
      "subject",
      "email",
      "name",
      "role",
      "department",
      "title",
      "city",
      "status",
      "manager_id",
      "start_date",
      "is_demo",
      "invitation_hash",
      "invitation_expires",
      "created_at",
    ];
    return this.db
      .prepare(
        `INSERT OR IGNORE INTO people_members (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
      )
      .bind(...keys.map((k) => m[k] ?? null));
  }
  recordInsert(r) {
    return this.db
      .prepare(
        "INSERT OR IGNORE INTO people_records (id,kind,owner_id,department,version,data) VALUES (?,?,?,?,?,?)",
      )
      .bind(
        r.data.id,
        r.kind,
        r.owner_id,
        r.department,
        r.data.version || 1,
        JSON.stringify(r.data),
      );
  }
  async initialize(identity) {
    if (await this.one("SELECT id FROM people_members WHERE id = ?", "owner"))
      return;
    const owner = {
      id: "owner",
      subject: identity.id,
      email: identity.email,
      name: identity.name || "Владелец портала",
      role: "admin",
      department: "HR",
      title: "Администратор People",
      city: "Москва",
      status: "active",
      is_demo: 0,
      created_at: now(),
    };
    const members = demoMembers();
    await this.db.batch([
      this.memberInsert(owner),
      ...members.map((m) => this.memberInsert(m)),
      ...demoRecords(members, owner).map((r) => this.recordInsert(r)),
    ]);
  }
  async members() {
    return this.all("SELECT * FROM people_members ORDER BY name");
  }
  async member(id) {
    return this.one("SELECT * FROM people_members WHERE id = ?", id);
  }
  async record(id, kind) {
    const row = await this.one(
      "SELECT * FROM people_records WHERE id = ? AND kind = ?",
      id,
      kind,
    );
    requireThat(row, 404, "Запись не найдена");
    return JSON.parse(row.data);
  }
  async records(kind) {
    return (
      await this.all(
        "SELECT data FROM people_records WHERE kind = ? ORDER BY id DESC",
        kind,
      )
    ).map((x) => JSON.parse(x.data));
  }
  async insertRecord(kind, data, owner_id, department) {
    await this.recordInsert({
      kind: kind,
      data: data,
      owner_id: owner_id,
      department: department,
    }).run();
  }
  async batch(statements) {
    const previous = batches.get(this.db) || Promise.resolve();
    const current = previous
      .catch(() => {})
      .then(() => this.db.batch(statements));
    batches.set(this.db, current);
    try {
      return await current;
    } finally {
      if (batches.get(this.db) === current) batches.delete(this.db);
    }
  }
  auditStatement(
    actor,
    action,
    target,
    before = null,
    after = null,
    predicate = "1",
    predicateArgs = [],
  ) {
    return this.db
      .prepare(
        "INSERT INTO people_audit (id,actor,action,target,timestamp,actor_id,principal_id,version_before,version_after,outcome) SELECT ?,?,?,?,?,?,?,?,?,? WHERE " +
          predicate,
      )
      .bind(
        uid("AUD-"),
        actor.name,
        action,
        target,
        now(),
        actor.id,
        this.principal?.id || actor.id,
        before,
        after,
        "success",
        ...predicateArgs,
      );
  }
  async mutate(statement, actor, action, target) {
    const result = await this.batch([
      statement,
      this.auditStatement(actor, action, target, null, null, "changes() = 1"),
    ]);
    return result[0];
  }
  async createRecord(kind, data, owner_id, department, actor, action) {
    const result = await this.mutate(
      this.recordInsert({ kind, data, owner_id, department }),
      actor,
      action,
      data.id,
    );
    requireThat(result.meta.changes === 1, 409, "Запись уже существует");
  }
  async save(kind, r, old, actor, action, guards = []) {
    r.version = old + 1;
    const guardSQL = guards.length
      ? " AND NOT EXISTS (SELECT 1 FROM json_each(?) AS requirements LEFT JOIN people_records AS guarded ON guarded.id=json_extract(requirements.value,'$.id') WHERE guarded.version IS NULL OR guarded.version != json_extract(requirements.value,'$.version'))"
      : "";
    const guardArgs = guards.length ? [JSON.stringify(guards)] : [];
    // Both statements execute in one transaction. Audit failure rolls back state;
    // a stale predicate inserts no audit and changes no state.
    const result = await this.batch([
      this.auditStatement(
        actor,
        action,
        r.id,
        old,
        r.version,
        "EXISTS (SELECT 1 FROM people_records WHERE id=? AND kind=? AND version=?)" +
          guardSQL,
        [r.id, kind, old, ...guardArgs],
      ),
      this.db
        .prepare(
          "UPDATE people_records SET version=?, data=? WHERE id=? AND kind=? AND version=?" +
            guardSQL,
        )
        .bind(r.version, JSON.stringify(r), r.id, kind, old, ...guardArgs),
    ]);
    requireThat(
      result[1].meta.changes === 1,
      409,
      "Запись изменилась. Обновите карточку",
    );
    return r;
  }
  async audit(actor, action, target) {
    await this.auditStatement(actor, action, target).run();
  }
}
