import {
  randomBytes,
  randomUUID,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { ROLES } from "../server/workflow.mjs";
export class RuntimeError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const need = (condition, status, message, code) => {
  if (!condition) throw new RuntimeError(status, message, code);
};
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function passwordHash(password) {
  need(
    typeof password === "string" &&
      password.length >= 12 &&
      password.length <= 128,
    400,
    "Пароль: от 12 до 128 символов",
  );
  const salt = randomBytes(16).toString("hex");
  return (
    salt +
    ":" +
    scryptSync(password, salt, 32, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }).toString("hex")
  );
}
function verify(password, hash) {
  if (typeof password !== "string" || password.length > 128) return false;
  const [salt, wanted] = hash.split(":");
  const actual = scryptSync(password, salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return (
    wanted?.length === 64 && timingSafeEqual(actual, Buffer.from(wanted, "hex"))
  );
}
export function publicUser(m) {
  return m
    ? {
        id: m.id,
        email: m.email,
        name: m.name,
        role: m.role,
        role_label: ROLES[m.role],
        department: m.department,
        status: m.status,
        is_demo: !!m.is_demo,
      }
    : null;
}
export function authService(db, { secure = false } = {}) {
  const sql = db.sqlite;
  const ttl = 8 * 3600 * 1000;
  const dummy = passwordHash("Dummy-Unknown-Account-2027!");
  const cookie = (token) =>
    `people_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ttl / 1000}${secure ? "; Secure" : ""}`;
  function find(headers) {
    const token = (headers.get("cookie") || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("people_session="))
      ?.slice(15);
    if (!token || token.length > 100) return null;
    const session = sql
      .prepare(
        "SELECT * FROM runtime_sessions WHERE token_hash=? AND expires_at>?",
      )
      .get(digest(token), Date.now());
    if (!session) return null;
    const member = session.member_id
      ? sql
          .prepare("SELECT * FROM people_members WHERE id=?")
          .get(session.member_id)
      : null;
    if (session.member_id && (!member || member.status !== "active"))
      return null;
    return { ...session, member };
  }
  function issue(member_id = null, old = null) {
    sql
      .prepare("DELETE FROM runtime_sessions WHERE expires_at<=?")
      .run(Date.now());
    if (old)
      sql
        .prepare("DELETE FROM runtime_sessions WHERE token_hash=?")
        .run(old.token_hash);
    need(
      sql.prepare("SELECT COUNT(*) AS n FROM runtime_sessions").get().n < 1000,
      429,
      "Лимит сессий",
    );
    const token = randomBytes(32).toString("base64url"),
      csrf = randomBytes(24).toString("base64url");
    sql
      .prepare("INSERT INTO runtime_sessions VALUES(?,?,?,?)")
      .run(digest(token), member_id, csrf, Date.now() + ttl);
    return {
      session: find(new Headers({ cookie: "people_session=" + token })),
      cookie: cookie(token),
    };
  }
  function envelope(session) {
    return {
      authenticated: !!session?.member,
      user: publicUser(session?.member),
      csrf_token: session.csrf,
      environment: "synthetic-local",
      initialized: !!sql
        .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
        .get(),
    };
  }
  function login(body, old) {
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const account = sql
      .prepare("SELECT * FROM runtime_accounts WHERE email=?")
      .get(email);
    const valid = verify(body.password, account?.password_hash || dummy);
    need(
      account && valid,
      401,
      "Неверный email или пароль",
      "invalid_credentials",
    );
    const member = sql
      .prepare("SELECT * FROM people_members WHERE id=?")
      .get(account.member_id);
    need(member?.status === "active", 403, "Доступ приостановлен");
    return issue(member.id, old);
  }
  function activate(body, old) {
    need(
      typeof body.token === "string" &&
        body.token.length <= 200 &&
        typeof body.email === "string",
      400,
      "Некорректное приглашение",
    );
    const hashed = passwordHash(body.password);
    const email = body.email.trim().toLowerCase();
    return db.transaction(() => {
      const member = sql
        .prepare("SELECT * FROM people_members WHERE invitation_hash=?")
        .get(digest(body.token));
      need(
        member && member.invitation_expires > Date.now(),
        409,
        "Приглашение использовано или истекло",
      );
      need(member.email === email, 403, "Email не совпадает с приглашением");
      need(member.status !== "suspended", 403, "Доступ приостановлен");
      need(
        !sql
          .prepare(
            "SELECT member_id FROM runtime_accounts WHERE member_id=? OR email=?",
          )
          .get(member.id, email),
        409,
        "Аккаунт уже активирован",
      );
      sql
        .prepare("INSERT INTO runtime_accounts VALUES(?,?,?,?)")
        .run(member.id, email, hashed, Date.now());
      sql
        .prepare(
          "UPDATE people_members SET subject=?,status='active',invitation_hash=NULL,invitation_expires=NULL WHERE id=?",
        )
        .run("local:" + member.id, member.id);
      sql
        .prepare(
          "INSERT INTO people_audit(id,actor,action,target,timestamp,actor_id,principal_id,version_before,version_after,outcome) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          "AUTH-" + randomUUID(),
          member.name,
          "AccountActivated",
          member.id,
          new Date().toISOString(),
          member.id,
          member.id,
          null,
          null,
          "success",
        );
      return issue(member.id, old);
    });
  }
  return { find, issue, envelope, login, activate };
}
