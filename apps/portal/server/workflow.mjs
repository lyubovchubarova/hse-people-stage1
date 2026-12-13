export class PortalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireThat(condition, status, message) {
  if (!condition) throw new PortalError(status, message);
}

export const now = () => new Date().toISOString();

export const uid = (prefix) =>
  prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();

export const ROLES = {
  admin: "Администратор",
  employee: "Сотрудник",
  coordinator: "Координатор релокации",
  hr: "Специалист HR-сервиса",
  old_manager: "Линейный руководитель",
  new_manager: "Новый руководитель",
  hr_head: "HR-руководитель дивизиона",
  director: "Директор дивизиона",
  accounting: "Бухгалтерия",
};

export const STATES = Object.fromEntries(
  [
    "draft|Черновик",
    "coordinator_review|Проверка координатором",
    "employee_revision|Уточнение сотрудником",
    "hr_preparation|Подготовка HR",
    "coordinator_questions|Вопрос координатору",
    "coordinator_document_review|Проверка допсоглашения",
    "management_approvals|Согласование руководителями",
    "employee_signing|Подпись сотрудника",
    "coordinator_signatures|Учёт подписанных документов",
    "expense_collection|Сбор расходов",
    "advance_manager_review|Согласование авансового отчёта",
    "accounting_review|Проверка бухгалтерией",
    "employee_close|Завершение сотрудником",
    "completed|Завершена",
    "cancelled|Отменена",
  ].map((x) => x.split("|")),
);

export const KINDS = Object.fromEntries(
  [
    "statement|Заявление",
    "agreement|Дополнительное соглашение",
    "signed_statement|Подписанное заявление",
    "signed_agreement|Подписанное допсоглашение",
    "expense_report|Авансовый отчёт",
    "receipts|Подтверждения расходов",
    "lease|Договор найма",
    "travel_ticket|Билет",
    "voucher|Ваучер",
    "other|Другой документ",
  ].map((x) => x.split("|")),
);

export const AUDIENCE = Object.fromEntries(
  Object.keys(KINDS).map((k) => [
    k,
    Object.keys(ROLES).filter((r) => r !== "admin"),
  ]),
);

for (const k of ["statement", "agreement"])
  AUDIENCE[k] = AUDIENCE[k].filter((x) => x !== "accounting");

for (const k of [
  "expense_report",
  "receipts",
  "lease",
  "travel_ticket",
  "voucher",
])
  AUDIENCE[k] = ["employee", "coordinator", "new_manager", "accounting"];

for (const k of ["signed_statement", "signed_agreement"])
  AUDIENCE[k] = ["employee", "coordinator", "hr", "accounting"];

export const TRANSITIONS = {
  draft: [
    [
      "submit",
      "Направить координатору",
      "employee",
      "coordinator_review",
      false,
    ],
    ["cancel", "Отменить заявку", "employee", "cancelled", false],
  ],
  employee_revision: [
    ["resubmit", "Повторно направить", "employee", "coordinator_review", false],
    ["cancel", "Отменить заявку", "employee", "cancelled", false],
  ],
  coordinator_review: [
    ["accept", "Передать в HR", "coordinator", "hr_preparation", false],
    [
      "return_to_employee",
      "Вернуть сотруднику",
      "coordinator",
      "employee_revision",
      true,
    ],
  ],
  hr_preparation: [
    [
      "prepare_agreement",
      "Передать допсоглашение",
      "hr",
      "coordinator_document_review",
      false,
    ],
    [
      "return_to_coordinator",
      "Задать вопрос координатору",
      "hr",
      "coordinator_questions",
      true,
    ],
  ],
  coordinator_questions: [
    [
      "answer_questions",
      "Ответить и передать в HR",
      "coordinator",
      "hr_preparation",
      true,
    ],
  ],
  coordinator_document_review: [
    [
      "approve_document",
      "Начать согласование",
      "coordinator",
      "management_approvals",
      false,
    ],
    [
      "return_to_hr",
      "Вернуть документ в HR",
      "coordinator",
      "hr_preparation",
      true,
    ],
  ],
  management_approvals: [
    [
      "approve",
      "Согласовать документ",
      "management",
      "management_approvals",
      false,
    ],
    [
      "return_to_review",
      "Вернуть координатору",
      "management",
      "coordinator_review",
      true,
    ],
  ],
  employee_signing: [
    [
      "sign",
      "Отметить внешнее подписание",
      "employee",
      "coordinator_signatures",
      false,
    ],
  ],
  coordinator_signatures: [
    [
      "register_signatures",
      "Зарегистрировать подписанный пакет",
      "coordinator",
      "expense_collection",
      false,
    ],
  ],
  expense_collection: [
    [
      "submit_expenses",
      "Передать авансовый отчёт",
      "employee",
      "advance_manager_review",
      false,
    ],
  ],
  advance_manager_review: [
    [
      "approve_expenses",
      "Отметить согласование отчёта",
      "new_manager",
      "accounting_review",
      false,
    ],
  ],
  accounting_review: [
    [
      "accept_accounting",
      "Подтвердить получение пакета",
      "accounting",
      "employee_close",
      false,
    ],
    [
      "return_expenses",
      "Вернуть расходы на уточнение",
      "accounting",
      "expense_collection",
      true,
    ],
  ],
  employee_close: [
    ["close", "Завершить заявку", "employee", "completed", false],
  ],
};

