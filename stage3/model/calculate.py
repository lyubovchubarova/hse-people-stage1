"""Full-rollout resource/cash appraisal. All company quantities are explicit hypotheses."""

from pathlib import Path
import json, math, csv

ROOT = Path(__file__).resolve().parents[2]
A = json.loads((ROOT / "stage3/model/assumptions.json").read_text())


def labor(hours, cash=False):
    return sum(
        h * A["role_rates"][r] * (A["role_cash_shares"][r] if cash else 1)
        for r, h in hours.items()
    )


def payback(flows):
    cumulative = []
    v = 0
    for x in flows:
        v += x
        cumulative.append(v)
    for i, v in enumerate(cumulative):
        if v >= 0 and all(z >= -1e-8 for z in cumulative[i:]):
            if i == 0:
                return 0
            previous = cumulative[i - 1]
            return i - 1 + (-previous / flows[i] if flows[i] else 0)
    return None


def cpm(p, option, duration_factor):
    if option == "reuse":
        # Defined fit-gap/configuration WBS, not employee-count scaling of a new build.
        shares = [
            ("R1", "Fit-gap и данные", [], 0.15),
            ("R2", "Настройка и интеграции", ["R1"], 0.45),
            ("R3", "UAT,защита и migration", ["R2"], 0.25),
            ("R4", "Rollout,обучение и hypercare", ["R3"], 0.15),
        ]
        tasks = []
        finish = {}
        for id, name, deps, share in shares:
            start = max([finish[x] for x in deps], default=0)
            weeks = p["reuse"]["weeks"] * share * duration_factor
            finish[id] = start + weeks
            tasks.append(
                {
                    "id": id,
                    "name": name,
                    "depends": deps,
                    "start_week": start,
                    "finish_week": finish[id],
                    "weeks": weeks,
                    "role_hours": {
                        r: h * share
                        for r, h in p["reuse"]["project_role_hours"].items()
                    },
                }
            )
    else:
        tasks = []
        finish = {}
        selected = [
            t
            for t in p["project_tasks"]
            if t["scope"] != "ai_increment" or option == "ai"
        ]
        # Dependencies refer to selected tasks and preserve the original business scope.
        for t in selected:
            start = max([finish[x] for x in t["depends"]], default=0)
            weeks = t["weeks"] * duration_factor
            finish[t["id"]] = start + weeks
            tasks.append(
                {
                    **t,
                    "start_week": start,
                    "finish_week": finish[t["id"]],
                    "weeks": weeks,
                }
            )
    return tasks, max(t["finish_week"] for t in tasks)


