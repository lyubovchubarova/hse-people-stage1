import { randomUUID, createHash } from "node:crypto";
import { need } from "../runtime/auth.mjs";
import { createDemoCertificate } from "./demo-pdf.mjs";

const KINDS = [
  ["vacation", "Отпуск", "Учебный баланс: 28 календарных дней в год"],
  [
    "sick_leave",
    "Больничный",
    "Сообщение об отсутствии без медицинских данных",
  ],
  ["remote_work", "Удалённая работа", "Согласование работы вне офиса"],
  ["day_off", "Отгул", "Согласование периода отсутствия"],
  ["business_trip", "Командировка", "Маршрут и учебный бюджет поездки"],
  ["certificate", "Справка", "Тестовый PDF после подготовки HR"],
  ["equipment", "Оборудование", "Выдача и возврат тестового оборудования"],
  ["training", "Обучение", "Согласование курса и прохождение уроков"],
].map(([id, label, description]) => ({ id, label, description }));
const LABELS = {
  pending_manager: "На согласовании руководителя",
  pending_hr: "На согласовании HR",
  approved: "Согласовано",
  rejected: "Отклонено",
  cancelled: "Отменено",
  reported: "Сообщено",
  closed: "Закрыто",
  preparing: "Готовится",
  ready: "Готово",
  issued: "Выдано",
  return_requested: "Ожидает возврата",
  returned: "Возвращено",
};
const ACTIONS = {
  approve: "Согласовать",
  reject: "Отклонить",
  cancel: "Отменить",
  prepare: "Начать подготовку",
  ready: "Справка готова",
  issue: "Выдать оборудование",
  request_return: "Запросить возврат",
  receive_return: "Принять возврат",
  extend: "Продлить",
  close: "Закрыть",
};
const timed = new Set([
  "vacation",
  "sick_leave",
  "remote_work",
  "day_off",
  "business_trip",
]);
const active = new Set([
  "pending_manager",
  "pending_hr",
  "approved",
  "reported",
]);
const iso = () => new Date().toISOString();
const uid = (p) => p + randomUUID();
function schema(value, allowed, required = allowed) {
  need(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => allowed.includes(k)) &&
      required.every((k) => Object.hasOwn(value, k)),
    400,
    "Некорректная схема запроса",
  );
}
function text(v, key, { required = false, max = 1000 } = {}) {
  if (v === undefined) {
    need(!required, 400, "Заполните " + key);
    return;
  }
  need(
    typeof v === "string" &&
      v.length <= max &&
      (!required || v.trim().length > 0),
    400,
    "Некорректное поле " + key,
  );
}
function date(v) {
  need(
    typeof v === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
      new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v,
    400,
    "Некорректная дата",
  );
  return v;
}
const days = (a, b) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
export function employeeServices(db) {
  const sql = db.sqlite;
  const records = (kind) =>
    sql
      .prepare("SELECT data FROM people_records WHERE kind=? ORDER BY id")
      .all(kind)
      .map((r) => JSON.parse(r.data));
  const member = (id) =>
    sql
      .prepare("SELECT * FROM people_members WHERE id=? AND status='active'")
      .get(id);
  const members = () =>
    sql
      .prepare("SELECT * FROM people_members WHERE status='active' ORDER BY id")
      .all();
  function record(id, kind) {
    const row = sql
      .prepare("SELECT data FROM people_records WHERE id=? AND kind=?")
      .get(id, kind);
    need(row, 404, "Запись не найдена");
    return JSON.parse(row.data);
  }
  function insert(kind, r, owner, dept) {
    sql
      .prepare(
        "INSERT INTO people_records(id,kind,owner_id,department,version,data) VALUES(?,?,?,?,?,?)",
      )
      .run(r.id, kind, owner, dept, r.version, JSON.stringify(r));
  }
  function save(kind, r, version) {
    r.version = version + 1;
    need(
      Number(
        sql
          .prepare(
            "UPDATE people_records SET version=?,data=? WHERE id=? AND kind=? AND version=?",
          )
          .run(r.version, JSON.stringify(r), r.id, kind, version).changes,
      ) === 1,
      409,
      "Запись изменилась. Обновите карточку",
    );
  }
  function audit(actor, action, target, before, after) {
    sql
      .prepare(
        "INSERT INTO people_audit(id,actor,action,target,timestamp,actor_id,principal_id,version_before,version_after,outcome) VALUES(?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        uid("WAUD-"),
        actor.name,
        "Workplace" + action,
        target,
        iso(),
        actor.id,
        actor.id,
        before,
        after,
        "success",
      );
  }
  function notify(id, title, body, href = "/workplace") {
    const to = member(id);
    if (!to) return;
    const r = {
      id: uid("WNTF-"),
      title,
      body,
      text: title + (body ? " — " + body : ""),
      href,
      read: false,
      created_at: iso(),
      version: 1,
    };
    insert("notification", r, id, to.department);
  }
  function routing(actor) {
    const mgr = member(actor.manager_id),
      hr = members()
        .filter(
          (m) =>
            ["hr", "hr_head"].includes(m.role) &&
            m.department === actor.department &&
            m.id !== actor.id,
        )
        .sort(
          (a, b) =>
            (a.role === "hr" ? 0 : 1) - (b.role === "hr" ? 0 : 1) ||
            a.id.localeCompare(b.id),
        )[0];
    return {
      manager_id:
        mgr &&
        mgr.id !== actor.id &&
        ["old_manager", "new_manager", "director"].includes(mgr.role)
          ? mgr.id
          : null,
      hr_id: hr?.id || null,
      configured: !!(
        mgr &&
        mgr.id !== actor.id &&
        ["old_manager", "new_manager", "director"].includes(mgr.role) &&
        hr
      ),
    };
  }
  const isHR = (a, r) =>
    a.id === r.hr_id &&
    ["hr", "hr_head"].includes(a.role) &&
    a.department === r.department;
  const isManager = (a, r) =>
    a.id === r.manager_id &&
    ["old_manager", "new_manager", "director"].includes(a.role);
  const visible = (a, r) =>
    a.id === r.employee_id ||
    isHR(a, r) ||
    (!["sick_leave", "certificate"].includes(r.kind) && isManager(a, r));
  function get(a, id) {
    const r = record(id, "employee_service");
    need(visible(a, r), 404, "Заявка не найдена");
    return r;
  }
  function actions(a, r) {
    const ids = [];
    const owner = a.id === r.employee_id;
    if (owner) {
      if (["pending_manager", "pending_hr", "preparing"].includes(r.status))
        ids.push("cancel");
      if (r.kind === "sick_leave" && r.status === "reported")
        ids.push("extend");
      if (r.kind === "equipment" && r.status === "issued")
        ids.push("request_return");
    }
    if (!owner) {
      if (r.status === "pending_manager" && isManager(a, r))
        ids.push("approve", "reject");
      if (isHR(a, r)) {
        if (r.status === "pending_hr")
          ids.push(
            r.kind === "certificate"
              ? "prepare"
              : r.kind === "equipment"
                ? "issue"
                : "approve",
            "reject",
          );
        if (r.kind === "certificate" && r.status === "preparing")
          ids.push("ready", "reject");
        if (
          r.kind === "equipment" &&
          ["issued", "return_requested"].includes(r.status)
        )
          ids.push("receive_return");
        if (r.kind === "sick_leave" && r.status === "reported")
          ids.push("close");
      }
    }
    return ids.map((id) => ({
      id,
      label: ACTIONS[id],
      ...(id === "reject" ? { requires_comment: true } : {}),
    }));
  }
  function view(a, r) {
    return {
      ...r,
      kind_label: KINDS.find((kind) => kind.id === r.kind)?.label || r.kind,
      status_label: LABELS[r.status],
      actions: actions(a, r),
      can_download:
        r.kind === "certificate" &&
        r.status === "ready" &&
        (a.id === r.employee_id || isHR(a, r)),
    };
  }
  function balances(a, year = new Date().getUTCFullYear(), exclude) {
    let reserved = 0,
      used = 0;
    for (const r of records("employee_service"))
      if (
        r.id !== exclude &&
        r.employee_id === a.id &&
        r.kind === "vacation" &&
        r.fields.start_date.startsWith(year + "-")
      ) {
        const n = days(r.fields.start_date, r.fields.end_date);
        if (["pending_manager", "pending_hr"].includes(r.status)) reserved += n;
        if (r.status === "approved") used += n;
      }
    return {
      year,
      total: 28,
      reserved,
      used,
      available: 28 - reserved - used,
      unit: "calendar_days",
      educational: true,
    };
  }
  function validateFields(kind, f) {
    need(
      KINDS.some((k) => k.id === kind),
      400,
      "Неизвестный сервис",
    );
    const optional = ["reason"];
    let required = [];
    let allowed = [];
    if (timed.has(kind)) {
      required = ["start_date", "end_date"];
      allowed = [...required, ...optional];
      if (kind === "vacation") allowed.push("deputy_id");
      if (kind === "sick_leave") allowed.push("note");
      if (kind === "business_trip") {
        required.push("city", "purpose", "budget_kopecks");
        allowed.push("city", "purpose", "budget_kopecks");
      }
    } else if (kind === "certificate") {
      required = ["certificate_type"];
      allowed = [...required, "purpose"];
    } else if (kind === "equipment") {
      required = ["equipment_type", "reason"];
      allowed = required;
    } else {
      required = ["course_id", "reason"];
      allowed = required;
    }
    schema(f, allowed, required);
    for (const [k, v] of Object.entries(f))
      if (!["start_date", "end_date", "budget_kopecks"].includes(k))
        text(v, k, {
          required: required.includes(k),
          max: k === "note" ? 500 : 1000,
        });
    if (timed.has(kind)) {
      date(f.start_date);
      date(f.end_date);
      need(
        f.start_date <= f.end_date && days(f.start_date, f.end_date) <= 366,
        400,
        "Некорректный период",
      );
    }
    if (kind === "vacation") {
      need(
        f.start_date.slice(0, 4) === f.end_date.slice(0, 4),
        422,
        "В учебном режиме отпуск оформляется в пределах одного календарного года",
      );
      if (f.deputy_id)
        need(member(f.deputy_id), 400, "Замещающий сотрудник не найден");
    }
    if (kind === "business_trip")
      need(
        Number.isSafeInteger(f.budget_kopecks) && f.budget_kopecks >= 0,
        400,
        "Бюджет должен быть целым числом копеек",
      );
    if (kind === "certificate")
      need(
        ["employment", "income"].includes(f.certificate_type),
        400,
        "Неизвестный вид справки",
      );
    if (kind === "equipment")
      need(
        ["laptop", "monitor", "headset"].includes(f.equipment_type),
        400,
        "Неизвестный тип оборудования",
      );
    if (kind === "training") record(f.course_id, "workplace_course");
    return structuredClone(f);
  }
  function availability(a, kind, f, exclude) {
    if (kind === "vacation")
      need(
        days(f.start_date, f.end_date) <=
          balances(a, Number(f.start_date.slice(0, 4)), exclude).available,
        422,
        "Недостаточно дней учебного отпуска",
      );
    if (!timed.has(kind) || kind === "sick_leave") return;
    for (const r of records("employee_service"))
      if (
        r.id !== exclude &&
        r.employee_id === a.id &&
        r.kind !== "sick_leave" &&
        timed.has(r.kind) &&
        active.has(r.status) &&
        r.fields.start_date <= f.end_date &&
        r.fields.end_date >= f.start_date
      )
        need(false, 409, "Период пересекается с действующей заявкой");
  }
  function notifications(r, action) {
    notify(
      r.employee_id,
      KINDS.find((k) => k.id === r.kind).label + ": " + LABELS[r.status],
      ACTIONS[action] || "Заявка создана",
      "/workplace/" + r.id,
    );
    const next =
      r.status === "pending_manager"
        ? r.manager_id
        : ["pending_hr", "preparing", "return_requested", "reported"].includes(
              r.status,
            )
          ? r.hr_id
          : null;
    if (next && next !== r.employee_id)
      notify(
        next,
        "Новая задача: " + KINDS.find((k) => k.id === r.kind).label,
        r.employee_name,
        "/workplace/" + r.id,
      );
    if (r.kind === "sick_leave" && r.manager_id)
      notify(
        r.manager_id,
        "Отсутствие сотрудника",
        r.employee_name +
          ": " +
          r.fields.start_date +
          " — " +
          r.fields.end_date,
        "/calendar",
      );
  }
  function create(a, body) {
    schema(body, ["kind", "fields"]);
    return db.transaction(() => {
      const fields = validateFields(body.kind, body.fields),
        route = routing(a);
      need(
        route.hr_id,
        422,
        "Для подразделения не настроен HR, отличный от заявителя",
      );
      if (!["sick_leave", "certificate"].includes(body.kind))
        need(
          route.manager_id,
          422,
          "В профиле не настроен активный руководитель",
        );
      availability(a, body.kind, fields);
      const at = iso(),
        r = {
          id: uid("WS-"),
          kind: body.kind,
          employee_id: a.id,
          employee_name: a.name,
          department: a.department,
          manager_id: route.manager_id,
          hr_id: route.hr_id,
          status:
            body.kind === "sick_leave"
              ? "reported"
              : body.kind === "certificate"
                ? "pending_hr"
                : "pending_manager",
          version: 1,
          fields,
          history: [
            {
              actor_id: a.id,
              actor: a.name,
              action: "create",
              comment: "",
              at,
            },
          ],
          created_at: at,
          updated_at: at,
        };
      insert("employee_service", r, a.id, a.department);
      audit(a, "Created", r.id, null, 1);
      notifications(r, "create");
      return view(a, r);
    });
  }
  function action(a, id, body) {
    schema(
      body,
      ["action", "version", "comment", "asset_id", "end_date"],
      ["action", "version"],
    );
    need(
      Number.isSafeInteger(body.version) && body.version > 0,
      400,
      "Некорректная версия",
    );
    text(body.comment, "comment");
    return db.transaction(() => {
      const r = get(a, id);
      need(
        r.version === body.version,
        409,
        "Запись изменилась. Обновите карточку",
      );
      need(
        actions(a, r).some((x) => x.id === body.action),
        403,
        "Действие недоступно",
      );
      need(
        !Object.hasOwn(body, "asset_id") || body.action === "issue",
        400,
        "asset_id допустим только при выдаче",
      );
      need(
        !Object.hasOwn(body, "end_date") || body.action === "extend",
        400,
        "end_date допустим только при продлении",
      );
      if (body.action === "reject")
        text(body.comment, "причину отказа", { required: true });
      const old = r.version;
      if (body.action === "approve") {
        if (r.status === "pending_manager")
          r.status = ["remote_work", "day_off"].includes(r.kind)
            ? "approved"
            : "pending_hr";
        else r.status = "approved";
        if (r.status === "approved")
          availability(member(r.employee_id), r.kind, r.fields, r.id);
      } else if (body.action === "reject") r.status = "rejected";
      else if (body.action === "cancel") r.status = "cancelled";
      else if (body.action === "prepare") r.status = "preparing";
      else if (body.action === "ready") r.status = "ready";
      else if (body.action === "close") r.status = "closed";
      else if (body.action === "extend") {
        date(body.end_date);
        need(
          body.end_date > r.fields.end_date &&
            days(r.fields.start_date, body.end_date) <= 366,
          400,
          "Дата продления должна быть позже текущего окончания",
        );
        r.fields.end_date = body.end_date;
      } else if (body.action === "issue") {
        text(body.asset_id, "asset_id", { required: true });
        const asset = record(body.asset_id, "workplace_asset");
        need(
          asset.department === r.department &&
            asset.type === r.fields.equipment_type,
          400,
          "Оборудование не подходит заявке",
        );
        need(asset.status === "available", 409, "Оборудование уже выдано");
        const version = asset.version;
        asset.status = "issued";
        asset.owner_id = r.employee_id;
        asset.request_id = r.id;
        save("workplace_asset", asset, version);
        r.asset_id = asset.id;
        r.status = "issued";
      } else if (body.action === "request_return")
        r.status = "return_requested";
      else if (body.action === "receive_return") {
        const asset = record(r.asset_id, "workplace_asset");
        need(
          asset.status === "issued" &&
            asset.owner_id === r.employee_id &&
            asset.request_id === r.id,
          409,
          "Выдача оборудования изменилась",
        );
        const version = asset.version;
        asset.status = "available";
        delete asset.owner_id;
        delete asset.request_id;
        save("workplace_asset", asset, version);
        r.status = "returned";
      }
      r.updated_at = iso();
      r.history.push({
        actor_id: a.id,
        actor: a.name,
        action: body.action,
        comment: body.comment?.trim() || "",
        at: r.updated_at,
      });
      save("employee_service", r, old);
      audit(a, "Action:" + body.action, r.id, old, r.version);
      notifications(r, body.action);
      return view(a, r);
    });
  }
  function enroll(a, id, body) {
    schema(body, []);
    return db.transaction(() => {
      const c = record(id, "workplace_course");
      if (c.paid)
        need(
          records("employee_service").some(
            (r) =>
              r.employee_id === a.id &&
              r.kind === "training" &&
              r.status === "approved" &&
              r.fields.course_id === id,
          ),
          403,
          "Платный курс требует согласованной заявки на обучение",
        );
      const existing = records("workplace_enrollment").find(
        (e) => e.employee_id === a.id && e.course_id === id,
      );
      if (existing) return existing;
      const e = {
        id: uid("WENR-"),
        course_id: id,
        employee_id: a.id,
        version: 1,
        completed_lesson_ids: [],
        progress: 0,
        status: "enrolled",
        created_at: iso(),
      };
      insert("workplace_enrollment", e, a.id, a.department);
      audit(a, "Enrolled", e.id, null, 1);
      notify(a.id, "Вы записаны на курс", c.title, "/learning");
      return e;
    });
  }
  function progress(a, id, body) {
    schema(body, ["version", "completed_lesson_ids"]);
    need(
      Number.isSafeInteger(body.version) &&
        Array.isArray(body.completed_lesson_ids) &&
        body.completed_lesson_ids.length < 1000 &&
        body.completed_lesson_ids.every((x) => typeof x === "string"),
      400,
      "Некорректный прогресс",
    );
    return db.transaction(() => {
      const e = record(id, "workplace_enrollment");
      need(e.employee_id === a.id, 404, "Запись не найдена");
      need(
        e.version === body.version,
        409,
        "Прогресс изменился. Обновите страницу",
      );
      const c = record(e.course_id, "workplace_course"),
        ids = new Set(body.completed_lesson_ids);
      need(
        ids.size === body.completed_lesson_ids.length &&
          [...ids].every((id) => c.lessons.some((l) => l.id === id)),
        400,
        "Неизвестный или повторный урок",
      );
      need(
        e.completed_lesson_ids.every((id) => ids.has(id)),
        409,
        "Завершённые уроки нельзя отменить",
      );
      const old = e.version;
      e.completed_lesson_ids = c.lessons
        .filter((l) => ids.has(l.id))
        .map((l) => l.id);
      e.progress = Math.round((ids.size / c.lessons.length) * 100);
      e.status = e.progress === 100 ? "completed" : "in_progress";
      save("workplace_enrollment", e, old);
      audit(a, "Progress", e.id, old, e.version);
      if (e.status === "completed")
        notify(a.id, "Курс завершён", c.title, "/learning");
      return e;
    });
  }
  function tasks(a) {
    return records("employee_service")
      .filter(
        (r) => r.employee_id !== a.id && visible(a, r) && actions(a, r).length,
      )
      .map((r) => view(a, r));
  }
  function state(a, query = new URLSearchParams()) {
    const year = Number(query.get("year") || new Date().getUTCFullYear());
    need(
      Number.isInteger(year) && year >= 2000 && year <= 2200,
      400,
      "Некорректный год",
    );
    return {
      environment:
        sql
          .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
          .get()?.value === "synthetic-demo"
          ? "synthetic-demo"
          : "local",
      kinds: KINDS,
      requests: records("employee_service")
        .filter((r) => visible(a, r))
        .map((r) => view(a, r)),
      tasks: tasks(a),
      leave_balance: balances(a, year),
      courses: records("workplace_course"),
      enrollments: records("workplace_enrollment").filter(
        (e) => e.employee_id === a.id,
      ),
      assets: records("workplace_asset").filter(
        (x) =>
          x.owner_id === a.id ||
          (["hr", "hr_head"].includes(a.role) && x.department === a.department),
      ),
      can_manage: [
        "hr",
        "hr_head",
        "old_manager",
        "new_manager",
        "director",
      ].includes(a.role),
      user: { id: a.id, name: a.name, role: a.role },
      routing: routing(a),
    };
  }
  function calendar(a, q) {
    need(
      [...q.keys()].every((k) => ["from", "to", "scope"].includes(k)),
      400,
      "Неизвестный параметр календаря",
    );
    const from = date(q.get("from")),
      to = date(q.get("to")),
      scope = q.get("scope") || "personal";
    need(
      from <= to &&
        days(from, to) <= 366 &&
        ["personal", "team"].includes(scope),
      400,
      "Некорректный период календаря",
    );
    const group = members().filter((m) =>
        scope === "personal" ? m.id === a.id : m.department === a.department,
      ),
      ids = new Set(group.map((m) => m.id)),
      events = [];
    for (const r of records("employee_service")) {
      if (
        !ids.has(r.employee_id) ||
        !timed.has(r.kind) ||
        !(
          ["approved"].includes(r.status) ||
          (r.kind === "sick_leave" && ["reported", "closed"].includes(r.status))
        ) ||
        r.fields.start_date > to ||
        r.fields.end_date < from
      )
        continue;
      const own = r.employee_id === a.id,
        sick = r.kind === "sick_leave" && (!own || scope === "team");
      events.push({
        id: sick
          ? "absence-" +
            createHash("sha256").update(r.id).digest("hex").slice(0, 20)
          : r.id,
        employee_id: r.employee_id,
        employee_name: r.employee_name,
        start_date: r.fields.start_date,
        end_date: r.fields.end_date,
        type: sick ? "absence" : r.kind,
        label: sick ? "Отсутствует" : KINDS.find((k) => k.id === r.kind).label,
        status: sick ? "confirmed" : r.status,
        own,
        ...(!sick ? { source_id: r.id } : {}),
      });
    }
    for (const e of records("workplace_enrollment"))
      if (ids.has(e.employee_id)) {
        const c = record(e.course_id, "workplace_course");
        if (c.start_date && c.start_date >= from && c.start_date <= to)
          events.push({
            id: e.id,
            employee_id: e.employee_id,
            employee_name: group.find((m) => m.id === e.employee_id).name,
            start_date: c.start_date,
            end_date: c.end_date || c.start_date,
            type: "training",
            label: c.title,
            status: e.status,
            own: e.employee_id === a.id,
          });
      }
    return {
      events,
      members: group.map((m) => ({ id: m.id, name: m.name })),
      from,
      to,
      scope,
    };
  }
  function handle(a, path, method, body, q) {
    if (path === "/api/workplace" && method === "GET")
      return { data: state(a, q) };
    if (path === "/api/workplace/requests" && method === "POST")
      return { status: 201, data: { request: create(a, body) } };
    if (path === "/api/workplace/calendar" && method === "GET")
      return { data: calendar(a, q) };
    let match = path.match(
      /^\/api\/workplace\/requests\/([^/]+)(?:\/(actions|document))?$/,
    );
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (!match[2] && method === "GET")
        return { data: { request: view(a, get(a, id)) } };
      if (match[2] === "actions" && method === "POST")
        return { data: { request: action(a, id, body) } };
      if (match[2] === "document" && method === "GET") {
        const r = get(a, id);
        need(
          r.kind === "certificate" && (a.id === r.employee_id || isHR(a, r)),
          403,
          "Документ недоступен",
        );
        need(r.status === "ready", 409, "HR ещё не подготовил справку");
        return {
          bytes: Buffer.from(
            createDemoCertificate({
              id: r.id,
              employee_id: r.employee_id,
              employee_name: r.employee_name,
              certificate_type: r.fields.certificate_type,
              created_at: r.created_at,
            }),
          ),
          filename: "DEMO-" + r.id + ".pdf",
        };
      }
    }
    match = path.match(/^\/api\/workplace\/courses\/([^/]+)\/enroll$/);
    if (match && method === "POST")
      return {
        data: { enrollment: enroll(a, decodeURIComponent(match[1]), body) },
      };
    match = path.match(/^\/api\/workplace\/enrollments\/([^/]+)\/progress$/);
    if (match && method === "POST")
      return {
        data: { enrollment: progress(a, decodeURIComponent(match[1]), body) },
      };
    need(false, 404, "Маршрут не найден");
  }
  return { handle, state, tasks };
}
