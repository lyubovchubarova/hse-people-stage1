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
with zipfile.ZipFile(FILE) as archive:
    for member in archive.namelist():
        if member.startswith("xl/worksheets/sheet") and member.endswith(".xml"):
            document = ET.fromstring(archive.read(member))
            for cell in document.findall(".//x:c", NS):
                if cell.find("x:f", NS) is not None:
                    formula_count += 1
                    if cell.find("x:v", NS) is None:
                        missing_cache.append([member, cell.attrib["r"]])
                if cell.attrib.get("t") == "e":
                    errors.append([member, cell.attrib["r"], cell.findtext("x:v", namespaces=NS)])
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    sheets = [sheet.attrib["name"] for sheet in workbook.findall("x:sheets/x:sheet", NS)]
result = {
    "artifact": "report/People-Этап3-расчёты.xlsx",
    "sha256": hashlib.sha256(FILE.read_bytes()).hexdigest(),
    "bytes": FILE.stat().st_size,
    "sheets": sheets,
    "formula_count": formula_count,
    "formulas_missing_cached_value": missing_cache,
    "cached_errors": errors,
    "passed": not missing_cache and not errors and len(sheets) == 7,
}
(ROOT / "stage3/workbook/file-verification.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(result, ensure_ascii=False, indent=2))
assert result["passed"]
