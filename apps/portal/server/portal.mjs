import { stageImport, acceptImport, reportSources } from "./operational.mjs";
import { prepareFile } from "./files.mjs";

import { Store } from "./store.mjs";

import { DEPARTMENTS } from "./seed.mjs";

import {
  PortalError,
  requireThat,
  uid,
  now,
  ROLES,
  STATES,
  KINDS,
  TRANSITIONS,
  rawAccess,
  view,
  validateFields,
  history,
  checkVersion,
  applyAction,
  addDocument,
  assist,
  canReadDocument,
  dateValue,
  housingAmount,
  POLICY,
} from "./workflow.mjs";

const SIGN_IN = "/signin-with-chatgpt?return_to=%2F",
  SIGN_OUT = "/signout-with-chatgpt?return_to=%2F";

const publicUser = (m) => ({
  id: m.id,
  name: m.name,
  email: m.email,
  role: m.role,
  role_label: ROLES[m.role],
  department: m.department,
  title: m.title,
  city: m.city,
  status: m.status,
  manager_id: m.manager_id ?? null,
  start_date: m.start_date ?? null,
  is_demo: !!m.is_demo,
});

function permissions(a) {
  return {
    manage_employees: ["admin", "hr"].includes(a?.role),
    manage_roles: a?.role === "admin",
    view_reports: ["coordinator", "hr_head", "accounting"].includes(a?.role),
    view_audit: a?.role === "admin",
    preview: a?.role === "admin",
  };
}

function envelope(a, principal) {
  return {
    user: a ? publicUser(a) : null,
    principal: principal ? publicUser(principal) : null,
    permissions: permissions(a),
    preview_actor:
      a && principal && a.id !== principal.id ? publicUser(a) : null,
    environment: "sandbox",
    sign_in_url: SIGN_IN,
    sign_out_url: SIGN_OUT,
  };
}

function trustedIdentity(request) {
  const id = request.headers.get("oai-authenticated-user-id"),
    email = request.headers.get("oai-authenticated-user-email");
  if (!id || !email) return null;
  let name = null;
  if (
    request.headers.get("oai-authenticated-user-full-name-encoding") ===
    "percent-encoded-utf-8"
  ) {
    try {
      name = decodeURIComponent(
        request.headers.get("oai-authenticated-user-full-name") || "",
      );
    } catch {}
  }
  return {
    id: id,
    email: email.trim().toLowerCase(),
    name: name,
  };
}

const text = (v, max, label) => {
  requireThat(
    typeof v === "string" && v.trim().length > 0 && v.trim().length <= max,
    400,
    "Укажите " + label,
  );
  return v.trim();
};

const hash = async (value) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");

async function readBody(request) {
  requireThat(
    !request.headers.get("content-length") ||
      Number(request.headers.get("content-length")) <= 45e5,
    413,
    "Слишком большой запрос",
  );
  let raw = await request.text();
  requireThat(raw.length <= 45e5, 413, "Слишком большой запрос");
  try {
    const d = JSON.parse(raw || "{}");
    requireThat(
      d && typeof d === "object" && !Array.isArray(d),
      400,
      "Ожидается JSON объект",
    );
    return d;
  } catch (e) {
    if (e instanceof PortalError) throw e;
    throw new PortalError(400, "Некорректный JSON");
  }
}

function scopedHR(actor, person) {
  return (
    actor.role === "admin" ||
    (actor.role === "hr" && actor.department === person.department)
  );
}

function requireHR(actor, person) {
  requireThat(
    scopedHR(actor, person),
    403,
    "Недостаточно прав для этого подразделения",
  );
}

async function validateManager(store, manager_id, self) {
  if (!manager_id) return null;
  const m = await store.member(manager_id);
  requireThat(
    m &&
      m.status === "active" &&
      ["old_manager", "new_manager", "hr_head", "director", "admin"].includes(
        m.role,
      ) &&
      m.id !== self,
    400,
    "Выберите действующего руководителя",
  );
  return m.id;
}

