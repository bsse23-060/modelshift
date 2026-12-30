import test from 'node:test';import assert from 'node:assert/strict';import {sample,shifted,train,classification,calibration,quantile,referenceBins,histogram,psi,experiment,policy} from '../src/engine.mjs';
test('sample is deterministic and seed-specific',()=>{assert.deepEqual(sample(1,15),sample(1,15));assert.notDeepEqual(sample(2,15),sample(1,15))});
test('quantile interpolation and fixed reference edges',()=>{assert.equal(quantile([0,10],.25),2.5);assert.equal(referenceBins([1,2,3,4],4).length,3)});
test('histogram includes tails and sums to one with smoothing',()=>{const h=histogram([-100,0,1,999],[0,1]);assert.ok(Math.abs(h.reduce((s,v)=>s+v,0)-1)<1e-12);assert.ok(h.every(v=>v>0))});
test('PSI identical distribution is zero and separated distribution positive',()=>{const a=[1,2,3,4,5,6,7,8,9,10];assert.equal(psi(a,a).value,0);assert.ok(psi(a,a.map(v=>v+10)).value>1)});
test('counterfactual regimes preserve intended fields',()=>{const x=sample(5,30),a=shifted(x,'covariate'),b=shifted(x,'concept');assert.deepEqual(a.map(r=>r.y),x.map(r=>r.y));assert.deepEqual(a.map(r=>r.x.slice(0,2)),x.map(r=>r.x.slice(0,2)));assert.deepEqual(b.map(r=>r.x),x.map(r=>r.x));assert.ok(b.some((r,i)=>r.y!==x[i].y));assert.ok(x.every((r,i)=>r.x[2]!==a[i].x[2]))});
test('training discovers two informative coefficients',()=>{const m=train(sample(17,1000));assert.ok(m.w[0]>.5&&m.w[1]>.5);assert.ok(Math.abs(m.w[2])<.3)});
test('classification matrix is partition',()=>{const rows=sample(3,50),m=train(sample(2,200));const r=classification(rows,m);assert.equal(r.tp+r.tn+r.fp+r.fn,50);assert.equal(r.accuracy,(r.tp+r.tn)/50)});
test('concept-only covariate signal identical to stable but performance differs',()=>{const e=experiment(),a=e.windows[0],b=e.windows[2];assert.deepEqual(a.distributions,b.distributions);assert.ok(b.metrics.accuracy<a.metrics.accuracy-.15)});
test('covariate-only shift crosses PSI threshold without equivalent performance collapse',()=>{const e=experiment(),w=e.windows[1];assert.ok(w.distributions.find(d=>d.feature==='nuisance_z').value>=.2);assert.ok(w.metrics.accuracy>=e.reference.metrics.accuracy-.05)});
test('unavailable labels suppress performance assertion',()=>{const w=experiment().windows[2];assert.equal(policy(w,{labelsAvailable:false}).performance,null);assert.notEqual(policy(w,{labelsAvailable:false}).decision,'Performance signal')});

test('calibration estimates known Brier and weighted error; empty bins null',()=>{const m={w:[0,0,0],b:0},rows=[{x:[0,0,0],y:1},{x:[0,0,0],y:0}];const c=calibration(rows,m,10);assert.equal(c.brier,.25);assert.equal(c.ece,0);assert.equal(c.bins[5].count,2);assert.equal(c.bins[5].observedRate,.5);assert.equal(c.bins[0].observedRate,null);assert.throws(()=>calibration([],m));});
test('concept shift changes probability quality despite identical scores',()=>{const e=experiment(),a=e.windows[0].calibration,b=e.windows[2].calibration;assert.deepEqual(a.bins.map(x=>[x.count,x.meanScore]),b.bins.map(x=>[x.count,x.meanScore]));assert.ok(b.brier>a.brier+.05);assert.ok(b.ece>a.ece);assert.equal(b.bins.reduce((s,x)=>s+x.count,0),700);});

test('PSI bin decomposition is nonnegative and exactly reconstructs all windows',async()=>{
 const {psiBreakdown,experiment}=await import('../src/engine.mjs');
 for(const w of experiment().windows)for(const d of w.distributions){const bins=psiBreakdown(d);assert.equal(bins.length,10);assert.ok(bins.every(x=>x.contribution>=0));assert.ok(Math.abs(bins.reduce((s,b)=>s+b.contribution,0)-d.value)<1e-12);}
});

test('PSI intervals reflect exact reference edges and include both tails',async()=>{const {psiBreakdown}=await import('../src/engine.mjs');const d=psi([1,2,3,4],[0,2,3,9],[2,3]);const bins=psiBreakdown(d);assert.deepEqual(bins.map(({lower,upper})=>[lower,upper]),[[null,2],[2,3],[3,null]]);assert.ok(Math.abs(bins.reduce((s,b)=>s+b.reference,0)-1)<1e-12);});

