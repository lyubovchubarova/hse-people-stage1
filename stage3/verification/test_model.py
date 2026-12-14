"""Boundary/accounting tests for the four-scale full rollout model."""

from pathlib import Path
import sys, unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "model"))
import calculate as m


class RolloutTests(unittest.TestCase):
    def test_all_combinations(self):
        for n in [450, 1000, 5000, 10000]:
            for s in ["downside", "base", "upside"]:
                for o in ["classic", "ai", "reuse"]:
                    for horizon in [36, 60]:
                        x = m.assess(n, s, o, horizon)
                        self.assertEqual(len(x["monthly"]), horizon + 1)
                        self.assertAlmostEqual(
                            x["tco"], sum(y["cost"] for y in x["monthly"])
                        )
                        self.assertAlmostEqual(
                            x["cash_tco"], sum(y["cash_cost"] for y in x["monthly"])
                        )
                        self.assertAlmostEqual(
                            x["economic_npv"],
                            sum(y["economic_pv"] for y in x["monthly"]),
                        )
                        self.assertTrue(
                            all(
                                y["benefit"] == 0
                                for y in x["monthly"]
                                if y["month"] < x["launch_month"]
                            )
                        )

    def test_real_cash_is_zero_by_default(self):
        x = m.assess(1000, "base", "classic", 36)
        self.assertEqual(x["cash_benefit"], 0)
        self.assertLess(x["financial_npv"], 0)

    def test_relocation_volume_not_headcount(self):
        x = m.assess(450, "base", "reuse", 36)
        self.assertAlmostEqual(x["steady_annual_relocations"], 67.5)

    def test_agent_has_no_invented_extra_benefit(self):
        a = m.assess(5000, "base", "classic", 60)
        b = m.assess(5000, "base", "ai", 60)
        self.assertEqual(
            a["workplace_value_per_employee_year"],
            b["workplace_value_per_employee_year"],
        )
        self.assertGreater(b["capex"], a["capex"])

    def test_reuse_not_free_and_conditional(self):
        x = m.assess(450, "base", "reuse", 36)
        self.assertGreater(x["cloud_monthly"], 0)
        self.assertGreater(x["licenses_monthly"], 0)
        self.assertEqual(x["functional_equivalence_status"], "fit_gap_pending")

    def test_exit_and_annual_events(self):
        x = m.assess(450, "base", "reuse", 36)
        self.assertGreater(x["monthly"][-1]["exit_cost"], 0)
        self.assertEqual(sum(f["exit_cost"] > 0 for f in x["monthly"]), 1)
        self.assertGreater(sum(f["annual_cost"] for f in x["monthly"]), 0)

    def test_payback_recross(self):
        self.assertIsNone(m.payback([-100, 110, -20]))
        self.assertAlmostEqual(m.payback([-100, 110, 20]), 1 / 1.1)

    def test_threshold_reproduces_zero(self):
        x = m.assess(1000, "base", "reuse", 60)
        y = m.assess(
            1000,
            "base",
            "reuse",
            60,
            {"benefit_factor": x["break_even_benefit_factor"]},
        )
        self.assertAlmostEqual(y["economic_npv"], 0, places=4)


if __name__ == "__main__":
    unittest.main(verbosity=2)
