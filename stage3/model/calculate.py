"""Scenario appraisal in constant RUB. No actual company benefit is asserted."""

from pathlib import Path
import csv, json, math

ROOT = Path(__file__).resolve().parents[2]
A = json.loads((ROOT / "stage3/model/assumptions.json").read_text())


def schedule(option, case):
    tasks = []
    finish = {}
    for t in A["schedule"]:
        start = max([finish[x] for x in t["depends"]], default=0)
        duration = t[option + "_weeks"] * case["schedule_multiplier"]
        finish[t["id"]] = start + duration
        tasks.append(
            {
                **t,
                "start_week": start,
                "duration_weeks": duration,
                "finish_week": finish[t["id"]],
            }
        )
    weeks = max(finish.values())
    return tasks, weeks, math.ceil(weeks / (52 / 12)) + 1


def assess(key, option, overrides=None):
    c = {**A["scenarios"][key], **(overrides or {})}
    months = A["horizon_months"]
    tasks, weeks, launch = schedule(option, c)
    labor = (
        sum(x["rate"] * x[option + "_hours"] for x in A["resources"])
        * c["cost_multiplier"]
    )
    capex = (labor + A["development_tools"][option] * c["cost_multiplier"]) * (
        1 + c["contingency"]
    )
    cash_labor = (
        sum(x["rate"] * x[option + "_hours"] * x["cash_share"] for x in A["resources"])
        * c["cost_multiplier"]
    )
    cash_capex = (
        cash_labor + A["development_tools"][option] * c["cost_multiplier"]
    ) * (1 + c["contingency"])
    fixed = sum(x[option] for x in A["opex_monthly"]) * c["cost_multiplier"]
    cash_fixed = (
        sum(x[option] * x["cash_share"] for x in A["opex_monthly"])
        * c["cost_multiplier"]
    )
    asis = sum(x["as_is_minutes"] / 60 * x["rate"] for x in A["process"])
    saved = (
        sum(
            (x["as_is_minutes"] - x["to_be_minutes"]) / 60 * x["rate"]
            for x in A["process"]
        )
        * c["saving_multiplier"]
    )
    saved_minutes = (
        sum(x["as_is_minutes"] - x["to_be_minutes"] for x in A["process"])
        * c["saving_multiplier"]
    )
    flows = [
        {
            "month": 0,
            "year": 0,
            "adoption": 0,
            "requests": 0,
            "runs": 0,
            "capacity_benefit": 0,
            "cash_benefit": 0,
            "capex": capex,
            "fixed_opex": 0,
            "model_cost": 0,
            "human_review_cost": 0,
            "expected_error_loss": 0,
            "exit_cost": 0,
            "cost": capex,
            "economic_cf": -capex,
            "cash_cost": cash_capex,
            "financial_cf": -cash_capex,
            "discount_factor": 1,
            "economic_pv": -capex,
            "financial_pv": -cash_capex,
            "cost_pv": capex,
        }
    ]
    for m in range(1, months + 1):
        year = (m - 1) // 12 + 1
        adoption = (
            0
            if m < launch
            else (
                0.5
                if m < launch + 3
                else (0.8 if year == 1 else (0.95 if year == 2 else 1))
            )
        )
        q = (
            c["annual_requests"]
            / 12
            * (1 + A["volume_growth_annual"]) ** (year - 1)
            * adoption
        )
        runs = q * A["agent_coverage"] if option == "ai" else 0
        benefit = (
            q * saved
            + runs * A["extra_minutes_saved_per_agent_run"] / 60 * A["review_rate"]
        )
        cash = benefit * A["cash_realization"]
        fixed_cost = fixed if m >= launch else 0
        model = runs * c["model_run_budget"]
        human = (
            runs
            * A["review_minutes_per_run"]
            / 60
            * A["review_rate"]
            * c["cost_multiplier"]
        )
        risk = (
            runs
            * A["residual_error_probability"]
            * A["residual_error_loss"]
            * c["cost_multiplier"]
        )
        exit_cost = A["exit_cost"][option] * c["cost_multiplier"] if m == months else 0
        cost = fixed_cost + model + human + risk + exit_cost
        cash_cost = (
            (cash_fixed if m >= launch else 0)
            + model
            + human * A["review_cash_share"]
            + risk
            + exit_cost
        )
        discount = (1 + A["discount_annual"]) ** (m / 12)
        flows.append(
            {
                "month": m,
                "year": year,
                "adoption": adoption,
                "requests": q,
                "runs": runs,
                "capacity_benefit": benefit,
                "cash_benefit": cash,
                "capex": 0,
                "fixed_opex": fixed_cost,
                "model_cost": model,
                "human_review_cost": human,
                "expected_error_loss": risk,
                "exit_cost": exit_cost,
                "cost": cost,
                "economic_cf": benefit - cost,
                "cash_cost": cash_cost,
                "financial_cf": cash - cash_cost,
                "discount_factor": 1 / discount,
                "economic_pv": (benefit - cost) / discount,
                "financial_pv": (cash - cash_cost) / discount,
                "cost_pv": cost / discount,
            }
        )
    total = lambda f: sum(x[f] for x in flows)

    def payback(field, disc=False, sustained=True):
        cumulative = []
        acc = 0
        for x in flows:
            acc += x[field] * (x["discount_factor"] if disc else 1)
            cumulative.append(acc)
        for n in range(1, len(flows)):
            if (
                cumulative[n] >= 0
                and cumulative[n - 1] < 0
                and (not sustained or all(v >= 0 for v in cumulative[n:]))
            ):
                cf = flows[n][field] * (flows[n]["discount_factor"] if disc else 1)
                return n - 1 - cumulative[n - 1] / cf
        return None

    tco = total("cost")
    q = total("requests")
    benefit = total("capacity_benefit")
    pvbenefit = sum(x["capacity_benefit"] * x["discount_factor"] for x in flows)
    years = []
    for y in range(4):
        f = [x for x in flows if x["year"] == y]
        years.append(
            {
                "year": y,
                **{
                    k: sum(x[k] for x in f)
                    for k in [
                        "requests",
                        "runs",
                        "capacity_benefit",
                        "cash_benefit",
                        "cost",
                        "cash_cost",
                        "fixed_opex",
                        "model_cost",
                        "human_review_cost",
                        "expected_error_loss",
                        "exit_cost",
                        "economic_cf",
                        "financial_cf",
                        "economic_pv",
                        "financial_pv",
                    ]
                },
            }
        )
    return {
        "scenario": key,
        "option": option,
        "capex": capex,
        "cash_capex": cash_capex,
        "labor_cost": labor,
        "hours": sum(x[option + "_hours"] for x in A["resources"]),
        "weeks": weeks,
        "launch_month": launch,
        "tasks": tasks,
        "monthly": flows,
        "annual": years,
        "tco": tco,
        "capacity_benefit": benefit,
        "cash_benefit": total("cash_benefit"),
        "economic_npv": total("economic_pv"),
        "financial_npv": total("financial_pv"),
        "economic_roi": (benefit - tco) / tco,
        "cash_tco": total("cash_cost"),
        "financial_roi": (total("cash_benefit") - total("cash_cost"))
        / total("cash_cost"),
        "pv_cost": total("cost_pv"),
        "pv_benefit": pvbenefit,
        "economic_bcr": pvbenefit / total("cost_pv"),
        "economic_payback_months": payback("economic_cf"),
        "discounted_payback_months": payback("economic_cf", True),
        "first_crossing_months": payback("economic_cf", sustained=False),
        "financial_payback_months": payback("financial_cf"),
        "processed_requests": q,
        "agent_runs": total("runs"),
        "saved_hours": q * saved_minutes / 60,
        "extra_agent_saved_hours": total("runs")
        * A["extra_minutes_saved_per_agent_run"]
        / 60,
        "review_hours": total("runs") * A["review_minutes_per_run"] / 60,
        "net_hours_before_fixed_support": q * saved_minutes / 60
        + total("runs") * A["extra_minutes_saved_per_agent_run"] / 60
        - total("runs") * A["review_minutes_per_run"] / 60,
        "asis_unit_cost": asis,
        "it_unit_cost": tco / q if q else None,
        "full_resource_unit_cost": (
            asis
            - saved
            + tco / q
            - total("runs")
            / q
            * A["extra_minutes_saved_per_agent_run"]
            * A["review_rate"]
            / 60
            if q
            else None
        ),
        "saved_value_per_request": saved,
        "saved_minutes_per_request": saved_minutes,
    }


