# MCS — Invoice Reconciliation Risk Simulator

A reproducible Python Monte Carlo research prototype inspired by **Sorikano**, an invoice and purchase-order reconciliation project. MCS investigates how prioritizing invoices by estimated overpayment risk could change accounts-payable review workload and financial exposure.

**All financial outcomes are simulated.** The web dashboard also uses measured Sorikano discrepancy flags from 400 fictional, structured document pairs. No customer data or private matching code are included.

## Research question

Can a hypothetical risk score help an accounts-payable team identify more overpayments than random invoice review at the **same review workload**? How sensitive is the result to the quality of that score?

## [Launch the public dashboard](https://winnersfrown.github.io/MCS/)

The public dashboard runs the simulation in a browser worker. No installation is needed. Set score strength to 2 to see what happens when scores contain no predictive information.

The deployed files are mirrored in `web/`. Run `python -m http.server 8000 --bind 127.0.0.1 --directory web` and open http://127.0.0.1:8000 to preview them. With Node.js and Python installed, run `python web/check.py` from the repository root to compare the browser engine with the Python model across five scenarios. GitHub Pages serves the static files at the root of the `gh-pages` branch. To publish updates, keep its `index.html`, `analysis.js`, `reference.js` and `simulation.js` in sync with `web/` on `main`.

## Research views on GitHub Pages

The browser dashboard includes four additional analyses. [Read the methodology and reproduction instructions](research/README.md).

- **Sorikano benchmark** compares 400 labeled invoice and purchase order pairs. The matcher flagged 200 differences, including 40 price decreases. The web simulation uses the conditional flag rates as a separate review policy.
- **Sensitivity** explores 25 combinations of overpayment prevalence and risk score strength, with 300 trials per cell.
- **Loss distribution** compares batch losses against random review and reports the chance of exceeding $1,000.
- **Break-even** estimates the incremental fee that would absorb each policy’s modeled savings.

The Python dashboard and CLI retain the original nine policies. Use the public link or serve `web/` locally for the expanded dashboard and JSON export.

## Launch the local Python dashboard

With Python 3.10 or newer, run these commands from the downloaded project folder.

```bash
python dashboard.py
```

