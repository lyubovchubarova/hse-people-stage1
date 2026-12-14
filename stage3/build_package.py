"""Package the public Stage 3 deliverables, excluding private course material and QA PNGs."""

from pathlib import Path
import hashlib, json, subprocess, zipfile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "stage3/manifest.json"
ARCHIVE = "report/People-Этап3-комплект.zip"
REPORTS = [
    "report/People-Этап3.pdf",
    "report/People-Этап3.docx",
    "report/People-Этап3-расчёты.xlsx",
]
SUPPORT = [
    "tools/build_stage2_report.py",
    "tools/finalize_stage2_pdf.py",
    "requirements-build.txt",
]
files = (
    subprocess.check_output(["git", "ls-files", "-coz", "--exclude-standard"], cwd=ROOT)
    .decode()
    .split("\0")
)
files = sorted(
    set(
        x
        for x in files
        if x
        and (ROOT / x).is_file()
        and not (ROOT / x).is_symlink()
        and (x.startswith("stage3/") or x in REPORTS + SUPPORT)
        and x not in [MANIFEST, ARCHIVE]
    )
)
assert all(
    ".build/" not in x
    and "/node_modules/" not in x
    and not Path(x).name.startswith("preview-")
    for x in files
)
assert not any(x.endswith(".pdf") and x not in REPORTS for x in files)
entries = [
    {
        "path": x,
        "sha256": hashlib.sha256((ROOT / x).read_bytes()).hexdigest(),
        "bytes": (ROOT / x).stat().st_size,
    }
    for x in files
]
manifest = {
    "scope": "Третий этап People; отдельное приложение к единому репозиторию",
    "repository": "https://github.com/lyubovchubarova/hse-people-stage1",
    "human_gate": "Итоговая защита ожидается; Stage3 не отправлен в LMS",
    "hash_scope": "Все перечисленные файлы; manifest и ZIP исключены из самохеширования",
    "artifacts": entries,
}
(ROOT / MANIFEST).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
with zipfile.ZipFile(ROOT / ARCHIVE, "w", zipfile.ZIP_DEFLATED) as z:
    for x in files + [MANIFEST]:
        z.write(ROOT / x, x)
with zipfile.ZipFile(ROOT / ARCHIVE) as z:
    assert z.testzip() is None
    for x in entries:
        assert hashlib.sha256(z.read(x["path"])).hexdigest() == x["sha256"]
print(
    json.dumps(
        {
            "archive": ARCHIVE,
            "files": len(entries) + 1,
            "bytes": (ROOT / ARCHIVE).stat().st_size,
            "sha256": hashlib.sha256((ROOT / ARCHIVE).read_bytes()).hexdigest(),
            "checks": "all archived bytes match manifest; ZIP integrity passed",
        },
        ensure_ascii=False,
    )
)
