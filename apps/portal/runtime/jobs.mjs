import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rawAccess, view, required, history } from "../server/workflow.mjs";
import { need, digest, RuntimeError } from "./auth.mjs";
const POLICY = {
  id: "policy:case11:v1",
  version: 1,
  text: "Синтетическая политика кейса 11. Процесс: релокация либо продление; обязательные виды на текущем шаге перечислены в required_kinds карточки. На P5 сверяют заявление и дополнительное соглашение, в том числе естественные даты. Расходы не требуются на P5; на этапе сбора расходов нужны авансовый отчёт и подтверждающие документы по карточке. Черновик замечания рекомендательный. Комментарий не является согласованием, подписью или выплатой. PDF и изображения требуют отдельного извлечения текста: не выдумывай их содержимое.",
};
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonical(value[key]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export const snapshotDigest = (value) => digest(canonical(value));
export async function providerConfigured() {
  for (const part of (process.env.PATH || "").split(delimiter))
    try {
      await access(join(part, "codex"), constants.X_OK);
      return true;
    } catch {}
  return false;
}
export class JobQueue {
  constructor(
    db,
    bucket,
    { workerRunner, python = process.env.PEOPLE_PYTHON || "python3" } = {},
  ) {
    this.db = db;
    this.sql = db.sqlite;
    this.bucket = bucket;
    this.runner = workerRunner;
    this.python = python;
    this.active = new Map();
    this.closed = false;
    this.pumping = false;
    this.policy = structuredClone(POLICY);
    this.sql
      .prepare(
        "UPDATE runtime_jobs SET status='failed',error='worker_interrupted_by_restart',lease_expires=0,updated_at=? WHERE status='running'",
      )
      .run(Date.now());
    this.timer = setInterval(() => this.pump(), 100);
    this.timer.unref();
  }
  member(id) {
    return this.sql.prepare("SELECT * FROM people_members WHERE id=?").get(id);
  }
  record(id) {
    const row = this.sql
      .prepare("SELECT data FROM people_records WHERE id=? AND kind='request'")
      .get(id);
    need(row, 404, "Заявка не найдена");
    return JSON.parse(row.data);
  }
  canStart(actor, r) {
    return (
      ["coordinator", "hr"].includes(actor.role) &&
      r.participants[actor.role] === actor.id
    );
  }
  async snapshot(actor, id) {
    const r = this.record(id);
    rawAccess(r, actor);
    const safe = view(r, actor);
    const docs = [];
    for (const doc of safe.documents) {
      let body = doc.content || "",
        actual_sha256 = doc.sha256 || digest(body);
      if (doc.storage_key) {
        const stored = await this.bucket.get(doc.storage_key);
        need(stored, 409, "Файл снимка отсутствует");
        actual_sha256 = digest(stored.body);
        if (doc.mime === "text/plain") {
          try {
            body = new TextDecoder("utf-8", { fatal: true }).decode(
              stored.body,
            );
          } catch {
            body = "[Текст недоступен: некорректный UTF-8]";
          }
        } else
          body =
            "[Бинарный документ: извлечение текста/OCR в демо не реализовано. Не делай выводов о содержимом.]";
      }
      if (body.length > 12000)
        body =
          body.slice(0, 12000) +
          "\n[Текст обрезан; полное содержимое не анализировалось]";
      docs.push({ ...doc, content: body, actual_sha256 });
    }
    return {
      request: {
        id: r.id,
        version: r.version,
        kind: r.kind,
        status: r.status,
        employee: { name: r.employee_name },
        from_city: r.from_city,
        to_city: r.to_city,
        start_date: r.start_date,
        end_date: r.end_date,
        assigned_to: r.participants.coordinator,
        scope_roles: [actor.id],
        required_kinds: required(r).filter((kind) =>
          safe.checklist.some((item) => item.kind === kind),
        ),
        source_record_hash: snapshotDigest(r),
      },
      documents: docs,
      policy: structuredClone(this.policy),
    };
  }
  public(row) {
    if (!row) return null;
    const result = row.result_json ? JSON.parse(row.result_json) : {};
    return {
      id: row.id,
      request_id: row.request_id,
      request_version: row.request_version,
      principal_id: row.principal_id,
      status: row.status,
      mode: row.mode,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
      expires_at: new Date(row.expires_at).toISOString(),
      review: result.review || null,
      tool_calls: result.tool_calls || [],
      error: row.error || null,
    };
  }
  get(actor, id) {
    const row = this.sql
      .prepare("SELECT * FROM runtime_jobs WHERE id=?")
      .get(id);
    need(row && row.principal_id === actor.id, 403, "Проверка недоступна");
    rawAccess(this.record(row.request_id), actor);
    return row;
  }
  async list(actor, id) {
    const request = this.record(id);
    rawAccess(request, actor);
    const configured = await providerConfigured();
    return {
      jobs: this.sql
        .prepare(
          "SELECT * FROM runtime_jobs WHERE request_id=? AND principal_id=? ORDER BY created_at DESC",
        )
        .all(id, actor.id)
        .map((row) => this.public(row)),
      can_start: this.canStart(actor, request),
      can_confirm:
        actor.role === "coordinator" &&
        request.participants.coordinator === actor.id,
      provider: { configured, name: configured ? "codex_cli" : "rules" },
    };
  }
  async enqueue(actor, id, body) {
    const r = this.record(id);
    rawAccess(r, actor);
    need(
      this.canStart(actor, r),
      403,
      "Проверка доступна назначенному координатору или HR",
    );
    need(
      Number.isInteger(body.expected_version) &&
        body.expected_version === r.version,
      409,
      "Заявка изменилась",
    );
    need(
      ["agent", "rules"].includes(body.mode),
      400,
      "Укажите режим agent или rules",
    );
    const snapshot = await this.snapshot(actor, id);
    need(
      Buffer.byteLength(JSON.stringify(snapshot)) <= 110000,
      413,
      "Слишком большой контекст документов",
    );
    const timestamp = Date.now(),
      jobId = "JOB-" + randomUUID();
    this.db.transaction(() => {
      need(
        this.sql.prepare("SELECT COUNT(*) AS n FROM runtime_jobs").get().n <
          200,
        429,
        "Достигнут лимит демозапусков",
      );
      need(
        !this.sql
          .prepare(
            "SELECT id FROM runtime_jobs WHERE principal_id=? AND status IN ('queued','running')",
          )
          .get(actor.id),
        429,
        "Проверка этого пользователя уже выполняется",
      );
      need(
        this.record(id).version === body.expected_version,
        409,
        "Заявка изменилась",
      );
      this.sql
        .prepare(
          "INSERT INTO runtime_jobs(id,request_id,principal_id,request_version,snapshot_hash,snapshot_json,mode,status,result_json,error,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          jobId,
          id,
          actor.id,
          r.version,
          snapshotDigest(snapshot),
          JSON.stringify(snapshot),
          body.mode,
          "queued",
          null,
          null,
          timestamp,
          timestamp,
          timestamp + 600000,
        );
      this.audit(jobId, actor.id, {
        type: "job_queued",
        request_id: id,
        status: "queued",
      });
    });
    setImmediate(() => this.pump());
    return this.public(
      this.sql.prepare("SELECT * FROM runtime_jobs WHERE id=?").get(jobId),
    );
  }
  audit(job, principal, event) {
    this.sql
      .prepare(
        "INSERT INTO runtime_agent_audit(job_id,principal_id,event_json,created_at) VALUES(?,?,?,?)",
      )
      .run(job, principal, JSON.stringify(event), Date.now());
  }
  async pump() {
    if (this.closed || this.pumping) return;
    this.pumping = true;
    try {
      for (const expired of this.sql
        .prepare(
          "SELECT id FROM runtime_jobs WHERE status='running' AND lease_expires>0 AND lease_expires<=?",
        )
        .all(Date.now())) {
        this.sql
          .prepare(
            "UPDATE runtime_jobs SET status='failed',error='worker_lease_expired',lease_expires=0,updated_at=? WHERE id=?",
          )
          .run(Date.now(), expired.id);
        this.active.get(expired.id)?.kill?.();
      }
      while (this.active.size < 2 && !this.closed) {
        const row = this.sql
          .prepare(
            "SELECT * FROM runtime_jobs WHERE status='queued' ORDER BY created_at LIMIT 1",
          )
          .get();
        if (!row) break;
        const claim = this.sql
          .prepare(
            "UPDATE runtime_jobs SET status='running',updated_at=?,lease_expires=? WHERE id=? AND status='queued'",
          )
          .run(Date.now(), Date.now() + 135000, row.id);
        if (!claim.changes) continue;
        const control = { kill: null };
        this.active.set(row.id, control);
        this.perform({ ...row, status: "running" }, control).finally(() => {
          this.active.delete(row.id);
          setImmediate(() => this.pump());
        });
      }
    } finally {
      this.pumping = false;
    }
  }
  async perform(row, control) {
    try {
      const actor = this.member(row.principal_id);
      need(
        actor?.status === "active" &&
          this.canStart(actor, this.record(row.request_id)),
        403,
        "Назначение или доступ изменились",
      );
      const payload = {
        job_id: row.id,
        principal_id: row.principal_id,
        snapshot: JSON.parse(row.snapshot_json),
        mode: row.mode,
      };
      const result = this.runner
        ? await this.runner(payload, control)
        : await this.runPython(payload, control);
      if (this.closed) return;
      const current = this.sql
        .prepare("SELECT status FROM runtime_jobs WHERE id=?")
        .get(row.id);
      if (current?.status !== "running") return;
      need(
        result?.review?.advisory_only === true &&
          Array.isArray(result.tool_calls),
        502,
        "Некорректный ответ agent bridge",
      );
      const latestActor = this.member(row.principal_id);
      need(
        latestActor?.status === "active" &&
          this.canStart(latestActor, this.record(row.request_id)),
        403,
        "Назначение или доступ изменились",
      );
      const latestSnapshot = await this.snapshot(latestActor, row.request_id);
      need(
        snapshotDigest(latestSnapshot) === row.snapshot_hash,
        409,
        "Снимок изменился",
        "stale_snapshot",
      );
      if (this.closed) return;
      this.db.transaction(() => {
        const timestamp = Date.now();
        const finalJob = this.sql
          .prepare("SELECT status,lease_expires FROM runtime_jobs WHERE id=?")
          .get(row.id);
        if (finalJob?.status !== "running") return;
        need(
          finalJob.lease_expires > timestamp,
          409,
          "Срок исполнения истёк",
          "worker_lease_expired",
        );
        const finalActor = this.member(row.principal_id);
        need(
          finalActor?.status === "active" &&
            this.canStart(finalActor, this.record(row.request_id)),
          403,
          "Назначение или доступ изменились",
        );
        need(
          snapshotDigest(this.record(row.request_id)) ===
            latestSnapshot.request.source_record_hash,
          409,
          "Снимок изменился",
          "stale_snapshot",
        );
        const changed = this.sql
          .prepare(
            "UPDATE runtime_jobs SET status='proposed',lease_expires=0,result_json=?,updated_at=?,expires_at=? WHERE id=? AND status='running' AND lease_expires>?",
          )
          .run(
            JSON.stringify(result),
            timestamp,
            timestamp + 600000,
            row.id,
            timestamp,
          );
        if (changed.changes !== 1) return;
        for (const event of (result.audit || []).slice(0, 30))
          this.audit(row.id, row.principal_id, event);
        this.audit(row.id, row.principal_id, {
          type: "job_proposed",
          status: "proposed",
          mode: result.review.mode,
          source_ids: result.review.source_ids,
        });
      });
    } catch (error) {
      if (!this.closed)
        this.sql
          .prepare(
            "UPDATE runtime_jobs SET status='failed',lease_expires=0,error=?,updated_at=? WHERE id=? AND status='running'",
          )
          .run(
            ["stale_snapshot", "worker_lease_expired"].includes(error.code)
              ? error.code
              : error instanceof RuntimeError
                ? "scope_or_bridge_rejected"
                : "worker_failed",
            Date.now(),
            row.id,
          );
    }
  }
  runPython(payload, control) {
    return new Promise((resolve, reject) => {
      const env = {};
      for (const key of [
        "PATH",
        "HOME",
        "TMPDIR",
        "USER",
        "LOGNAME",
        "LANG",
        "LC_ALL",
        "CODEX_HOME",
      ])
        if (process.env[key]) env[key] = process.env[key];
      const proc = spawn(
        this.python,
        [
          "-B",
          fileURLToPath(
            new URL("../../../prototype/bridge.py", import.meta.url),
          ),
        ],
        {
          env,
          stdio: ["pipe", "pipe", "pipe"],
          detached: process.platform !== "win32",
        },
      );
      control.kill = () => {
        try {
          if (process.platform !== "win32") process.kill(-proc.pid, "SIGKILL");
          else proc.kill("SIGKILL");
        } catch {}
      };
      let raw = Buffer.alloc(0),
        errBytes = 0,
        settled = false;
      const timer = setTimeout(() => {
        control.kill();
        finish(new Error("worker_timeout"));
      }, 130000);
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        error ? reject(error) : resolve(result);
      };
      proc.stdout.on("data", (chunk) => {
        if (raw.length + chunk.length > 250000) {
          control.kill();
          finish(new Error("worker_output_limit"));
        } else raw = Buffer.concat([raw, chunk]);
      });
      proc.stderr.on("data", (chunk) => {
        errBytes += chunk.length;
        if (errBytes > 65536) {
          control.kill();
          finish(new Error("worker_stderr_limit"));
        }
      });
      proc.on("error", (error) => finish(error));
      proc.on("close", (code) => {
        if (code !== 0) return finish(new Error("worker_failed"));
        try {
          finish(null, JSON.parse(raw.toString("utf8")));
        } catch {
          finish(new Error("worker_invalid_json"));
        }
      });
      proc.stdin.on("error", () => {});
      proc.stdin.end(JSON.stringify(payload));
    });
  }
  async confirm(actor, id, body) {
    const row = this.get(actor, id),
      r = this.record(row.request_id);
    need(
      actor.role === "coordinator" && r.participants.coordinator === actor.id,
      403,
      "Публикация доступна назначенному координатору",
    );
    need(
      row.status === "proposed" && row.expires_at > Date.now(),
      409,
      "Предложение истекло или использовано",
    );
    need(
      Number.isInteger(body.expected_version) &&
        body.expected_version === r.version &&
        r.version === row.request_version,
      409,
      "Заявка изменилась",
    );
    need(
      typeof body.comment === "string" &&
        body.comment.trim().length > 0 &&
        body.comment.length <= 4000,
      400,
      "Комментарий: от 1 до 4000 символов",
    );
    const snapshot = await this.snapshot(actor, row.request_id);
    need(
      snapshotDigest(snapshot) === row.snapshot_hash,
      409,
      "Снимок документов или политики изменился",
    );
    const at = new Date().toISOString(),
      comment = {
        id: "COMMENT-" + randomUUID(),
        text: body.comment.trim(),
        actor: actor.name,
        at,
        review_id: id,
      };
    const result = JSON.parse(row.result_json);
    result.review.status = "confirmed";
    result.review.published_comment = comment.text;
    this.db.transaction(() => {
      const freshActor = this.member(actor.id);
      need(
        freshActor?.status === "active" &&
          freshActor.role === "coordinator" &&
          this.record(row.request_id).participants.coordinator ===
            freshActor.id,
        403,
        "Назначение или доступ изменились",
      );
      const latest = this.sql
        .prepare("SELECT * FROM runtime_jobs WHERE id=?")
        .get(id);
      need(
        latest.status === "proposed" && latest.expires_at > Date.now(),
        409,
        "Предложение использовано",
      );
      const current = this.record(row.request_id);
      need(
        current.version === r.version &&
          snapshotDigest(current) === snapshot.request.source_record_hash,
        409,
        "Заявка изменилась",
      );
      history(
        current,
        actor,
        "Комментарий по проверке комплекта",
        comment.text,
      );
      current.history.at(-1).review_id = id;
      current.version++;
      const changed = this.sql
        .prepare(
          "UPDATE people_records SET version=?,data=? WHERE id=? AND kind='request' AND version=?",
        )
        .run(current.version, JSON.stringify(current), current.id, r.version);
      need(changed.changes === 1, 409, "Заявка изменилась");
      this.sql
        .prepare(
          "UPDATE runtime_jobs SET status='confirmed',result_json=?,updated_at=? WHERE id=?",
        )
        .run(JSON.stringify(result), Date.now(), id);
      this.audit(id, actor.id, {
        type: "human_comment_confirmed",
        status: "confirmed",
        request_id: r.id,
        version_before: r.version,
        version_after: current.version,
        business_status_unchanged: true,
      });
      this.sql
        .prepare(
          "INSERT INTO people_audit(id,actor,action,target,timestamp,actor_id,principal_id,version_before,version_after,outcome) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          "AUD-" + randomUUID(),
          actor.name,
          "Опубликован комментарий agent review",
          r.id,
          at,
          actor.id,
          actor.id,
          r.version,
          r.version + 1,
          "success",
        );
    });
    return {
      job: this.public(
        this.sql.prepare("SELECT * FROM runtime_jobs WHERE id=?").get(id),
      ),
      request_version: r.version + 1,
      comment,
    };
  }
  cancel(actor, id, reject = false) {
    const row = this.get(actor, id);
    need(
      (reject ? ["proposed"] : ["queued", "running"]).includes(row.status),
      409,
      "Проверка уже завершена",
    );
    const status = reject ? "rejected" : "cancelled";
    this.db.transaction(() => {
      const changed = this.sql
        .prepare(
          "UPDATE runtime_jobs SET status=?,lease_expires=0,updated_at=? WHERE id=? AND status=?",
        )
        .run(status, Date.now(), id, row.status);
      need(changed.changes === 1, 409, "Проверка уже завершена");
      this.audit(id, actor.id, {
        type: reject ? "job_rejected" : "job_cancelled",
        status,
      });
    });
    if (!reject) this.active.get(id)?.kill?.();
    return this.public(
      this.sql.prepare("SELECT * FROM runtime_jobs WHERE id=?").get(id),
    );
  }
  async close() {
    this.closed = true;
    clearInterval(this.timer);
    for (const control of this.active.values()) control.kill?.();
    for (let i = 0; i < 100 && this.active.size; i++)
      await new Promise((r) => setTimeout(r, 10));
  }
}