async function invitation(store, employee, request, actor) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  await store.mutate(
    store.db
      .prepare(
        "UPDATE people_members SET invitation_hash = ?, invitation_expires = ? WHERE id = ?",
      )
      .bind(await hash(token), Date.now() + 7 * 864e5, employee.id),
    actor,
    "Создано приглашение",
    employee.id,
  );
  return new URL("/?token=" + encodeURIComponent(token), request.url).href;
}

async function currentContext(request, store, identity) {
  requireThat(identity, 401, "Войдите через ChatGPT");
  await store.initialize(identity);
  const principal = await store.one(
    "SELECT * FROM people_members WHERE subject = ?",
    identity.id,
  );
  requireThat(
    principal,
    403,
    "Доступ по приглашению. Обратитесь к администратору",
  );
  requireThat(
    principal.status === "active",
    403,
    "Доступ сотрудника приостановлен",
  );
  let actor = principal;
  const cookie = request.headers.get("cookie") || "",
    id = cookie
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("people_preview="))
      ?.slice("people_preview=".length);
  if (id && principal.role === "admin") {
    const candidate = await store.member(id);
    if (candidate?.is_demo && candidate.status === "active") actor = candidate;
  }
  return {
    principal: principal,
    actor: actor,
  };
}

async function getRequest(store, id, a) {
  return rawAccess(await store.record(id, "request"), a);
}

async function ownRecords(store, kind, a) {
  return (
    await store.all(
      "SELECT data FROM people_records WHERE kind = ? AND owner_id = ? ORDER BY id",
      kind,
      a.id,
    )
  ).map((x) => JSON.parse(x.data));
}

async function createEmployee(store, a, d, request) {
  requireThat(["admin", "hr"].includes(a.role), 403, "Недостаточно прав");
  const name = text(d.name, 120, "имя сотрудника"),
    email = text(d.email, 254, "email").toLowerCase(),
    role = d.role,
    department = text(d.department, 120, "подразделение");
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    400,
    "Некорректный email",
  );
  requireThat(Object.hasOwn(ROLES, role), 400, "Неизвестная роль");
  requireHR(a, {
    department: department,
  });
  if (a.role === "hr")
    requireThat(
      ["employee", "old_manager", "new_manager"].includes(role),
      403,
      "HR может назначать только сотрудников и руководителей",
    );
  requireThat(
    !(await store.one("SELECT id FROM people_members WHERE email = ?", email)),
    409,
    "Сотрудник с этим email уже существует",
  );
  if (d.start_date) dateValue(d.start_date);
  const employee = {
    id: uid("USR-"),
    subject: null,
    name: name,
    email: email,
    role: role,
    department: department,
    title: text(d.title, 160, "должность"),
    city: text(d.city, 120, "город"),
    manager_id: await validateManager(store, d.manager_id, null),
    status: "invited",
    start_date: d.start_date || null,
    is_demo: 0,
    created_at: now(),
  };
  const inserted = await store.mutate(
    store.memberInsert(employee),
    a,
    "Добавлен сотрудник",
    employee.id,
  );
  requireThat(
    inserted.meta.changes === 1,
    409,
    "Сотрудник с этим email уже существует",
  );
  for (const [i, title] of [
    "Проверьте данные профиля",
    "Ознакомьтесь с правилами внутренней мобильности",
  ].entries())
    await store.insertRecord(
      "onboarding",
      {
        id: "ONB-" + employee.id + "-" + i,
        owner_id: employee.id,
        title: title,
        completed: false,
        href: "/profile",
        version: 1,
      },
      employee.id,
      department,
    );
  return {
    employee: publicUser(employee),
    invitation_url: await invitation(store, employee, request, a),
  };
}