test('arbitrary numeric CSV comparison handles named column order, constants and invalid cells',async()=>{
 const {compareNumericWindows}=await import('../src/engine.mjs');
 const a='x,z\n'+Array.from({length:10},(_,i)=>i+',5').join('\n');
 const b='z,x\n'+Array.from({length:10},(_,i)=>'5,'+i).join('\n');
 const same=compareNumericWindows(a,b);assert.deepEqual(same.distributions.map(d=>d.value),[0,0]);
 for(const n of [4,6]){const shifted=compareNumericWindows(a,b.replaceAll('5,',n+','));assert.ok(shifted.distributions[1].value>1);}
 assert.throws(()=>compareNumericWindows(a,b.replace('5,0',',0')),/non-numeric/);
 assert.throws(()=>compareNumericWindows(a,b.replace('z,x','z,y')),/same named/);
 const fs=await import('node:fs');const real=JSON.parse(fs.readFileSync(new URL('../data/bike-example.json',import.meta.url),'utf8'));
 const result=compareNumericWindows(real.reference,real.current);assert.equal(result.referenceCount,31);assert.equal(result.currentCount,31);assert.equal(result.distributions.length,4);assert.ok(result.distributions.find(d=>d.feature==='temperature').value>1);
});

// Validate against independent raw counts, not the production histogram helper.
const numericCSV=(values)=>['value',...values].join('\n');
const smoothCounts=counts=>counts.map(n=>(n+.5)/(counts.reduce((a,b)=>a+b,0)+.5*counts.length));
test('real UCI high-rental indicator isolates a tied reference cut instead of reporting stable',async()=>{
 const {compareNumericWindows}=await import('../src/engine.mjs');
 const {readFileSync}=await import('node:fs');
 const example=JSON.parse(readFileSync(new URL('../data/bike-example.json',import.meta.url),'utf8'));
 const flag=csv=>csv.trim().split('\n').slice(1).map(row=>Number(Number(row.split(',')[0])>1900));
 const a=flag(example.reference),b=flag(example.current);
 assert.equal(a.reduce((x,y)=>x+y),2);assert.equal(b.reduce((x,y)=>x+y),31);
 const d=compareNumericWindows(numericCSV(a),numericCSV(b)).distributions[0];
 const p=smoothCounts([0,29,2]),q=smoothCounts([0,0,31]);
 assert.deepEqual(d.p,p);assert.deepEqual(d.q,q);
 assert.equal(d.value,p.reduce((s,v,i)=>s+(q[i]-v)*Math.log(q[i]/v),0));
 assert.ok(d.value>.8);
});
test('constant reference handles adjacent representable values in both directions',async()=>{
 const {compareNumericWindows}=await import('../src/engine.mjs');
 for(const [v,below,above] of [[0,-Number.MIN_VALUE,Number.MIN_VALUE],[-1,-1-Number.EPSILON,-1+Number.EPSILON/2],[1,1-Number.EPSILON/2,1+Number.EPSILON],[1e14,1e14-.015625,1e14+.015625]]){
   const ref=numericCSV(Array(10).fill(v)),cur=numericCSV([below,...Array(8).fill(v),above]);
   const d=compareNumericWindows(ref,cur).distributions[0];
   assert.deepEqual(d.edges,[v,above]);assert.deepEqual(d.p,smoothCounts([0,10,0]));
   assert.deepEqual(d.q,smoothCounts([1,8,1]));assert.ok(d.value>0);
   assert.equal(compareNumericWindows(ref,ref).distributions[0].value,0);
 }
});
test('adjacent tied cuts share a boundary; quantile edges remain strictly increasing',async()=>{
 const {compareNumericWindows}=await import('../src/engine.mjs');
 const x=numericCSV([...Array(50).fill(-Number.MIN_VALUE),...Array(50).fill(0)]);
 const d=compareNumericWindows(x,x).distributions[0];
 assert.ok(d.edges.every((v,i)=>!i||v>d.edges[i-1]));assert.deepEqual(d.p,smoothCounts([0,50,50,0]));assert.equal(d.value,0);
});
test('distinct reference cuts retain the ordinary ten-bin PSI',async()=>{
 const {compareNumericWindows}=await import('../src/engine.mjs');
 const a=Array.from({length:31},(_,i)=>i/10),b=a.map(x=>x*x);
 const d=compareNumericWindows(numericCSV(a),numericCSV(b)).distributions[0];
 const original=psi(a,b);assert.deepEqual(d.edges,original.edges);assert.deepEqual(d.p,original.p);assert.deepEqual(d.q,original.q);
});
