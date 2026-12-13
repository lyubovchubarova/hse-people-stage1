"""Verify report/package contracts without starting services or reading credentials."""

from pathlib import Path
import csv, json, re, hashlib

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
node = (ROOT / "evidence/node-final.txt").read_text()
assert "pass 69" in node and "fail 0" in node
for name, count in [("python-final.txt", 46), ("backup-final.txt", 3)]:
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
for section in json.loads((ROOT / "docs/report-sections.json").read_text()):
    for block in section["blocks"]:
        if block["type"] == "image":
            assert (ROOT / block["file"]).exists(), block["file"]
try:
    from pypdf import PdfReader

    reader = PdfReader(ROOT / "report/People-Этап2.pdf")
    assert len(reader.pages) == 30
    assert all(len(p.extract_text().strip()) > 5 for p in reader.pages)
    assert "/CreationDate" not in reader.metadata
except ImportError:
    pass
print(
    json.dumps(
        {
            "status": "pass",
            "required_files": len(required),
            "ears": 15,
            "mcp_servers": 3,
            "mcp_tools": 4,
            "node_tests": 69,
            "python_tests": 46,
            "backup_tests": 3,
            "formal_eval_cases": 20,
            "product_live_calls": 4,
        }
    )
)