async function patchEmployee(store, a, id, d) {
  const m = await store.member(id);
  requireThat(m, 404, "Сотрудник не найден");
  requireHR(a, m);
  const allowed = [
    "name",
    "role",
    "department",
    "title",
    "city",
    "manager_id",
    "status",
  ];
  requireThat(
    Object.keys(d).every((k) => allowed.includes(k)),
    400,
    "Недопустимое поле сотрудника",
  );
  if (d.role !== undefined) {
    requireThat(a.id !== id, 403, "Нельзя изменять собственную роль");
    requireThat(Object.hasOwn(ROLES, d.role), 400, "Неизвестная роль");
  }
  if (a.role === "hr") {
    requireThat(
      ["employee", "old_manager", "new_manager"].includes(m.role),
      403,
      "HR не может изменять привилегированную учётную запись",
    );
    requireThat(
      !d.role || ["employee", "old_manager", "new_manager"].includes(d.role),
      403,
      "HR не может назначить привилегированную роль",
    );
    requireThat(
      !d.department || d.department === a.department,
      403,
      "Недостаточно прав для этого подразделения",
    );
  }
  if (d.department !== undefined) text(d.department, 120, "подразделение");
  for (const k of ["name", "title", "city"])
    if (d[k] !== undefined) d[k] = text(d[k], k === "title" ? 160 : 120, k);
  if (d.manager_id !== undefined)
    d.manager_id = await validateManager(store, d.manager_id, id);
  if (d.status !== undefined) {
    requireThat(
      ["active", "suspended"].includes(d.status),
      400,
      "Статус: active или suspended",
    );
    requireThat(
      !(d.status === "active" && m.status === "invited"),
      400,
      "Сначала примите приглашение",
    );
  }
  const keys = allowed.filter((key) => Object.hasOwn(d, key));
  requireThat(keys.length > 0, 400, "Укажите изменяемые поля сотрудника");
  const principal = store.principal || a;
  // PATCH owns only supplied columns. Fresh SQL predicates run inside the same
  // transaction as the mutation/audit, so an unrelated stale form cannot restore
  // a revoked status/role, cross an HR scope boundary, or remove the last admin.
  const result = await store.mutate(
    store.db
      .prepare(
        `UPDATE people_members SET ${keys.map((key) => key + " = ?").join(",")}
         WHERE id = ?
         AND EXISTS (SELECT 1 FROM people_members AS acting
           WHERE acting.id = ? AND acting.status = 'active'
             AND acting.role = ? AND acting.department = ?)
         AND EXISTS (SELECT 1 FROM people_members AS principal
           WHERE principal.id = ? AND principal.status = 'active' AND principal.role = ?)
         AND (? != 'hr' OR (department = ? AND role IN ('employee','old_manager','new_manager')))
         AND NOT (COALESCE(?, '') = 'active' AND status = 'invited')
         AND (? IS NULL OR EXISTS (SELECT 1 FROM people_members AS manager
           WHERE manager.id = ? AND manager.status = 'active'
             AND manager.role IN ('old_manager','new_manager','hr_head','director','admin')
             AND manager.id != ?))
         AND (NOT (role = 'admin' AND status = 'active' AND is_demo = 0 AND subject IS NOT NULL)
           OR (COALESCE(?, role) = 'admin' AND COALESCE(?, status) = 'active')
           OR (SELECT COUNT(*) FROM people_members
             WHERE role = 'admin' AND status = 'active' AND is_demo = 0 AND subject IS NOT NULL) > 1)`,
      )
      .bind(
        ...keys.map((key) => d[key] ?? null),
        id,
        a.id,
        a.role,
        a.department,
        principal.id,
        principal.role,
        a.role,
        a.department,
        d.status ?? null,
        d.manager_id ?? null,
        d.manager_id ?? null,
        id,
        d.role ?? null,
        d.status ?? null,
      ),
    a,
    "Изменён сотрудник",
    id,
  );
  requireThat(
    result.meta.changes === 1,
    403,
    "Полномочия или данные сотрудника изменились; нельзя отключить последнего администратора",
  );
  return {
    employee: publicUser(await store.member(id)),
  };
}