export function assigned(r, actor, role) {
  return (
    role === "management" ? ["old_manager", "hr_head", "director"] : [role]
  ).some((x) => r.participants[x] === actor.id);
}

export function participantRoles(r, actor) {
  return Object.entries(r.participants)
    .filter(([, id]) => id === actor.id)
    .map(([role]) => role);
}

export function rawAccess(r, actor) {
  requireThat(
    Object.values(r.participants).includes(actor.id),
    403,
    "Вы не назначены участником этой заявки",
  );
  return r;
}

const SIGNERS = {
  statement: ["old_manager", "hr_head", "director", "employee"],
  agreement: ["old_manager", "employee"],
  expense_report: ["new_manager"],
};
export const POLICY = Object.freeze({
  id: "case11-teaching",
  version: 1,
  educational: true,
  corporate_regulation_supplied: false,
  source: "Вариант 11, страницы 14–16",
  templates: [
    { kind: "relocation", label: "ДС по релокации" },
    { kind: "extension", label: "ДС по продлению" },
  ],
  signature_manager_mapping:
    "В демо руководитель сотрудника на ДС соответствует old_manager; корпоративное сопоставление требует согласования",
  originals:
    "Заявление и ДС хранит координатор; один экземпляр ДС выдаётся сотруднику; бухгалтерии передаются подписанные сканы",
});
function signatureStage(role) {
  return role === "employee"
    ? "employee_signing"
    : role === "new_manager"
      ? "advance_manager_review"
      : "management_approvals";
}
export function signatureRequirements(r, actor) {
  return Object.entries(SIGNERS)
    .flatMap(([kind, roles]) => {
      const doc = r.documents.filter((d) => d.kind === kind).at(-1);
      if (!doc) return [];
      return roles.map((role) => ({
        document_id: doc.id,
        document_kind: kind,
        document_version: doc.version,
        signer_role: role,
        signer_id: r.participants[role],
        present: (r.signature_evidence || []).some(
          (e) =>
            e.document_id === doc.id &&
            e.document_version === doc.version &&
            e.signer_role === role &&
            !e.invalidated_at,
        ),
        can_register:
          !!actor &&
          assigned(r, actor, role) &&
          r.status === signatureStage(role),
      }));
    })
    .map((x) => ({ ...x, can_register: x.can_register && !x.present }));
}
function registerSignature(r, a, document_id, role) {
  const requirement = signatureRequirements(r, a).find(
    (x) => x.document_id === document_id && x.signer_role === role,
  );
  requireThat(
    requirement,
    409,
    "Подпись относится не к актуальной версии документа",
  );
  requireThat(
    requirement.can_register,
    403,
    "Подпись недоступна этому участнику или этапу",
  );
  r.signature_evidence ||= [];
  r.signature_evidence.push({
    id: uid("SIG-"),
    document_id,
    document_kind: requirement.document_kind,
    document_version: requirement.document_version,
    signer_role: role,
    signer_id: a.id,
    registered_by: a.id,
    timestamp: now(),
    method: "external",
    educational: true,
  });
}
function managerMatrixComplete(r) {
  const required = signatureRequirements(r).filter(
    (x) =>
      ["statement", "agreement"].includes(x.document_kind) &&
      x.signer_role !== "employee",
  );
  return required.length === 4 && required.every((x) => x.present);
}
function invalidateSignatures(r, kind) {
  for (const e of r.signature_evidence || [])
    if (e.document_kind === kind && !e.invalidated_at) e.invalidated_at = now();
}

