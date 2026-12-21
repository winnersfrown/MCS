import unittest

from dashboard import calculate
from simulation import Config, run, summarize


class DashboardTests(unittest.TestCase):
    inputs = dict(discrepancy_rate=.08, review_cost=9.5, score_shape=3, trials=5)

    def test_same_as_cli(self):
        config = Config(**self.inputs)
        self.assertEqual(calculate(self.inputs), summarize(config, *run(config)))

    def test_validate(self):
        for change in ({"trials": 5001}, {"trials": True}, {"score_shape": 1},
                       {"review_cost": -1}, {"discrepancy_rate": 2}, {"seed": 1}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                calculate(self.inputs | change)
