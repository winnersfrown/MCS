// Precompute the two matched-workload policies at a fixed sample size.
// Equal review costs cancel from paired savings. Only the baseline denominator
// changes with the interactive cost per review.
const simulate = require('../web/simulation.js');
const trials = 300;
const cells = [];
for (const strength of [2,3,4,5,7]) {
  for (const rate of [1,3,5,7,10]) {
    const options = {score_shape:strength, discrepancy_rate:rate/100, review_cost:0, trials};
    const {policies} = simulate(options);
    const base = policies.find(p=>p.mode==='random');
    const rank = policies.find(p=>p.mode==='rank');
    cells.push({strength, rate, missed:base.mean_missed_overpayment, reviews:base.mean_reviews,
      ...rank.paired_savings_vs_random});
  }
}
console.log(JSON.stringify({trials,cells},null,2));