export function actions(r, actor) {
  const available = (TRANSITIONS[r.status] || [])
    .filter(
      (t) =>
        assigned(r, actor, t[2]) &&
        !(
          t[2] === "management" &&
          r.approvals.some((x) => x.actor_id === actor.id)
        ),
    )
    .map((t) => ({
      id: t[0],
      label: t[1],
      requires_comment: t[4],
    }));
  if (signatureRequirements(r, actor).some((x) => x.can_register))
    available.push({
      id: "register_document_signature",
      label: "Зарегистрировать внешнюю подпись документа",
      requires_comment: false,
      requires_document: true,
    });
  if (
    r.status === "coordinator_signatures" &&
    assigned(r, actor, "coordinator")
  )
    available.push({
      id: "register_originals",
      label: "Учёт оригиналов и передачи экземпляра",
      requires_comment: true,
      requires_custody: true,
    });
  return available;
}

export function editable(r, a) {
  if (assigned(r, a, "employee")) {
    if (["draft", "employee_revision"].includes(r.status))
      return ["statement", "other"];
    if (r.status === "expense_collection")
      return [
        "expense_report",
        "receipts",
        "lease",
        "travel_ticket",
        "voucher",
        "other",
      ];
  }
  if (assigned(r, a, "hr") && r.status === "hr_preparation")
    return ["agreement", "other"];
  if (assigned(r, a, "coordinator")) {
    if (
      [
        "coordinator_review",
        "coordinator_document_review",
        "management_approvals",
      ].includes(r.status)
    )
      return ["statement", "agreement", "other"];
    if (r.status === "coordinator_signatures")
      return ["signed_statement", "signed_agreement", "other"];
  }
  return [];
}

export function required(r) {
  if (["draft", "employee_revision", "coordinator_review"].includes(r.status))
    return ["statement"];
  if (
    [
      "hr_preparation",
      "coordinator_questions",
      "coordinator_document_review",
      "management_approvals",
      "employee_signing",
    ].includes(r.status)
  )
    return ["statement", "agreement"];
  if (r.status === "coordinator_signatures")
    return ["signed_statement", "signed_agreement"];
  return [
    "expense_report",
    "receipts",
    ...(r.rent_monthly_kopecks > 0 ? ["lease"] : []),
  ];
}

export function canReadDocument(r, a, d) {
  return participantRoles(r, a).some(
    (role) => AUDIENCE[d.kind].includes(role) && d.audience.includes(role),
  );
}

