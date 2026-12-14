"""Read-only package check after Artifact Tool exports the financial workbook."""
from pathlib import Path
import hashlib
import json
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[2]
FILE = ROOT / "report/People-Этап3-расчёты.xlsx"
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
formula_count = 0
missing_cache = []
errors = []
external_links = []
validation_rules = []
cached_cells = {}
with zipfile.ZipFile(FILE) as archive:
    shared = []
    if "xl/sharedStrings.xml" in archive.namelist():
        document = ET.fromstring(archive.read("xl/sharedStrings.xml"))
        shared = ["".join(si.itertext()) for si in document.findall("x:si", NS)]
    for member in archive.namelist():
        if member.startswith("xl/externalLinks/"):
            external_links.append(member)
        if member.startswith("xl/worksheets/sheet") and member.endswith(".xml"):
            document = ET.fromstring(archive.read(member))
            cells = {}
            for cell in document.findall(".//x:c", NS):
                raw = cell.findtext("x:v", namespaces=NS)
                if cell.attrib.get("t") == "s" and raw is not None:
                    cells[cell.attrib["r"]] = shared[int(raw)]
                elif cell.attrib.get("t") in ("str", "inlineStr"):
                    cells[cell.attrib["r"]] = raw if raw is not None else "".join(cell.itertext())
                elif raw is not None:
                    try:
                        cells[cell.attrib["r"]] = float(raw)
                    except ValueError:
                        cells[cell.attrib["r"]] = raw
                if cell.find("x:f", NS) is not None:
                    formula_count += 1
                    if cell.find("x:v", NS) is None:
                        missing_cache.append([member, cell.attrib["r"]])
                if cell.attrib.get("t") == "e":
                    errors.append([member, cell.attrib["r"], cell.findtext("x:v", namespaces=NS)])
            for rule in document.findall("x:dataValidations/x:dataValidation", NS):
                validation_rules.append({"sheet": member, "range": rule.attrib.get("sqref"), "formula": rule.findtext("x:formula1", namespaces=NS)})
            cached_cells[member] = cells
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    sheets = [sheet.attrib["name"] for sheet in workbook.findall("x:sheets/x:sheet", NS)]
expected = json.loads((ROOT / "stage3/workbook/expected.json").read_text())
default = next(x for x in expected["cases"] if (x["employees"], x["scenario"], x["option"], x["horizon_months"]) == (450, "base", "reuse", 60))
headlines = {"D9": "capex", "D10": "cash_capex", "D11": "weeks", "D12": "launch_month", "D15": "tco", "D16": "cash_tco", "D17": "benefit", "D18": "cash_benefit", "D21": "economic_npv", "D22": "financial_npv", "D23": "economic_roi", "D24": "economic_bcr", "D30": "break_even_benefit_factor", "D31": "cash_realization_to_break_even", "D32": "cost_per_employee_month", "D33": "cost_per_operation"}
cache_mismatches = []
for cell, key in headlines.items():
    actual = cached_cells["xl/worksheets/sheet1.xml"].get(cell)
    if not isinstance(actual, (float, int)) or abs(actual - default[key]) > 0.01:
        cache_mismatches.append({"cell": cell, "metric": key, "actual": actual, "expected": default[key]})
result = {
    "artifact": "report/People-Этап3-расчёты.xlsx",
    "sha256": hashlib.sha256(FILE.read_bytes()).hexdigest(),
    "bytes": FILE.stat().st_size,
    "sheets": sheets,
    "formula_count": formula_count,
    "formulas_missing_cached_value": missing_cache,
    "cached_errors": errors,
    "cached_headline_mismatches": cache_mismatches,
    "validation_rules": validation_rules,
    "external_links": external_links,
    "native_application_verified": False,
    "engine_note": "All input changes were recalculated in Artifact Tool and reconciled with independently executed Python. Excel desktop was not automated.",
    "passed": not missing_cache and not errors and not cache_mismatches and not external_links and len(sheets) == 10 and len(validation_rules) == 4,
}
(ROOT / "stage3/workbook/file-verification.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(result, ensure_ascii=False, indent=2))
assert result["passed"]
