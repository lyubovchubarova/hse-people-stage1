import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedDemo, startServer } from "../runtime/index.mjs";
async function setup(t) {
  const dataDir = await mkdtemp(join(tmpdir(), "people-workplace-"));
  await seedDemo({ dataDir });
  const app = await startServer({ dataDir, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  const login = async (id) => {
    let cookie = "",
      csrf = "";
    const call = async (
      path,
      body,
      method = body === undefined ? "GET" : "POST",
    ) => {
      const r = await fetch(app.url + path, {
        method,
        headers: {
          Cookie: cookie,
          ...(body === undefined
            ? {}
            : {
                Origin: app.url,
                "Content-Type": "application/json",
                "X-CSRF-Token": csrf,
              }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (r.headers.get("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const raw = await r.text();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = raw;
      }
      if (data.csrf_token) csrf = data.csrf_token;
      return { status: r.status, data, headers: r.headers };
    };
    await call("/api/auth/session");
    assert.equal(
      (
        await call("/api/auth/login", {
          email: id + "@example.test",
          password: "People-Demo-2027!",
        })
      ).status,
      200,
    );
    return call;
  };
  return { app, login, dataDir };
}
const create = (call, kind, fields) =>
  call("/api/workplace/requests", { kind, fields });
const act = (call, r, action, extra = {}) =>
  call("/api/workplace/requests/" + r.id + "/actions", {
    action,
    version: r.version,
    ...extra,
  });
test("vacation reservation, actor routing, CAS, audit, notifications and approved calendar", async (t) => {
  const { app, login } = await setup(t);
  const e = await login("emp-1"),
    m = await login("mgr-old"),
    h = await login("hr-1"),
    other = await login("emp-3"),
    admin = await login("admin");
  assert.equal((await e("/api/workplace")).status, 200);
  let res = await create(e, "vacation", {
    start_date: "2027-02-01",
    end_date: "2027-02-07",
  });
  assert.equal(res.status, 201);
  let r = res.data.request;
  assert.equal(
    (await e("/api/workplace?year=2027")).data.leave_balance.reserved,
    7,
  );
  assert.equal((await other("/api/workplace/requests/" + r.id)).status, 404);
  assert.equal((await act(admin, r, "approve")).status, 404);
  assert.equal((await act(e, r, "approve")).status, 403);
  assert.equal(
    (
      await e(
        "/api/workplace/calendar?from=2027-02-01&to=2027-02-28&scope=personal",
      )
    ).data.events.length,
    0,
  );
  const race = await Promise.all([act(m, r, "approve"), act(m, r, "approve")]);
  assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
  r = race.find((x) => x.status === 200).data.request;
  assert.equal(r.status, "pending_hr");
  r = (await act(h, r, "approve")).data.request;
  assert.equal(r.status, "approved");
  assert.equal(
    (await e("/api/workplace?year=2027")).data.leave_balance.available,
    21,
  );
  assert.equal(
    (
      await e(
        "/api/workplace/calendar?from=2027-02-01&to=2027-02-28&scope=personal",
      )
    ).data.events.length,
    1,
  );
  assert.equal(
    app.db.sqlite
      .prepare("SELECT count(*) n FROM people_audit WHERE target=?")
      .get(r.id).n,
    3,
  );
  assert.equal(
    (await m("/api/state")).data.notifications.find((n) =>
      n.href.includes(r.id),
    ).href,
    "/workplace/" + r.id,
  );
  assert.ok((await h("/api/state")).data.workplace_tasks);
  assert.equal(
    (
      await create(e, "vacation", {
        start_date: "2027-03-01",
        end_date: "2027-03-29",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await create(e, "remote_work", {
        start_date: "2027-02-03",
        end_date: "2027-02-03",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await create(e, "vacation", {
        start_date: "2027-02-30",
        end_date: "2027-03-01",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await create(e, "certificate", {
        certificate_type: "employment",
        employee_id: "emp-3",
      })
    ).status,
    400,
  );
});
test("sick details remain owner/HR only and team calendar contains generic absence", async (t) => {
  const { login } = await setup(t);
  const e = await login("emp-1"),
    m = await login("mgr-old"),
    h = await login("hr-1");
  let r = (
    await create(e, "sick_leave", {
      start_date: "2027-04-01",
      end_date: "2027-04-03",
      note: "private note",
    })
  ).data.request;
  assert.ok(r);
  assert.equal((await m("/api/workplace/requests/" + r.id)).status, 404);
  assert.ok(
    !JSON.stringify((await m("/api/workplace")).data).includes("private note"),
  );
  const calendar = (
    await m("/api/workplace/calendar?from=2027-04-01&to=2027-04-30&scope=team")
  ).data.events;
  assert.equal(calendar[0].label, "Отсутствует");
  assert.equal(calendar[0].type, "absence");
  assert.equal(calendar[0].source_id, undefined);
  r = (await act(e, r, "extend", { end_date: "2027-04-05" })).data.request;
  assert.equal(r.fields.end_date, "2027-04-05");
  assert.equal((await act(m, r, "close")).status, 404);
  assert.equal((await act(h, r, "close")).data.request.status, "closed");
});
test("certificate PDF requires HR ready; free/paid learning progress has strict owner CAS", async (t) => {
  const { login } = await setup(t);
  const e = await login("emp-1"),
    o = await login("emp-3"),
    m = await login("mgr-old"),
    h = await login("hr-1");
  let r = (await create(e, "certificate", { certificate_type: "employment" }))
    .data.request;
  assert.equal(
    (await e("/api/workplace/requests/" + r.id + "/document")).status,
    409,
  );
  r = (await act(h, r, "prepare")).data.request;
  r = (await act(h, r, "ready")).data.request;
  const pdf = await e("/api/workplace/requests/" + r.id + "/document");
  assert.equal(pdf.status, 200);
  assert.ok(pdf.data.startsWith("%PDF-"));
  assert.equal(
    (await o("/api/workplace/requests/" + r.id + "/document")).status,
    404,
  );
  const state = (await e("/api/workplace")).data;
  const course = state.courses.find((c) => !c.paid);
  let en = (await e("/api/workplace/courses/" + course.id + "/enroll", {})).data
    .enrollment;
  assert.ok(en);
  assert.equal(
    (
      await o("/api/workplace/enrollments/" + en.id + "/progress", {
        version: en.version,
        completed_lesson_ids: [],
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await e("/api/workplace/enrollments/" + en.id + "/progress", {
        version: en.version,
        completed_lesson_ids: ["invented"],
      })
    ).status,
    400,
  );
  en = (
    await e("/api/workplace/enrollments/" + en.id + "/progress", {
      version: en.version,
      completed_lesson_ids: course.lessons.map((l) => l.id),
    })
  ).data.enrollment;
  assert.equal(en.progress, 100);
  assert.equal(
    (
      await e("/api/workplace/enrollments/" + en.id + "/progress", {
        version: en.version,
        completed_lesson_ids: [],
      })
    ).status,
    409,
  );
  const paid = state.courses.find((c) => c.paid);
  assert.equal(
    (await e("/api/workplace/courses/" + paid.id + "/enroll", {})).status,
    403,
  );
  r = (
    await create(e, "training", { course_id: paid.id, reason: "demo learning" })
  ).data.request;
  r = (await act(m, r, "approve")).data.request;
  r = (await act(h, r, "approve")).data.request;
  assert.equal(r.status, "approved");
  assert.equal(
    (await e("/api/workplace/courses/" + paid.id + "/enroll", {})).status,
    200,
  );
});
test("equipment competing issuance is atomic; return restores available stock", async (t) => {
  const { app, login } = await setup(t);
  const e = await login("emp-1"),
    o = await login("emp-3"),
    m = await login("mgr-old"),
    h = await login("hr-1");
  let a = (
      await create(e, "equipment", { equipment_type: "laptop", reason: "demo" })
    ).data.request,
    b = (
      await create(o, "equipment", { equipment_type: "laptop", reason: "demo" })
    ).data.request;
  a = (await act(m, a, "approve")).data.request;
  b = (await act(m, b, "approve")).data.request;
  const stock = (await h("/api/workplace")).data.assets.find(
    (x) => x.type === "laptop",
  );
  const race = await Promise.all([
    act(h, a, "issue", { asset_id: stock.id }),
    act(h, b, "issue", { asset_id: stock.id }),
  ]);
  assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
  let r = race.find((x) => x.status === 200).data.request;
  const owner = r.employee_id === "emp-1" ? e : o;
  r = (await act(owner, r, "request_return")).data.request;
  r = (await act(h, r, "receive_return")).data.request;
  assert.equal(r.status, "returned");
  assert.equal(
    JSON.parse(
      app.db.sqlite
        .prepare("SELECT data FROM people_records WHERE id=?")
        .get(stock.id).data,
    ).status,
    "available",
  );
});
test("audit or notification failure rolls back domain mutation and failed CAS has no side effects", async (t) => {
  const { app, login } = await setup(t);
  const e = await login("emp-1");
  const before = app.db.sqlite
    .prepare(
      "SELECT count(*) n FROM people_records WHERE kind='employee_service'",
    )
    .get().n;
  app.db.sqlite.exec(
    "CREATE TRIGGER reject_workplace_audit BEFORE INSERT ON people_audit WHEN NEW.action LIKE 'Workplace%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  );
  assert.equal(
    (
      await create(e, "day_off", {
        start_date: "2027-05-01",
        end_date: "2027-05-02",
      })
    ).status,
    500,
  );
  assert.equal(
    app.db.sqlite
      .prepare(
        "SELECT count(*) n FROM people_records WHERE kind='employee_service'",
      )
      .get().n,
    before,
  );
  app.db.sqlite.exec("DROP TRIGGER reject_workplace_audit");
  app.db.sqlite.exec(
    "CREATE TRIGGER reject_workplace_notification BEFORE INSERT ON people_records WHEN NEW.kind='notification' BEGIN SELECT RAISE(ABORT,'notifications unavailable'); END",
  );
  assert.equal(
    (
      await create(e, "day_off", {
        start_date: "2027-05-01",
        end_date: "2027-05-02",
      })
    ).status,
    500,
  );
  assert.equal(
    app.db.sqlite
      .prepare(
        "SELECT count(*) n FROM people_records WHERE kind='employee_service'",
      )
      .get().n,
    before,
  );
});
test("routing fails clearly; certificates stay private; reject and cancel release reservation", async (t) => {
  const { app, login } = await setup(t);
  const e = await login("emp-1"),
    m = await login("mgr-old"),
    h = await login("hr-1"),
    unrouted = await login("emp-2");
  assert.equal(
    (
      await create(unrouted, "remote_work", {
        start_date: "2027-06-01",
        end_date: "2027-06-01",
      })
    ).status,
    422,
  );
  let r = (
    await create(e, "vacation", {
      start_date: "2027-06-01",
      end_date: "2027-06-07",
    })
  ).data.request;
  assert.equal((await act(m, r, "reject")).status, 400);
  r = (await act(m, r, "reject", { comment: "Период занят" })).data.request;
  assert.equal(r.status, "rejected");
  assert.equal(
    (await e("/api/workplace?year=2027")).data.leave_balance.available,
    28,
  );
  r = (
    await create(e, "vacation", {
      start_date: "2027-06-01",
      end_date: "2027-06-07",
    })
  ).data.request;
  r = (await act(e, r, "cancel")).data.request;
  assert.equal(r.status, "cancelled");
  assert.equal(
    (await e("/api/workplace?year=2027")).data.leave_balance.available,
    28,
  );
  r = (
    await create(e, "certificate", {
      certificate_type: "income",
      purpose: "private purpose",
    })
  ).data.request;
  assert.equal((await m("/api/workplace/requests/" + r.id)).status, 404);
  assert.ok(
    !JSON.stringify((await m("/api/workplace")).data).includes(
      "private purpose",
    ),
  );
  assert.equal((await h("/api/workplace/requests/" + r.id)).status, 200);
  app.db.sqlite
    .prepare("UPDATE people_members SET manager_id=id WHERE id='emp-1'")
    .run();
  assert.equal(
    (
      await create(e, "day_off", {
        start_date: "2027-07-01",
        end_date: "2027-07-01",
      })
    ).status,
    422,
  );
});
test("one asset and all action audit/notifications roll back together on audit failure", async (t) => {
  const { app, login } = await setup(t);
  const e = await login("emp-1"),
    m = await login("mgr-old"),
    h = await login("hr-1");
  let r = (
    await create(e, "equipment", { equipment_type: "monitor", reason: "demo" })
  ).data.request;
  r = (await act(m, r, "approve")).data.request;
  const asset = (await h("/api/workplace")).data.assets.find(
    (a) => a.type === "monitor",
  );
  const before = app.db.sqlite
    .prepare("SELECT count(*) n FROM people_records WHERE kind='notification'")
    .get().n;
  app.db.sqlite.exec(
    "CREATE TRIGGER reject_workplace_issue BEFORE INSERT ON people_audit WHEN NEW.action='WorkplaceAction:issue' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  );
  assert.equal((await act(h, r, "issue", { asset_id: asset.id })).status, 500);
  assert.equal(
    (await e("/api/workplace/requests/" + r.id)).data.request.version,
    r.version,
  );
  assert.equal(
    JSON.parse(
      app.db.sqlite
        .prepare("SELECT data FROM people_records WHERE id=?")
        .get(asset.id).data,
    ).status,
    "available",
  );
  assert.equal(
    app.db.sqlite
      .prepare(
        "SELECT count(*) n FROM people_records WHERE kind='notification'",
      )
      .get().n,
    before,
  );
});
test("workplace state and catalogs survive restart without duplicate seed records", async (t) => {
  const { app, login, dataDir } = await setup(t);
  const e = await login("emp-1");
  const r = (
    await create(e, "remote_work", {
      start_date: "2027-08-01",
      end_date: "2027-08-03",
    })
  ).data.request;
  const catalogBefore = app.db.sqlite
    .prepare(
      "SELECT id,data FROM people_records WHERE kind IN ('workplace_course','workplace_asset') ORDER BY id",
    )
    .all();
  await app.close();
  const restarted = await startServer({ dataDir, port: 0 });
  t.after(() => restarted.close());
  const stored = JSON.parse(
    restarted.db.sqlite
      .prepare("SELECT data FROM people_records WHERE id=?")
      .get(r.id).data,
  );
  assert.equal(stored.version, 1);
  assert.equal(stored.status, "pending_manager");
  assert.deepEqual(
    restarted.db.sqlite
      .prepare(
        "SELECT id,data FROM people_records WHERE kind IN ('workplace_course','workplace_asset') ORDER BY id",
      )
      .all(),
    catalogBefore,
  );
});

test("native notification and task links use navigable hash-shell paths", async (t) => {
  const { login } = await setup(t);
  const e = await login("emp-1"),
    m = await login("mgr-old");
  const r = (
    await create(e, "remote_work", {
      start_date: "2027-09-01",
      end_date: "2027-09-02",
    })
  ).data.request;
  const s = (await m("/api/state")).data;
  assert.equal(
    s.notifications.find((n) => n.href.includes(r.id)).href,
    "/workplace/" + r.id,
  );
  assert.equal(
    s.workplace_tasks.find((n) => n.request_id === r.id).href,
    "/workplace/" + r.id,
  );
});