export function view(r, a) {
  rawAccess(r, a);
  const out = structuredClone(r);
  out.documents = out.documents
    .filter((d) => canReadDocument(r, a, d))
    .map((d) => ({
      ...d,
      audience: d.audience.filter((role) => AUDIENCE[d.kind].includes(role)),
    }));
  if (participantRoles(r, a).every((role) => role === "accounting"))
    out.history = out.history.filter((h) =>
      [
        "coordinator_signatures",
        "expense_collection",
        "advance_manager_review",
        "accounting_review",
        "employee_close",
        "completed",
      ].includes(h.status),
    );
  out.status_label = STATES[r.status];
  out.actions = actions(r, a);
  out.editable_document_kinds = editable(r, a);
  out.can_edit_fields =
    (assigned(r, a, "employee") &&
      ["draft", "employee_revision"].includes(r.status)) ||
    (assigned(r, a, "coordinator") &&
      ["coordinator_review", "coordinator_questions"].includes(r.status));
  out.signature_requirements = signatureRequirements(r, a).filter((x) =>
    out.documents.some((d) => d.id === x.document_id),
  );
  out.signature_evidence = (r.signature_evidence || []).filter((x) =>
    out.documents.some((d) => d.id === x.document_id),
  );
  out.policy_metadata = POLICY;
  out.original_custody = r.original_custody || null;
  out.can_register_originals =
    assigned(r, a, "coordinator") && r.status === "coordinator_signatures";
  out.fields = Object.fromEntries(
    [
      "kind",
      "parent_id",
      "from_city",
      "to_city",
      "start_date",
      "end_date",
      "rent_monthly_kopecks",
      "division",
      "employee_name",
      "coordinator_id",
    ].map((k) => [k, r[k]]),
  );
  out.checklist = required(r)
    .filter((k) =>
      participantRoles(r, a).some((role) => AUDIENCE[k].includes(role)),
    )
    .map((k) => ({
      kind: k,
      label: KINDS[k],
      present: out.documents.some((d) => d.kind === k),
    }));
  out.next_actor_label =
    [
      ...new Set(
        (TRANSITIONS[r.status] || []).flatMap((t) =>
          (t[2] === "management"
            ? ["old_manager", "hr_head", "director"]
            : [t[2]]
          )
            .filter(
              (role) =>
                t[2] !== "management" ||
                !r.approvals.some((x) => x.actor_id === r.participants[role]),
            )
            .map((role) => ROLES[role]),
        ),
      ),
    ].join(", ") || "Процесс завершён";
  return out;
}

export function dateValue(s) {
  requireThat(
    typeof s === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    400,
    "Даты должны иметь формат YYYY-MM-DD",
  );
  return Date.parse(s);
}

export function validateFields(d) {
  for (const k of ["from_city", "to_city"]) {
    requireThat(
      typeof d[k] === "string" &&
        d[k].trim().length > 0 &&
        d[k].trim().length <= 120,
      400,
      "Укажите город отправления и назначения",
    );
    d[k] = d[k].trim();
  }
  requireThat(
    dateValue(d.start_date) <= dateValue(d.end_date),
    400,
    "Дата окончания раньше начала",
  );
  requireThat(
    Number.isSafeInteger(d.rent_monthly_kopecks) &&
      d.rent_monthly_kopecks >= 0 &&
      d.rent_monthly_kopecks <= 1e9,
    400,
    "Некорректная месячная сумма в копейках",
  );
}

export function history(r, a, action, comment = "") {
  requireThat(
    typeof comment === "string" && comment.length <= 4e3,
    400,
    "Комментарий не длиннее 4000 символов",
  );
  r.history.push({
    timestamp: now(),
    actor: a.name,
    actor_id: a.id,
    action: action,
    comment: comment,
    status: r.status,
  });
}

export function checkVersion(r, d) {
  requireThat(
    Number.isInteger(d.version) && r.version === d.version,
    409,
    "Запись изменилась. Обновите карточку",
  );
}

function checkDocs(r, kinds) {
  const missing = kinds.filter((k) => !r.documents.some((d) => d.kind === k));
  requireThat(
    !missing.length,
    400,
    "Добавьте документы: " + missing.map((k) => KINDS[k]).join(", "),
  );
}

