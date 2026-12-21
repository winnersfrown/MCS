import json
import tempfile
import unittest
from pathlib import Path

from simulation import Config, Policy, Outcome, apply, export, mean_ci, quantile, run, summarize


class SimulationTests(unittest.TestCase):
    def test_reproducibility(self):
        c = Config(trials=5, invoices=50)
        self.assertEqual(run(c), run(c))

    def test_identical_inputs_and_accounting(self):
        c = Config(trials=4, invoices=500, discrepancy_rate=.3)
        ps, data = run(c)
        for batch in range(c.trials):
            full = data["full_review"][batch]
            self.assertEqual(full.reviews, c.invoices)
            self.assertEqual(data["random_review"][batch].reviews, data["risk_matched_workload"][batch].reviews)
            for p in ps:
                x = data[p.name][batch]
                self.assertEqual(x.gross_overpayment, full.gross_overpayment)
                self.assertEqual(x.discrepancies, full.discrepancies)
                self.assertAlmostEqual(x.missed + x.prevented, x.gross_overpayment)
                self.assertLessEqual(x.detected, min(x.reviews, x.discrepancies))
                self.assertLessEqual(x.prevented, full.prevented)

    def test_threshold_extremes(self):
        c = Config(trials=2, invoices=100, discrepancy_rate=1, reviewer_accuracy=1)
        p = [Policy("all", "risk", 0), Policy("none", "risk", 1)]
        _, data = run(c, p)
        for all_, none in zip(data["all"], data["none"]):
            self.assertEqual(all_.reviews, c.invoices)
            self.assertEqual(all_.missed, 0)
            self.assertEqual(none.reviews, 0)
            self.assertEqual(none.missed, none.gross_overpayment)

    def test_ranked_workload_zero_and_full(self):
        for probability in (0, 1):
            c = Config(trials=2, invoices=20, review_probability=probability)
            _, data = run(c)
            for baseline, matched in zip(data["random_review"], data["risk_matched_workload"]):
                self.assertEqual(baseline.reviews, matched.reviews)
                self.assertAlmostEqual(baseline.prevented, matched.prevented)

    def test_no_discrepancies(self):
        c = Config(trials=2, invoices=10, discrepancy_rate=0, review_cost=3)
        p, data = run(c)
        summary = summarize(c, p, data)
        for row in summary["policies"]:
            self.assertEqual(row["mean_missed_overpayment"], 0)
            self.assertIsNone(row["issue_recall"])
        full = next(r for r in summary["policies"] if r["policy"] == "full_review")
        self.assertEqual(full["mean_total_cost"], 30)

    def test_reviewer_failure(self):
        x = Outcome()
        apply(x, 100, True, False)
        self.assertEqual(x.missed, 100)
        self.assertEqual(x.total_cost(6), 106)
        self.assertEqual(x.detected, 0)

    def test_statistics(self):
        self.assertEqual(quantile([10, 0, 20], .95), 19)
        self.assertEqual(mean_ci([7, 7, 7]), {"mean": 7, "ci95_low": 7, "ci95_high": 7})
        self.assertIsNone(mean_ci([1])["ci95_low"])

    def test_invalid_config(self):
        for kwargs in ({"trials": 0}, {"invoices": 0}, {"discrepancy_rate": 1.2},
                       {"review_cost": float("nan")}, {"median_invoice": 0}, {"invoice_sigma": 4}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                Config(**kwargs)

    def test_export(self):
        c = Config(trials=2, invoices=10)
        p, data = run(c)
        with tempfile.TemporaryDirectory() as path:
            summary = export(c, p, data, Path(path))
            self.assertEqual(json.loads((Path(path) / "summary.json").read_text()), summary)
            self.assertEqual(len((Path(path) / "trials.csv").read_text().splitlines()), 1 + len(p)*c.trials)
            self.assertIn("synthetic", (Path(path) / "report.html").read_text())


if __name__ == "__main__":
    unittest.main()
