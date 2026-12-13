import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  seedDemo,
  initAdmin,
  openDatabase,
  startServer,
} from "../runtime/index.mjs";
import { fileBucket } from "../runtime/files.mjs";
import { JobQueue } from "../runtime/jobs.mjs";
async function fixture(t, runner) {
  const dataDir = await mkdtemp(join(tmpdir(), "people-jobs-test-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  await seedDemo({ dataDir });
  const db = openDatabase(dataDir),
    bucket = fileBucket(dataDir);
  let queue = new JobQueue(db, bucket, { workerRunner: runner });
  t.after(async () => {
    await queue.close();
    db.close();
  });
  return {
    dataDir,
    db,
    bucket,
    get queue() {
      return queue;
    },
    async restart() {
      await queue.close();
      queue = new JobQueue(db, bucket, { workerRunner: runner });
      return queue;
    },
  };
}
const actor = (f, id = "coord-1") =>
  f.db.sqlite.prepare("SELECT * FROM people_members WHERE id=?").get(id);
const request = (f, id = "REL-1002") =>
  JSON.parse(
    f.db.sqlite.prepare("SELECT data FROM people_records WHERE id=?").get(id)
      .data,
  );
const save = (f, r) =>
  f.db.sqlite
    .prepare("UPDATE people_records SET data=? WHERE id=?")
    .run(JSON.stringify(r), r.id);
function proposed(payload) {
  return {
    review: {
      id: payload.job_id,
      request_id: payload.snapshot.request.id,
      request_version: payload.snapshot.request.version,
      mode: "rules",
      summary: "Скриптовая проверка теста",
      missing: [],
      issues: [],
      draft_comment: "Предложение",
      source_ids: ["request:" + payload.snapshot.request.id + ":v1"],
      advisory_only: true,
      status: "proposed",
      fallback_reason: null,
    },
    tool_calls: [],
    audit: [],
  };
}
async function waitFor(fn) {
  for (let i = 0; i < 200; i++) {
    const value = fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("test wait timeout");
}
const row = (f, id) =>
  f.db.sqlite.prepare("SELECT * FROM runtime_jobs WHERE id=?").get(id);
const enqueue = (f, a = actor(f)) =>
  f.queue.enqueue(a, "REL-1002", { expected_version: 1, mode: "rules" });
test("seed --if-empty is idempotent only for synthetic demo and never overwrites", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const before = f.db.sqlite
    .prepare("SELECT password_hash FROM runtime_accounts WHERE member_id=?")
    .get("owner").password_hash;
  assert.equal(
    (await seedDemo({ dataDir: f.dataDir, ifEmpty: true })).already_initialized,
    true,
  );
  assert.equal(
    f.db.sqlite
      .prepare("SELECT password_hash FROM runtime_accounts WHERE member_id=?")
      .get("owner").password_hash,
    before,
  );
  await assert.rejects(seedDemo({ dataDir: f.dataDir }), { status: 409 });
  const other = await mkdtemp(join(tmpdir(), "people-admin-test-"));
  t.after(() => rm(other, { recursive: true, force: true }));
  initAdmin({
    dataDir: other,
    email: "private@example.test",
    password: "Private-Admin-Password-2027!",
  });
  await assert.rejects(seedDemo({ dataDir: other, ifEmpty: true }), {
    status: 409,
  });
});
test("post-worker snapshot change cannot become a proposal", async (t) => {
  let release;
  const f = await fixture(
    t,
    (p) =>
      new Promise((resolve) => {
        release = () => resolve(proposed(p));
      }),
  );
  const job = await enqueue(f);
  await waitFor(() => release);
  const r = request(f);
  r.documents[0].content = "Изменено без version bump";
  save(f, r);
  release();
  await waitFor(() => row(f, job.id).status !== "running");
  assert.equal(row(f, job.id).status, "failed");
  assert.equal(row(f, job.id).error, "stale_snapshot");
});
test("post-worker revoked membership cannot become a proposal", async (t) => {
  let release;
  const f = await fixture(
    t,
    (p) =>
      new Promise((resolve) => {
        release = () => resolve(proposed(p));
      }),
  );
  const job = await enqueue(f);
  await waitFor(() => release);
  f.db.sqlite
    .prepare("UPDATE people_members SET status='suspended' WHERE id='coord-1'")
    .run();
  release();
  await waitFor(() => row(f, job.id).status !== "running");
  assert.equal(row(f, job.id).status, "failed");
});
test("two workers maximum, one in-flight principal, lease and release on cancellation", async (t) => {
  let active = 0,
    peak = 0;
  const controls = [];
  const f = await fixture(
    t,
    (p, control) =>
      new Promise((resolve) => {
        active++;
        peak = Math.max(active, peak);
        control.kill = () => {
          active--;
          resolve(proposed(p));
        };
        controls.push(control);
      }),
  );
  const first = await enqueue(f);
  await waitFor(() => controls.length === 1);
  await assert.rejects(enqueue(f), { status: 429 });
  const second = await enqueue(f, actor(f, "hr-1"));
  await waitFor(() => controls.length === 2);
  assert.equal(peak, 2);
  assert.ok(row(f, first.id).lease_expires > Date.now());
  f.queue.cancel(actor(f), first.id);
  f.queue.cancel(actor(f, "hr-1"), second.id);
  await waitFor(() => f.queue.active.size === 0);
  assert.equal(row(f, first.id).status, "cancelled");
});
test("queued survives restart; interrupted running is failed without automatic replay", async (t) => {
  let release;
  const f = await fixture(
    t,
    (p, control) =>
      new Promise((resolve) => {
        release = () => resolve(proposed(p));
        control.kill = release;
      }),
  );
  f.queue.closed = true;
  const queued = await enqueue(f);
  assert.equal(row(f, queued.id).status, "queued");
  await f.restart();
  f.queue.pump();
  await waitFor(() => release);
  assert.equal(row(f, queued.id).status, "running");
  await f.restart();
  assert.equal(row(f, queued.id).status, "failed");
  assert.equal(row(f, queued.id).error, "worker_interrupted_by_restart");
});
test("concurrent human confirmation is atomic and durable audit identifies principal", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const job = await enqueue(f);
  await waitFor(() => row(f, job.id).status === "proposed");
  const results = await Promise.allSettled([
    f.queue.confirm(actor(f), job.id, {
      expected_version: 1,
      comment: "Первое",
    }),
    f.queue.confirm(actor(f), job.id, {
      expected_version: 1,
      comment: "Второе",
    }),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.find((x) => x.status === "rejected").reason.status, 409);
  assert.equal(
    request(f).history.filter((x) => x.review_id === job.id).length,
    1,
  );
  const audit = f.db.sqlite
    .prepare(
      "SELECT * FROM people_audit WHERE action='Опубликован комментарий agent review'",
    )
    .get();
  assert.equal(audit.actor_id, "coord-1");
  assert.equal(audit.principal_id, "coord-1");
  assert.equal(audit.version_before, 1);
  assert.equal(audit.version_after, 2);
  assert.equal(audit.outcome, "success");
});
test("policy and document changes invalidate confirmation even without version bump", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const job = await enqueue(f);
  await waitFor(() => row(f, job.id).status === "proposed");
  f.queue.policy.text += "Изменение";
  await assert.rejects(
    f.queue.confirm(actor(f), job.id, {
      expected_version: 1,
      comment: "Устаревшее",
    }),
    { status: 409 },
  );
  assert.equal(request(f).version, 1);
});
test("startup reconciles pending unreferenced file intents before readiness", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const key = "documents/REL-1002/ORPHAN";
  await f.bucket.put(key, Buffer.from("orphan"));
  f.db.sqlite
    .prepare("INSERT INTO people_file_intents VALUES(?,?,?,'pending',?)")
    .run(key, "REL-1002", "missing-doc", new Date().toISOString());
  const app = await startServer({ dataDir: f.dataDir, port: 0 });
  t.after(() => app.close());
  assert.equal(await f.bucket.get(key), null);
  assert.equal(
    app.db.sqlite
      .prepare("SELECT * FROM people_file_intents WHERE storage_key=?")
      .get(key),
    undefined,
  );
});
test("retained job capacity rejects before worker spawn without pruning history", async (t) => {
  let spawned = 0;
  const f = await fixture(t, async (p) => {
    spawned++;
    return proposed(p);
  });
  const job = await enqueue(f);
  await waitFor(() => row(f, job.id).status === "proposed");
  const columns = [
    "id",
    "request_id",
    "principal_id",
    "request_version",
    "snapshot_hash",
    "snapshot_json",
    "mode",
    "status",
    "result_json",
    "error",
    "created_at",
    "updated_at",
    "expires_at",
    "lease_expires",
  ];
  const source = row(f, job.id);
  const insert = f.db.sqlite.prepare(
    `INSERT INTO runtime_jobs(${columns.join(",")}) VALUES(${columns.map(() => "?").join(",")})`,
  );
  f.db.transaction(() => {
    for (let i = 1; i < 200; i++)
      insert.run(
        ...columns.map((key) =>
          key === "id"
            ? "CAPACITY-" + i
            : key === "status"
              ? "failed"
              : source[key],
        ),
      );
  });
  await assert.rejects(enqueue(f), { status: 429 });
  assert.equal(spawned, 1);
  assert.equal(
    f.db.sqlite.prepare("SELECT COUNT(*) AS n FROM runtime_jobs").get().n,
    200,
  );
});
test("expired proposal and another principal cannot publish a comment", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const job = await enqueue(f);
  await waitFor(() => row(f, job.id).status === "proposed");
  await assert.rejects(
    f.queue.confirm(actor(f, "hr-1"), job.id, {
      expected_version: 1,
      comment: "Чужое",
    }),
    { status: 403 },
  );
  f.db.sqlite
    .prepare("UPDATE runtime_jobs SET expires_at=? WHERE id=?")
    .run(Date.now() - 1, job.id);
  await assert.rejects(
    f.queue.confirm(actor(f), job.id, {
      expected_version: 1,
      comment: "Позднее",
    }),
    { status: 409 },
  );
  assert.equal(request(f).version, 1);
});
test("membership revocation while reading confirmation snapshot is rechecked in transaction", async (t) => {
  const f = await fixture(t, async (p) => proposed(p));
  const job = await enqueue(f);
  await waitFor(() => row(f, job.id).status === "proposed");
  const snapshot = f.queue.snapshot.bind(f.queue);
  f.queue.snapshot = async (...args) => {
    const value = await snapshot(...args);
    f.db.sqlite
      .prepare(
        "UPDATE people_members SET status='suspended' WHERE id='coord-1'",
      )
      .run();
    return value;
  };
  await assert.rejects(
    f.queue.confirm(actor(f), job.id, {
      expected_version: 1,
      comment: "Уже нет доступа",
    }),
    { status: 403 },
  );
  assert.equal(request(f).version, 1);
});
test("cancellation during post-worker snapshot cannot create a proposal audit", async (t) => {
  const f = await fixture(t, async (payload) => proposed(payload));
  const original = f.queue.snapshot.bind(f.queue);
  let calls = 0,
    release,
    paused = false;
  f.queue.snapshot = async (...args) => {
    const value = await original(...args);
    if (++calls === 2) {
      paused = true;
      await new Promise((resolve) => {
        release = resolve;
      });
    }
    return value;
  };
  const job = await enqueue(f);
  await waitFor(() => paused);
  f.queue.cancel(actor(f), job.id);
  release();
  await waitFor(() => f.queue.active.size === 0);
  assert.equal(row(f, job.id).status, "cancelled");
  assert.equal(row(f, job.id).result_json, null);
  const events = f.db.sqlite
    .prepare("SELECT event_json FROM runtime_agent_audit WHERE job_id=?")
    .all(job.id)
    .map((record) => JSON.parse(record.event_json));
  assert.equal(
    events.filter((event) => event.type === "job_proposed").length,
    0,
  );
});
test("enqueue audit failure rolls back the job and never starts a worker", async (t) => {
  let spawned = 0;
  const f = await fixture(t, async (payload) => {
    spawned++;
    return proposed(payload);
  });
  f.db.sqlite.exec(
    "CREATE TRIGGER reject_job_audit BEFORE INSERT ON runtime_agent_audit BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  );
  await assert.rejects(enqueue(f));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(
    f.db.sqlite.prepare("SELECT COUNT(*) AS n FROM runtime_jobs").get().n,
    0,
  );
  assert.equal(spawned, 0);
});
test("proposal audit failure cannot leave a published result without its audit", async (t) => {
  let release;
  const f = await fixture(
    t,
    (payload) =>
      new Promise((resolve) => {
        release = () => resolve(proposed(payload));
      }),
  );
  const job = await enqueue(f);
  await waitFor(() => release);
  f.db.sqlite.exec(
    "CREATE TRIGGER reject_proposal_audit BEFORE INSERT ON runtime_agent_audit WHEN NEW.event_json LIKE '%job_proposed%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  );
  release();
  await waitFor(() => f.queue.active.size === 0);
  assert.equal(row(f, job.id).status, "failed");
  assert.equal(row(f, job.id).result_json, null);
});
test("cancellation audit failure rolls back status and does not kill the worker", async (t) => {
  let killed = false,
    ready = false;
  const f = await fixture(
    t,
    (payload, control) =>
      new Promise((resolve) => {
        ready = true;
        control.kill = () => {
          killed = true;
          resolve(proposed(payload));
        };
      }),
  );
  const job = await enqueue(f);
  await waitFor(() => ready);
  f.db.sqlite.exec(
    "CREATE TRIGGER reject_cancel_audit BEFORE INSERT ON runtime_agent_audit WHEN NEW.event_json LIKE '%job_cancelled%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  );
  assert.throws(() => f.queue.cancel(actor(f), job.id));
  assert.equal(row(f, job.id).status, "running");
  assert.equal(killed, false);
  f.db.sqlite.exec("DROP TRIGGER reject_cancel_audit");
  f.queue.cancel(actor(f), job.id);
  await waitFor(() => f.queue.active.size === 0);
  assert.equal(killed, true);
});
