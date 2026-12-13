import {
  AUDIENCE,
  KINDS,
  ROLES,
  now,
  signatureRequirements,
} from "./workflow.mjs";

export const DEPARTMENTS = ["Технологии", "Коммерция", "Финансы", "HR"];

export function demoMembers() {
  const defs = [
    [
      "emp-1",
      "Анна Соколова",
      "employee",
      "Технологии",
      "Продуктовый аналитик",
      "Казань",
      "mgr-old",
    ],
    [
      "emp-2",
      "Илья Смирнов",
      "employee",
      "Коммерция",
      "Менеджер партнёрств",
      "Екатеринбург",
      null,
    ],
    [
      "coord-1",
      "Мария Волкова",
      "coordinator",
      "Технологии",
      "Координатор мобильности",
      "Москва",
      null,
    ],
    [
      "hr-1",
      "Елена Лебедева",
      "hr",
      "Технологии",
      "HR бизнес-партнёр",
      "Москва",
      null,
    ],
    [
      "mgr-old",
      "Алексей Орлов",
      "old_manager",
      "Технологии",
      "Руководитель аналитики",
      "Казань",
      null,
    ],
    [
      "mgr-new",
      "Ольга Морозова",
      "new_manager",
      "Технологии",
      "Руководитель продукта",
      "Москва",
      null,
    ],
    [
      "hr-head",
      "Ирина Белова",
      "hr_head",
      "Технологии",
      "Директор по персоналу дивизиона",
      "Москва",
      null,
    ],
    [
      "director",
      "Дмитрий Петров",
      "director",
      "Технологии",
      "Директор дивизиона",
      "Москва",
      null,
    ],
    [
      "accounting",
      "Татьяна Кузнецова",
      "accounting",
      "Финансы",
      "Бухгалтер по расчётам с персоналом",
      "Москва",
      null,
    ],
    [
      "emp-3",
      "Руслан Ахметов",
      "employee",
      "Технологии",
      "Инженер платформы",
      "Пермь",
      "mgr-old",
    ],
    [
      "emp-4",
      "Софья Ким",
      "employee",
      "Технологии",
      "Дизайнер продукта",
      "Томск",
      "mgr-old",
    ],
    [
      "emp-5",
      "Павел Назаров",
      "employee",
      "Технологии",
      "Разработчик",
      "Омск",
      "mgr-old",
    ],
    [
      "emp-6",
      "Виктория Власова",
      "employee",
      "Технологии",
      "Исследователь UX",
      "Уфа",
      "mgr-old",
    ],
    [
      "emp-7",
      "Михаил Громов",
      "employee",
      "Технологии",
      "Инженер качества",
      "Самара",
      "mgr-old",
    ],
    [
      "emp-8",
      "Алина Егорова",
      "employee",
      "Технологии",
      "Менеджер продукта",
      "Воронеж",
      "mgr-old",
    ],
    [
      "emp-9",
      "Денис Фролов",
      "employee",
      "Технологии",
      "Инженер данных",
      "Ярославль",
      "mgr-old",
    ],
  ];
  return defs.map(([id, name, role, department, title, city, manager_id]) => ({
    id: id,
    subject: null,
    email: id + "@example.test",
    name: name,
    role: role,
    department: department,
    title: title,
    city: city,
    manager_id: manager_id,
    status: "active",
    start_date: "2026-11-01",
    is_demo: 1,
    invitation_hash: null,
    invitation_expires: null,
    created_at: now(),
  }));
}

