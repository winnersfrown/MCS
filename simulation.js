// MT19937, initialized with the same one-word integer seed as Python's Random.
function generator(seed) {
  const state = new Uint32Array(624);
  const mix = (x, factor) => Math.imul(x ^ (x >>> 30), factor);
  state[0] = 19650218;
  for (let i = 1; i < 624; ++i) state[i] = mix(state[i-1], 1812433253) + i;
  let cursor = 1;
  for (const pass of [0,1]) {
    for (let remaining = 624-pass; remaining; --remaining) {
      const x = mix(state[cursor-1], pass ? 1566083941 : 1664525);
      state[cursor] = (state[cursor] ^ x) + (pass ? -cursor : seed);
      if (++cursor === 624) {
        state[0] = state[623];
        cursor = 1;
      }
    }
  }
  state[0] = 0x80000000;
  cursor = 624;
  function word() {
    if (cursor === 624) {
      for (let i = 0; i < 624; ++i) {
        const pair = (state[i] & 0x80000000) | (state[(i+1)%624] & 0x7fffffff);
        state[i] = state[(i+397)%624] ^ (pair >>> 1) ^ ((pair & 1) ? 0x9908b0df : 0);
      }
      cursor = 0;
    }
    let y = state[cursor++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }
  return () => ((word() >>> 5) * 67108864 + (word() >>> 6)) / 9007199254740992;
}

function simulate(options, progress = () => {}, benchmark = null) {
  const a = {invoices:500, seed:42, review_probability:0.2, reviewer_accuracy:0.9,
    median_invoice:800, invoice_sigma:0.85, risk_threshold:0.65, loss_limit:1000, ...options};
  const random = generator(a.seed);
  // Ratio-of-uniforms normal sampler and Cheng gamma sampler (shape >= 2).
  function normal() {
    for (;;) {
      const u = random() - 0.5, v = 1 - random();
      const z = Math.sqrt(8/Math.E) * u / v;
      if (z*z <= -4*Math.log(v)) return z;
    }
  }
  function gamma(k) {
    for (;;) {
      const u = random();
      if (u <= 1e-7 || u >= 0.9999999) continue;
      const v = 1 - random();
      const scale = Math.sqrt(2*k-1);
      const t = Math.log(u/(1-u)) / scale;
      const x = k * Math.exp(t);
      const w = u*u*v;
      const r = k - Math.log(4) + (k+scale)*t - x;
      if (r + 1 + Math.log(4.5) >= 4.5*w || r >= Math.log(w)) return x;
    }
  }
  const policies = [
    ['random_review','random',null], ['full_review','full',null],
    ['risk_matched_workload','rank',null],
    ...[.35,.45,.55,.65,.75,.85].map(t=>['risk_'+t,'risk',t])
  ];
  // An independent draw keeps the original policies on the Python random stream.
  const flagDraw = generator(a.seed + 1);
  let hitRate, falseRate;
  if (benchmark) {
    const {tp,fn,fp,tn}=benchmark.overpayment;
    if (!(tp+fn>0 && fp+tn>0)) throw Error('Missing benchmark classes');
    hitRate=tp/(tp+fn);
    falseRate=fp/(tn+fp);
    policies.push(['sorikano_flags','benchmark',null]);
  }
  const stats = policies.map(()=>({reviews:0,clean:0,caught:0,losses:[],costs:[]}));
  let totalIssues=0, gross=0;
  for(let trial=0; trial<a.trials; ++trial) {
    const invoices=[];
    let budget=0, exposure=0;
    for(let i=0;i<a.invoices;i++) {
      const issue=random()<a.discrepancy_rate;
      const po=Math.exp(Math.log(a.median_invoice)+a.invoice_sigma*normal());
      let amount=0;
      if(issue) {
        const u=random();
        amount=po*(u<9/34 ? .01+Math.sqrt(.34*.09*u) : .35-Math.sqrt(.34*.25*(1-u)));
        totalIssues++;
        exposure+=amount;
      }
      const x=gamma(issue?a.score_shape:2), y=gamma(issue?2:a.score_shape);
      const review=random()<a.review_probability;
      const caught=random()<a.reviewer_accuracy;
      if(review) budget++;
      const flag=benchmark && flagDraw() < (issue?hitRate:falseRate);
      invoices.push({score:x/(x+y),amount,review,caught,flag});
    }
    gross+=exposure;
    invoices.sort((x,y)=>y.score-x.score);
    policies.forEach(([,mode,cutoff],j)=>{
      let reviews=0, missed=0;
      const s=stats[j];
      invoices.forEach(({score,amount,review,caught,flag},i)=>{
        const check=mode==='benchmark' ? flag : mode==='full' || (mode==='random'?review:mode==='rank'?i<budget:score>=cutoff);
        if(check) {
          reviews++;
          if(!amount) s.clean++;
          else if(caught) s.caught++;
        }
        if(!check || !caught) missed+=amount;
      });
      s.reviews+=reviews;
      s.losses.push(missed);
      s.costs.push(missed+reviews*a.review_cost);
    });
    if((trial+1)%100===0) progress(trial+1);
  }
  const n=a.trials, all=n*a.invoices;
  const mean=xs=>xs.reduce((sum,x)=>sum+x,0)/n;
  const result={assumptions:a, policies:policies.map(([policy,mode,threshold],j)=>{
    const s=stats[j];
    const delta=s.costs.map((cost,i)=>stats[0].costs[i]-cost);
    const avg=mean(delta);
    const margin=1.96*Math.sqrt(delta.reduce((v,d)=>v+(d-avg)**2,0)/(n-1)/n);
    const sorted=s.losses.sort((x,y)=>x-y);
    const pos=.95*(n-1), lo=Math.floor(pos);
    return {policy,mode,threshold,mean_reviews:s.reviews/n,review_rate:s.reviews/all,
      issue_recall:totalIssues?s.caught/totalIssues:null,
      clean_review_rate:all===totalIssues?null:s.clean/(all-totalIssues),
      mean_gross_overpayment:gross/n,mean_prevented_overpayment:gross/n-mean(sorted),
      mean_missed_overpayment:mean(sorted),
      p95_missed_overpayment:sorted[lo]+(pos-lo)*(sorted[lo+1]-sorted[lo]),
      probability_missed_above_limit:sorted.filter(v=>v>a.loss_limit).length/n,
      mean_review_cost:s.reviews*a.review_cost/n,mean_total_cost:mean(s.costs),
      paired_savings_vs_random:{mean:avg,ci95_low:avg-margin,ci95_high:avg+margin}};
  })};
  if (benchmark) {
    const peak=Math.max(...stats.map(s=>s.losses.at(-1)));
    const step=Math.max(1,Math.ceil(peak/12));
    result.benchmark=benchmark;
    result.distribution={bin_width:step,policies:stats.map((s,j)=>{
      const bins=Array(12).fill(0);
      const avg=mean(s.losses);
      for (const v of s.losses) bins[Math.min(11,Math.floor(v/step))]++;
      return {policy:policies[j][0],bins,
        sd:Math.sqrt(s.losses.reduce((sum,v)=>sum+(v-avg)**2,0)/(n-1))};
    })};
  }
  return result;
}
if (typeof module !== 'undefined') module.exports=simulate;
else self.onmessage=event=>{
  const result=simulate(event.data.values,done=>self.postMessage({done}),event.data.benchmark);
  self.postMessage({result});
};
