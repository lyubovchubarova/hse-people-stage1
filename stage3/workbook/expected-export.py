"""Read-only execution of the source model for workbook verification."""
import copy
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("rollout_calculate", ROOT / "stage3/model/calculate.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
original = copy.deepcopy(m.A)
cases = [m.assess(n, s, o, h) for s in m.A["scenarios"] for n in m.A["profiles"] for o in m.A["options"] for h in m.A["horizons_months"]]
tests = []
settings = [
    ("cash_realization_100", "cash_realization", 1, None, None),
    ("training_cash_100", "training_cash_share", 1, None, None),
    ("benefit_factor_zero", None, None, "benefit_factor", 0),
    ("model_budget_zero", "model_run_budget", 0, None, None),
    ("agent_coverage_zero", "agent_coverage", 0, None, None),
    ("discount_zero", "discount_annual", 0, None, None),
    ("duration_125", None, None, "duration_factor", 1.25),
    ("reserve_zero", None, None, "contingency", 0),
    ("exit_zero", "exit_zero", 0, None, None),
    ("annual_joiners_zero", "annual_joiner_share", 0, None, None),
]
for name, key, value, scenario_key, scenario_value in settings:
    m.A = copy.deepcopy(original)
    if key == "exit_zero":
        m.A["profiles"]["450"]["exit_role_hours"] = {r: 0 for r in m.A["role_rates"]}
        m.A["profiles"]["450"]["exit_external"] = 0
    elif key:
        m.A[key] = value
    if scenario_key:
        m.A["scenarios"]["base"][scenario_key] = scenario_value
    tests.append({"name": name, "key": key, "value": value, "scenario_key": scenario_key, "scenario_value": scenario_value, "result": m.assess(450, "base", "ai" if "model" in name or "agent" in name else "reuse", 60)})
(ROOT / "stage3/workbook/expected.json").write_text(json.dumps({"cases": cases, "tests": tests}, ensure_ascii=False))
print(f"Exported {len(cases)} cases and {len(tests)} input tests")