export function demoRecords(members, owner) {
  const people = Object.fromEntries(members.map((x) => [x.id, x])),
    records = [];
  const stages = [
    [
      "REL-1001",
      "completed",
      "emp-1",
      "Казань",
      "Москва",
      "2026-03-01",
      "2026-05-31",
    ],
    [
      "REL-1002",
      "coordinator_review",
      "emp-1",
      "Тверь",
      "Москва",
      "2026-12-10",
      "2027-03-09",
    ],
    [
      "REL-1003",
      "hr_preparation",
      "emp-3",
      "Пермь",
      "Санкт-Петербург",
      "2027-01-11",
      "2027-04-10",
    ],
    [
      "REL-1004",
      "management_approvals",
      "emp-4",
      "Томск",
      "Москва",
      "2026-12-15",
      "2027-03-14",
    ],
    [
      "REL-1005",
      "coordinator_signatures",
      "emp-5",
      "Омск",
      "Казань",
      "2026-12-01",
      "2027-02-28",
    ],
    [
      "REL-1006",
      "expense_collection",
      "emp-6",
      "Уфа",
      "Москва",
      "2026-12-01",
      "2027-02-28",
    ],
    [
      "REL-1007",
      "advance_manager_review",
      "emp-7",
      "Самара",
      "Москва",
      "2026-11-15",
      "2027-02-14",
    ],
    [
      "REL-1008",
      "accounting_review",
      "emp-1",
      "Тула",
      "Москва",
      "2026-12-01",
      "2027-02-28",
    ],
    [
      "REL-1009",
      "employee_close",
      "emp-8",
      "Воронеж",
      "Москва",
      "2026-11-01",
      "2027-01-31",
    ],
    [
      "REL-1010",
      "employee_signing",
      "emp-9",
      "Ярославль",
      "Москва",
      "2026-12-07",
      "2027-03-06",
    ],
  ];
  for (const [
    index,
    [id, status, employee, from_city, to_city, start_date, end_date],
  ] of stages.entries()) {
    const participants = {
        employee: employee,
        coordinator: "coord-1",
        hr: "hr-1",
        old_manager: "mgr-old",
        new_manager: "mgr-new",
        hr_head: "hr-head",
        director: "director",
        accounting: "accounting",
      },
      r = {
        id: id,
        version: 1,
        status: status,
        kind: "relocation",
        parent_id: null,
        title: "Переезд · " + to_city,
        from_city: from_city,
        to_city: to_city,
        start_date: start_date,
        end_date: end_date,
        rent_monthly_kopecks: 45e5 + index * 1e5,
        division: "Технологии",
        employee_name: people[employee].name,
        participants: participants,
        coordinator_id: "coord-1",
        documents: [],
        approvals: [],
        history: [
          {
            timestamp: now(),
            actor: people["coord-1"].name,
            actor_id: "coord-1",
            action: "Подготовлен синтетический сценарий",
            comment: "Учебный пример; кадровые данные вымышлены.",
            status: status,
          },
        ],
        created_at: now(),
        synthetic: true,
      };
    let kinds = ["statement"];
    if (!["coordinator_review", "hr_preparation"].includes(status))
      kinds.push("agreement");
    if (
      [
        "completed",
        "expense_collection",
        "advance_manager_review",
        "accounting_review",
        "employee_close",
      ].includes(status)
    )
      kinds.push("signed_statement", "signed_agreement");
    if (
      [
        "completed",
        "advance_manager_review",
        "accounting_review",
        "employee_close",
      ].includes(status)
    )
      kinds.push("expense_report", "receipts", "lease");
    r.documents = kinds.map((kind) => ({
      id: id + "-" + kind,
      kind: kind,
      kind_label: KINDS[kind],
      filename: kind + ".txt",
      version: 1,
      content: `СИНТЕТИЧЕСКИЙ УЧЕБНЫЙ ДОКУМЕНТ\n${KINDS[kind]}\nШаблон: relocation\n${r.employee_name}: ${from_city} — ${to_city}\nПериод: ${start_date} — ${end_date}\nНе является подписью или основанием для выплаты.`,
      created_at: now(),
      created_by: employee,
      audience: AUDIENCE[kind],
    }));
    // Past stages are explicit synthetic external facts, never inferred from generic approvals.
    const managerSigned = [
      "employee_signing",
      "coordinator_signatures",
      "expense_collection",
      "advance_manager_review",
      "accounting_review",
      "employee_close",
      "completed",
    ].includes(status);
    const employeeSigned = managerSigned && status !== "employee_signing";
    const expenseSigned = [
      "accounting_review",
      "employee_close",
      "completed",
    ].includes(status);
    r.signature_evidence = signatureRequirements(r)
      .filter((x) =>
        x.document_kind === "expense_report"
          ? expenseSigned
          : x.signer_role === "employee"
            ? employeeSigned
            : managerSigned,
      )
      .map((x, i) => ({
        id: id + "-SIG-" + i,
        document_id: x.document_id,
        document_kind: x.document_kind,
        document_version: x.document_version,
        signer_role: x.signer_role,
        signer_id: x.signer_id,
        registered_by: x.signer_id,
        timestamp: now(),
        method: "external",
        educational: true,
      }));
    if (employeeSigned && status !== "coordinator_signatures")
      r.original_custody = {
        originals_retained: true,
        employee_copy_delivered: true,
        scans_sent_to_accounting: true,
        registered_by: participants.coordinator,
        original_holder_id: participants.coordinator,
        employee_copy_holder_id: employee,
        accounting_recipient_id: participants.accounting,
        document_ids: r.documents
          .filter((d) =>
            ["signed_statement", "signed_agreement"].includes(d.kind),
          )
          .map((d) => d.id),
        timestamp: now(),
        educational: true,
      };
    records.push({
      kind: "request",
      owner_id: employee,
      department: r.division,
      data: r,
    });
  }
  for (const person of [...members, owner]) {
    for (const [i, title] of [
      "Проверьте город и данные профиля",
      "Ознакомьтесь с правилами внутренней мобильности",
      "Добавьте контакт руководителя",
    ].entries())
      records.push({
        kind: "onboarding",
        owner_id: person.id,
        department: person.department,
        data: {
          id: "ONB-" + person.id + "-" + i,
          title: title,
          completed: false,
          href: i === 0 ? "/profile" : "/documents",
          version: 1,
        },
      });
    records.push({
      kind: "notification",
      owner_id: person.id,
      department: person.department,
      data: {
        id: "NTF-" + person.id,
        text:
          person.role === "admin"
            ? "Портал готов к работе. Пригласите сотрудников и проверьте очередь HR-сервиса."
            : "Проверьте задачи и профиль — доступные действия зависят от вашего назначения.",
        read: false,
        created_at: now(),
        href: person.role === "admin" ? "/admin" : "/",
        version: 1,
      },
    });
  }
  const tickets = [
    [
      "TKT-1001",
      "emp-3",
      "certificate",
      "Справка для оформления аренды",
      "Нужна справка с места работы к 15 декабря.",
      "open",
    ],
    [
      "TKT-1002",
      "emp-6",
      "equipment",
      "Монитор в новом офисе",
      "Переезжаю в Москву, прошу подготовить рабочее место.",
      "in_progress",
    ],
    [
      "TKT-1003",
      "emp-2",
      "hr_question",
      "Остаток отпуска",
      "Уточните правила переноса дней на следующий год.",
      "open",
    ],
    [
      "TKT-1004",
      "emp-1",
      "profile_change",
      "Уточнение города работы",
      "Проверьте дату смены города после переезда.",
      "resolved",
    ],
  ];
  for (const [
    id,
    owner_id,
    category,
    subject,
    description,
    status,
  ] of tickets) {
    const person = people[owner_id];
    records.push({
      kind: "ticket",
      owner_id: owner_id,
      department: person.department,
      data: {
        id: id,
        version: 1,
        category: category,
        subject: subject,
        description: description,
        status: status,
        status_label: {
          open: "Открыто",
          in_progress: "В работе",
          resolved: "Решено",
        }[status],
        employee_id: owner_id,
        employee_name: person.name,
        department: person.department,
        created_at: now(),
        updated_at: now(),
        history: [
          {
            actor: person.name,
            action: "Создано обращение",
            timestamp: now(),
            comment: "",
          },
        ],
      },
    });
  }
  return records;
}