Open [the local dashboard](http://127.0.0.1:8765/) and leave the terminal running. On Windows, use `py dashboard.py` if needed. Press Ctrl+C to stop the server.

Adjust the discrepancy rate, review cost, score strength and trial count, then select **Run simulation**. The dashboard uses the same Python engine as the CLI. The initial view and **Reset** use the saved default run. **Download results** saves the displayed assumptions and policy statistics as JSON.

Try score strength 2 and then 5 with the same review budget. Compare the paired savings and confidence intervals. Score strength controls a hypothetical distribution, so it has no direct interpretation as an accuracy percentage. The dashboard accepts 100–5,000 trials of 500 invoices each. Larger runs may take several seconds. The server runs locally and requires no external services.

## Reproduce the experiment

Requires Python 3.10+; no third-party dependencies.

```bash
python simulation.py
python -m unittest discover -s tests -v
```

Open `output/report.html` in any browser for an offline visual report. The run also exports `output/summary.json` (policy-level metrics and assumptions) and `output/trials.csv` (batch-level outcomes for independent analysis). See the checked-in [example report](examples/report.html) and [example summary](examples/summary.json).

### Change the assumptions

```bash
python simulation.py --trials 2000 --invoices 500 --discrepancy-rate 0.08 --review-cost 8 --seed 2026
python simulation.py --score-shape 2 --output output/no-signal
python simulation.py --score-shape 3 --output output/weaker-signal
python simulation.py --risk-threshold 0.50 --output output/custom-cutoff
python simulation.py --help
```

## Experimental design

Each trial represents a batch of 500 hypothetical invoice/PO amount pairs. The base experiment runs 1,000 independent batches (500,000 synthetic invoice scenarios). Every policy shares the same generated invoices and potential reviewer outcomes within a trial, enabling **paired comparisons** rather than comparisons of unrelated samples.

| Input | Default | Distribution or interpretation |
|---|---:|---|
| Invoice count per batch | 500 | Fixed |
| Trial count | 1,000 | Independent batches |
| Overpayment prevalence | 5% | Bernoulli |
| PO amount | $800 median | Lognormal; log-scale σ = 0.85 |
| Overpayment share of PO | 1–35% | Triangular; mode 10% |
| Random review share | 20% | Bernoulli |
| Review detection rate | 90% | Bernoulli conditional on discrepancy and review |
| Review cost | $6 per invoice | Fixed |
| Risk score for overpayments | Beta(5, 2) | Hypothetical scoring signal |
| Risk score for clean invoices | Beta(2, 5) | Hypothetical scoring signal |
| Missed-overpayment limit | $1,000 | User-configurable risk metric |

The synthetic score is not trained or inferred from documents. A score-shape parameter controls signal strength, from 2 (identical score distributions; no predictive signal) through stronger separation.

### Policies

1. **Random review:** independently sample invoices for review at the configured probability.
2. **Full review:** review every invoice, a high-workload benchmark.
3. **Risk-ranked, matched workload:** rank invoices by score and review precisely as many invoices as the random policy reviewed in that same batch.
4. **Threshold triage:** review invoices scoring at or above each cutoff (0.35, 0.45, 0.55, 0.65, 0.75, 0.85 plus any user-defined cutoff).

If a reviewed overpayment is detected, the full excess is assumed prevented. Otherwise, it counts as escaped exposure. For each batch:

```text
missed overpayment = gross overpayment − prevented overpayment
modeled total cost = missed overpayment + review count × cost per review
paired modeled savings = random-review cost − alternative-policy cost
```

Metrics include mean review workload, issue recall (including reviewer accuracy), clean-invoice review rate, mean and 95th-percentile missed overpayment, probability of missed overpayment exceeding a limit, mean modeled cost, and approximate 95% confidence intervals for **mean paired savings**. These intervals quantify simulation sampling error under fixed assumptions, not uncertainty in real-world parameters.

## Example results (seed 42)

All dollar figures are modeled dollars **per simulated batch**.

| Policy | Mean reviews | Issue recall | Mean missed overpayment | Mean total modeled cost |
|---|---:|---:|---:|---:|
| Random review | 99.9 | 18.4% | $3,628 | $4,227 |
| Full review | 500.0 | 89.9% | $430 | $3,430 |
| Risk-ranked, matched workload | 99.9 | 83.4% | $713 | $1,312 |
| Risk threshold 0.65 | 27.6 | 61.1% | $1,707 | $1,873 |

In the default hypothetical scenario, the workload-matched policy reduced mean missed overpayment by **80.4%** and total modeled cost by **69.0%** relative to random review. Mean paired modeled savings were $2,915 (approximate 95% Monte Carlo mean CI: $2,844 to $2,986). These are not measured savings or estimates of actual Sorikano performance.

### Sensitivity to the assumed score signal

Each row repeats 1,000 trials of 500 invoices with the same seed and other defaults, changing only the beta shape parameter. The two compared policies use matched review counts *within* each trial. The random stream may differ *between* signal scenarios because beta draws can consume different numbers of random values.

| Score shape | Signal assumption | Mean paired modeled savings | 95% Monte Carlo mean CI |
|---:|---|---:|---:|
| 2 | No predictive signal | $1 | −$45 to $47 |
| 3 | Weaker signal | $1,259 | $1,200 to $1,319 |
| 5 | Default stronger signal | $2,915 | $2,844 to $2,986 |

The no-signal interval includes zero. The apparent benefit depends on the assumed informativeness of the score; it is not evidence that a real classifier achieves that performance.

## Limitations and next steps

- The Monte Carlo engine generates synthetic amounts and scores. The benchmark separately uses fictional structured documents.
- Prevalence, severity, cost, reviewer performance, score distributions, and independence assumptions are illustrative and uncalibrated.
- No vendor-level correlation, underpayments, duplicate payments, nonfinancial mismatches, review delays, or partial recovery are modeled.
- A useful follow-up would be to calibrate risk scores and discrepancy distributions using a properly anonymized or synthetic labeled evaluation set and assess generalization on held-out data.
- Do not use the default output as evidence of real business impact or as a production payment-control system.

## Project structure

```text
simulation.py           simulation, statistics, CSV/JSON export and CLI
report.py               self-contained responsive HTML report generator
tests/test_simulation.py  unit and integration tests
examples/               reference outputs from the default seeded run
```