def assess(employees, scenario, option, horizon=36, overrides=None):
    n = int(employees)
    p = A["profiles"][str(n)]
    c = {**A["scenarios"][scenario], **(overrides or {})}
    reuse = option == "reuse"
    ai = option == "ai"
    tasks, weeks = cpm(p, option, c["duration_factor"])
    launch = math.ceil(weeks / (52 / 12)) + 1
    hours = {r: sum(t["role_hours"].get(r, 0) for t in tasks) for r in A["role_rates"]}
    development = labor(hours) * c["cost_factor"]
    external = (p["reuse"]["external_upfront"] if reuse else p["external_upfront"]) * c[
        "cost_factor"
    ]
    training = n * (
        A["employee_training_minutes"] / 60 * A["benefit_role_rates"]["employee"]
        + A["manager_share"]
        * A["manager_training_minutes"]
        / 60
        * A["benefit_role_rates"]["manager"]
    )
    transition = (
        n * A["transition_employee_minutes"] / 60 * A["benefit_role_rates"]["employee"]
    )
    capex = (development + external + training + transition) * (1 + c["contingency"])
    cash_capex = (
        labor(hours, True) * c["cost_factor"]
        + external
        + (training + transition) * A["training_cash_share"]
    ) * (1 + c["contingency"])
    monthly_hours = dict(
        p["reuse"]["monthly_role_hours"] if reuse else p["monthly_core_role_hours"]
    )
    if not reuse:
        for group in ["monthly_workplace_role_hours"] + (
            ["monthly_ai_role_hours"] if ai else []
        ):
            for r, h in p[group].items():
                monthly_hours[r] = monthly_hours.get(r, 0) + h
    cloud = (
        sum(p["cloud_components"].values())
        * (p["reuse"]["cloud_share"] if reuse else 1)
        * c["cost_factor"]
    )
    if ai:
        cloud += p["ai_extra_cloud_monthly"] * c["cost_factor"]
    licenses = (
        p["licenses_monthly"] + (p["reuse"]["platform_license_monthly"] if reuse else 0)
    ) * c["cost_factor"]
    readiness = (
        p["oncall_readiness"] * (p["reuse"]["oncall_share"] if reuse else 1)
        + p["oncall_night_premium"] * (p["reuse"]["oncall_share"] if reuse else 1)
    ) * c["cost_factor"]
    support = labor(monthly_hours) * c["cost_factor"]
    cash_support = labor(monthly_hours, True) * c["cost_factor"]
    risk = p["expected_general_incident_loss_monthly"] * c["cost_factor"]
    if reuse:
        annual = p["reuse"]["annual_external_and_major_update"] * c["cost_factor"]
        cash_annual = annual
    else:
        events = [e for e in p["annual_events"] if e["scope"] != "ai_increment" or ai]
        annual = (
            sum(e["economic_cost_rub"] * e["scale_factor"] for e in events)
            * c["cost_factor"]
        )
        cash_annual = (
            sum(
                (labor(e["role_hours"], True) + e["cash_allowance_rub"])
                * e["scale_factor"]
                for e in events
            )
            * c["cost_factor"]
        )
    annual += training * A["annual_joiner_share"]
    cash_annual += training * A["annual_joiner_share"] * A["training_cash_share"]
    exit_hours = dict(p["exit_role_hours"])
    if ai:
        for r, h in {"developer": 16, "qa": 12, "devops": 8, "security": 8}.items():
            exit_hours[r] = exit_hours.get(r, 0) + h
    exit_factor = p["reuse"]["exit_factor"] if reuse else 1
    exit_cost = (
        (labor(exit_hours) + p["exit_external"]) * exit_factor * c["cost_factor"]
    )
    cash_exit = (
        (labor(exit_hours, True) + p["exit_external"]) * exit_factor * c["cost_factor"]
    )
    workplace_by_role = {
        r: sum(
            x["events_employee_year"] * x[r + "_minutes_saved_event"]
            for x in A["workplace_services"]
        )
        for r in ["employee", "hr", "manager"]
    }
    workplace_value = sum(
        workplace_by_role[r] * A["benefit_role_rates"][r] / 60
        for r in workplace_by_role
    )
    events_per_employee = sum(
        x["events_employee_year"] for x in A["workplace_services"]
    )
    relocation_value = sum(
        (x["as_is_minutes"] - x["to_be_minutes"]) / 60 * x["rate"] for x in A["process"]
    )
    rows = [
        {
            "month": 0,
            "adoption": 0,
            "employee_months": 0,
            "relocations": 0,
            "workplace_operations": 0,
            "runs": 0,
            "benefit": 0,
            "cash_benefit": 0,
            "capex": capex,
            "cloud": 0,
            "licenses": 0,
            "support": 0,
            "oncall": 0,
            "prelaunch": 0,
            "annual_cost": 0,
            "general_risk": 0,
            "model_cost": 0,
            "ocr_cost": 0,
            "review_cost": 0,
            "ai_risk": 0,
            "exit_cost": 0,
            "cost": capex,
            "cash_cost": cash_capex,
            "economic_cf": -capex,
            "financial_cf": -cash_capex,
            "discount_factor": 1,
            "economic_pv": -capex,
            "financial_pv": -cash_capex,
            "cost_pv": capex,
            "benefit_pv": 0,
        }
    ]
    for m in range(1, horizon + 1):
        live = m >= launch
        age = m - launch + 1
        adoption = (
            (0.5 if age <= 3 else 0.8 if age <= 12 else 0.95 if age <= 24 else 1)
            if live
            else 0
        )
        em = n * adoption
        q = em * c["relocation_case_rate"] / 12
        runs = q * A["agent_coverage"] if ai else 0
        ops = em * events_per_employee / 12
        benefit = (em * workplace_value / 12 + q * relocation_value) * c[
            "benefit_factor"
        ] + runs * A["extra_agent_minutes_saved"] * A["review_rate"] / 60
        prelaunch = (
            (cloud * p["prelaunch_cloud_fraction"] + licenses) if not live else 0
        )
        model = runs * A["model_run_budget"]
        ocr = runs * 6 * 1  # 6pages at1RUB/page budget; not a measured usage tariff
        review = runs * A["review_minutes_per_run"] / 60 * A["review_rate"]
        ai_risk = runs * A["residual_error_probability"] * A["residual_error_loss"]
        annual_now = annual if live and age % 12 == 0 else 0
        cash_annual_now = cash_annual if annual_now else 0
        last_exit = exit_cost if m == horizon else 0
        last_cash_exit = cash_exit if m == horizon else 0
        fixed = (cloud + licenses + support + readiness + risk) if live else 0
        cost = (
            prelaunch + fixed + annual_now + model + ocr + review + ai_risk + last_exit
        )
        cash_cost = (
            prelaunch
            + ((cloud + licenses + cash_support + readiness + risk) if live else 0)
            + cash_annual_now
            + model
            + ocr
            + ai_risk
            + last_cash_exit
        )
        cash_benefit = benefit * A["cash_realization"]
        cf = benefit - cost
        fcf = cash_benefit - cash_cost
        df = (1 + A["discount_annual"]) ** (-m / 12)
        rows.append(
            {
                "month": m,
                "adoption": adoption,
                "employee_months": em,
                "relocations": q,
                "workplace_operations": ops,
                "runs": runs,
                "benefit": benefit,
                "cash_benefit": cash_benefit,
                "capex": 0,
                "cloud": cloud if live else 0,
                "licenses": licenses if live else 0,
                "support": support if live else 0,
                "oncall": readiness if live else 0,
                "prelaunch": prelaunch,
                "annual_cost": annual_now,
                "general_risk": risk if live else 0,
                "model_cost": model,
                "ocr_cost": ocr,
                "review_cost": review,
                "ai_risk": ai_risk,
                "exit_cost": last_exit,
                "cost": cost,
                "cash_cost": cash_cost,
                "economic_cf": cf,
                "financial_cf": fcf,
                "discount_factor": df,
                "economic_pv": cf * df,
                "financial_pv": fcf * df,
                "cost_pv": cost * df,
                "benefit_pv": benefit * df,
            }
        )

    def total(k):
        return sum(r[k] for r in rows)

    tco = total("cost")
    pvbenefit = total("benefit_pv")
    pvcost = total("cost_pv")
    benefit = total("benefit")
    employee_months = total("employee_months")
    operations = total("relocations") + total("workplace_operations")
    capacities = p["reuse"]["capacity_fte"] if reuse else p["capacity_fte"]
    peaks = {r: 0 for r in A["role_rates"]}
    for t in tasks:
        # Piecewise-constant workload; management tasks are treated as estimated work periods.
        mid = (t["start_week"] + t["finish_week"]) / 2
    for start, end in zip(
        sorted({v for t in tasks for v in [t["start_week"], t["finish_week"]]}),
        sorted({v for t in tasks for v in [t["start_week"], t["finish_week"]]})[1:],
    ):
        mid = (start + end) / 2
        for r in peaks:
            peaks[r] = max(
                peaks[r],
                sum(
                    t["role_hours"].get(r, 0) / t["weeks"] / 32
                    for t in tasks
                    if t["start_week"] <= mid < t["finish_week"]
                ),
            )
    years = []
    for y in range(math.ceil(horizon / 12) + 1):
        f = [
            r
            for r in rows
            if (0 if r["month"] == 0 else (r["month"] - 1) // 12 + 1) == y
        ]
        if f:
            years.append(
                {
                    "year": y,
                    **{
                        k: sum(r[k] for r in f)
                        for k in [
                            "benefit",
                            "cost",
                            "cash_cost",
                            "economic_cf",
                            "financial_cf",
                        ]
                    },
                }
            )
    return {
        "employees": n,
        "scenario": scenario,
        "option": option,
        "horizon_months": horizon,
        "functional_equivalence_status": (
            "fit_gap_pending" if reuse else "target_not_implemented"
        ),
        "hours": sum(hours.values()),
        "role_hours": hours,
        "tasks": tasks,
        "peak_fte": peaks,
        "capacity_fte": capacities,
        "capacity_feasible": all(
            peaks[r] <= capacities.get(r, 0) + 1e-8 for r in peaks
        ),
        "weeks": weeks,
        "launch_month": launch,
        "labor_cost": development,
        "external_upfront": external,
        "employee_training_cost": training,
        "transition_cost": transition,
        "capex": capex,
        "cash_capex": cash_capex,
        "cloud_monthly": cloud,
        "licenses_monthly": licenses,
        "support_monthly": support,
        "oncall_monthly": readiness,
        "support_role_hours_monthly": monthly_hours,
        "fixed_monthly": cloud + licenses + support + readiness + risk,
        "annual_cost": annual,
        "exit_cost": exit_cost,
        "workplace_value_per_employee_year": workplace_value,
        "workplace_saved_minutes_per_employee_year": workplace_by_role,
        "steady_annual_relocations": n * c["relocation_case_rate"],
        "monthly": rows,
        "annual": years,
        "tco": tco,
        "cash_tco": total("cash_cost"),
        "benefit": benefit,
        "cash_benefit": total("cash_benefit"),
        "economic_npv": total("economic_pv"),
        "financial_npv": total("financial_pv"),
        "economic_roi": (benefit - tco) / tco,
        "economic_bcr": pvbenefit / pvcost if pvcost else None,
        "economic_payback_months": payback([r["economic_cf"] for r in rows]),
        "discounted_payback_months": payback([r["economic_pv"] for r in rows]),
        "financial_payback_months": payback([r["financial_cf"] for r in rows]),
        "cost_per_employee_month": tco / employee_months if employee_months else None,
        "cost_per_operation": tco / operations if operations else None,
        "break_even_benefit_factor": (
            pvcost / pvbenefit * c["benefit_factor"] if pvbenefit else None
        ),
        "cash_realization_to_break_even": (
            sum(r["cash_cost"] * r["discount_factor"] for r in rows) / pvbenefit
            if pvbenefit
            else None
        ),
    }


def outputs():
    return {
        "assumptions": A,
        "results": {
            str(n): {
                s: {
                    o: {str(h): assess(n, s, o, h) for h in A["horizons_months"]}
                    for o in A["options"]
                }
                for s in A["scenarios"]
            }
            for n in A["profiles"]
        },
    }


if __name__ == "__main__":
    out = outputs()
    folder = ROOT / "stage3/model"
    (folder / "results.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    )
    for n, scenarios in out["results"].items():
        for s, opts in scenarios.items():
            for o, hs in opts.items():
                for h, x in hs.items():
                    with (folder / f"cashflow-{n}-{s}-{o}-{h}.csv").open(
                        "w", newline=""
                    ) as f:
                        w = csv.DictWriter(
                            f, fieldnames=x["monthly"][0].keys(), lineterminator="\n"
                        )
                        w.writeheader()
                        w.writerows(x["monthly"])
    print(
        json.dumps(
            {
                n: {
                    o: {
                        h: {
                            k: (
                                round(x[k], 2)
                                if isinstance(x[k], (int, float))
                                else x[k]
                            )
                            for k in [
                                "capex",
                                "fixed_monthly",
                                "economic_npv",
                                "economic_roi",
                                "weeks",
                                "capacity_feasible",
                            ]
                        }
                        for h, x in hs.items()
                    }
                    for o, hs in d["base"].items()
                }
                for n, d in out["results"].items()
            },
            ensure_ascii=False,
            indent=2,
        )
    )
