"""Produce an offline, responsive HTML visualization of simulation results."""
from html import escape


def render_report(summary):
    settings = summary["assumptions"]
    rows = summary["policies"]
    baseline = next(row for row in rows if row["mode"] == "random")
    selected = next(row for row in rows if row["mode"] == "rank")
    cutoff = next(row for row in rows if row["threshold"] == settings["risk_threshold"])
    highest = max(1, *(row["mean_total_cost"] for row in rows))

    def money(value):
        return f"${value:,.0f}"

    def pct(value):
        return "N/A" if value is None else f"{value:.1%}"

    def label(row):
        if row["mode"] == "risk":
            return f"Risk score ≥ {row['threshold']:.2f}"
        return {"random": "Random review", "full": "Full review", "rank": "Risk-ranked, matched"}[row["mode"]]

    savings = selected["paired_savings_vs_random"]
    ci = ("Not available (one trial)" if savings["ci95_low"] is None else
          f"{money(savings['ci95_low'])} to {money(savings['ci95_high'])}")
    bar_rows = []
    table_rows = []
    for row in rows:
        cost_width = 100 * row["mean_review_cost"] / highest
        missed_width = 100 * row["mean_missed_overpayment"] / highest
        chosen = ' class="chosen"' if row in (selected, cutoff) else ''
        bar_rows.append(f'''<div class="chartrow"{chosen}><span>{label(row)}</span>
          <div class="track" role="img" aria-label="Review cost {money(row['mean_review_cost'])}, missed overpayment {money(row['mean_missed_overpayment'])}">
           <div class="review" style="width:{cost_width:.6f}%"></div><div class="missed" style="width:{missed_width:.6f}%"></div>
          </div><strong>{money(row['mean_total_cost'])}</strong></div>'''.replace('class="chartrow" class="chosen"', 'class="chartrow chosen"'))
        table_rows.append(f'''<tr{chosen}><th scope="row">{label(row)}</th>
          <td>{row['mean_reviews']:.1f}</td><td>{pct(row['issue_recall'])}</td>
          <td>{pct(row['clean_review_rate'])}</td><td>{money(row['mean_missed_overpayment'])}</td>
          <td>{money(row['p95_missed_overpayment'])}</td><td>{pct(row['probability_missed_above_limit'])}</td>
          <td>{money(row['mean_total_cost'])}</td></tr>''')
    setting_names = {
        "discrepancy_rate": "Overpayment prevalence",
        "review_probability": "Random review probability",
        "reviewer_accuracy": "Reviewer detection probability",
        "review_cost": "Cost per review",
        "median_invoice": "Median PO amount",
        "invoice_sigma": "Lognormal spread (σ)",
        "score_shape": "Risk-score separation (shape)",
        "risk_threshold": "Highlighted cutoff",
        "loss_limit": "Missed overpayment limit",
    }
    settings_html = []
    for key, name in setting_names.items():
        value = settings[key]
        formatted = pct(value) if key in {"discrepancy_rate", "review_probability", "reviewer_accuracy"} else (
            money(value) if key in {"review_cost", "median_invoice", "loss_limit"} else str(value))
        settings_html.append(f"<div><dt>{escape(name)}</dt><dd>{escape(formatted)}</dd></div>")
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sorikano-inspired invoice risk simulation</title>
<style>
:root{{--ink:#172c34;--muted:#536872;--line:#dae4e6;--teal:#157f77;--gold:#d79a36;--paper:#f3f7f7}}
*{{box-sizing:border-box}} body{{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 system-ui,sans-serif}}
main{{max-width:1120px;margin:0 auto;padding:42px 24px 64px}} h1{{margin:5px 0 8px;max-width:800px;font-size:clamp(30px,5vw,48px);line-height:1.08;letter-spacing:-1.5px}} h2{{margin:0 0 12px;font-size:22px}}
.eyebrow{{color:var(--teal);font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:700}} .sub{{color:var(--muted);max-width:850px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:14px;margin:28px 0}} .stat,.panel{{background:white;border:1px solid var(--line);border-radius:14px;padding:20px}}
.stat small{{color:var(--muted);font-weight:600}} .stat strong{{display:block;font-size:29px;margin:6px 0;font-variant-numeric:tabular-nums}} .stat span{{font-size:13px;color:var(--muted)}} .panel{{margin:16px 0}}
.legend{{display:flex;gap:18px;flex-wrap:wrap;margin:5px 0 14px;color:var(--muted)}} .dot{{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:5px}}
.review{{background:var(--teal)}} .missed{{background:var(--gold)}} .chartrow{{display:grid;grid-template-columns:minmax(115px,175px) minmax(50px,1fr) 82px;gap:12px;align-items:center;padding:9px 8px;border-radius:5px}} .chosen{{background:#e6f3f1}}
.track{{height:16px;display:flex;background:#edf1f2;border-radius:3px;overflow:hidden}} .chartrow strong{{text-align:right;font-size:13px}}
.tablewrap{{overflow-x:auto}} table{{width:100%;border-collapse:collapse;white-space:nowrap;font-size:13px}} th,td{{padding:11px;text-align:right;border-bottom:1px solid var(--line)}} th:first-child{{text-align:left}} thead th{{color:var(--muted);font-weight:600}} dl{{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin:0}} dl div{{border-bottom:1px solid var(--line);padding:7px 0}} dt{{color:var(--muted);font-size:13px}} dd{{margin:2px 0 0;font-weight:700}}
.note{{font-size:13px;color:var(--muted)}} @media(max-width:500px){{main{{padding:24px 12px}}.panel{{padding:14px}}.chartrow{{grid-template-columns:105px 1fr 66px;gap:5px;font-size:12px}}}}
</style></head><body><main>
<header><div class="eyebrow">Research prototype · Monte Carlo</div><h1>Invoice reconciliation risk</h1><p class="sub">Sorikano-inspired evaluation of random review, full review, workload-matched risk ranking and threshold triage with synthetic invoice/PO pairs. {settings['trials']:,} independent batches of {settings['invoices']:,} invoices each · random seed {settings['seed']}.</p></header>
<div class="grid">
<div class="stat"><small>Mean total modeled cost</small><strong>{money(selected['mean_total_cost'])}</strong><span>vs. {money(baseline['mean_total_cost'])} random review, per batch</span></div>
<div class="stat"><small>Mean paired modeled savings</small><strong>{money(savings['mean'])}</strong><span>95% Monte Carlo mean CI: {ci}</span></div>
<div class="stat"><small>Matched-policy workload</small><strong>{selected['mean_reviews']:.1f}</strong><span>mean reviews vs. {baseline['mean_reviews']:.1f} random review</span></div>
<div class="stat"><small>95th percentile missed overpayment</small><strong>{money(selected['p95_missed_overpayment'])}</strong><span>vs. {money(baseline['p95_missed_overpayment'])} random review</span></div></div>
<section class="panel"><h2>Cost vs. review policy</h2><p class="note">Mean dollars per simulated batch. Risk-ranked review uses exactly the same number of reviews as random review in every batch. Lower thresholds review more invoices.</p>
<div class="legend"><span><i class="dot review"></i>Review cost</span><span><i class="dot missed"></i>Missed overpayment</span></div>
{''.join(bar_rows)}</section>
<section class="panel"><h2>Risk and workload trade-offs</h2><div class="tablewrap"><table><thead><tr><th scope="col">Policy</th><th>Reviews</th><th>Issue recall</th><th>Clean review rate</th><th>Mean missed</th><th>P95 missed</th><th>Missed &gt; {money(settings['loss_limit'])}</th><th>Mean total</th></tr></thead><tbody>{''.join(table_rows)}</tbody></table></div>
<p class="note">Recall includes errors found and prevented by a reviewer. P95 describes the distribution across batches, not a confidence interval.</p></section>
<section class="panel"><h2>Model assumptions</h2><dl>{''.join(settings_html)}</dl>
<p class="note">PO amounts are lognormal. Overpayment fraction is triangular (1%, 10% mode, 35% maximum). Risk scores are synthetic Beta({settings['score_shape']:g},2) for overpayments and Beta(2,{settings['score_shape']:g}) for clean invoices. All policies receive identical batches and potential reviewer outcomes. The ranked policy uses the random baseline’s review count as a fixed batch budget. Review costs plus unprevented overpayments define modeled cost.</p>
<p class="note"><strong>Limitations:</strong> This is an independent synthetic experiment, not a measurement of Sorikano accuracy, customer savings or real-world impact. It excludes software fees, delays, vendor correlations, underpayments and nonfinancial mismatches. Score distributions and input assumptions are hypothetical.</p></section>
</main></body></html>'''
