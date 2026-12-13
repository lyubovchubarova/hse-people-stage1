import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./d1.mjs";
import { handleApi } from "../server/portal.mjs";
import { Store } from "../server/store.mjs";

async function setup() {
  const db = database();
  const call =
    (actor = "owner") =>
    async (path = "/me", method = "GET", body) => {
      const response = await handleApi(
        new Request("https://people.test/api" + path, {
          method,
          headers: {
            "content-type": "application/json",
            origin: "https://people.test",
            "oai-authenticated-user-id": "owner-subject",
            "oai-authenticated-user-email": "owner@example.test",
            ...(actor === "owner" ? {} : { cookie: "people_preview=" + actor }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
        db,
      );
      return { status: response.status, data: await response.json() };
    };
  await call()();
  return { db, call };
}
async function seedState(db, id, status) {
  const row = await db
    .prepare("SELECT data FROM people_records WHERE id=?")
    .bind(id)
    .first();
  const r = JSON.parse(row.data);
  r.status = status;
  await db
    .prepare("UPDATE people_records SET data=? WHERE id=?")
    .bind(JSON.stringify(r), id)
    .run();
  return r;
}

test("coordinator corrects structured fields with reason; stable principal and actor are audited", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  let r = (await api("/requests/REL-1002")).data;
  const changed = await api("/requests/" + r.id + "/actions", "POST", {
    action: "update_fields",
    version: r.version,
    fields: { to_city: "Сочи" },
    comment: "Уточнение принимающего дивизиона",
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.data.to_city, "Сочи");
  const events = (await call()("/audit")).data.events;
  const event = events.find((e) => e.target === r.id);
  assert.equal(event.actor_id, "coord-1");
  assert.equal(event.principal_id, "owner");
  assert.equal(event.version_before, 1);
  assert.equal(event.version_after, 2);
  assert.equal(event.outcome, "success");
  db.close();
});

test("coordinator cannot silently change fields or change them beyond P2", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  assert.equal(
    (
      await api("/requests/REL-1002/actions", "POST", {
        action: "update_fields",
        version: 1,
        fields: { to_city: "Сочи" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api("/requests/REL-1004/actions", "POST", {
        action: "update_fields",
        version: 1,
        fields: { to_city: "Сочи" },
        comment: "x",
      })
    ).status,
    403,
  );
  db.close();
});

test("state and audit roll back together when audit insertion fails; stale save creates no audit", async () => {
  const { db } = await setup();
  const store = new Store(db);
  const r = await store.record("REL-1002", "request");
  const before = await store.all("SELECT * FROM people_audit");
  await db
    .prepare(
      "CREATE TRIGGER audit_fail BEFORE INSERT ON people_audit BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run();
  await assert.rejects(
    store.save(
      "request",
      { ...r, to_city: "Rollback" },
      r.version,
      { id: "coord-1", name: "Same name" },
      "change",
    ),
  );
  assert.equal((await store.record(r.id, "request")).to_city, r.to_city);
  await db.prepare("DROP TRIGGER audit_fail").run();
  await assert.rejects(
    store.save(
      "request",
      { ...r, to_city: "stale" },
      0,
      { id: "coord-1", name: "Same name" },
      "stale",
    ),
  );
  assert.equal(
    (await store.all("SELECT * FROM people_audit")).length,
    before.length,
  );
  db.close();
});

test("signature matrix separates statement and agreement and denies unrelated signer", async () => {
  const { db, call } = await setup();
  let r = (await call("mgr-old")("/requests/REL-1004")).data;
  assert.ok(
    r.signature_requirements.some(
      (s) => s.document_kind === "statement" && s.signer_role === "old_manager",
    ),
  );
  assert.ok(
    r.signature_requirements.some(
      (s) => s.document_kind === "agreement" && s.signer_role === "old_manager",
    ),
  );
  const agreement = r.documents.find((d) => d.kind === "agreement");
  assert.equal(
    (
      await call("director")("/requests/" + r.id + "/actions", "POST", {
        action: "register_document_signature",
        version: r.version,
        document_id: agreement.id,
        signer_role: "old_manager",
      })
    ).status,
    403,
  );
  let result = await call("mgr-old")("/requests/" + r.id + "/actions", "POST", {
    action: "register_document_signature",
    version: r.version,
    document_id: r.documents.find((d) => d.kind === "statement").id,
    signer_role: "old_manager",
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.status, "management_approvals");
  assert.equal(result.data.signature_evidence.length, 1);
  assert.equal(result.data.signature_evidence[0].document_kind, "statement");
  db.close();
});

test("replacing agreement invalidates its signatures without erasing evidence", async () => {
  const { db, call } = await setup();
  let r = (
    await call("mgr-old")("/requests/REL-1004/actions", "POST", {
      action: "approve",
      version: 1,
    })
  ).data;
  assert.equal(r.signature_evidence.length, 2);
  const result = await call("coord-1")(
    "/requests/" + r.id + "/documents",
    "POST",
    {
      kind: "agreement",
      filename: "new.txt",
      content: "relocation corrected",
      version: r.version,
    },
  );
  assert.equal(result.status, 200);
  assert.ok(
    result.data.signature_evidence.find((e) => e.document_kind === "agreement")
      .invalidated_at,
  );
  assert.equal(result.data.status, "coordinator_document_review");
  db.close();
});

test("original custody and employee copy are explicit and mandatory before sending signed scans", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  let r = await seedState(db, "REL-1005", "coordinator_signatures");
  for (const kind of ["signed_statement", "signed_agreement"]) {
    r = (
      await api("/requests/" + r.id + "/documents", "POST", {
        kind,
        filename: kind + ".txt",
        content: "external scan",
        version: r.version,
      })
    ).data;
  }
  assert.equal(
    (
      await api("/requests/" + r.id + "/actions", "POST", {
        action: "register_signatures",
        version: r.version,
      })
    ).status,
    400,
  );
  const saved = await api("/requests/" + r.id + "/actions", "POST", {
    action: "register_originals",
    version: r.version,
    custody: {
      originals_retained: true,
      employee_copy_delivered: true,
      scans_sent_to_accounting: true,
    },
    comment: "Оригиналы у координатора, копия выдана",
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.original_custody.registered_by, "coord-1");
  assert.ok(saved.data.original_custody.document_ids.length >= 2);
  assert.equal(
    (
      await api("/requests/" + r.id + "/actions", "POST", {
        action: "register_signatures",
        version: saved.data.version,
      })
    ).status,
    200,
  );
  db.close();
});

test("policy metadata identifies teaching sources and unknown original regulation", async () => {
  const { db, call } = await setup();
  const p = await call("coord-1")("/policy");
  assert.equal(p.status, 200);
  assert.equal(p.data.policy.educational, true);
  assert.equal(p.data.policy.corporate_regulation_supplied, false);
  assert.equal(p.data.policy.templates.length, 2);
  db.close();
});

test("operational CSV is staged, explicitly reconciled and participates in reports with provenance", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  const csv =
    "request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks\nREL-1002,emp-1,Технологии,2026-12-10,2027-03-09,9000000\n";
  let imported = await api("/report-imports", "POST", {
    filename: "operational.csv",
    as_of: "2026-12-13",
    csv,
  });
  assert.equal(imported.status, 200);
  assert.equal(imported.data.import.status, "staged");
  assert.equal(imported.data.import.conflicts.length, 1);
  const id = imported.data.import.id;
  assert.equal(
    (
      await api("/report-imports/" + id + "/accept", "POST", {
        version: 1,
        decisions: [],
      })
    ).status,
    400,
  );
  const accepted = await api("/report-imports/" + id + "/accept", "POST", {
    version: 1,
    decisions: [{ row: 2, resolution: "operational" }],
  });
  assert.equal(accepted.status, 200);
  const report = await api("/reports?from=2026-12-10&to=2026-12-10");
  assert.equal(report.status, 200);
  const row = report.data.housing.find((r) => r.request_id === "REL-1002");
  assert.equal(row.amount_kopecks, 290323);
  assert.equal(row.source.import_id, id);
  assert.ok(report.data.people_count <= report.data.request_count);
  assert.equal(
    (
      await api("/report-imports/" + id + "/accept", "POST", {
        version: 1,
        decisions: [{ row: 2, resolution: "operational" }],
      })
    ).status,
    409,
  );
  assert.equal(
    (await api("/requests/REL-1002")).data.rent_monthly_kopecks,
    4600000,
  );
  db.close();
});

test("CSV unknown IDs and foreign scope are errors and never accepted", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  const csv =
    "request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks\nREL-1002,unknown,Технологии,2026-12-10,2027-03-09,9000\n";
  const r = await api("/report-imports", "POST", {
    filename: "bad.csv",
    as_of: "2026-12-13",
    csv,
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.import.errors.length, 1);
  assert.equal(
    (
      await api("/report-imports/" + r.data.import.id + "/accept", "POST", {
        version: 1,
        decisions: [],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("emp-1")("/report-imports", "POST", {
        filename: "bad.csv",
        as_of: "2026-12-13",
        csv,
      })
    ).status,
    403,
  );
  db.close();
});

test("employee update rolls back if audit fails", async () => {
  const { db, call } = await setup();
  await db
    .prepare(
      "CREATE TRIGGER audit_fail BEFORE INSERT ON people_audit BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run();
  assert.equal(
    (await call()("/employees/emp-1", "PATCH", { city: "Rollback" })).status,
    500,
  );
  assert.equal(
    (await call()("/employees")).data.employees.find((x) => x.id === "emp-1")
      .city,
    "Казань",
  );
  db.close();
});

test("explicit document signatures advance only after complete per-document matrix", async () => {
  const { db, call } = await setup();
  let r = (await call("mgr-old")("/requests/REL-1004")).data;
  for (const role of ["old_manager", "hr_head", "director"]) {
    const who = {
      old_manager: "mgr-old",
      hr_head: "hr-head",
      director: "director",
    }[role];
    for (const sig of r.signature_requirements.filter(
      (x) => x.signer_role === role,
    )) {
      const response = await call(who)(
        "/requests/" + r.id + "/actions",
        "POST",
        {
          action: "register_document_signature",
          version: r.version,
          document_id: sig.document_id,
          signer_role: role,
        },
      );
      assert.equal(response.status, 200);
      r = response.data;
    }
  }
  assert.equal(r.status, "employee_signing");
  assert.equal(r.signature_requirements.filter((x) => x.present).length, 4);
  for (const sig of r.signature_requirements.filter(
    (x) => x.signer_role === "employee",
  )) {
    const response = await call("emp-4")(
      "/requests/" + r.id + "/actions",
      "POST",
      {
        action: "register_document_signature",
        version: r.version,
        document_id: sig.document_id,
        signer_role: "employee",
      },
    );
    assert.equal(response.status, 200);
    r = response.data;
  }
  assert.equal(r.status, "coordinator_signatures");
  db.close();
});

test("CSV duplicate rows and formula-like numeric values are rejected as data errors", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  const header =
    "request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks\n";
  for (const csv of [
    header + "REL-1002,emp-1,Технологии,2026-12-10,2027-03-09,=1+1\n",
    header +
      "REL-1002,emp-1,Технологии,2026-12-10,2027-03-09,100\nREL-1002,emp-1,Технологии,2026-12-10,2027-03-09,100\n",
  ]) {
    const x = await api("/report-imports", "POST", {
      filename: "bad.csv",
      as_of: "2026-12-13",
      csv,
    });
    assert.equal(x.status, 200);
    assert.ok(x.data.import.errors.length > 0);
  }
  db.close();
});

test("seeded late-stage scenarios contain explicit external signature evidence", async () => {
  const { db, call } = await setup();
  const r = (await call("coord-1")("/requests/REL-1005")).data;
  assert.equal(
    r.signature_requirements.filter(
      (x) => ["statement", "agreement"].includes(x.document_kind) && x.present,
    ).length,
    6,
  );
  db.close();
});

test("scan upload audit failure preserves recovery intent if blob compensation fails", async () => {
  const { db } = await setup();
  const bucket = {
    data: new Map(),
    async put(k, v) {
      this.data.set(k, v);
    },
    async delete() {
      throw new Error("storage offline");
    },
  };
  await db
    .prepare(
      "CREATE TRIGGER audit_fail BEFORE INSERT ON people_audit BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run();
  const r = await handleApi(
    new Request("https://people.test/api/requests/REL-1002/documents", {
      method: "POST",
      headers: {
        origin: "https://people.test",
        "content-type": "application/json",
        "oai-authenticated-user-id": "owner-subject",
        "oai-authenticated-user-email": "owner@example.test",
        cookie: "people_preview=coord-1",
      },
      body: JSON.stringify({
        kind: "statement",
        filename: "scan.pdf",
        mime: "application/pdf",
        content_base64: btoa("%PDF-1.4\nsynthetic"),
        version: 1,
      }),
    }),
    db,
    bucket,
  );
  assert.equal(r.status, 500);
  assert.equal(bucket.data.size, 1);
  const intents = (await db.prepare("SELECT * FROM people_file_intents").all())
    .results;
  assert.equal(intents.length, 1);
  assert.equal(intents[0].state, "pending");
  const { reconcileFileIntents } = await import("../server/files.mjs");
  bucket.delete = async (k) => bucket.data.delete(k);
  const result = await reconcileFileIntents(db, bucket);
  assert.equal(result.removed, 1);
  assert.equal(bucket.data.size, 0);
  db.close();
});

test("CSV acceptance rejects a stale request snapshot and never overwrites source state", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  const csv =
    "request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks\nREL-1002,emp-1,Технологии,2026-12-10,2027-03-09,9000000\n";
  const item = (
    await api("/report-imports", "POST", {
      filename: "op.csv",
      as_of: "2026-12-13",
      csv,
    })
  ).data.import;
  assert.equal(
    (
      await api("/requests/REL-1002/actions", "POST", {
        action: "update_fields",
        version: 1,
        fields: { to_city: "Сочи" },
        comment: "Уточнение",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("/report-imports/" + item.id + "/accept", "POST", {
        version: 1,
        decisions: [{ row: 2, resolution: "operational" }],
      })
    ).status,
    409,
  );
  assert.equal((await api("/report-imports")).data.imports[0].status, "staged");
  db.close();
});

test("CSV report counts distinct stable member IDs, not requests or identical names", async () => {
  const { db, call } = await setup();
  const r = await seedState(db, "REL-1002", "coordinator_review");
  const row = await db
    .prepare("SELECT data FROM people_records WHERE id=?")
    .bind("REL-1003")
    .first();
  const other = JSON.parse(row.data);
  other.employee_name = r.employee_name;
  other.start_date = r.start_date;
  other.end_date = r.end_date;
  await db
    .prepare("UPDATE people_records SET data=? WHERE id=?")
    .bind(JSON.stringify(other), other.id)
    .run();
  const report = (
    await call("coord-1")("/reports?from=2026-12-10&to=2026-12-10")
  ).data;
  assert.ok(report.people_count < report.request_count);
  assert.ok(
    !report.overlap_warnings.some(
      (x) =>
        x.request_ids.includes("REL-1002") &&
        x.request_ids.includes("REL-1003"),
    ),
  );
  db.close();
});

test("file-intent admission is bounded before blob allocation", async () => {
  const { db } = await setup();
  for (let i = 0; i < 128; i++)
    await db
      .prepare("INSERT INTO people_file_intents VALUES (?,?,?,'pending',?)")
      .bind("stale/" + i, "missing", "doc", "2026-01-01")
      .run();
  let puts = 0;
  const bucket = {
    async put() {
      puts++;
    },
    async delete() {},
  };
  const response = await handleApi(
    new Request("https://people.test/api/requests/REL-1002/documents", {
      method: "POST",
      headers: {
        origin: "https://people.test",
        "content-type": "application/json",
        "oai-authenticated-user-id": "owner-subject",
        "oai-authenticated-user-email": "owner@example.test",
        cookie: "people_preview=coord-1",
      },
      body: JSON.stringify({
        kind: "statement",
        filename: "a.pdf",
        mime: "application/pdf",
        content_base64: btoa("%PDF-1.4\nexample"),
        version: 1,
      }),
    }),
    db,
    bucket,
  );
  assert.equal(response.status, 503);
  assert.equal(puts, 0);
  db.close();
});

test("management return invalidates prior document signatures before renewed review", async () => {
  const { db, call } = await setup();
  let r = (
    await call("mgr-old")("/requests/REL-1004/actions", "POST", {
      action: "approve",
      version: 1,
    })
  ).data;
  assert.equal(r.signature_evidence.filter((x) => !x.invalidated_at).length, 2);
  r = (
    await call("director")("/requests/REL-1004/actions", "POST", {
      action: "return_to_review",
      version: r.version,
      comment: "Проверить основание и даты",
    })
  ).data;
  assert.equal(r.status, "coordinator_review");
  assert.equal(r.signature_evidence.filter((x) => !x.invalidated_at).length, 0);
  db.close();
});

test("CSV acceptance version guard is atomic with import state and audit", async () => {
  const { db, call } = await setup();
  const api = call("coord-1");
  const csv =
    "request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks\nREL-1002,emp-1,Технологии,2026-12-10,2027-03-09,9000000\n";
  const item = (
    await api("/report-imports", "POST", {
      filename: "op.csv",
      as_of: "2026-12-13",
      csv,
    })
  ).data.import;
  const batch = db.batch.bind(db);
  let inject = true;
  db.batch = async (statements) => {
    if (inject) {
      inject = false;
      const row = await db
        .prepare("SELECT data FROM people_records WHERE id=?")
        .bind("REL-1002")
        .first();
      const r = JSON.parse(row.data);
      r.version++;
      await db
        .prepare("UPDATE people_records SET version=?,data=? WHERE id=?")
        .bind(r.version, JSON.stringify(r), r.id)
        .run();
    }
    return batch(statements);
  };
  assert.equal(
    (
      await api("/report-imports/" + item.id + "/accept", "POST", {
        version: 1,
        decisions: [{ row: 2, resolution: "operational" }],
      })
    ).status,
    409,
  );
  assert.equal((await api("/report-imports")).data.imports[0].status, "staged");
  db.close();
});

test("coordinator corrects P2 fields after HR returns a preparation question", async () => {
  const { db, call } = await setup();
  let r = (
    await call("hr-1")("/requests/REL-1003/actions", "POST", {
      action: "return_to_coordinator",
      version: 1,
      comment: "Уточните даты",
    })
  ).data;
  const answer = await call("coord-1")(
    "/requests/" + r.id + "/actions",
    "POST",
    {
      action: "update_fields",
      version: r.version,
      fields: { to_city: "Сочи" },
      comment: "Исправлен город по вопросу HR",
    },
  );
  assert.equal(answer.status, 200);
  assert.equal(answer.data.to_city, "Сочи");
  assert.equal(answer.data.status, "coordinator_questions");
  db.close();
});

test("concurrent unrelated employee PATCH cannot undo suspension", async () => {
  const { db, call } = await setup();
  const admin = call();
  const results = await Promise.all([
    admin("/employees/emp-1", "PATCH", { status: "suspended" }),
    admin("/employees/emp-1", "PATCH", {
      title: "Synthetic unrelated title change",
    }),
  ]);
  assert.deepEqual(
    results.map((x) => x.status),
    [200, 200],
  );
  const member = await db
    .prepare("SELECT status,title FROM people_members WHERE id=?")
    .bind("emp-1")
    .first();
  assert.equal(member.status, "suspended");
  assert.equal(member.title, "Synthetic unrelated title change");
  db.close();
});

async function secondRealAdmin(db, admin) {
  const identity = {
    id: "second-admin-subject",
    email: "second-admin@example.test",
  };
  const created = await admin("/employees", "POST", {
    name: "Second synthetic admin",
    email: identity.email,
    role: "admin",
    department: "HR",
    title: "Admin",
    city: "Москва",
  });
  assert.equal(created.status, 200);
  const api = async (path, method = "GET", body) => {
    const response = await handleApi(
      new Request("https://people.test/api" + path, {
        method,
        headers: {
          origin: "https://people.test",
          "content-type": "application/json",
          "oai-authenticated-user-id": identity.id,
          "oai-authenticated-user-email": identity.email,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      db,
    );
    return { status: response.status, data: await response.json() };
  };
  const token = new URL(created.data.invitation_url).searchParams.get("token");
  assert.equal(
    (await api("/invitations/accept", "POST", { token })).status,
    200,
  );
  return { api, id: created.data.employee.id };
}

test("concurrent last two real admins cannot suspend each other", async () => {
  const { db, call } = await setup();
  const admin = call();
  const second = await secondRealAdmin(db, admin);
  const results = await Promise.all([
    admin("/employees/" + second.id, "PATCH", { status: "suspended" }),
    second.api("/employees/owner", "PATCH", { status: "suspended" }),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 403]);
  const count = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM people_members WHERE role='admin' AND status='active' AND is_demo=0 AND subject IS NOT NULL",
    )
    .first();
  assert.equal(count.n, 1);
  db.close();
});

test("concurrent last two real admins cannot demote each other", async () => {
  const { db, call } = await setup();
  const admin = call();
  const second = await secondRealAdmin(db, admin);
  const results = await Promise.all([
    admin("/employees/" + second.id, "PATCH", { role: "employee" }),
    second.api("/employees/owner", "PATCH", { role: "employee" }),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 403]);
  const count = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM people_members WHERE role='admin' AND status='active' AND is_demo=0 AND subject IS NOT NULL",
    )
    .first();
  assert.equal(count.n, 1);
  db.close();
});

test("HR PATCH rechecks target role in transaction after concurrent promotion", async () => {
  const { db, call } = await setup();
  const batch = db.batch.bind(db);
  let inject = true;
  db.batch = async (statements) => {
    if (inject) {
      inject = false;
      await db
        .prepare("UPDATE people_members SET role='admin' WHERE id='emp-1'")
        .run();
    }
    return batch(statements);
  };
  const result = await call("hr-1")("/employees/emp-1", "PATCH", {
    title: "HR should not edit admin",
  });
  assert.equal(result.status, 403);
  const member = await db
    .prepare("SELECT role,title FROM people_members WHERE id='emp-1'")
    .first();
  assert.equal(member.role, "admin");
  assert.notEqual(member.title, "HR should not edit admin");
  db.close();
});
