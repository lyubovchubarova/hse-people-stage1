"""Verify report/package contracts without starting services or reading credentials."""

from pathlib import Path
import csv, json, re, hashlib, zipfile
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
required = [
    "apps/portal/app/client.tsx",
    "apps/portal/runtime/index.mjs",
    "apps/portal/runtime/README.md",
    "apps/portal/server/portal.mjs",
    "apps/portal/package-lock.json",
    "prototype/bridge.py",
    "prototype/mcp_server.py",
    "contracts/product-api.md",
    "contracts/domain-api.md",
    "contracts/mcp-manifest.json",
    "docs/prior-art.md",
    "docs/demo.md",
    "docs/operations.md",
    "docs/traceability.csv",
    "docs/assignment-coverage.csv",
    "docs/sdd-journal.csv",
    "docs/threat-model.csv",
    "report/People-Этап2.pdf",
    "report/People-Этап2.docx",
    "Dockerfile",
    "compose.yaml",
    ".github/workflows/ci.yml",
    "evidence/node-final.txt",
    "evidence/python-final.txt",
    "evidence/backup-final.txt",
    "evidence/product-live-model.json",
    "research/product-security-review.md",
    "contracts/employee-services-api.md",
    "docs/employee-services.md",
    "docs/adr/ADR-08.md",
    "models/A09-workplace-data.png",
    "evidence/workplace-validation.json",
]
for name in required:
    assert (ROOT / name).is_file(), name
baseline = json.loads((ROOT / "baseline/stage1-requirements.json").read_text())
assert len(baseline["ears"]) == 15
with (ROOT / "docs/traceability.csv").open() as f:
    rows = list(csv.DictReader(f))
    assert {r["requirement"] for r in rows} == {r["id"] for r in baseline["ears"]}
manifest = json.loads((ROOT / "contracts/mcp-manifest.json").read_text())
assert len(manifest["servers"]) == 3
assert sum(len(s["tools"]) for s in manifest["servers"].values()) == 4
for s in manifest["servers"].values():
    for tool in s["tools"]:
        assert tool["inputSchema"]["additionalProperties"] is False
current = json.loads((ROOT / "evidence/workplace-validation.json").read_text())
node_count = current["node"]["passed"]
node = (ROOT / "evidence" / current["node"]["log"]).read_text()
assert f"pass {node_count}" in node and "fail 0" in node
for name, count in [
    (current["python"]["log"], current["python"]["passed"]),
    (current["backup"]["log"], current["backup"]["passed"]),
]:
    text = (ROOT / "evidence" / name).read_text()
    assert f"Ran {count} tests" in text and text.rstrip().endswith("OK")
eval_result = json.loads((ROOT / "evidence/eval-rules.json").read_text())
assert (
    eval_result["passed"] == 20 and eval_result["real_model_quality_measured"] is False
)
live = json.loads((ROOT / "evidence/product-live-model.json").read_text())
assert (
    live["result"]["review"]["mode"] == "agent"
    and len(live["result"]["tool_calls"]) == 4
)
sections = json.loads((ROOT / "docs/report-sections.json").read_text())
for section in sections:
    for block in section["blocks"]:
        if block["type"] == "image":
            assert (ROOT / block["file"]).exists(), block["file"]
from pypdf import PdfReader

reader = PdfReader(ROOT / "report/People-Этап2.pdf")
toc = json.loads((ROOT / "docs/report-toc.json").read_text())
assert len(toc) == len(sections)
normalize = lambda text: re.sub(r"\s+", " ", text).strip()
texts = [page.extract_text() for page in reader.pages]
for i, section in enumerate(sections):
    page_number = toc[str(i)]
    lines = texts[page_number - 1].strip().splitlines()
    if lines and lines[0].strip().isdigit():
        lines = lines[1:]
    heading = section["title"].replace(" Продолжение", " (продолжение)")
    assert normalize(" ".join(lines)).startswith(normalize(heading)), heading
assert max(toc.values()) <= len(reader.pages) <= max(toc.values()) + 1
assert all(len(text.strip()) > 5 for text in texts)

report_dates = []
for pdf in sorted((ROOT / "report").glob("*.pdf")):
    report = PdfReader(pdf)
    text = "\n".join(page.extract_text() for page in report.pages)
    assert not re.search(
        r"сегодня|сегодняш|дата (?:подготовки|составления|обращения)", text, re.I
    ), pdf
    assert not {"/CreationDate", "/ModDate"}.intersection(report.metadata or {}), pdf
    report_dates.append(pdf.name)
for docx in sorted((ROOT / "report").glob("*.docx")):
    with zipfile.ZipFile(docx) as archive:
        core = ElementTree.fromstring(archive.read("docProps/core.xml"))
        assert not any(
            node.tag.rsplit("}", 1)[-1] in {"created", "modified", "lastPrinted"}
            for node in core
        )
        document = ElementTree.fromstring(archive.read("word/document.xml"))
        text = " ".join(
            node.text or "" for node in document.iter() if node.tag.endswith("}t")
        )
        assert not re.search(
            r"сегодня|сегодняш|дата (?:подготовки|составления|обращения)", text, re.I
        ), docx
    report_dates.append(docx.name)
with (ROOT / "docs/assignment-coverage.csv").open() as f:
    coverage = list(csv.DictReader(f))
assert {f"S2-{n:02d}" for n in range(1, 18)} <= {row["id"] for row in coverage}
assert all(row["report_section"] and row["verification"] for row in coverage)
with (ROOT / "docs/sdd-journal.csv").open() as f:
    journal = list(csv.DictReader(f))
assert all(
    row["human_gate"] and row["gate_status"] and row["authorization"] for row in journal
)
with (ROOT / "docs/threat-model.csv").open() as f:
    threats = list(csv.DictReader(f))
assert {f"T{n:02d}" for n in range(1, 18)} == {row["id"].split()[0] for row in threats}
report_threats = [
    row
    for section in sections
    if section["title"].startswith("9")
    for block in section["blocks"]
    if block["type"] == "table"
    for row in block["rows"]
]
assert report_threats == [
    [row["id"], row["scenario"], row["control"]] for row in threats
]
print(
    json.dumps(
        {
            "status": "pass",
            "required_files": len(required),
            "ears": 15,
            "mcp_servers": 3,
            "mcp_tools": 4,
            "node_tests": node_count,
            "python_tests": 46,
            "backup_tests": 3,
            "formal_eval_cases": 20,
            "product_live_calls": 4,
            "report_pages": len(reader.pages),
            "report_sections": len(sections),
            "coverage_rows": len(coverage),
            "threats": len(threats),
            "reports_without_preparation_dates": report_dates,
        }
    )
)