async function createRequest(store, a, d) {
  requireThat(a.role === "employee", 403, "Заявку создаёт сотрудник");
  requireThat(
    ["relocation", "extension"].includes(d.kind),
    400,
    "Тип заявки: relocation или extension",
  );
  validateFields(d);
  if (d.kind === "extension") {
    const parent = await getRequest(store, d.parent_id, a);
    requireThat(
      parent.status === "completed" && parent.participants.employee === a.id,
      400,
      "Продление возможно только для собственной завершённой заявки",
    );
    requireThat(
      d.start_date > parent.end_date,
      400,
      "Продление должно начинаться после окончания базового периода",
    );
  } else requireThat(!d.parent_id, 400, "У переезда нет родительской заявки");
  const members = (await store.members()).filter((x) => x.status === "active"),
    select = (role) =>
      members.find((x) => x.role === role && x.department === a.department) ||
      members.find(
        (x) => x.role === role && ["accounting", "coordinator"].includes(role),
      );
  const coord = d.coordinator_id
    ? members.find((x) => x.id === d.coordinator_id && x.role === "coordinator")
    : select("coordinator");
  requireThat(coord, 400, "Выберите координатора");
  const participants = {
    employee: a.id,
    coordinator: coord.id,
  };
  for (const role of [
    "hr",
    "old_manager",
    "new_manager",
    "hr_head",
    "director",
    "accounting",
  ]) {
    const chosen =
      role === "old_manager" && a.manager_id
        ? members.find(
            (x) =>
              x.id === a.manager_id &&
              ["old_manager", "new_manager"].includes(x.role),
          )
        : select(role);
    requireThat(chosen, 400, "Не назначен участник процесса: " + ROLES[role]);
    participants[role] = chosen.id;
  }
  requireThat(
    new Set(["old_manager", "hr_head", "director"].map((k) => participants[k]))
      .size === 3,
    400,
    "Требуются три разных согласующих",
  );
  const r = {
    id: uid("REL-"),
    version: 1,
    status: "draft",
    kind: d.kind,
    parent_id: d.parent_id || null,
    title:
      (d.kind === "extension" ? "Продление" : "Переезд") + " · " + d.to_city,
    employee_name: a.name,
    division: a.department,
    participants: participants,
    coordinator_id: coord.id,
    documents: [],
    approvals: [],
    history: [],
    created_at: now(),
    synthetic: !!a.is_demo,
  };
  for (const k of [
    "from_city",
    "to_city",
    "start_date",
    "end_date",
    "rent_monthly_kopecks",
  ])
    r[k] = d[k];
  history(r, a, "Создана заявка", d.comment);
  await store.createRecord(
    "request",
    r,
    a.id,
    a.department,
    a,
    "Создана заявка",
  );
  return view(r, a);
}

async function report(store, a, from, to) {
  requireThat(
    ["coordinator", "hr_head", "accounting"].includes(a.role),
    403,
    "Отчёты доступны координатору, HR-руководителю и бухгалтерии",
  );
  const start = dateValue(from),
    end = dateValue(to);
  requireThat(
    start <= end && end - start <= 3660 * 864e5,
    400,
    "Некорректный период, максимум 10 лет",
  );
  const relocations = [],
    housing = [],
    divisions = new Map(),
    people = new Set();
  const requests = await store.records("request");
  const { overrides, warnings } = await reportSources(store, a, requests);
  for (const original of requests) {
    const operational = overrides.get(original.id);
    const r =
      operational?.resolution === "operational"
        ? {
            ...original,
            start_date: operational.start_date,
            end_date: operational.end_date,
            rent_monthly_kopecks: operational.rent_monthly_kopecks,
          }
        : original;
    const source = operational?.source || {
      type: "system",
      request_id: r.id,
      version: r.version,
    };
    if (
      !["coordinator", "hr_head", "accounting"].some(
        (role) => r.participants[role] === a.id,
      ) ||
      r.status === "cancelled"
    )
      continue;
    const first = from > r.start_date ? from : r.start_date,
      last = to < r.end_date ? to : r.end_date;
    if (first > last) continue;
    relocations.push({
      request_id: r.id,
      employee: r.employee_name,
      employee_id: r.participants.employee,
      division: r.division,
      kind: r.kind,
      from_city: r.from_city,
      to_city: r.to_city,
      start_date: r.start_date,
      end_date: r.end_date,
      status: r.status,
      source,
    });
    people.add(r.participants.employee);
    const group = divisions.get(r.division) || {
      people: new Set(),
      count: 0,
    };
    group.people.add(r.participants.employee);
    group.count++;
    divisions.set(r.division, group);
    housing.push({
      request_id: r.id,
      employee: r.employee_name,
      division: r.division,
      source,
      amount_kopecks: housingAmount(r.rent_monthly_kopecks, first, last),
    });
  }
  return {
    relocations: relocations,
    by_division: [...divisions]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([division, g]) => ({
        division: division,
        count: g.people.size,
        request_count: g.count,
      })),
    housing: housing,
    total_housing_kopecks: housing.reduce((s, x) => s + x.amount_kopecks, 0),
    period_from: from,
    period_to: to,
    planning_only: true,
    people_count: people.size,
    request_count: relocations.length,
    source_warnings: warnings,
    status_policy: "all_except_cancelled_including_drafts_planning",
    overlap_policy: "per_request_sum_with_overlap_warning",
    sources: [
      ...new Set(housing.map((x) => x.source.import_id).filter(Boolean)),
    ],
    overlap_warnings: relocations.flatMap((x, i) =>
      relocations
        .slice(i + 1)
        .filter(
          (y) =>
            y.employee_id === x.employee_id &&
            x.start_date <= y.end_date &&
            y.start_date <= x.end_date,
        )
        .map((y) => ({
          code: "overlapping_requests",
          request_ids: [x.request_id, y.request_id],
        })),
    ),
  };
}