export function applyAction(r, a, d) {
  checkVersion(r, d);
  const action = d.action;
  if (action === "register_document_signature") {
    registerSignature(r, a, d.document_id, d.signer_role);
    if (r.status === "management_approvals" && managerMatrixComplete(r))
      r.status = "employee_signing";
    else if (
      r.status === "employee_signing" &&
      signatureRequirements(r)
        .filter((x) => x.signer_role === "employee")
        .every((x) => x.present)
    ) {
      r.status = "coordinator_signatures";
      r.external_signature_note = {
        actor_id: a.id,
        timestamp: now(),
        educational: true,
      };
    } else if (
      r.status === "advance_manager_review" &&
      signatureRequirements(r)
        .filter((x) => x.signer_role === "new_manager")
        .every((x) => x.present)
    )
      r.status = "accounting_review";
    history(
      r,
      a,
      "Зарегистрирована внешняя подпись: " + d.signer_role,
      d.comment,
    );
    return r;
  }
  if (action === "register_originals") {
    requireThat(
      assigned(r, a, "coordinator") && r.status === "coordinator_signatures",
      403,
      "Учёт оригиналов доступен назначенному координатору на P5",
    );
    requireThat(
      typeof d.comment === "string" && d.comment.trim(),
      400,
      "Укажите описание передачи и хранения оригиналов",
    );
    const fields = [
      "originals_retained",
      "employee_copy_delivered",
      "scans_sent_to_accounting",
    ];
    requireThat(
      d.custody &&
        Object.keys(d.custody).every((k) => fields.includes(k)) &&
        fields.every((k) => d.custody[k] === true),
      400,
      "Подтвердите хранение оригиналов, выдачу экземпляра и передачу сканов",
    );
    checkDocs(r, ["signed_statement", "signed_agreement"]);
    r.original_custody = {
      ...d.custody,
      registered_by: a.id,
      timestamp: now(),
      document_ids: ["signed_statement", "signed_agreement"].map(
        (k) => r.documents.filter((d) => d.kind === k).at(-1).id,
      ),
      original_holder_id: a.id,
      employee_copy_holder_id: r.participants.employee,
      accounting_recipient_id: r.participants.accounting,
      educational: true,
    };
    history(
      r,
      a,
      "Учтены оригиналы, экземпляр сотруднику и передача сканов",
      d.comment,
    );
    return r;
  }
  if (action === "update_fields") {
    requireThat(
      view(r, a).can_edit_fields,
      403,
      "Поля можно менять только в своём черновике или уточнении",
    );
    requireThat(
      d.fields && typeof d.fields === "object" && !Array.isArray(d.fields),
      400,
      "fields должен быть объектом",
    );
    requireThat(
      Object.keys(d.fields).every((k) =>
        [
          "from_city",
          "to_city",
          "start_date",
          "end_date",
          "rent_monthly_kopecks",
        ].includes(k),
      ),
      400,
      "Недопустимое поле заявки",
    );
    if (assigned(r, a, "coordinator"))
      requireThat(
        typeof d.comment === "string" && d.comment.trim(),
        400,
        "Для исправления координатором нужна причина",
      );
    for (const k of [
      "from_city",
      "to_city",
      "start_date",
      "end_date",
      "rent_monthly_kopecks",
    ])
      if (k in d.fields) r[k] = d.fields[k];
    validateFields(r);
    r.title =
      (r.kind === "extension" ? "Продление" : "Переезд") + " · " + r.to_city;
    r.approvals = [];
    invalidateSignatures(r, "statement");
    invalidateSignatures(r, "agreement");
    history(r, a, "Изменены поля заявки", d.comment);
    return r;
  }
  const t = (TRANSITIONS[r.status] || []).find((t) => t[0] === action);
  requireThat(
    actions(r, a).some((x) => x.id === action),
    t ? 403 : 409,
    "Действие недоступно этому участнику или этапу",
  );
  const comment = d.comment ?? "";
  requireThat(
    typeof comment === "string" && (!t[4] || comment.trim().length),
    400,
    "Для возврата или ответа требуется комментарий",
  );
  const packages = {
    submit: ["statement"],
    resubmit: ["statement"],
    prepare_agreement: ["agreement"],
    approve_document: ["statement", "agreement"],
    register_signatures: ["signed_statement", "signed_agreement"],
    submit_expenses: [
      "expense_report",
      "receipts",
      ...(r.rent_monthly_kopecks ? ["lease"] : []),
    ],
  };
  checkDocs(r, packages[action] || []);
  if (["prepare_agreement", "approve_document", "approve"].includes(action)) {
    checkDocs(r, ["agreement"]);
    const latest = r.documents.filter((x) => x.kind === "agreement").at(-1);
    requireThat(
      latest.storage_key
        ? latest.template_kind === r.kind
        : latest.content.includes(r.kind),
      400,
      "Укажите шаблон relocation или extension в содержимом соглашения",
    );
  }
  if (action === "approve") {
    for (const sig of signatureRequirements(r, a).filter((x) => x.can_register))
      registerSignature(r, a, sig.document_id, sig.signer_role);
    r.approvals.push({
      actor_id: a.id,
      actor: a.name,
      role: participantRoles(r, a).find((role) =>
        ["old_manager", "hr_head", "director"].includes(role),
      ),
      document_version: Math.max(
        ...r.documents
          .filter((d) => d.kind === "agreement")
          .map((d) => d.version),
      ),
      timestamp: now(),
    });
    r.status = managerMatrixComplete(r)
      ? "employee_signing"
      : "management_approvals";
  } else r.status = t[3];
  if (
    ["return_to_review", "return_to_hr", "return_to_employee"].includes(action)
  ) {
    r.approvals = [];
    invalidateSignatures(r, "statement");
    invalidateSignatures(r, "agreement");
    r.original_custody = null;
  }
  if (action === "sign") {
    requireThat(
      managerMatrixComplete(r),
      400,
      "Сначала зарегистрируйте подписи руководителей по каждому документу",
    );
    const next = r.status;
    r.status = "employee_signing";
    for (const sig of signatureRequirements(r, a).filter((x) => x.can_register))
      registerSignature(r, a, sig.document_id, sig.signer_role);
    r.status = next;
    r.external_signature_note = {
      actor_id: a.id,
      timestamp: now(),
      educational: true,
    };
  }
  if (action === "approve_expenses") {
    const doc = r.documents.filter((d) => d.kind === "expense_report").at(-1);
    requireThat(doc, 400, "Добавьте авансовый отчёт");
    const state = r.status;
    r.status = "advance_manager_review";
    registerSignature(r, a, doc.id, "new_manager");
    r.status = state;
  }
  if (action === "register_signatures") {
    requireThat(
      managerMatrixComplete(r) &&
        signatureRequirements(r).filter((x) => x.signer_role === "employee")
          .length === 2 &&
        signatureRequirements(r)
          .filter((x) => x.signer_role === "employee")
          .every((x) => x.present),
      400,
      "Документная матрица подписей не заполнена",
    );
    requireThat(
      r.original_custody &&
        [
          "originals_retained",
          "employee_copy_delivered",
          "scans_sent_to_accounting",
        ].every((k) => r.original_custody[k] === true),
      400,
      "Зарегистрируйте хранение оригиналов и передачу экземпляра/сканов",
    );
    requireThat(
      r.original_custody.document_ids.every((id) =>
        r.documents.some((d) => d.id === id),
      ),
      409,
      "Обновите реестр оригиналов",
    );
    history(
      r,
      a,
      "Заявление и ДС направлены в бухгалтерию. Передайте оригиналы расходов: билеты с посадочными документами, фискальные чеки, ваучеры, договор найма, договор поиска жилья, иные подтверждения и заполненный авансовый отчёт.",
    );
    r.signed_documents_registered = {
      actor_id: a.id,
      timestamp: now(),
      originals_status: "Оригиналы учтены у координатора",
      educational: true,
    };
  }
  history(r, a, t[1], comment);
  return r;
}

