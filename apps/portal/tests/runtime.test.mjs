import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
let runtime;
try {
  runtime = await import("../runtime/index.mjs");
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
}
test("portable runtime module exists", () =>
  assert.ok(runtime, "runtime missing"));
const enabled = { skip: !runtime };
async function setup(t, seed = true, extra = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "people-runtime-test-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  if (seed) await runtime.seedDemo({ dataDir });
  let app = await runtime.startServer({ dataDir, port: 0, ...extra });
  t.after(() => app.close());
  return {
    get app() {
      return app;
    },
    dataDir,
    async restart() {
      await app.close();
      app = await runtime.startServer({ dataDir, port: 0, ...extra });
      return app;
    },
  };
}
function client(app) {
  return {
    cookie: "",
    csrf: "",
    async call(
      path,
      body,
      method = body === undefined ? "GET" : "POST",
      extra = {},
    ) {
      const headers = { ...extra };
      if (this.cookie) headers.Cookie = this.cookie;
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        headers.Origin = app.url;
        headers["X-CSRF-Token"] = this.csrf;
      }
      Object.assign(headers, extra);
      const response = await fetch(app.url + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const cookie = response.headers.get("set-cookie");
      if (cookie) this.cookie = cookie.split(";")[0];
      const raw = await response.text();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = raw;
      }
      if (data.csrf_token) this.csrf = data.csrf_token;
      return { status: response.status, data, headers: response.headers };
    },
    async login(email = "coord-1@example.test") {
      await this.call("/api/auth/session");
      return this.call("/api/auth/login", {
        email,
        password: "People-Demo-2027!",
      });
    },
  };
}
test(
  "unseeded runtime never grants first visitor admin",
  enabled,
  async (t) => {
    const { app } = await setup(t, false);
    const c = client(app);
    assert.equal((await c.call("/health/ready")).status, 503);
    assert.equal((await c.call("/api/auth/session")).data.initialized, false);
    assert.equal(
      (
        await c.call("/api/state", undefined, "GET", {
          "oai-authenticated-user-id": "attacker",
          "oai-authenticated-user-email": "a@example.test",
        })
      ).status,
      401,
    );
  },
);
test(
  "all nine roles use password sessions and spoofing/preview is ignored",
  enabled,
  async (t) => {
    const { app } = await setup(t);
    for (const [email, role] of [
      ["emp-1", "employee"],
      ["coord-1", "coordinator"],
      ["hr-1", "hr"],
      ["mgr-old", "old_manager"],
      ["mgr-new", "new_manager"],
      ["hr-head", "hr_head"],
      ["director", "director"],
      ["accounting", "accounting"],
      ["admin", "admin"],
    ]) {
      const c = client(app);
      const res = await c.login(email + "@example.test");
      assert.equal(res.status, 200);
      assert.equal(res.data.user.role, role);
      const state = await c.call("/api/me", undefined, "GET", {
        "oai-authenticated-user-id": "local:owner",
        "oai-authenticated-user-email": "admin@example.test",
        Cookie: c.cookie + "; people_preview=coord-1",
      });
      assert.equal(state.data.user.role, role);
    }
  },
);
test("CSRF exact Origin and logout revocation", enabled, async (t) => {
  const { app } = await setup(t);
  const c = client(app);
  await c.login();
  assert.equal(
    (
      await c.call("/api/profile", { city: "Москва" }, "PATCH", {
        "X-CSRF-Token": "wrong",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await c.call("/api/profile", { city: "Москва" }, "PATCH", {
        Origin: "https://evil.test",
      })
    ).status,
    403,
  );
  const oldCookie = c.cookie;
  assert.equal((await c.call("/api/auth/logout", {})).status, 200);
  assert.equal(
    (await c.call("/api/state", undefined, "GET", { Cookie: oldCookie }))
      .status,
    401,
  );
});
test("invited account activation binds email once", enabled, async (t) => {
  const { app } = await setup(t);
  const admin = client(app);
  await admin.login("admin@example.test");
  const created = await admin.call("/api/employees", {
    name: "Новый Синтетический",
    email: "new@example.test",
    role: "employee",
    department: "Технологии",
    title: "Аналитик",
    city: "Москва",
    manager_id: "mgr-old",
  });
  assert.equal(created.status, 200);
  const token = new URL(created.data.invitation_url).searchParams.get("token");
  const c = client(app);
  await c.call("/api/auth/session");
  assert.equal(
    (
      await c.call("/api/auth/activate", {
        email: "wrong@example.test",
        password: "New-Password-2027!",
        token,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await c.call("/api/auth/activate", {
        email: "new@example.test",
        password: "New-Password-2027!",
        token,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await c.call("/api/auth/activate", {
        email: "new@example.test",
        password: "New-Password-2027!",
        token,
      })
    ).status,
    409,
  );
});
test(
  "binary documents and hashed sessions persist across restart",
  enabled,
  async (t) => {
    const env = await setup(t);
    let c = client(env.app);
    await c.login();
    const upload = await c.call("/api/requests/REL-1002/documents", {
      version: 1,
      kind: "statement",
      filename: "proof.txt",
      mime: "text/plain",
      content_base64: Buffer.from("Синтетический файл").toString("base64"),
    });
    assert.equal(upload.status, 200);
    const doc = upload.data.documents.at(-1);
    const cookie = c.cookie;
    await env.restart();
    c = client(env.app);
    c.cookie = cookie;
    assert.equal(
      (await c.call("/api/documents/" + doc.id)).data,
      "Синтетический файл",
    );
    assert.equal((await c.call("/api/requests/REL-1002")).data.version, 2);
    const rows = env.app.db.sqlite
      .prepare("SELECT token_hash FROM runtime_sessions")
      .all();
    assert.ok(rows.every((row) => !cookie.includes(row.token_hash)));
  },
);
test(
  "durable rules job checks snapshot and confirms comment only once",
  enabled,
  async (t) => {
    const env = await setup(t);
    const c = client(env.app);
    await c.login();
    const before = (await c.call("/api/requests/REL-1002")).data;
    const started = await c.call("/api/requests/REL-1002/agent-reviews", {
      expected_version: before.version,
      mode: "rules",
    });
    assert.equal(started.status, 202);
    let job = started.data.job;
    for (
      let i = 0;
      i < 100 && ["queued", "running"].includes(job.status);
      i++
    ) {
      await new Promise((r) => setTimeout(r, 30));
      job = (await c.call("/api/agent-reviews/" + job.id)).data.job;
    }
    assert.equal(job.status, "proposed");
    const confirmed = await c.call(
      "/api/agent-reviews/" + job.id + "/confirm",
      { expected_version: before.version, comment: "Проверено человеком" },
    );
    assert.equal(confirmed.status, 200);
    assert.equal(
      (
        await c.call("/api/agent-reviews/" + job.id + "/confirm", {
          expected_version: before.version,
          comment: "Повтор",
        })
      ).status,
      409,
    );
    const after = (await c.call("/api/requests/REL-1002")).data;
    assert.equal(after.status, before.status);
    assert.equal(after.version, before.version + 1);
    assert.equal(after.history.at(-1).comment, "Проверено человеком");
  },
);
test(
  "account activation and its audit are one transaction including session rotation",
  enabled,
  async (t) => {
    const { app } = await setup(t);
    const admin = client(app);
    await admin.login("admin@example.test");
    const created = await admin.call("/api/employees", {
      name: "Активация Аудит",
      email: "activation-audit@example.test",
      role: "employee",
      department: "Технологии",
      title: "Аналитик",
      city: "Москва",
      manager_id: "mgr-old",
    });
    assert.equal(created.status, 200);
    const memberId = created.data.employee.id;
    const token = new URL(created.data.invitation_url).searchParams.get(
      "token",
    );
    const c = client(app);
    await c.call("/api/auth/session");
    const oldCookie = c.cookie,
      oldCsrf = c.csrf;
    const invitationHash = app.db.sqlite
      .prepare("SELECT invitation_hash FROM people_members WHERE id=?")
      .get(memberId).invitation_hash;
    app.db.sqlite.exec(
      "CREATE TRIGGER reject_activation_audit BEFORE INSERT ON people_audit WHEN NEW.action='AccountActivated' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    );
    const body = {
      email: "activation-audit@example.test",
      password: "Activation-Password-2027!",
      token,
    };
    assert.equal((await c.call("/api/auth/activate", body)).status, 500);
    assert.equal(
      app.db.sqlite
        .prepare("SELECT * FROM runtime_accounts WHERE member_id=?")
        .get(memberId),
      undefined,
    );
    const member = app.db.sqlite
      .prepare("SELECT * FROM people_members WHERE id=?")
      .get(memberId);
    assert.equal(member.status, "invited");
    assert.equal(member.invitation_hash, invitationHash);
    assert.equal(member.subject, null);
    assert.equal(c.cookie, oldCookie);
    assert.equal(c.csrf, oldCsrf);
    assert.equal((await c.call("/api/auth/session")).data.authenticated, false);
    app.db.sqlite.exec("DROP TRIGGER reject_activation_audit");
    assert.equal((await c.call("/api/auth/activate", body)).status, 200);
    const audit = app.db.sqlite
      .prepare("SELECT * FROM people_audit WHERE action='AccountActivated'")
      .get();
    assert.equal(audit.actor_id, memberId);
    assert.equal(audit.principal_id, memberId);
    assert.equal(audit.target, memberId);
    assert.equal(audit.outcome, "success");
    assert.equal(audit.version_before, null);
    assert.equal(audit.version_after, null);
  },
);