def outputs():
    results = {
        k: {opt: assess(k, opt) for opt in ["classic", "ai"]} for k in A["scenarios"]
    }
    for key, r in results.items():
        cl, ai = r["classic"], r["ai"]
        delta = ai["economic_npv"] - cl["economic_npv"]
        units = sum(
            x["runs"] * x["discount_factor"] * A["review_rate"] / 60
            for x in ai["monthly"]
        )
        r["comparison"] = {
            "delta_economic_npv_ai": delta,
            "delta_tco_ai": ai["tco"] - cl["tco"],
            "extra_minutes_per_agent_run_to_break_even": (
                max(0, -delta / units) if units else None
            ),
            "extra_minutes_per_agent_run_for_ai_npv_zero": (
                max(0, -ai["economic_npv"] / units) if units else None
            ),
        }
    sensitivity = []
    for q in [600, 1000, 1500, 2000, 2400, 3000]:
        for multiplier in [0.6, 0.8, 1, 1.2]:
            sensitivity.append(
                {
                    "annual_requests": q,
                    "saving_multiplier": multiplier,
                    **{
                        opt: assess(
                            "base",
                            opt,
                            {"annual_requests": q, "saving_multiplier": multiplier},
                        )["economic_npv"]
                        for opt in ["classic", "ai"]
                    },
                }
            )
    thresholds = {}
    for opt in ["classic", "ai"]:
        r0 = assess("base", opt, {"annual_requests": 0})
        r1 = assess("base", opt, {"annual_requests": 1})
        slope = r1["economic_npv"] - r0["economic_npv"]
        thresholds[opt] = -r0["economic_npv"] / slope if slope > 0 else None
    return {
        "assumptions": A,
        "results": results,
        "sensitivity": sensitivity,
        "economic_break_even_annual_requests": thresholds,
    }


if __name__ == "__main__":
    out = outputs()
    folder = ROOT / "stage3/model"
    (folder / "results.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    )
    for key, r in out["results"].items():
        for opt in ["classic", "ai"]:
            data = r[opt]["monthly"]
            p = folder / f"cashflow-{key}-{opt}.csv"
            with p.open("w", newline="") as f:
                w = csv.DictWriter(f, fieldnames=list(data[0]), lineterminator="\n")
                w.writeheader()
                w.writerows(data)
    print(
        json.dumps(
            {
                k: {
                    o: {
                        f: r[o][f]
                        for f in [
                            "tco",
                            "economic_npv",
                            "financial_npv",
                            "economic_roi",
                            "economic_payback_months",
                            "weeks",
                            "launch_month",
                        ]
                    }
                    for o in ["classic", "ai"]
                }
                for k, r in out["results"].items()
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    print(out["economic_break_even_annual_requests"])
