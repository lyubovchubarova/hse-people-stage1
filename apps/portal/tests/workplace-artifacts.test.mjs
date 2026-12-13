import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../runtime/database.mjs";

let seedWorkplace, createDemoCertificate;
try {
  ({ seedWorkplace } = await import("../server/workplace-seed.mjs"));
  ({ createDemoCertificate } = await import("../server/demo-pdf.mjs"));
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
}

function database(t, environment) {
  const directory = mkdtempSync(join(tmpdir(), "workplace-artifacts-"));
  const db = openDatabase(directory);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  if (environment !== undefined)
    db.sqlite
      .prepare("INSERT INTO runtime_settings VALUES ('initialized', ?)")
      .run(environment);
  return db;
}

test("workplace artifact functions are available", () => {
  assert.equal(typeof seedWorkplace, "function");
  assert.equal(typeof createDemoCertificate, "function");
});

test("catalog seed runs only for explicitly initialized synthetic demo", (t) => {
  assert.equal(typeof seedWorkplace, "function");
  for (const environment of [
    undefined,
    "production",
    "true",
    "synthetic-demo ",
  ]) {
    const db = database(t, environment);
    seedWorkplace(db);
    assert.equal(
      db.sqlite.prepare("SELECT count(*) AS n FROM people_records").get().n,
      0,
    );
  }
});

test("demo catalog is usable, idempotent and preserves existing records", (t) => {
  assert.equal(typeof seedWorkplace, "function");
  const db = database(t, "synthetic-demo");
  db.sqlite
    .prepare("INSERT INTO people_records VALUES (?, ?, ?, ?, ?, ?)")
    .run(
      "REL-untouched",
      "request",
      "emp-1",
      "Технологии",
      8,
      '{"id":"REL-untouched","version":8}',
    );
  seedWorkplace(db);
  const rows = () =>
    db.sqlite.prepare("SELECT * FROM people_records ORDER BY id").all();
  const first = rows();
  assert.equal(first.length, 7);
  const courses = first
    .filter((r) => r.kind === "workplace_course")
    .map((r) => JSON.parse(r.data));
  assert.deepEqual(courses.map((c) => c.id).sort(), [
    "COURSE-DATA",
    "COURSE-PRODUCT",
    "COURSE-SECURITY",
  ]);
  assert.equal(courses.find((c) => c.id === "COURSE-PRODUCT").paid, true);
  assert.equal(
    courses.find((c) => c.id === "COURSE-DATA").start_date,
    "2027-01-19",
  );
  for (const course of courses) {
    assert.ok(course.duration_minutes > 0);
    assert.equal(course.version, 1);
    assert.ok(course.lessons.length >= 2);
    assert.equal(
      new Set(course.lessons.map((lesson) => lesson.id)).size,
      course.lessons.length,
    );
    assert.ok(
      course.lessons.every(
        (lesson) => lesson.title && lesson.content.length > 100,
      ),
    );
    assert.equal(course.paid, course.price_kopecks > 0);
  }
  const assets = first.filter((r) => r.kind === "workplace_asset");
  assert.deepEqual(
    assets.map((r) => r.id),
    ["ASSET-HEADSET-1", "ASSET-LAPTOP-1", "ASSET-MONITOR-1"],
  );
  assert.ok(
    assets.every(
      (r) =>
        r.department === "Технологии" &&
        JSON.parse(r.data).status === "available",
    ),
  );
  db.sqlite
    .prepare(
      "UPDATE people_records SET version=4, data=? WHERE id='ASSET-LAPTOP-1'",
    )
    .run(
      '{"id":"ASSET-LAPTOP-1","status":"issued","version":4,"owner_id":"emp-1"}',
    );
  const before = rows();
  seedWorkplace(db);
  assert.deepEqual(rows(), before);
  assert.equal(
    db.sqlite.prepare("SELECT count(*) AS n FROM people_members").get().n,
    0,
  );
});

test("catalog insertion is atomic if one record fails", (t) => {
  assert.equal(typeof seedWorkplace, "function");
  const db = database(t, "synthetic-demo");
  db.sqlite.exec(
    "CREATE TRIGGER reject_asset BEFORE INSERT ON people_records WHEN NEW.kind='workplace_asset' BEGIN SELECT RAISE(ABORT, 'no assets'); END",
  );
  assert.throws(() => seedWorkplace(db), /no assets/);
  assert.equal(
    db.sqlite.prepare("SELECT count(*) AS n FROM people_records").get().n,
    0,
  );
});

function inspectPdf(input) {
  const bytes = createDemoCertificate(input);
  assert.ok(bytes instanceof Uint8Array);
  const pdf = Buffer.from(bytes).toString("ascii");
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.endsWith("%%EOF\n"));
  const offset = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.equal(pdf.slice(offset, offset + 4), "xref");
  const entries = pdf.slice(offset).match(/\d{10} \d{5} [fn] /g);
  assert.equal(entries.length, 6);
  for (let id = 1; id < entries.length; id++) {
    const objectOffset = Number(entries[id].slice(0, 10));
    assert.ok(pdf.slice(objectOffset).startsWith(`${id} 0 obj\n`));
  }
  const stream = pdf.match(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)endstream/);
  assert.equal(Buffer.byteLength(stream[2], "ascii"), Number(stream[1]));
  assert.match(pdf, /DEMO/);
  assert.match(pdf, /NOT A REAL DOCUMENT/);
  return pdf;
}

test("demo PDF has consistent cross-reference offsets and distinct certificate types", () => {
  assert.equal(typeof createDemoCertificate, "function");
  for (const [certificate_type, label] of [
    ["employment", "Employment"],
    ["income", "Income"],
  ]) {
    const pdf = inspectPdf({
      id: "WS-1",
      employee_id: "emp-1",
      employee_name: "Анна Соколова",
      certificate_type,
      created_at: "2026-12-13T10:00:00Z",
    });
    assert.match(pdf, new RegExp(label + " certificate example"));
    assert.match(pdf, /Anna Sokolova/);
    assert.match(pdf, /emp-1/);
    assert.doesNotMatch(pdf, /salary:|employed by|authorized signature/i);
  }
});

test("PDF bounds and escapes hostile strings without adding PDF operations", () => {
  assert.equal(typeof createDemoCertificate, "function");
  const pdf = inspectPdf({
    id: "X) Tj ET\nstream (\\evil",
    employee_id: "сотрудник-7",
    employee_name: "()\\\n\u0000" + "Z".repeat(10000),
    certificate_type: "income) Tj ET",
    created_at: { unexpected: true },
  });
  assert.ok(Buffer.byteLength(pdf) < 8000);
  assert.match(pdf, /sotrudnik-7/);
  assert.match(pdf, /\\\(\\\)\\\\/);
  assert.equal((pdf.match(/\nstream\n/g) || []).length, 1);
  assert.equal((pdf.match(/\nendstream\n/g) || []).length, 1);
  assert.match(pdf, /Unspecified certificate example/);
});

test("PDF wraps even long wide-character names inside the page margins", () => {
  assert.equal(typeof createDemoCertificate, "function");
  const pdf = inspectPdf({ employee_name: "W".repeat(10000) });
  assert.doesNotMatch(pdf, /W{47}/);
});
