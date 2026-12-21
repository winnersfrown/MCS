# Reproducing the research views

## Sorikano test

The benchmark ran Sorikano’s JavaScript `compareDocuments` matcher (revision `ff01e6c6e250`) against [400 generated pairs](benchmark.mjs). Each of ten templates produces 40 variations with two to five purchase order lines. Each pair has a preassigned expected change in cents. An independent sum of the lines and tax checks that the generator produced the intended change. The matcher receives only the documents. Its `hasDiscrepancy` output determines the review flag and its signed net difference is checked separately.

[Per-case observations](observations.csv) and [aggregate counts](benchmark.json) are available. These are template variations, not 400 independent samples of real invoice layouts. They omit scanning, OCR, supplier identification, ambiguous approvals, credit notes and mixed changes. Treat positive deltas as potential overpayments under the assumption that the PO is authoritative.

| Target | True positives | False positives | True negatives | False negatives |
|---|---:|---:|---:|---:|
| Any financial discrepancy | 200 | 0 | 200 | 0 |
| Positive amount when every flag triggers review | 160 | 40 | 200 | 0 |

All 40 price decreases were valid discrepancy flags. Reviewing every flag would send them for review even though the PO would cover the invoice. The **Sorikano flags** scenario uses the observed conditional flag rates of 160/160 on overpayments and 40/240 on other invoices. It applies them with a separate seeded random stream to each synthetic invoice and shares the original 90% reviewer detection assumption. This policy can change review counts. The equal-workload risk ranking policy continues to use hypothetical scores.

The test mix determines the estimated rates. In particular, a different share of discounted invoices changes the review burden. Perfect detection in this narrow test cannot justify assuming perfect performance on future documents. No customer records or private matcher code are included.

## Simulation views

- **Sensitivity.** The 25 cells cover five overpayment rates and five score strengths. Each uses 300 trials of 500 invoices at seed 42. Each cell reports mean paired savings divided by mean total random-review cost. The matched policy has the same number of reviews in every trial, so review cost cancels from dollar savings. We recompute the denominator using the active cost per review. Clicking a cell shows a 95% interval on mean dollar savings. Rerunning it uses the dashboard trial count and can give different results.
- **Loss distribution.** Each policy has 12 equal-width bins covering the same range across policies. Bin counts sum to the number of trials. Missing overpayment amounts exclude review costs and fees. The last bin includes its upper endpoint. The table provides counts, sample standard deviation is based on individual batch losses, and P95 uses linear interpolation.
- **Break-even.** Mean random cost minus mean selected cost gives the fee per 500 invoices at which expected costs tie. Divide by 500 for the per-invoice equivalent. Negative savings mean no nonnegative break-even fee exists. The user-entered fee is incremental to the selected policy, with a hypothetical $500 example. The confidence intervals capture Monte Carlo error conditional on fixed assumptions. They omit uncertainty in benchmark rates and deployment costs.

## Run from the MCS repository root

Use Node.js 22+ to regenerate the cases and sensitivity grid, rebuild the browser data and run tests. The checked-in aggregate benchmark data is sufficient for the public dashboard.

```sh
node research/benchmark.mjs --fixtures > output-pairs.json
node research/grid.cjs > research/grid.json
node research/build.cjs
node --test research/test.mjs
python web/check.py
```

Re-running the actual matcher requires a separately authorized checkout of that engine. To evaluate the pairs against it, run the following before rebuilding the browser data. Compare the new results against the frozen files first.

```sh
node research/benchmark.mjs /path/to/dist/matching-engine.js observations-new.csv > benchmark-new.json
```

The public tests validate counting logic with an independent oracle. They do not invoke the private matcher.
