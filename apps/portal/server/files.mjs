import { requireThat, uid } from "./workflow.mjs";

const MAX = 3 * 1024 * 1024;

const MIME = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "text/plain": ["txt"],
};

export async function prepareFile(d, r) {
  requireThat(
    typeof d.content_base64 === "string" && d.content === undefined,
    400,
    "Передайте содержимое файла в base64",
  );
  requireThat(
    d.content_base64.length <= Math.ceil(MAX / 3) * 4,
    413,
    "Максимальный размер файла — 3 МиБ",
  );
  requireThat(
    Object.hasOwn(MIME, d.mime),
    400,
    "Разрешены PDF, PNG, JPEG и TXT",
  );
  requireThat(
    typeof d.filename === "string" &&
      d.filename.length <= 124 &&
      /^[^/\\\x00-\x1f]+\.[A-Za-z]+$/.test(d.filename) &&
      !d.filename.startsWith("."),
    400,
    "Укажите безопасное имя файла",
  );
  requireThat(
    MIME[d.mime].includes(d.filename.split(".").at(-1).toLowerCase()),
    400,
    "Расширение файла не соответствует типу",
  );
  let decoded;
  try {
    decoded = atob(d.content_base64);
  } catch {
    requireThat(false, 400, "Некорректный base64");
  }
  const bytes = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
  requireThat(
    bytes.byteLength > 0 && bytes.byteLength <= MAX,
    bytes.byteLength > MAX ? 413 : 400,
    "Файл должен содержать от 1 байта до 3 МиБ",
  );
  const first = String.fromCharCode(...bytes.slice(0, 8));
  if (d.mime === "application/pdf")
    requireThat(first.startsWith("%PDF-"), 400, "Файл не является PDF");
  if (d.mime === "image/png")
    requireThat(
      bytes[0] === 137 &&
        first.slice(1, 4) === "PNG" &&
        bytes[4] === 13 &&
        bytes[5] === 10 &&
        bytes[6] === 26 &&
        bytes[7] === 10,
      400,
      "Файл не является PNG",
    );
  if (d.mime === "image/jpeg")
    requireThat(
      bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
      400,
      "Файл не является JPEG",
    );
  if (d.mime === "text/plain") {
    try {
      new TextDecoder("utf-8", {
        fatal: true,
      }).decode(bytes);
    } catch {
      requireThat(false, 400, "TXT должен содержать UTF-8 текст");
    }
  }
  if (d.kind === "agreement")
    requireThat(
      d.template_kind === r.kind,
      400,
      "Укажите соответствующий тип шаблона: " + r.kind,
    );
  const digest = [
    ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  return {
    bytes: bytes,
    metadata: {
      storage_key: "documents/" + r.id + "/" + uid("FILE-"),
      size_bytes: bytes.byteLength,
      mime: d.mime,
      sha256: digest,
      ...(d.kind === "agreement"
        ? {
            template_kind: d.template_kind,
          }
        : {}),
    },
  };
}
// Run before accepting HTTP traffic after restart, never concurrently with uploads.
// A durable pending intent makes a put-before-CAS crash discoverable. Referenced
// objects are retained; only unreferenced pending objects are compensated.
export async function reconcileFileIntents(db, bucket) {
  const intents = (
    await db
      .prepare(
        "SELECT * FROM people_file_intents WHERE state='pending' ORDER BY created_at LIMIT 128",
      )
      .all()
  ).results;
  const result = { removed: 0, retained: 0, failed: 0 };
  for (const intent of intents) {
    const row = await db
      .prepare("SELECT data FROM people_records WHERE id=? AND kind='request'")
      .bind(intent.request_id)
      .first();
    const linked =
      row &&
      JSON.parse(row.data).documents.some(
        (d) =>
          d.id === intent.document_id && d.storage_key === intent.storage_key,
      );
    if (linked) {
      await db
        .prepare("DELETE FROM people_file_intents WHERE storage_key=?")
        .bind(intent.storage_key)
        .run();
      result.retained++;
      continue;
    }
    try {
      await bucket.delete(intent.storage_key);
      await db
        .prepare("DELETE FROM people_file_intents WHERE storage_key=?")
        .bind(intent.storage_key)
        .run();
      result.removed++;
    } catch {
      result.failed++;
    }
  }
  return result;
}