export function addDocument(r, a, d, upload) {
  checkVersion(r, d);
  requireThat(Object.hasOwn(KINDS, d.kind), 400, "Неизвестный тип документа");
  if (!upload) {
    requireThat(
      typeof d.filename === "string" &&
        /^[^/\\\x00-\x1f]{1,120}\.txt$/.test(d.filename) &&
        ![".txt", "..txt"].includes(d.filename),
      400,
      "Допускается простое имя файла .txt",
    );
    requireThat(
      typeof d.content === "string" &&
        new TextEncoder().encode(d.content).length > 0 &&
        new TextEncoder().encode(d.content).length <= 32768,
      400,
      "Документ должен содержать от 1 до 32768 байт текста",
    );
  }
  requireThat(
    editable(r, a).includes(d.kind),
    403,
    "Документ недоступен для изменения на этом этапе",
  );
  const version =
    1 +
    Math.max(
      0,
      ...r.documents.filter((x) => x.kind === d.kind).map((x) => x.version),
    );
  r.documents.push({
    id: uid("DOC-"),
    kind: d.kind,
    kind_label: KINDS[d.kind],
    filename: d.filename,
    version: version,
    ...(upload
      ? upload
      : {
          content: d.content,
          mime: "text/plain",
          size_bytes: new TextEncoder().encode(d.content).length,
        }),
    created_at: now(),
    created_by: a.id,
    audience: AUDIENCE[d.kind],
  });
  invalidateSignatures(r, d.kind);
  if (["signed_statement", "signed_agreement"].includes(d.kind))
    r.original_custody = null;
  if (["statement", "agreement"].includes(d.kind)) {
    r.approvals = [];
    if (r.status === "management_approvals")
      r.status = "coordinator_document_review";
  }
  history(r, a, "Добавлен документ: " + KINDS[d.kind] + " · v" + version);
  return r;
}

