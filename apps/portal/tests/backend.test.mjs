import { mkdtempSync, rmSync } from "node:fs";

import { tmpdir } from "node:os";

import { join } from "node:path";

import test from "node:test";

import assert from "node:assert/strict";

import { database } from "./d1.mjs";

import { handleApi } from "../server/portal.mjs";

const owner = {
  id: "owner-subject",
  email: "owner@example.test",
};

function session(db, identity = owner, cookie = "", bucket) {
  return async (path = "/me", method = "GET", body) => {
    const headers = {
      "content-type": "application/json",
      origin: "https://people.test",
    };
    if (identity) {
      headers["oai-authenticated-user-id"] = identity.id;
      headers["oai-authenticated-user-email"] = identity.email;
    }
    if (cookie) headers.cookie = cookie;
    const response = await handleApi(
      new Request("https://people.test/api" + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      db,
      bucket,
    );
    let data;
    try {
      data = await response.json();
    } catch {}
    return {
      status: response.status,
      data: data,
      cookie: response.headers.get("set-cookie"),
    };
  };
}

async function setup() {
  const db = database();
  const admin = session(db);
  const me = await admin();
  assert.equal(me.status, 200);
  return {
    db: db,
    admin: admin,
  };
}

async function preview(db, id) {
  const admin = session(db);
  const r = await admin("/preview", "POST", {
    user_id: id,
  });
  assert.equal(r.status, 200);
  return session(db, owner, r.cookie.split(";")[0]);
}

const employeeInput = {
  name: "Дарья Миронова",
  email: "daria@example.test",
  role: "employee",
  department: "Технологии",
  title: "Аналитик",
  city: "Казань",
};

const relocation = {
  kind: "relocation",
  from_city: "Тверь",
  to_city: "Москва",
  start_date: "2030-01-16",
  end_date: "2030-02-14",
  rent_monthly_kopecks: 31e4,
};

async function create(api) {
  const r = await api("/requests", "POST", relocation);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

async function action(api, r, action, comment = "") {
  const result = await api("/requests/" + r.id + "/actions", "POST", {
    action: action,
    comment: comment,
    version: r.version,
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}

async function doc(api, r, kind, content = "Учебный документ relocation") {
  const result = await api("/requests/" + r.id + "/documents", "POST", {
    kind: kind,
    filename: kind + ".txt",
    content: content,
    version: r.version,
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}

test("anonymous identity does not bootstrap; first trusted owner is admin; later stranger cannot join", async () => {
  const db = database();
  const anon = await session(db, null)();
  assert.equal(anon.status, 200);
  assert.equal(anon.data.user, null);
  const admin = await session(db)();
  assert.equal(admin.data.user.role, "admin");
  assert.equal(
    (
      await session(db, {
        id: "stranger",
        email: "stranger@example.test",
      })()
    ).status,
    403,
  );
  assert.equal(JSON.stringify(admin.data).includes("owner-subject"), false);
  db.close();
});

test("invitation binds matching email once and persists across service instances", async () => {
  const { db: db, admin: admin } = await setup();
  const invite = await admin("/employees", "POST", employeeInput);
  assert.equal(invite.status, 200);
  const token = new URL(invite.data.invitation_url).searchParams.get("token");
  assert.ok(token);
  const wrong = session(db, {
    id: "wrong",
    email: "wrong@example.test",
  });
  assert.equal(
    (
      await wrong("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    403,
  );
  const invited = session(db, {
    id: "daria-subject",
    email: "daria@example.test",
  });
  assert.equal(
    (
      await invited("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await invited("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await session(db, {
        id: "daria-subject",
        email: "daria@example.test",
      })()
    ).data.user.name,
    "Дарья Миронова",
  );
  const directory = await admin("/employees");
  assert.equal(JSON.stringify(directory.data).includes(token), false);
  assert.equal(JSON.stringify(directory.data).includes("daria-subject"), false);
  db.close();
});

test("HR cannot grant privileged roles, create cross-department, or change own role", async () => {
  const { db: db } = await setup();
  const hr = await preview(db, "hr-1");
  assert.equal(
    (
      await hr("/employees", "POST", {
        ...employeeInput,
        role: "admin",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await hr("/employees", "POST", {
        ...employeeInput,
        department: "Коммерция",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await hr("/employees/hr-1", "PATCH", {
        role: "admin",
      })
    ).status,
    403,
  );
  assert.equal((await hr("/employees", "POST", employeeInput)).status, 200);
  db.close();
});

test("suspension blocks identity and crafted preview cookie cannot confer admin", async () => {
  const { db: db, admin: admin } = await setup();
  const invite = await admin("/employees", "POST", employeeInput);
  const token = new URL(invite.data.invitation_url).searchParams.get("token");
  const user = session(db, {
    id: "daria",
    email: employeeInput.email,
  });
  await user("/invitations/accept", "POST", {
    token: token,
  });
  const forged = session(
    db,
    {
      id: "daria",
      email: employeeInput.email,
    },
    "people_preview=owner",
  );
  assert.equal((await forged("/audit")).status, 403);
  await admin("/employees/" + invite.data.employee.id, "PATCH", {
    status: "suspended",
  });
  assert.equal((await user()).status, 403);
  assert.equal(
    (
      await admin("/employees/owner", "PATCH", {
        status: "suspended",
      })
    ).status,
    403,
  );
  db.close();
});

test("case11 full route requires document-specific signatures, originals and complete expenses, with stale conflict", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    coord = await preview(db, "coord-1"),
    hr = await preview(db, "hr-1");
  let r = await create(emp);
  assert.equal(
    (await (await preview(db, "emp-2"))("/requests/" + r.id)).status,
    403,
  );
  r = await doc(emp, r, "statement");
  assert.equal(
    (
      await emp("/requests/" + r.id + "/actions", "POST", {
        action: "submit",
        version: 1,
      })
    ).status,
    409,
  );
  r = await action(emp, r, "submit");
  r = await action(coord, r, "accept");
  r = await doc(hr, r, "agreement");
  r = await action(hr, r, "prepare_agreement");
  r = await action(coord, r, "approve_document");
  for (const id of ["mgr-old", "hr-head", "director"])
    r = await action(await preview(db, id), r, "approve");
  assert.equal(r.status, "employee_signing");
  r = await action(emp, r, "sign");
  assert.equal(
    (
      await coord("/requests/" + r.id + "/actions", "POST", {
        action: "register_signatures",
        version: r.version,
      })
    ).status,
    400,
  );
  for (const kind of ["signed_statement", "signed_agreement"])
    r = await doc(coord, r, kind);
  const custody = await coord("/requests/" + r.id + "/actions", "POST", {
    action: "register_originals",
    version: r.version,
    custody: {
      originals_retained: true,
      employee_copy_delivered: true,
      scans_sent_to_accounting: true,
    },
    comment: "Оригиналы сохранены; копия и сканы переданы",
  });
  assert.equal(custody.status, 200);
  r = custody.data;
  r = await action(coord, r, "register_signatures");
  assert.equal(r.signature_evidence.filter((x) => !x.invalidated_at).length, 6);
  for (const kind of ["expense_report", "receipts", "lease"])
    r = await doc(emp, r, kind);
  r = await action(emp, r, "submit_expenses");
  r = await action(await preview(db, "mgr-new"), r, "approve_expenses");
  r = await action(await preview(db, "accounting"), r, "accept_accounting");
  r = await action(emp, r, "close");
  assert.equal(r.status, "completed");
  assert.deepEqual(r.actions, []);
  db.close();
});

test("financial documents filtered by assigned participant role, not global role; report rounding exact", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    coord = await preview(db, "coord-1");
  await create(emp);
  const report = await coord("/reports?from=2030-01-01&to=2030-01-31");
  assert.equal(report.status, 200);
  assert.equal(report.data.total_housing_kopecks, 16e4);
  const old = await preview(db, "mgr-old"),
    newManager = await preview(db, "mgr-new");
  const request = await emp("/requests/REL-1008");
  const lease = request.data.documents.find((x) => x.kind === "lease");
  assert.ok(lease);
  assert.equal((await old("/documents/" + lease.id)).status, 403);
  assert.equal(
    (await old("/requests/REL-1008")).data.documents.some(
      (x) => x.kind === "lease",
    ),
    false,
  );
  assert.equal((await newManager("/documents/" + lease.id)).status, 200);
  db.close();
});

test("tickets, notification reads and onboarding ownership are durable and scoped", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    foreign = await preview(db, "emp-2"),
    hr = await preview(db, "hr-1");
  const created = await emp("/tickets", "POST", {
    category: "certificate",
    subject: "Справка для визы",
    description: "Нужна справка на английском",
  });
  assert.equal(created.status, 200);
  const ticket = created.data.ticket;
  assert.equal(
    (
      await foreign("/tickets/" + ticket.id + "/actions", "POST", {
        action: "start",
        version: ticket.version,
      })
    ).status,
    403,
  );
  const started = await hr("/tickets/" + ticket.id + "/actions", "POST", {
    action: "start",
    version: ticket.version,
  });
  assert.equal(started.status, 200);
  assert.equal(
    (
      await hr("/tickets/" + ticket.id + "/actions", "POST", {
        action: "resolve",
        version: ticket.version,
      })
    ).status,
    409,
  );
  const state = await emp("/state");
  assert.ok(state.data.notifications.length);
  assert.equal(
    (
      await foreign(
        "/notifications/" + state.data.notifications[0].id + "/read",
        "POST",
        {},
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await emp(
        "/notifications/" + state.data.notifications[0].id + "/read",
        "POST",
        {},
      )
    ).status,
    200,
  );
  const profile = await emp("/profile");
  assert.ok(profile.data.onboarding.length);
  const step = profile.data.onboarding[0];
  assert.equal(
    (await foreign("/onboarding/" + step.id + "/complete", "POST", {})).status,
    403,
  );
  assert.equal(
    (await emp("/onboarding/" + step.id + "/complete", "POST", {})).status,
    200,
  );
  assert.equal(
    (
      await emp("/profile", "PATCH", {
        role: "admin",
      })
    ).status,
    400,
  );
  db.close();
});

test("binary uploads validate MIME, size and assigned audience and download original bytes", async () => {
  const { db: db, admin: admin } = await setup();
  const blobs = new Map(),
    bucket = {
      async put(key, bytes) {
        blobs.set(key, new Uint8Array(bytes));
      },
      async get(key) {
        return blobs.has(key)
          ? {
              body: blobs.get(key),
            }
          : null;
      },
      async delete(key) {
        blobs.delete(key);
      },
    };
  const previewed = await admin("/preview", "POST", {
    user_id: "emp-1",
  });
  const emp = session(db, owner, previewed.cookie.split(";")[0], bucket);
  const r = await create(emp);
  const bytes = Buffer.from("%PDF-1.7\nSynthetic statement\n%%EOF");
  const payload = {
    kind: "statement",
    filename: "statement.pdf",
    content_base64: bytes.toString("base64"),
    mime: "application/pdf",
    version: r.version,
  };
  const uploaded = await emp(
    "/requests/" + r.id + "/documents",
    "POST",
    payload,
  );
  assert.equal(uploaded.status, 200);
  assert.equal(blobs.size, 1);
  const document = uploaded.data.documents[0];
  assert.equal(document.mime, "application/pdf");
  assert.equal(document.size_bytes, bytes.length);
  const accountingPreview = await admin("/preview", "POST", {
    user_id: "accounting",
  });
  const response = await handleApi(
    new Request("https://people.test/api/documents/" + document.id, {
      headers: {
        "oai-authenticated-user-id": owner.id,
        "oai-authenticated-user-email": owner.email,
        cookie: accountingPreview.cookie.split(";")[0],
      },
    }),
    db,
    bucket,
  );
  assert.equal(response.status, 403);
  const download = await handleApi(
    new Request("https://people.test/api/documents/" + document.id, {
      headers: {
        "oai-authenticated-user-id": owner.id,
        "oai-authenticated-user-email": owner.email,
        cookie: previewed.cookie.split(";")[0],
      },
    }),
    db,
    bucket,
  );
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
  assert.equal(download.headers.get("x-content-type-options"), "nosniff");
  assert.equal(
    (
      await emp("/requests/" + r.id + "/documents", "POST", {
        ...payload,
        version: uploaded.data.version,
        mime: "text/html",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await emp("/requests/" + r.id + "/documents", "POST", {
        ...payload,
        version: uploaded.data.version,
        content_base64: Buffer.alloc(3 * 1024 * 1024 + 1).toString("base64"),
      })
    ).status,
    413,
  );
  assert.equal(
    (
      await emp("/requests/" + r.id + "/documents", "POST", {
        ...payload,
        version: uploaded.data.version,
        filename: "../unsafe.pdf",
      })
    ).status,
    400,
  );
  db.close();
});

test("return comments, document versions and three approvals are invalidated by corrected agreement", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    coord = await preview(db, "coord-1"),
    hr = await preview(db, "hr-1"),
    old = await preview(db, "mgr-old");
  let r = await create(emp);
  assert.equal(
    (
      await emp("/requests/" + r.id + "/actions", "POST", {
        action: "submit",
        version: r.version,
      })
    ).status,
    400,
  );
  r = await doc(emp, r, "statement", "Первая версия");
  const first = r.documents[0];
  r = await doc(emp, r, "statement", "Вторая версия");
  assert.deepEqual(
    r.documents.map((x) => x.version),
    [1, 2],
  );
  r = await action(emp, r, "submit");
  assert.equal(
    (
      await coord("/requests/" + r.id + "/actions", "POST", {
        action: "return_to_employee",
        version: r.version,
      })
    ).status,
    400,
  );
  r = await action(coord, r, "return_to_employee", "Уточните даты");
  r = await action(emp, r, "resubmit");
  r = await action(coord, r, "accept");
  r = await action(hr, r, "return_to_coordinator", "Уточните подразделение");
  r = await action(coord, r, "answer_questions", "Подтверждено");
  r = await doc(hr, r, "agreement", "Шаблон: relocation");
  r = await action(hr, r, "prepare_agreement");
  r = await action(coord, r, "approve_document");
  r = await action(old, r, "approve");
  assert.equal(r.approvals.length, 1);
  assert.equal(
    (
      await old("/requests/" + r.id + "/actions", "POST", {
        action: "approve",
        version: r.version,
      })
    ).status,
    403,
  );
  r = await doc(coord, r, "agreement", "Исправлено: extension");
  assert.deepEqual(r.approvals, []);
  assert.equal(r.status, "coordinator_document_review");
  assert.equal(
    (
      await coord("/requests/" + r.id + "/actions", "POST", {
        action: "approve_document",
        version: r.version,
      })
    ).status,
    400,
  );
  const response = await handleApi(
    new Request("https://people.test/api/documents/" + first.id, {
      headers: {
        "oai-authenticated-user-id": owner.id,
        "oai-authenticated-user-email": owner.email,
        cookie: "people_preview=emp-1",
      },
    }),
    db,
  );
  assert.equal(await response.text(), "Первая версия");
  db.close();
});

test("extension requires own completed parent and cannot overlap after field edit", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    foreign = await preview(db, "emp-2");
  let ext = await emp("/requests", "POST", {
    ...relocation,
    kind: "extension",
    parent_id: "REL-1001",
  });
  assert.equal(ext.status, 200);
  assert.equal(
    (
      await emp("/requests/" + ext.data.id + "/actions", "POST", {
        action: "update_fields",
        version: ext.data.version,
        fields: {
          start_date: "2026-03-01",
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await emp("/requests", "POST", {
        ...relocation,
        kind: "extension",
        parent_id: "REL-1002",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await foreign("/requests", "POST", {
        ...relocation,
        kind: "extension",
        parent_id: "REL-1001",
      })
    ).status,
    403,
  );
  const cancelled = await action(emp, await create(emp), "cancel");
  assert.equal(cancelled.status, "cancelled");
  db.close();
});

test("rules assistant is read-only, scoped, source-cited and checks version", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    foreign = await preview(db, "emp-2");
  const r = await create(emp);
  const result = await emp("/requests/" + r.id + "/assist", "POST", {
    mode: "rules",
    version: r.version,
  });
  assert.equal(result.status, 200);
  assert.ok(result.data.source_ids.includes("policy:relocation-v1"));
  assert.deepEqual(result.data.missing, ["statement"]);
  assert.equal(result.data.tool_calls.length, 3);
  assert.equal(result.data.advisory_only, true);
  assert.equal((await emp("/requests/" + r.id)).data.version, r.version);
  assert.equal(
    (
      await foreign("/requests/" + r.id + "/assist", "POST", {
        mode: "rules",
        version: r.version,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await emp("/requests/" + r.id + "/assist", "POST", {
        mode: "rules",
        version: 0,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await emp("/requests/" + r.id + "/assist", "POST", {
        mode: "agent",
        version: r.version,
      })
    ).status,
    400,
  );
  db.close();
});

test("financial access follows assigned business role even after directory role changes", async () => {
  const { db: db, admin: admin } = await setup();
  const changed = await admin("/employees/mgr-old", "PATCH", {
    role: "accounting",
  });
  assert.equal(changed.status, 200);
  const old = await preview(db, "mgr-old"),
    newManager = await preview(db, "mgr-new");
  const request = await old("/requests/REL-1008");
  assert.equal(request.status, 200);
  assert.equal(
    request.data.documents.some((x) => x.kind === "lease"),
    false,
  );
  assert.equal((await old("/documents/REL-1008-lease")).status, 403);
  assert.equal((await newManager("/documents/REL-1008-lease")).status, 200);
  assert.equal((await admin("/requests/REL-1008")).status, 403);
  db.close();
});

test("invitation expiration, reissue revocation and non-demo preview restrictions", async () => {
  const { db: db, admin: admin } = await setup();
  const invite = await admin("/employees", "POST", employeeInput),
    person = invite.data.employee;
  let token = new URL(invite.data.invitation_url).searchParams.get("token");
  const user = session(db, {
    id: "daria",
    email: employeeInput.email,
  });
  await db
    .prepare("UPDATE people_members SET invitation_expires = ? WHERE id = ?")
    .bind(Date.now() - 1, person.id)
    .run();
  assert.equal(
    (
      await user("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    409,
  );
  const fresh = await admin(
    "/employees/" + person.id + "/invitation",
    "POST",
    {},
  );
  assert.equal(fresh.status, 200);
  assert.equal(
    (
      await user("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    409,
  );
  token = new URL(fresh.data.invitation_url).searchParams.get("token");
  assert.equal(
    (
      await user("/invitations/accept", "POST", {
        token: token,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin("/preview", "POST", {
        user_id: person.id,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await user("/preview", "POST", {
        user_id: "hr-1",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await admin("/preview", "POST", {
        user_id: "owner",
      })
    ).status,
    403,
  );
  db.close();
});

test("cross-department HR tickets and inactive directory records remain scoped", async () => {
  const { db: db, admin: admin } = await setup();
  const hr = await preview(db, "hr-1"),
    emp = await preview(db, "emp-1");
  assert.equal(
    (
      await hr("/tickets/TKT-1003/actions", "POST", {
        action: "start",
        version: 1,
      })
    ).status,
    403,
  );
  assert.equal(
    (await hr("/tickets")).data.tickets.some((x) => x.id === "TKT-1003"),
    false,
  );
  const invited = await admin("/employees", "POST", {
    ...employeeInput,
    department: "Коммерция",
  });
  assert.equal(
    (await emp("/employees")).data.employees.some(
      (x) => x.id === invited.data.employee.id,
    ),
    false,
  );
  assert.equal(
    (await hr("/employees")).data.employees.some(
      (x) => x.id === invited.data.employee.id,
    ),
    false,
  );
  assert.equal(
    (
      await hr("/employees/" + invited.data.employee.id, "PATCH", {
        city: "Москва",
      })
    ).status,
    403,
  );
  assert.equal(
    (await admin("/employees")).data.employees.some(
      (x) => x.id === invited.data.employee.id,
    ),
    true,
  );
  db.close();
});

test("same-origin mutation requirement and dates/amount validation reject bad writes", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1");
  for (const patch of [
    {
      start_date: "20300116",
    },
    {
      start_date: "2030-02-31",
    },
    {
      end_date: "2020-01-01",
    },
    {
      rent_monthly_kopecks: 3.5,
    },
    {
      rent_monthly_kopecks: -1,
    },
  ])
    assert.equal(
      (
        await emp("/requests", "POST", {
          ...relocation,
          ...patch,
        })
      ).status,
      400,
    );
  const response = await handleApi(
    new Request("https://people.test/api/preview", {
      method: "POST",
      headers: {
        origin: "https://evil.test",
        "content-type": "application/json",
        "oai-authenticated-user-id": owner.id,
        "oai-authenticated-user-email": owner.email,
      },
      body: JSON.stringify({
        user_id: "hr-1",
      }),
    }),
    db,
  );
  assert.equal(response.status, 403);
  const badJSON = await handleApi(
    new Request("https://people.test/api/preview", {
      method: "POST",
      headers: {
        "oai-authenticated-user-id": owner.id,
        "oai-authenticated-user-email": owner.email,
      },
      body: "bad",
    }),
    db,
  );
  assert.equal(badJSON.status, 400);
  assert.deepEqual(Object.keys(await badJSON.json()), ["error"]);
  db.close();
});

test("reports count people once, retain request counts, round multi-month amounts and exclude cancelled", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1"),
    coord = await preview(db, "coord-1"),
    head = await preview(db, "hr-head");
  const a = await create(emp),
    b = await create(emp);
  const report = await head("/reports?from=2030-01-01&to=2030-02-28");
  assert.equal(report.data.by_division[0].count, 1);
  assert.equal(report.data.by_division[0].request_count, 2);
  assert.equal(report.data.total_housing_kopecks, 63e4);
  await action(emp, a, "cancel");
  assert.equal(
    (await coord("/reports?from=2030-01-01&to=2030-02-28")).data
      .total_housing_kopecks,
    315e3,
  );
  assert.equal(
    (await emp("/reports?from=2030-01-01&to=2030-02-28")).status,
    403,
  );
  assert.equal(
    (await coord("/reports?from=2030-02-28&to=2030-01-01")).status,
    400,
  );
  db.close();
});

test("D1 records survive closing and reopening durable SQLite storage", async () => {
  const directory = mkdtempSync(join(tmpdir(), "people-d1-")),
    filename = join(directory, "people.sqlite");
  try {
    let db = database(filename),
      admin = session(db);
    await admin();
    const invite = await admin("/employees", "POST", employeeInput),
      token = new URL(invite.data.invitation_url).searchParams.get("token"),
      user = session(db, {
        id: "daria",
        email: employeeInput.email,
      });
    assert.equal(
      (
        await user("/invitations/accept", "POST", {
          token: token,
        })
      ).status,
      200,
    );
    const ticket = await user("/tickets", "POST", {
      category: "hr_question",
      subject: "Проверка сохранения",
      description: "Данные должны пережить перезапуск процесса",
    });
    db.close();
    db = database(filename);
    const reloaded = session(db, {
      id: "daria",
      email: employeeInput.email,
    });
    assert.equal((await reloaded()).data.user.id, invite.data.employee.id);
    assert.equal(
      (await reloaded("/tickets")).data.tickets[0].id,
      ticket.data.ticket.id,
    );
    assert.equal(
      (
        await reloaded("/invitations/accept", "POST", {
          token: token,
        })
      ).status,
      409,
    );
    assert.ok(
      (await session(db)("/audit")).data.events.some(
        (e) => e.action === "Принято приглашение",
      ),
    );
    db.close();
  } finally {
    rmSync(directory, {
      recursive: true,
      force: true,
    });
  }
});

test("concurrent request writes use atomic version predicates", async () => {
  const { db: db } = await setup();
  const emp = await preview(db, "emp-1");
  const r = await create(emp);
  const writes = await Promise.all(
    ["Первая", "Вторая"].map((content) =>
      emp("/requests/" + r.id + "/documents", "POST", {
        kind: "statement",
        filename: "statement.txt",
        content: content,
        version: r.version,
      }),
    ),
  );
  assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
  const result = await emp("/requests/" + r.id);
  assert.equal(result.data.version, 2);
  assert.equal(result.data.documents.length, 1);
  db.close();
});
test("changing directory role cannot broaden report scope beyond assigned reporting responsibilities", async () => {
  const { db, admin } = await setup();
  await admin("/employees/mgr-old", "PATCH", { role: "accounting" });
  const old = await preview(db, "mgr-old");
  const report = await old("/reports?from=2026-12-01&to=2026-12-31");
  assert.equal(report.status, 200);
  assert.deepEqual(report.data.relocations, []);
  assert.equal(report.data.total_housing_kopecks, 0);
  db.close();
});

test("concurrent duplicate provisioning returns conflict instead of a nonexistent employee invitation", async () => {
  const { db, admin } = await setup();
  const results = await Promise.all([
    admin("/employees", "POST", employeeInput),
    admin("/employees", "POST", employeeInput),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const list = await admin("/employees");
  assert.equal(
    list.data.employees.filter((e) => e.email === employeeInput.email).length,
    1,
  );
  db.close();
});

test("synthetic or unbound invited admins cannot authorize suspension of the last real admin", async () => {
  const { db, admin } = await setup();
  assert.equal(
    (await admin("/employees/emp-1", "PATCH", { role: "admin" })).status,
    200,
  );
  const invited = await admin("/employees", "POST", {
    ...employeeInput,
    email: "future-admin@example.test",
    role: "admin",
    department: "HR",
  });
  assert.equal(invited.status, 200);
  const denied = await admin("/employees/owner", "PATCH", {
    status: "suspended",
  });
  assert.equal(denied.status, 403);
  assert.equal((await admin()).status, 200);
  assert.equal((await admin()).data.user.role, "admin");
  db.close();
});
test("a second active non-demo identity-bound admin permits safe owner suspension", async () => {
  const { db, admin } = await setup();
  const invited = await admin("/employees", "POST", {
    ...employeeInput,
    email: "admin-two@example.test",
    role: "admin",
    department: "HR",
  });
  assert.equal(invited.status, 200);
  const second = session(db, {
      id: "admin-two-subject",
      email: "admin-two@example.test",
    }),
    token = new URL(invited.data.invitation_url).searchParams.get("token");
  assert.equal(
    (await second("/invitations/accept", "POST", { token })).status,
    200,
  );
  assert.equal(
    (await admin("/employees/owner", "PATCH", { status: "suspended" })).status,
    200,
  );
  assert.equal((await admin()).status, 403);
  assert.equal((await second("/audit")).status, 200);
  assert.equal(
    (
      await second("/employees/" + invited.data.employee.id, "PATCH", {
        status: "suspended",
      })
    ).status,
    403,
  );
  db.close();
});
