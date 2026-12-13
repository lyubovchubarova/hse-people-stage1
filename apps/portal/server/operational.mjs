import { requireThat, dateValue, uid, now } from "./workflow.mjs";
export const reportingRoles = ["coordinator", "hr_head", "accounting"];
export function reportScope(r, a) {
  return reportingRoles.some((role) => r.participants[role] === a.id);
}
const columns = [
  "request_id",
  "employee_id",
  "division",
  "start_date",
  "end_date",
  "rent_monthly_kopecks",
];
// RFC4180-style quoted CSV; values are data, never formulas or executable code.
function parseCSV(input) {
  requireThat(
    typeof input === "string" &&
      new TextEncoder().encode(input).length <= 256 * 1024,
    400,
    "CSV не более 256 КиБ",
  );
  const text = input.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [],
    cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else cell += c;
      continue;
    }
    if (c === '"') {
      requireThat(cell === "" && !closed, 400, "Некорректные кавычки CSV");
      quoted = true;
    } else if (c === ",") {
      row.push(cell);
      cell = "";
      closed = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      cell = "";
      closed = false;
    } else {
      requireThat(!closed, 400, "Лишний текст после кавычек");
      cell += c;
    }
    requireThat(rows.length <= 2001, 400, "Не более 2000 строк CSV");
  }
  requireThat(!quoted, 400, "Незакрытые кавычки CSV");
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  requireThat(
    rows.length >= 2 && rows.length <= 2001,
    400,
    "CSV должен содержать заголовок и строки",
  );
  requireThat(
    rows[0].length === columns.length &&
      columns.every((c, i) => rows[0][i] === c),
    400,
    "Столбцы CSV: " + columns.join(","),
  );
  return rows.slice(1);
}
export async function stageImport(store, a, d) {
  requireThat(
    reportingRoles.includes(a.role),
    403,
    "Импорт доступен ответственным за отчёты",
  );
  requireThat(
    typeof d.filename === "string" &&
      /^[^/\\\x00-\x1f]{1,120}\.csv$/i.test(d.filename),
    400,
    "Укажите имя .csv",
  );
  dateValue(d.as_of);
  const errors = [],
    conflicts = [],
    rows = [],
    seen = new Set();
  for (const [index, values] of parseCSV(d.csv).entries()) {
    const row = index + 2;
    try {
      requireThat(
        values.length === columns.length,
        400,
        "Число столбцов не совпадает",
      );
      const x = Object.fromEntries(
        columns.map((c, i) => [c, values[i].trim()]),
      );
      requireThat(!seen.has(x.request_id), 400, "Повтор request_id в файле");
      seen.add(x.request_id);
      const r = await store.record(x.request_id, "request");
      requireThat(reportScope(r, a), 403, "Строка недоступна в вашей области");
      requireThat(
        r.participants.employee === x.employee_id && r.division === x.division,
        400,
        "Сотрудник/подразделение не совпадают с заявкой",
      );
      requireThat(
        dateValue(x.start_date) <= dateValue(x.end_date),
        400,
        "Неверный период",
      );
      requireThat(
        /^\d+$/.test(x.rent_monthly_kopecks),
        400,
        "Сумма должна быть целым числом копеек",
      );
      x.rent_monthly_kopecks = Number(x.rent_monthly_kopecks);
      requireThat(
        Number.isSafeInteger(x.rent_monthly_kopecks) &&
          x.rent_monthly_kopecks <= 1e9,
        400,
        "Сумма вне диапазона",
      );
      const differing = [
        "start_date",
        "end_date",
        "rent_monthly_kopecks",
      ].filter((k) => x[k] !== r[k]);
      const item = {
        ...x,
        row,
        request_version: r.version,
        conflict: differing.length > 0,
      };
      rows.push(item);
      if (differing.length)
        conflicts.push({
          row,
          request_id: x.request_id,
          fields: differing,
          system: Object.fromEntries(differing.map((k) => [k, r[k]])),
          operational: Object.fromEntries(differing.map((k) => [k, x[k]])),
        });
    } catch (e) {
      errors.push({
        row,
        message:
          e.status === 403 || e.status === 404
            ? "Заявка отсутствует или недоступна"
            : e.message,
      });
    }
  }
  const file_hash = [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(d.csv)),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const item = {
    id: uid("IMP-"),
    version: 1,
    status: "staged",
    filename: d.filename,
    as_of: d.as_of,
    file_hash,
    created_at: now(),
    created_by: a.id,
    rows,
    conflicts,
    errors,
    schema_version: 1,
  };
  await store.createRecord(
    "report_import",
    item,
    a.id,
    a.department,
    a,
    "Создан промежуточный импорт CSV",
  );
  return { import: item };
}
export async function acceptImport(store, a, id, d) {
  requireThat(reportingRoles.includes(a.role), 403, "Недостаточно прав");
  const item = await store.record(id, "report_import");
  requireThat(item.created_by === a.id, 403, "Подтвердить может автор импорта");
  requireThat(
    item.version === d.version && item.status === "staged",
    409,
    "Импорт изменился или уже принят",
  );
  requireThat(!item.errors.length, 400, "Сначала устраните ошибки строк");
  requireThat(
    Array.isArray(d.decisions) &&
      d.decisions.every(
        (x) =>
          Number.isInteger(x.row) &&
          ["system", "operational"].includes(x.resolution) &&
          Object.keys(x).every((k) => ["row", "resolution"].includes(k)),
      ),
    400,
    "Укажите решения system/operational для конфликтов",
  );
  requireThat(
    new Set(d.decisions.map((x) => x.row)).size === d.decisions.length,
    400,
    "Повтор решения строки",
  );
  requireThat(
    d.decisions.every((x) => item.conflicts.some((c) => c.row === x.row)),
    400,
    "Решение для неизвестного конфликта",
  );
  for (const x of item.rows) {
    const r = await store.record(x.request_id, "request");
    requireThat(reportScope(r, a), 403, "Доступ к строке отозван");
    requireThat(
      r.version === x.request_version,
      409,
      "Данные заявки изменились; загрузите CSV заново",
    );
    if (x.conflict)
      requireThat(
        d.decisions.some((v) => v.row === x.row),
        400,
        "Каждый конфликт требует решения",
      );
    x.resolution =
      d.decisions.find((v) => v.row === x.row)?.resolution || "operational";
  }
  item.status = "accepted";
  item.accepted_by = a.id;
  item.accepted_at = now();
  await store.save(
    "report_import",
    item,
    d.version,
    a,
    "Принят и сверен оперативный CSV",
    item.rows.map((x) => ({ id: x.request_id, version: x.request_version })),
  );
  return { import: item };
}
export async function reportSources(store, a, requests) {
  const overrides = new Map(),
    warnings = [];
  for (const imp of (await store.records("report_import"))
    .filter((x) => x.status === "accepted")
    .sort(
      (x, y) =>
        x.accepted_at.localeCompare(y.accepted_at) || x.id.localeCompare(y.id),
    )) {
    for (const x of imp.rows) {
      const r = requests.find((r) => r.id === x.request_id);
      if (!r || !reportScope(r, a)) continue;
      if (r.version !== x.request_version) {
        warnings.push({
          code: "stale_import",
          import_id: imp.id,
          request_id: r.id,
        });
        continue;
      }
      overrides.set(r.id, {
        ...x,
        source: {
          type:
            x.resolution === "operational"
              ? "operational_csv"
              : "system_reconciled",
          import_id: imp.id,
          file_hash: imp.file_hash,
          row: x.row,
          as_of: imp.as_of,
          resolution: x.resolution,
        },
      });
    }
  }
  return { overrides, warnings };
}
