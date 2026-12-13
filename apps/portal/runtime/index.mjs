import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { timingSafeEqual } from "node:crypto";
import { openDatabase } from "./database.mjs";
import { fileBucket } from "./files.mjs";
import { authService, RuntimeError, need } from "./auth.mjs";
import { JobQueue } from "./jobs.mjs";
import { handleApi } from "../server/portal.mjs";
import { reconcileFileIntents } from "../server/files.mjs";
import { employeeServices } from "../server/employee-services.mjs";
import { seedWorkplace } from "../server/workplace-seed.mjs";
export { seedDemo, initAdmin, DEMO_PASSWORD } from "./seed.mjs";
export { openDatabase } from "./database.mjs";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
function compare(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
function strict(body, keys) {
  need(
    body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).sort().join() === keys.sort().join(),
    400,
    "Некорректная схема запроса",
  );
  return body;
}
export async function startServer({
  dataDir,
  host = "127.0.0.1",
  port = 8782,
  staticDir = fileURLToPath(new URL("../../../dist/", import.meta.url)),
  origin,
  workerRunner,
  python,
  logger = () => {},
} = {}) {
  need(
    typeof dataDir === "string" && dataDir.length > 0,
    400,
    "Укажите dataDir",
  );
  const db = openDatabase(dataDir),
    bucket = fileBucket(dataDir);
  seedWorkplace(db);
  const workplace = employeeServices(db);
  let recovery;
  try {
    recovery = await reconcileFileIntents(db, bucket);
  } catch (error) {
    db.close();
    throw error;
  }
  const jobs = new JobQueue(db, bucket, { workerRunner, python });
  let expectedOrigin = origin;
  let closed = false;
  const rates = new Map();
  function rate(key, max, window = 60000) {
    const now = Date.now();
    for (const [k, v] of rates) if (v.until <= now) rates.delete(k);
    need(rates.size < 2000 || rates.has(key), 429, "Лимит клиентов");
    let state = rates.get(key);
    if (!state) {
      state = { n: 0, until: now + window };
      rates.set(key, state);
    }
    need(++state.n <= max, 429, "Слишком много запросов");
  }
  let auth;
  const server = createServer(async (req, res) => {
    const began = Date.now();
    let path = "/";
    try {
      const parsed = new URL(req.url, expectedOrigin);
      path = parsed.pathname;
      need(
        req.headers.host === new URL(expectedOrigin).host,
        403,
        "Недопустимый Host",
      );
      rate(req.socket.remoteAddress, 600);
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers))
        if (value !== undefined)
          headers.set(name, Array.isArray(value) ? value.join(",") : value);
      const json = (status, data, cookie) => {
        const body = JSON.stringify(data);
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": Buffer.byteLength(body),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          ...(cookie ? { "Set-Cookie": cookie } : {}),
        });
        res.end(body);
      };
      if (path === "/health/live") return json(200, { ok: true });
      if (path === "/health/ready") {
        const initialized = !!db.sqlite
          .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
          .get();
        return json(initialized && recovery.failed === 0 ? 200 : 503, {
          ok: initialized && recovery.failed === 0,
          file_recovery: recovery,
        });
      }
      if (!path.startsWith("/api/")) {
        need(["GET", "HEAD"].includes(req.method), 404, "Маршрут не найден");
        let relative =
          decodeURIComponent(path).replace(/^\//, "") || "index.html";
        const root = resolve(staticDir);
        let target = resolve(root, relative);
        need(
          target.startsWith(root + sep) || target === root,
          404,
          "Файл не найден",
        );
        let info;
        try {
          info = await stat(target);
        } catch {}
        if (!info?.isFile()) {
          need(!extname(relative), 404, "Файл не найден");
          target = resolve(root, "index.html");
        }
        let bytes;
        try {
          bytes = await readFile(target);
        } catch {
          throw new RuntimeError(404, "Frontend ещё не собран");
        }
        res.writeHead(200, {
          "Content-Type": MIME[extname(target)] || "application/octet-stream",
          "Content-Length": bytes.length,
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        });
        return res.end(req.method === "HEAD" ? undefined : bytes);
      }
      let session = auth.find(headers);
      if (req.method === "GET" && path === "/api/auth/session") {
        let issued;
        if (!session) {
          issued = auth.issue();
          session = issued.session;
        }
        return json(200, auth.envelope(session), issued?.cookie);
      }
      let raw = Buffer.alloc(0),
        body = {};
      const mutation = !["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (mutation) {
        need(
          headers.get("origin") === expectedOrigin,
          403,
          "Недопустимый Origin",
        );
        need(
          session && compare(headers.get("x-csrf-token"), session.csrf),
          403,
          "Недействительный CSRF токен",
        );
        need(
          headers.get("content-type")?.split(";")[0] === "application/json",
          400,
          "Ожидается JSON",
        );
        need(
          !headers.get("transfer-encoding") ||
            headers.get("transfer-encoding") === "chunked",
          400,
          "Некорректная передача",
        );
        const max = path.startsWith("/api/auth/") ? 4096 : 4500000;
        need(
          !headers.get("content-length") ||
            Number(headers.get("content-length")) <= max,
          413,
          "Слишком большой запрос",
        );
        for await (const chunk of req) {
          need(raw.length + chunk.length <= max, 413, "Слишком большой запрос");
          raw = Buffer.concat([raw, chunk]);
        }
        try {
          body = JSON.parse(raw.toString("utf8") || "{}");
        } catch {
          throw new RuntimeError(400, "Некорректный JSON");
        }
        need(
          body && typeof body === "object" && !Array.isArray(body),
          400,
          "Ожидается JSON объект",
        );
      }
      if (path.startsWith("/api/auth/")) {
        need(req.method === "POST", 404, "Маршрут не найден");
        rate("auth:" + req.socket.remoteAddress, 30);
        let issued;
        if (path === "/api/auth/login")
          issued = auth.login(strict(body, ["email", "password"]), session);
        else if (path === "/api/auth/logout") {
          strict(body, []);
          issued = auth.issue(null, session);
        } else if (path === "/api/auth/activate")
          issued = auth.activate(
            strict(body, ["email", "password", "token"]),
            session,
          );
        else throw new RuntimeError(404, "Маршрут не найден");
        return json(200, auth.envelope(issued.session), issued.cookie);
      }
      need(session?.member, 401, "Войдите в People");
      need(
        !!db.sqlite
          .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
          .get(),
        503,
        "Сначала выполните CLI инициализацию",
      );
      const actor = session.member;
      if (path.startsWith("/api/preview") || path === "/api/invitations/accept")
        throw new RuntimeError(
          403,
          "В standalone режиме используйте вход в собственную учётную запись",
        );
      if (path === "/api/workplace" || path.startsWith("/api/workplace/")) {
        const result = workplace.handle(
          actor,
          path,
          req.method,
          body,
          parsed.searchParams,
        );
        if (result.bytes) {
          res.writeHead(200, {
            "Content-Type": "application/pdf",
            "Content-Length": result.bytes.length,
            "Content-Disposition":
              'attachment; filename="' + result.filename + '"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          return res.end(result.bytes);
        }
        return json(result.status || 200, result.data);
      }
      let match = path.match(/^\/api\/requests\/([^/]+)\/agent-reviews$/);
      if (match) {
        const id = decodeURIComponent(match[1]);
        if (req.method === "GET") return json(200, await jobs.list(actor, id));
        if (req.method === "POST")
          return json(202, {
            job: await jobs.enqueue(
              actor,
              id,
              strict(body, ["expected_version", "mode"]),
            ),
          });
        throw new RuntimeError(404, "Маршрут не найден");
      }
      match = path.match(
        /^\/api\/agent-reviews\/([^/]+)(?:\/(confirm|cancel|reject))?$/,
      );
      if (match) {
        const [, id, action] = match;
        if (req.method === "GET" && !action)
          return json(200, { job: jobs.public(jobs.get(actor, id)) });
        need(req.method === "POST" && action, 404, "Маршрут не найден");
        if (action === "confirm")
          return json(
            200,
            await jobs.confirm(
              actor,
              id,
              strict(body, ["expected_version", "comment"]),
            ),
          );
        if (action === "reject") {
          strict(body, ["reason"]);
          need(
            typeof body.reason === "string" && body.reason.length <= 1000,
            400,
            "Некорректная причина",
          );
          return json(200, { job: jobs.cancel(actor, id, true) });
        }
        strict(body, []);
        return json(200, { job: jobs.cancel(actor, id) });
      }
      // Rebuild an identity-only trusted header set. No browser auth/preview header crosses this boundary.
      const trusted = new Headers({
        "oai-authenticated-user-id": actor.subject,
        "oai-authenticated-user-email": actor.email,
        "oai-authenticated-user-full-name": encodeURIComponent(actor.name),
        "oai-authenticated-user-full-name-encoding": "percent-encoded-utf-8",
      });
      if (mutation) {
        trusted.set("content-type", "application/json");
        trusted.set("origin", expectedOrigin);
      }
      const request = new Request(expectedOrigin + req.url, {
        method: req.method,
        headers: trusted,
        ...(mutation ? { body: raw } : {}),
      });
      const result = await handleApi(request, db, bucket);
      let bytes;
      if (path === "/api/state" && result.ok) {
        const state = await result.json();
        state.workplace_tasks = workplace.tasks(actor).map((r) => ({
          id: r.id,
          request_id: r.id,
          title: r.employee_name + " · " + r.kind_label,
          status_label: r.status_label,
          action_label: r.actions[0].label,
          href: "/workplace/" + r.id,
        }));
        bytes = Buffer.from(JSON.stringify(state));
      } else bytes = Buffer.from(await result.arrayBuffer());
      const outgoing = {};
      for (const [key, value] of result.headers)
        if (key !== "set-cookie") outgoing[key] = value;
      outgoing["Content-Length"] = bytes.length;
      outgoing["X-Content-Type-Options"] = "nosniff";
      outgoing["Cache-Control"] = "no-store";
      res.writeHead(result.status, outgoing);
      res.end(bytes);
    } catch (error) {
      if (!res.headersSent) {
        const status = error.status || 500;
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(
          JSON.stringify({
            error: error.status ? error.message : "Ошибка локального сервера",
            ...(error.code ? { code: error.code } : {}),
          }),
        );
      } else res.destroy();
    } finally {
      logger({
        method: req.method,
        path,
        status: res.statusCode,
        duration_ms: Date.now() - began,
      });
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.maxRequestsPerSocket = 100;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  expectedOrigin =
    origin ||
    `http://${host.includes(":") ? "[" + host + "]" : host}:${address.port}`;
  auth = authService(db, { secure: expectedOrigin.startsWith("https://") });
  jobs.pump();
  return {
    server,
    db,
    bucket,
    jobs,
    url: expectedOrigin,
    async close() {
      if (closed) return;
      closed = true;
      await jobs.close();
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeIdleConnections();
      });
      db.close();
    },
  };
}