export function assist(r, a, d) {
  checkVersion(r, d);
  requireThat(!d.mode || d.mode === "rules", 400, "Доступен режим rules");
  const v = view(r, a),
    source_ids = [
      "request:" + r.id,
      "policy:relocation-v1",
      ...v.documents.map((x) => x.id),
    ],
    missing = v.checklist.filter((x) => !x.present).map((x) => x.kind),
    issues = [];
  if (r.from_city.toLowerCase() === r.to_city.toLowerCase())
    issues.push({
      text: "Города отправления и назначения совпадают. Уточните основание релокации.",
      source_ids: source_ids.slice(0, 2),
    });
  const agreement = v.documents.filter((x) => x.kind === "agreement").at(-1);
  if (
    agreement &&
    (agreement.storage_key
      ? agreement.template_kind !== r.kind
      : !agreement.content.includes(r.kind))
  )
    issues.push({
      text: "Тип шаблона допсоглашения не соответствует типу заявки.",
      source_ids: [agreement.id, source_ids[0], source_ids[1]],
    });
  if (
    agreement &&
    !agreement.storage_key &&
    !agreement.content.includes(r.start_date)
  )
    issues.push({
      text: "Дата начала не указана в тексте допсоглашения. Сверьте её с карточкой.",
      source_ids: [agreement.id, source_ids[0]],
    });
  if (r.status === "management_approvals")
    issues.push({
      text: `Получено согласований: ${r.approvals.length} из 3. Решение принимают назначенные участники.`,
      source_ids: source_ids.slice(0, 2),
    });
  return {
    mode: "rules",
    summary:
      (missing.length
        ? "Не хватает документов: " + missing.length + "."
        : "Обязательный комплект текущего этапа заполнен.") +
      " Детерминированная проверка; решение остаётся за человеком.",
    missing: missing,
    issues: issues,
    draft_comment:
      (missing.length
        ? "Добавьте: " + missing.map((k) => KINDS[k]).join(", ") + ". "
        : "") + issues.map((x) => x.text).join(" "),
    source_ids: source_ids,
    tool_calls: [
      {
        name: "get_request",
        source_id: source_ids[0],
      },
      {
        name: "get_documents",
        source_ids: v.documents.map((x) => x.id),
      },
      {
        name: "get_policy",
        source_id: source_ids[1],
      },
    ],
    advisory_only: true,
  };
}

// Exact rational month proration; half-up occurs once per request, after all months.
export function housingAmount(monthly, start, end) {
  let cursor = new Date(start),
    limit = new Date(end),
    n = 0n,
    d = 1n;
  while (cursor <= limit) {
    const year = cursor.getUTCFullYear(),
      month = cursor.getUTCMonth(),
      days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate(),
      monthEnd = new Date(
        Math.min(limit.getTime(), Date.UTC(year, month, days)),
      ),
      count = Math.round((monthEnd - cursor) / 864e5) + 1;
    const denominator = BigInt(days);
    n = n * denominator + BigInt(monthly) * BigInt(count) * d;
    d *= denominator;
    cursor = new Date(monthEnd.getTime() + 864e5);
  }
  return Number((2n * n + d) / (2n * d));
}