const ticketVisible = (t, a) =>
  t.employee_id === a.id ||
  a.role === "admin" ||
  (a.role === "hr" && t.department === a.department);

async function state(store, a, p) {
  const requests = [],
    tasks = [];
  for (const r of await store.records("request")) {
    if (!Object.values(r.participants).includes(a.id)) continue;
    const v = view(r, a);
    requests.push(
      Object.fromEntries(
        [
          "id",
          "title",
          "kind",
          "status",
          "status_label",
          "version",
          "employee_name",
          "from_city",
          "to_city",
          "start_date",
          "end_date",
          "next_actor_label",
          "rent_monthly_kopecks",
          "division",
        ].map((k) => [k, v[k]]),
      ),
    );
    if (v.actions.length)
      tasks.push({
        request_id: r.id,
        title: r.title,
        status_label: v.status_label,
        action_label: v.actions[0].label,
        due_date: r.start_date,
      });
  }
  const users = (await store.members())
    .filter((m) => m.status === "active")
    .map(publicUser);
  return {
    ...envelope(a, p),
    requests: requests,
    tasks: tasks,
    users: users,
    notifications: await ownRecords(store, "notification", a),
    states: STATES,
    document_kinds: Object.entries(KINDS).map(([id, label]) => ({
      id: id,
      label: label,
    })),
    departments: DEPARTMENTS,
    tickets: (await store.records("ticket")).filter((t) => ticketVisible(t, a)),
    onboarding: await ownRecords(store, "onboarding", a),
    agent_mode: "rules",
  };
}

