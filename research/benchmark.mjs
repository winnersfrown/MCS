// Run from MCS with a separate authorized checkout of the Sorikano matcher.
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const groups = [
  ['Exact match', 'same'], ['Reordered lines','reverse'], ['SKU case','case'],
  ['Description punctuation','text'], ['SKU whitespace','space'],
  ['Lower price','lower'], ['Higher price','price'], ['Extra units','units'],
  ['Higher tax','tax'], ['Additional line','extra']
];
export function fixtures() {
  const cases=[];
  const total = doc => doc.lines.reduce((v,l)=>v+l.quantity*Math.round(l.unitPrice*100), Math.round(doc.tax*100));
  for(const [label,kind] of groups) {
    for(let i=0;i<40;i++) {
      const id=cases.length+1;
      const po={type:'purchase_order',number:'P-'+id,poNumber:'P-'+id,
        vendor:'Fictional Office '+(i%7),currency:'USD',tax:i%5,
        lines:Array.from({length:2+i%4},(_,j)=>({sku:'SKU-'+i+'-'+j,
          description:'Binder pack '+j, quantity:1+(i*7+j)%18,
          unitPrice:(500+((i+1)*(j+3)*379)%21000)/100}))};
      po.total=total(po)/100;
      const invoice={...structuredClone(po),type:'invoice',number:'I-'+id};
      const line=invoice.lines[i%invoice.lines.length];
      // Assign independent expected deltas from the intended mutation.
      const cents=[1,25,100,375,500][i%5];
      let delta=0;
      switch(kind) {
        case 'reverse': invoice.lines.reverse(); break;
        case 'case': line.sku=line.sku.toLowerCase(); break;
        case 'space': line.sku=' '+line.sku+' '; break;
        case 'text': line.description+='.'; break;
        case 'price': case 'lower': {
          const change=kind==='price'?cents:-cents;
          delta=change*line.quantity;
          line.unitPrice=(Math.round(line.unitPrice*100)+change)/100;
          break;
        }
        case 'units': delta=(1+i%3)*Math.round(line.unitPrice*100); line.quantity+=1+i%3; break;
        case 'tax': invoice.tax=(100*po.tax+cents)/100; delta=cents; break;
        case 'extra':
          invoice.lines.push({sku:'EX-'+id,description:'Handling',quantity:1,unitPrice:cents/100});
          delta=cents; break;
      }
      invoice.total=total(invoice)/100;
      assert.equal(total(invoice)-total(po),delta);
      cases.push({id,label,invoice,po,delta});
    }
  }
  return cases;
}

export function evaluate(cases,compareDocuments,observations=[]) {
  const discrepancy={tp:0,tn:0,fp:0,fn:0}, overpayment={...discrepancy};
  const byGroup={};
  let exactDelta=0;
  for(const {id,label,invoice,po,delta} of cases){
    const result=compareDocuments(invoice,po);
    assert.equal(typeof result.hasDiscrepancy,'boolean');
    const flag=result.hasDiscrepancy;
    observations.push([id,label,delta,Number(flag),result.differenceCents]);
    const group=byGroup[label]??={count:0,flags:0,overpayments:0};
    group.count++;
    group.flags+=+flag;
    group.overpayments+=+(delta>0);
    exactDelta+=+(result.differenceCents===delta);
    for(const [counts,positive] of [[discrepancy,delta!==0],[overpayment,delta>0]])
      counts[flag?(positive?'tp':'fp'):(positive?'fn':'tn')]++;
  }
  return {cases:cases.length,discrepancy,overpayment,exactDelta,byGroup};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const cases=fixtures();
  if(process.argv[2]==='--fixtures') console.log(JSON.stringify(cases,null,2));
  else {
    if(!process.argv[2]) throw Error('Supply a local matching-engine.js path or --fixtures');
    const {compareDocuments}=await import(pathToFileURL(resolve(process.argv[2])).href);
    const observations=[];
    const summary=evaluate(cases,compareDocuments,observations);
    if(process.argv[3]) writeFileSync(process.argv[3],
      'case_id,scenario,expected_delta_cents,flagged,observed_delta_cents\n'+
      observations.map(row=>row.join(',')).join('\n')+'\n');
    console.log(JSON.stringify(summary,null,2));
  }
}
