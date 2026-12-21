import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fixtures,evaluate} from './benchmark.mjs';
import simulate from '../web/simulation.js';
import analysis from '../web/analysis.js';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)));
const benchmark=read('benchmark.json');
const opts={trials:100,score_shape:5,review_cost:6,discrepancy_rate:.05};
const run=(patch={},b=benchmark)=>simulate({...opts,...patch},undefined,b);
const result=run();
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);
test('fixture labels, independent accounting and frozen results',()=>{
  const rows=fixtures();
  assert.equal(new Set(rows.map(x=>x.id)).size,400);
  assert.equal(rows.filter(x=>x.delta>0).length,160);
  assert.equal(rows.filter(x=>x.delta<0).length,40);
  // Validate the metric calculator against an oracle, independent of the actual matcher.
  const oracle=evaluate(rows,(i,p)=>({differenceCents:Math.round(100*(i.total-p.total)),hasDiscrepancy:i.total!==p.total}));
  assert.deepEqual(oracle,benchmark);
  const silent=evaluate(rows,()=>({differenceCents:null,hasDiscrepancy:false}));
  assert.equal(silent.overpayment.fn,160);
  assert.equal(silent.discrepancy.fn,200);
});
test('benchmark policy preserves all original paired draws',()=>{
  assert.deepEqual(result.policies.slice(0,-1),simulate(opts).policies);
  const flagged=result.policies.at(-1);
  near(flagged.mean_missed_overpayment,result.policies[1].mean_missed_overpayment);
  assert.ok(Math.abs(flagged.review_rate-(.05+.95/6))<.01);
  const zero=run({}, {overpayment:{tp:0,fn:1,fp:0,tn:1}}).policies.at(-1);
  assert.equal(zero.mean_reviews,0);
  near(zero.mean_missed_overpayment,zero.mean_gross_overpayment);
});
test('all histogram bins cover every trial, including zero and high prevalence',()=>{
  for(const rate of [0,.05,1]){
    const data=run({discrepancy_rate:rate});
    for(const p of data.distribution.policies){
      assert.equal(p.bins.reduce((a,b)=>a+b,0),opts.trials);
      assert.ok(Number.isFinite(p.sd));
      if(!rate){assert.equal(p.bins[0],opts.trials);assert.equal(p.sd,0)}
    }
  }
});
test('break-even handles zero, negative and positive savings',()=>{
  for(const mean of [-10,0,100]){
    const policy={paired_savings_vs_random:{mean}};
    const v=analysis.breakEven(policy,50,500);
    assert.equal(v.break_even_fee,mean<0?null:mean);
    assert.equal(v.net_savings,mean-50);
    assert.equal(v.per_invoice,mean<0?null:mean/500);
  }
});
test('heatmap matches a fresh simulation after changing review cost',()=>{
  const grid=read('grid.json');
  const cells=analysis.heatCells(grid,19.5);
  assert.equal(new Set(cells.map(c=>c.strength+'-'+c.rate)).size,25);
  for(const c of [cells[0],cells[17],cells[24]]){
    const {policies:p}=simulate({...opts,review_cost:19.5,trials:grid.trials,score_shape:c.strength,discrepancy_rate:c.rate/100});
    near(c.saving_fraction,1-p[2].mean_total_cost/p[0].mean_total_cost);
  }
});
