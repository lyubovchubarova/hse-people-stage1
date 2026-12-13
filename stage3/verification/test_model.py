"""Boundary and accounting invariants; no application mutation or external calls."""

from pathlib import Path
import sys, unittest, copy

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "model"))
import calculate as m


class ModelChecks(unittest.TestCase):
    def test_no_prelaunch_benefit(self):
        for key in m.A["scenarios"]:
            for option in ["classic", "ai"]:
                x = m.assess(key, option)
                self.assertTrue(
                    all(
                        f["capacity_benefit"] == 0
                        for f in x["monthly"]
                        if f["month"] < x["launch_month"]
                    )
                )

    def test_cash_distinct_from_resources(self):
        for option in ["classic", "ai"]:
            x = m.assess("base", option)
            self.assertLess(x["cash_tco"], x["tco"])
            self.assertEqual(x["cash_benefit"], 0)
            self.assertTrue(
                all(
                    abs(f["financial_cf"] + f["cash_cost"]) < 1e-8 for f in x["monthly"]
                )
            )

    def test_exit_recross_does_not_pay_back(self):
        x = m.assess("base", "ai", {"annual_requests": 1593})
        self.assertAlmostEqual(x["first_crossing_months"], 34.9977440374, places=6)
        self.assertIsNone(x["economic_payback_months"])
        self.assertLess(sum(f["economic_cf"] for f in x["monthly"]), 0)

    def test_no_agent_expenses_classic(self):
        x = m.assess("base", "classic")
        for f in x["monthly"]:
            for k in ["runs", "model_cost", "human_review_cost", "expected_error_loss"]:
                self.assertEqual(f[k], 0)

    def test_extra_agent_effect_affects_net_hours(self):
        old = m.A["extra_minutes_saved_per_agent_run"]
        try:
            m.A["extra_minutes_saved_per_agent_run"] = 0
            a = m.assess("base", "ai")
            m.A["extra_minutes_saved_per_agent_run"] = 10
            b = m.assess("base", "ai")
            self.assertAlmostEqual(
                b["net_hours_before_fixed_support"]
                - a["net_hours_before_fixed_support"],
                a["agent_runs"] / 6,
            )
            self.assertAlmostEqual(
                a["full_resource_unit_cost"] - b["full_resource_unit_cost"], 125
            )
        finally:
            m.A["extra_minutes_saved_per_agent_run"] = old

    def test_schedule(self):
        self.assertEqual(m.assess("base", "classic")["weeks"], 16)
        self.assertEqual(m.assess("base", "ai")["weeks"], 17)
        for opt in ["classic", "ai"]:
            for i, r in enumerate(m.A["resources"]):
                self.assertEqual(
                    sum(t[opt + "_role_hours"][i] for t in m.A["schedule"]),
                    r[opt + "_hours"],
                )

    def test_thresholds(self):
        r = m.outputs()
        for opt, q in r["economic_break_even_annual_requests"].items():
            self.assertAlmostEqual(
                m.assess("base", opt, {"annual_requests": q})["economic_npv"],
                0,
                places=4,
            )

    def test_totals(self):
        for key in m.A["scenarios"]:
            for opt in ["classic", "ai"]:
                x = m.assess(key, opt)
                self.assertEqual(len(x["monthly"]), 37)
                self.assertAlmostEqual(x["tco"], sum(f["cost"] for f in x["monthly"]))
                self.assertAlmostEqual(
                    x["economic_npv"], sum(f["economic_pv"] for f in x["monthly"])
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
