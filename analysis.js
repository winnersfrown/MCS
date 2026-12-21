'use strict';
const policyName = p => ({random:'Random',rank:'Risk ranked',benchmark:'Sorikano flags',
  full:'Full review',risk:'Cutoff ≥ '+p.threshold})[p.mode];
const dollars = v=>v.toLocaleString('en-US',{style:'currency',currency:'USD'});
const pct = v=>(v*100).toFixed(1)+'%';
const tile = (name,value)=>'<div><small>'+name+'</small><strong>'+value+'</strong></div>';
let chosenCell;
function showView(view){
  document.querySelectorAll('.view').forEach(panel=>panel.hidden=panel.id!==view);
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  el('comparison').hidden=!['fees','loss'].includes(view);
}
function setupAnalysis(){
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));
  const selector=el('policy');
  for(const mode of ['rank','benchmark','full','risk']){
    for(const p of sample.policies.filter(p=>p.mode===mode))
      selector.add(new Option(policyName(p),p.policy));
  }
  selector.onchange=comparePolicy;
  el('fee').oninput=comparePolicy;
  el('apply').onclick=()=>{
    el('shape').value=chosenCell.strength;
    el('rate').value=chosenCell.rate;
    refresh();
    showView('overview');
    el('settings').requestSubmit();
    el('caption').scrollIntoView({block:'start'});
  };
}
function updateAnalysis(){
  const b=current.benchmark, d=b.discrepancy, o=b.overpayment;
  el('testStats').innerHTML=tile('Differences flagged',d.tp+' / '+(d.tp+d.fn))+
    tile('Unchanged pairs cleared',d.tn+' / '+(d.tn+d.fp))+tile('Correct net amounts',b.exactDelta+' / '+b.cases);
  el('meaning').textContent='Of '+(o.tp+o.fp)+' flagged pairs, '+o.tp+' were overpayments and '+o.fp+
    ' had lower prices. A valid discrepancy can still lead to extra review work.';
  el('cases').innerHTML=Object.entries(b.byGroup).map(([k,v])=>
    '<tr><th>'+k+'</th><td>'+v.count+'</td><td>'+v.flags+'</td><td>'+v.overpayments+'</td></tr>').join('');
  el('flagModel').textContent='On the test set, the matcher flagged '+pct(o.tp/(o.tp+o.fn))+
    ' of overpayments and '+pct(o.fp/(o.tn+o.fp))+' of other invoices. Applying these rates to the current simulated batch gives the following averages.';
  const flag=current.policies.find(p=>p.mode==='benchmark');
  el('flagMetrics').innerHTML=tile('Reviews per batch',flag.mean_reviews.toFixed(1))+
    tile('Missed overpayments',usd(flag.mean_missed_overpayment))+tile('Total modeled cost',usd(flag.mean_total_cost));
  renderHeat();
  comparePolicy();
}
function heatCells(data,cost){
  return data.cells.map(c=>({...c,saving_fraction:c.mean/(c.missed+c.reviews*cost)}));
}
function renderHeat(){
  const a=current.assumptions;
  const cells=heatCells(grid,a.review_cost);
  const rates=[...new Set(cells.map(c=>c.rate))];
  const target=cells.find(c=>c.rate===Math.round(a.discrepancy_rate*1000)/10&&c.strength===a.score_shape);
  el('gridNote').textContent='Mean percentage reduction in total cost at '+dollars(a.review_cost)+
    ' per review. Rows show risk score strength. Negative values mean ranking costs more.';
  const heat=el('heat');
  heat.innerHTML='<span>Strength</span>'+rates.map(v=>'<b>'+v+'%</b>').join('');
  for(const cell of cells){
    if(cell.rate===rates[0]) heat.insertAdjacentHTML('beforeend','<b>'+cell.strength+'</b>');
    const b=document.createElement('button');
    const x=cell.saving_fraction;
    b.textContent=pct(x);
    b.setAttribute('aria-label','Strength '+cell.strength+', rate '+cell.rate+'%, cost reduction '+pct(x));
    const f=Math.min(1,Math.abs(x)/(x<0 ? .06 : .9));
    const end=x<0?[212,96,55]:[5,95,81];
    b.style.backgroundColor='rgb('+[242,245,250].map((v,i)=>Math.round(v+(end[i]-v)*f)).join(',')+')';
    b.style.color=f>.65?'white':'#152a43';
    b.onclick=()=>{
      chosenCell=cell;
      heat.querySelectorAll('button').forEach(k=>k.setAttribute('aria-pressed',String(k===b)));
      el('cellInfo').textContent='Strength '+cell.strength+' · '+cell.rate+'% overpayments · '+pct(x)+
        ' cost reduction. Mean savings of '+dollars(cell.mean)+' per batch (95% CI '+dollars(cell.ci95_low)+
        ' to '+dollars(cell.ci95_high)+').'+(cell.ci95_low<=0&&cell.ci95_high>=0?' This interval includes zero.':'');
    };
    heat.append(b);
  }
  heat.querySelectorAll('button')[cells.indexOf(target||cells.find(c=>c.strength===5&&c.rate===5))].click();
}
function breakEven(policy,fee,size){
  const gross=policy.paired_savings_vs_random.mean;
  return {policy:policy.policy,fee,break_even_fee:gross>=0?gross:null,
    per_invoice:gross>=0?gross/size:null,net_savings:fee===null?null:gross-fee};
}
function selectedPolicy(){
  return current.policies.find(p=>p.policy===el('policy').value);
}
function readFee(){
  return el('fee').value!==''&&el('fee').checkValidity()?Number(el('fee').value):null;
}
function exportAnalysis(){
  return {...current,break_even:breakEven(selectedPolicy(),readFee(),current.assumptions.invoices),
    sensitivity:{trials_per_cell:grid.trials,cells:heatCells(grid,current.assumptions.review_cost)}};
}
function comparePolicy(){
  const p=selectedPolicy(), a=current.assumptions, base=current.policies.find(q=>q.mode==='random');
  const fee=readFee(), result=breakEven(p,fee,a.invoices);
  const ci=p.paired_savings_vs_random;
  el('limits').innerHTML=tile('Break-even fee per batch',result.break_even_fee===null?'None':dollars(result.break_even_fee))+
    tile('Equivalent per invoice',result.per_invoice===null?'None':dollars(result.per_invoice));
  el('verdict').textContent=fee===null?'Enter a fee from $0 to $100,000,000 with up to two decimals.':
    Math.abs(result.net_savings)<.005?'The two modeled costs are equal to the cent.':
    'The selected policy costs '+dollars(Math.abs(result.net_savings))+(result.net_savings<0?' more':' less')+
    ' per batch than random review after the fee.';
  const line=(key,value)=>'<div class="line"><span>'+key+'</span><b>'+dollars(value)+'</b></div>';
  el('ledger').innerHTML=line('Random review cost',base.mean_total_cost)+line(policyName(p)+' before fee',p.mean_total_cost)+
    line('Mean savings before fee',ci.mean)+(fee===null?'':line('Net savings after fee',result.net_savings));
  el('feeNote').textContent='95% simulation interval for mean savings before fees is '+dollars(ci.ci95_low)+' to '+dollars(ci.ci95_high)+
    '. '+(ci.mean<0?'Even a zero fee costs more than random review. ':'')+'Fees apply only to the selected policy here. Other charts exclude fees.';
  const dist=current.distribution;
  const random=dist.policies.find(q=>q.policy===base.policy);
  const chosen=dist.policies.find(q=>q.policy===p.policy);
  const width=dist.bin_width, n=a.trials;
  const maxPct=Math.ceil(Math.max(...random.bins,...chosen.bins)/n*10)*10;
  const range=i=>usd(i*width)+(i===11?' to ≤ ':' to < ')+usd((i+1)*width);
  el('compName').textContent=policyName(p);
  const bars=chosen.bins.map((v,i)=>{
    const height=x=>(x/n*100/maxPct*100)+'%';
    const title=range(i)+' / Random '+pct(random.bins[i]/n)+' / Selected '+pct(v/n);
    return '<div class="pair" title="'+title.replaceAll('<','&lt;')+'"><i class="ref" style="height:'+height(random.bins[i])+
      '"></i><i class="focus" style="height:'+height(v)+'"></i></div>';
  });
  el('hist').innerHTML=[0,1,2,3,4].map(i=>'<span class="tick" style="top:'+(14+i*52.5)+'px">'+
    (maxPct*(4-i)/4)+'%</span>').join('')+'<div id="plot">'+bars.join('')+'</div><div class="xticks">'+
    [0,3,6,9,12].map(i=>'<span>'+usd(width*i)+'</span>').join('')+'</div>';
  el('bins').innerHTML=chosen.bins.map((v,i)=>'<tr><th>'+range(i).replaceAll('<','&lt;')+
    '</th><td>'+random.bins[i]+'</td><td>'+v+'</td></tr>').join('');
  el('lossMetrics').innerHTML=tile('Mean loss',usd(p.mean_missed_overpayment))+tile('Standard deviation',usd(chosen.sd))+
    tile('95th percentile',usd(p.p95_missed_overpayment));
  el('lossNote').textContent='Losses exceeded '+usd(a.loss_limit)+' in '+pct(p.probability_missed_above_limit)+
    ' of '+policyName(p)+' trials and '+pct(base.probability_missed_above_limit)+' of random review trials.';
}
if(typeof module!=='undefined') module.exports={breakEven,heatCells};