export async function handleApi(request, db, bucket) {
  const store = new Store(db);
  try {
    const url = new URL(request.url),
      path = url.pathname
        .replace(/^\/api\/?/, "")
        .split("/")
        .filter(Boolean)
        .map(decodeURIComponent),
      [resource, id, operation] = path,
      method = request.method;
    const identity = trustedIdentity(request);
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const origin = request.headers.get("origin");
      requireThat(
        !origin || origin === url.origin,
        403,
        "Недопустимый источник запроса",
      );
    }
    if (resource === "me" && method === "GET" && !identity)
      return json(envelope(null, null));
    const d = ["GET", "HEAD", "OPTIONS"].includes(method)
      ? {}
      : await readBody(request);
    if (resource === "invitations" && id === "accept" && method === "POST") {
      requireThat(identity, 401, "Войдите через ChatGPT");
      requireThat(
        typeof d.token === "string" && d.token.length <= 200,
        400,
        "Некорректное приглашение",
      );
      const tokenHash = await hash(d.token),
        m = await store.one(
          "SELECT * FROM people_members WHERE invitation_hash = ?",
          tokenHash,
        );
      requireThat(m, 409, "Приглашение уже использовано или недействительно");
      requireThat(
        m.status !== "suspended",
        403,
        "Доступ сотрудника приостановлен",
      );
      requireThat(
        m.invitation_expires > Date.now(),
        409,
        "Срок приглашения истёк",
      );
      requireThat(
        m.email.toLowerCase() === identity.email,
        403,
        "Email входа не совпадает с приглашением",
      );
      const bound = await store.one(
        "SELECT id FROM people_members WHERE subject = ?",
        identity.id,
      );
      requireThat(
        !bound || bound.id === m.id,
        409,
        "Учетная запись уже связана с другим сотрудником",
      );
      const result = await store.mutate(
        store.db
          .prepare(
            "UPDATE people_members SET subject = ?, status = 'active', invitation_hash = NULL, invitation_expires = NULL WHERE id = ? AND invitation_hash = ? AND invitation_expires > ? AND status != 'suspended' AND (subject IS NULL OR subject = ?)",
          )
          .bind(identity.id, m.id, tokenHash, Date.now(), identity.id),
        m,
        "Принято приглашение",
        m.id,
      );
      requireThat(
        result.meta.changes === 1,
        409,
        "Приглашение уже использовано или недействительно",
      );
      return json({
        user: publicUser({
          ...m,
          status: "active",
        }),
      });
    }
    const { principal: principal, actor: a } = await currentContext(
      request,
      store,
      identity,
    );
    store.principal = principal;
    if (resource === "me" && method === "GET")
      return json(envelope(a, principal));
    if (resource === "policy" && method === "GET")
      return json({ policy: POLICY });
    if (resource === "report-imports") {
      if (method === "GET" && !id)
        return json({
          imports: (await store.records("report_import")).filter(
            (x) => x.created_by === a.id,
          ),
        });
      if (method === "POST" && !id) return json(await stageImport(store, a, d));
      if (method === "POST" && operation === "accept")
        return json(await acceptImport(store, a, id, d));
    }
    if (resource === "state" && method === "GET")
      return json(await state(store, a, principal));
    if (resource === "preview") {
      requireThat(
        principal.role === "admin",
        403,
        "Режим просмотра доступен администратору",
      );
      if (method === "DELETE")
        return json(
          {
            ok: true,
          },
          {
            "set-cookie":
              "people_preview=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
          },
        );
      if (method === "POST") {
        const target = await store.member(d.user_id);
        requireThat(
          target && target.is_demo && target.status === "active",
          403,
          "Можно просматривать только синтетические сценарии",
        );
        await store.audit(principal, "Включён просмотр сценария", target.id);
        return json(
          {
            ok: true,
          },
          {
            "set-cookie":
              "people_preview=" +
              target.id +
              "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600",
          },
        );
      }
    }
    if (resource === "employees") {
      if (method === "GET" && !id)
        return json({
          employees: (await store.members())
            .filter(
              (m) =>
                m.status === "active" ||
                a.role === "admin" ||
                (a.role === "hr" && m.department === a.department),
            )
            .map(publicUser),
          departments: DEPARTMENTS,
          roles: Object.entries(ROLES).map(([id, label]) => ({
            id: id,
            label: label,
          })),
        });
      if (method === "POST" && !id)
        return json(await createEmployee(store, a, d, request));
      if (method === "PATCH" && id)
        return json(await patchEmployee(store, a, id, d));
      if (method === "POST" && operation === "invitation") {
        const m = await store.member(id);
        requireThat(m, 404, "Сотрудник не найден");
        requireHR(a, m);
        requireThat(
          m.status !== "suspended" && !m.is_demo,
          400,
          "Приглашение недоступно",
        );
        if (a.role === "hr")
          requireThat(
            ["employee", "old_manager", "new_manager"].includes(m.role),
            403,
            "Недостаточно прав",
          );
        return json({
          invitation_url: await invitation(store, m, request, a),
        });
      }
    }
    if (resource === "profile") {
      if (method === "GET")
        return json({
          user: publicUser(a),
          onboarding: await ownRecords(store, "onboarding", a),
        });
      if (method === "PATCH") {
        requireThat(
          Object.keys(d).length > 0 &&
            Object.keys(d).every((k) => k === "city"),
          400,
          "Можно изменять только город",
        );
        const city = text(d.city, 120, "город");
        await store.mutate(
          store.db
            .prepare("UPDATE people_members SET city = ? WHERE id = ?")
            .bind(city, a.id),
          a,
          "Изменён профиль",
          a.id,
        );
        return json({
          user: publicUser({
            ...a,
            city: city,
          }),
        });
      }
    }
    if (resource === "requests") {
      if (method === "POST" && !id)
        return json(await createRequest(store, a, d));
      if (id) {
        let r = await getRequest(store, id, a);
        if (method === "GET") return json(view(r, a));
        if (method === "POST" && operation === "assist")
          return json(assist(r, a, d));
        if (method === "POST" && ["actions", "documents"].includes(operation)) {
          const old = r.version;
          let upload;
          if (operation === "documents" && d.content_base64 !== undefined) {
            checkVersion(r, d);
            upload = await prepareFile(d, r);
          }
          r =
            operation === "actions"
              ? applyAction(r, a, d)
              : addDocument(r, a, d, upload?.metadata);
          if (r.kind === "extension") {
            const parent = await getRequest(store, r.parent_id, a);
            requireThat(
              r.start_date > parent.end_date,
              400,
              "Продление должно начинаться после окончания базового периода",
            );
          }
          if (upload) {
            requireThat(bucket, 503, "Хранилище файлов временно недоступно");
            const document = r.documents.at(-1);
            const admitted = await store.run(
              "INSERT INTO people_file_intents(storage_key,request_id,document_id,state,created_at) SELECT ?,?,?,'pending',? WHERE (SELECT COUNT(*) FROM people_file_intents WHERE state='pending') < 128",
              upload.metadata.storage_key,
              r.id,
              document.id,
              now(),
            );
            requireThat(
              admitted.meta.changes === 1,
              503,
              "Очередь восстановления файлов заполнена; дождитесь проверки хранилища",
            );
            await bucket.put(upload.metadata.storage_key, upload.bytes, {
              httpMetadata: {
                contentType: d.mime,
              },
            });
          }
          try {
            await store.save(
              "request",
              r,
              old,
              a,
              operation === "actions"
                ? "Действие: " + d.action
                : "Добавлен документ",
            );
          } catch (error) {
            if (upload) {
              try {
                await bucket.delete(upload.metadata.storage_key);
                await store.run(
                  "DELETE FROM people_file_intents WHERE storage_key=?",
                  upload.metadata.storage_key,
                );
              } catch {
                /* leave durable intent for startup reconciliation */
              }
            }
            throw error;
          }
          if (upload) {
            try {
              await store.run(
                "DELETE FROM people_file_intents WHERE storage_key=?",
                upload.metadata.storage_key,
              );
            } catch {
              /* linked pending intent is safe and reconciled at restart */
            }
          }
          return json(view(r, a));
        }
      }
    }
    if (resource === "documents" && id && method === "GET") {
      for (const r of await store.records("request")) {
        const document = r.documents.find((x) => x.id === id);
        if (!document) continue;
        rawAccess(r, a);
        requireThat(
          canReadDocument(r, a, document),
          403,
          "Документ недоступен вашей роли",
        );
        let body = document.content;
        if (document.storage_key) {
          requireThat(bucket, 503, "Хранилище файлов временно недоступно");
          const object = await bucket.get(document.storage_key);
          requireThat(object, 404, "Файл не найден");
          body = object.body;
        }
        return new Response(body, {
          headers: {
            "content-type": document.mime || "text/plain; charset=utf-8",
            "content-disposition": `attachment; filename="document.txt"; filename*=UTF-8''${encodeURIComponent(document.filename)}`,
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
          },
        });
      }
      throw new PortalError(404, "Документ не найден");
    }
    if (resource === "reports" && method === "GET")
      return json(
        await report(
          store,
          a,
          url.searchParams.get("from"),
          url.searchParams.get("to"),
        ),
      );
    if (resource === "audit" && method === "GET") {
      requireThat(a.role === "admin", 403, "Журнал доступен администратору");
      return json({
        events: await store.all(
          "SELECT id,actor,actor_id,principal_id,action,target,timestamp,version_before,version_after,outcome FROM people_audit ORDER BY timestamp DESC LIMIT 200",
        ),
      });
    }
    if (
      ((resource === "notifications" && operation === "read") ||
        (resource === "onboarding" && operation === "complete")) &&
      method === "POST"
    ) {
      const kind = resource === "notifications" ? "notification" : "onboarding",
        r = await store.record(id, kind);
      const row = await store.one(
        "SELECT owner_id FROM people_records WHERE id = ?",
        id,
      );
      requireThat(
        row.owner_id === a.id,
        403,
        "Запись принадлежит другому сотруднику",
      );
      const old = r.version;
      r[kind === "notification" ? "read" : "completed"] = true;
      if (kind === "onboarding") r.completed_at = now();
      await store.save(
        kind,
        r,
        old,
        a,
        kind === "notification"
          ? "Прочитано уведомление"
          : "Выполнен шаг адаптации",
      );
      return json({
        ok: true,
      });
    }
    if (resource === "tickets") {
      if (method === "GET" && !id)
        return json({
          tickets: (await store.records("ticket")).filter((t) =>
            ticketVisible(t, a),
          ),
        });
      if (method === "POST" && !id) {
        requireThat(
          [
            "hr_question",
            "certificate",
            "equipment",
            "profile_change",
          ].includes(d.category),
          400,
          "Неизвестная категория",
        );
        const ticket = {
          id: uid("TKT-"),
          version: 1,
          category: d.category,
          subject: text(d.subject, 180, "тему"),
          description: text(d.description, 4e3, "описание"),
          status: "open",
          status_label: "Открыто",
          employee_id: a.id,
          employee_name: a.name,
          department: a.department,
          created_at: now(),
          updated_at: now(),
          history: [
            {
              actor: a.name,
              action: "Создано обращение",
              timestamp: now(),
              comment: "",
            },
          ],
        };
        await store.createRecord(
          "ticket",
          ticket,
          a.id,
          a.department,
          a,
          "Создано обращение",
        );
        return json({
          ticket: ticket,
        });
      }
      if (method === "POST" && operation === "actions") {
        const t = await store.record(id, "ticket");
        requireThat(ticketVisible(t, a), 403, "Обращение недоступно");
        checkVersion(t, d);
        if (d.action === "reopen") {
          requireThat(
            t.employee_id === a.id && t.status === "resolved",
            403,
            "Повторно открыть может автор решённого обращения",
          );
          t.status = "open";
        } else {
          requireHR(a, {
            department: t.department,
          });
          requireThat(
            ["start", "resolve"].includes(d.action),
            400,
            "Неизвестное действие",
          );
          requireThat(
            d.action === "start"
              ? t.status === "open"
              : ["open", "in_progress"].includes(t.status),
            409,
            "Действие недоступно на этом этапе",
          );
          t.status = d.action === "start" ? "in_progress" : "resolved";
        }
        requireThat(
          d.comment === undefined ||
            (typeof d.comment === "string" && d.comment.length <= 4e3),
          400,
          "Комментарий не длиннее 4000 символов",
        );
        t.status_label = {
          open: "Открыто",
          in_progress: "В работе",
          resolved: "Решено",
        }[t.status];
        t.updated_at = now();
        t.history.push({
          actor: a.name,
          action: d.action,
          timestamp: now(),
          comment: d.comment || "",
        });
        await store.save("ticket", t, d.version, a, "Обращение: " + d.action);
        return json({
          ticket: t,
        });
      }
    }
    throw new PortalError(404, "API не найден");
  } catch (error) {
    if (error instanceof PortalError)
      return json(
        {
          error: error.message,
        },
        {},
        error.status,
      );
    console.error(
      "People API failed",
      error instanceof Error ? error.name : "Error",
    );
    return json(
      {
        error: "Не удалось выполнить запрос. Попробуйте ещё раз",
      },
      {},
      500,
    );
  }
}

function json(value, headers = {}, status = 200) {
  return Response.json(value, {
    status: status,
    headers: {
      "cache-control": "private, no-store",
      ...headers,
    },
  });
}
