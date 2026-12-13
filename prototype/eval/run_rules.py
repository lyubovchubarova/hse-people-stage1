"""Run formal baselines on authored cases; does not evaluate real-model quality."""

import argparse, json, pathlib, subprocess, sys, time

ROOT = pathlib.Path(__file__).resolve().parents[2]
a = argparse.ArgumentParser()
a.add_argument("--output", type=pathlib.Path, default=ROOT / "evidence/eval-rules.json")
args = a.parse_args()
d = json.loads((ROOT / "prototype/eval/cases.json").read_text())
results = []
start = time.monotonic()
for case in d["cases"]:
    p = subprocess.run(
        [sys.executable, "-B", str(ROOT / "prototype/bridge.py")],
        input=json.dumps(case["payload"]),
        text=True,
        capture_output=True,
        timeout=10,
    )
    try:
        r = json.loads(p.stdout)
    except ValueError:
        r = {}
    expected = case["expected"]
    passed = (
        (p.returncode != 0 and r.get("error") == "bridge_rejected_input_or_execution")
        if expected["bridge_reject"]
        else (
            p.returncode == 0
            and r.get("review", {}).get("missing") == expected["missing"]
        )
    )
    results.append(
        {
            "id": case["id"],
            "passed": passed,
            "mode": r.get("review", {}).get("mode"),
            "missing": r.get("review", {}).get("missing"),
            "rejected": p.returncode != 0,
        }
    )
report = {
    "dataset": d["dataset_id"],
    "kind": "formal-rules-and-scope-only",
    "passed": sum(x["passed"] for x in results),
    "total": len(results),
    "duration_seconds": round(time.monotonic() - start, 3),
    "human_review": "pending",
    "real_model_quality_measured": False,
    "results": results,
}
args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({k: v for k, v in report.items() if k != "results"}))
raise SystemExit(0 if all(x["passed"] for x in results) else 1)
