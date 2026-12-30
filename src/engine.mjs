// Reproducible synthetic counterfactual monitoring laboratory. No customer data.
export const FEATURES=['signal_x','signal_y','nuisance_z'];
export const REGIMES=[
 {id:'stable',title:'Stable window',subtitle:'Independent baseline draw',detail:'New examples from the same data-generating process.'},
 {id:'covariate',title:'Covariate-only shift',subtitle:'Nuisance feature displaced',detail:'The third feature is shifted by +2.5; the original labels and both informative features are unchanged.'},
 {id:'concept',title:'Concept-only shift',subtitle:'Identical features, changed labels',detail:'A counterfactual label process reverses the effect of signal_x. The exact stable-window feature rows are reused.'},
 {id:'mixed',title:'Mixed shift',subtitle:'Feature and label process change',detail:'signal_x moves by +1.5 and the response mechanism reverses its effect.'}
];
export function rng(seed=42){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296}}
export function normal(r){return Math.sqrt(-2*Math.log(r()))*Math.cos(2*Math.PI*r())}
export const sigmoid=x=>1/(1+Math.exp(-Math.max(-40,Math.min(40,x))));
export function sample(seed,n){
 const r=rng(seed);return Array.from({length:n},(_,i)=>{
 const x=[normal(r),normal(r),normal(r)],u=r();
 return {id:i,x,u,y:Number(u<sigmoid(1.8*x[0]+1.4*x[1]-.25))};
 });
}
export function shifted(rows,regime){
 return rows.map(row=>{const x=[...row.x];let y=row.y;
 if(regime==='covariate')x[2]+=2.5;
 if(regime==='mixed')x[0]+=1.5;
 if(regime==='concept'||regime==='mixed')y=Number(row.u<sigmoid(-1.8*x[0]+1.4*x[1]-.25));
 return {id:row.id,x,y,u:row.u};});
}
export function train(rows,{epochs=600,lr=.12,l2=.02}={}){
 let w=[0,0,0],b=0;
 for(let k=0;k<epochs;k++){
  let gb=0,g=[0,0,0];
  for(const row of rows){const p=sigmoid(b+row.x.reduce((s,x,i)=>s+x*w[i],0)),e=p-row.y;gb+=e;for(let i=0;i<3;i++)g[i]+=e*row.x[i]}
  b-=lr*gb/rows.length;for(let i=0;i<3;i++)w[i]-=lr*(g[i]/rows.length+l2*w[i]);
 }
 return {w,b,epochs,lr,l2};
}
export function score(model,x){return sigmoid(model.b+x.reduce((s,v,i)=>s+v*model.w[i],0))}
export function classification(rows,model){
 let tp=0,tn=0,fp=0,fn=0;for(const row of rows){const pred=Number(score(model,row.x)>=.5);if(row.y===1){pred?tp++:fn++}else{pred?fp++:tn++}}
 const accuracy=(tp+tn)/rows.length,precision=tp/(tp+fp||1),recall=tp/(tp+fn||1);return {tp,tn,fp,fn,accuracy,precision,recall,f1:2*precision*recall/(precision+recall||1),positiveRate:(tp+fn)/rows.length,predictedPositiveRate:(tp+fp)/rows.length}
}
// Fixed probability bins keep calibration comparable across windows.
// Empty bins carry no estimates and are not counted in ECE.
export function calibration(rows,model,bins=10){
 if(!rows.length||!Number.isInteger(bins)||bins<2||bins>50)throw Error('invalid calibration input');
 const bucket=Array.from({length:bins},(_,i)=>({low:i/bins,high:(i+1)/bins,count:0,prob:0,positive:0}));
 let error=0;
 for(const row of rows){
  const p=score(model,row.x);
  if(!Number.isFinite(p)||![0,1].includes(row.y))throw Error('invalid score or label');
  const b=bucket[Math.min(bins-1,Math.floor(p*bins))];
  b.count++;b.prob+=p;b.positive+=row.y;error+=(p-row.y)**2;
 }
 const reliability=bucket.map(b=>({low:b.low,high:b.high,count:b.count,meanScore:b.count?b.prob/b.count:null,observedRate:b.count?b.positive/b.count:null}));
 return {brier:error/rows.length,ece:reliability.reduce((sum,b)=>sum+(b.count?b.count/rows.length*Math.abs(b.meanScore-b.observedRate):0),0),bins:reliability};
}
export function quantile(xs,p){if(!xs.length||p<0||p>1)throw Error('invalid quantile');const a=[...xs].sort((a,b)=>a-b),h=(a.length-1)*p,i=Math.floor(h);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(h-i)}
export function referenceBins(values,bins=10){if(bins<2||!Number.isInteger(bins))throw Error('invalid bins');return Array.from({length:bins-1},(_,i)=>quantile(values,(i+1)/bins))}
export function histogram(values,edges,alpha=.5){
 if(!values.length||alpha<=0||edges.some((v,i)=>!Number.isFinite(v)||(i>0&&v<edges[i-1])))throw Error('invalid histogram');
 const counts=Array(edges.length+1).fill(0);
 for(const v of values){if(!Number.isFinite(v))throw Error('invalid value');let k=0;while(k<edges.length&&v>=edges[k])k++;counts[k]++}
 return counts.map(c=>(c+alpha)/(values.length+counts.length*alpha));
}
export function psi(reference,current,edges=referenceBins(reference),alpha=.5){
 const p=histogram(reference,edges,alpha),q=histogram(current,edges,alpha);
 return {p,q,edges,value:p.reduce((s,v,i)=>s+(q[i]-v)*Math.log(q[i]/v),0)};
}
export function experiment(){
 const training=sample(17,2200),reference=sample(29,700),stable=sample(41,700),model=train(training),baseline=classification(reference,model);
 const referenceScores=reference.map(row=>score(model,row.x));
 const windows=REGIMES.map(r=>{
  const rows=shifted(stable,r.id),metrics=classification(rows,model);
  const distributions=FEATURES.map((feature,i)=>({feature,...psi(reference.map(row=>row.x[i]),rows.map(row=>row.x[i]))}));
  distributions.push({feature:'prediction_score',...psi(referenceScores,rows.map(row=>score(model,row.x)))});
  return {...r,n:rows.length,metrics,calibration:calibration(rows,model),distributions,accuracyDelta:metrics.accuracy-baseline.accuracy,f1Delta:metrics.f1-baseline.f1};
 });
 return {schema:'modelshift.v2',synthetic:true,training:{n:training.length,seed:17},reference:{n:reference.length,seed:29,metrics:baseline,calibration:calibration(reference,model)},monitoring:{n:stable.length,seed:41},model,windows};
}
export function policy(window,{psiThreshold=.2,dropThreshold=.05,labelsAvailable=true}={}){
 const shifted=window.distributions.filter(d=>d.value>=psiThreshold).map(d=>d.feature);
 const performance=labelsAvailable?window.accuracyDelta<=-dropThreshold:null;
 return {shifted,performance,decision:shifted.length&&performance===true?'Both signals':shifted.length?'Distribution signal':performance===true?'Performance signal':labelsAvailable?'No threshold crossed':'Performance unknown'};
}

// Each summand is nonnegative for positive, smoothed p and q.
export function psiBreakdown(distribution){
 return distribution.p.map((p,i)=>({bin:i+1,lower:i===0?null:distribution.edges[i-1],upper:i===distribution.edges.length?null:distribution.edges[i],reference:p,current:distribution.q[i],contribution:(distribution.q[i]-p)*Math.log(distribution.q[i]/p)}));
}

// Plain, bounded numeric CSV. Never interpret unknown features through the
// synthetic classifier: this tool performs distribution comparison only.
export function parseNumericWindow(text){
 if(typeof text!=='string'||text.length>1000000)throw Error('CSV must be under 1 MB.');
 const lines=text.trim().split(/\r?\n/),names=lines.shift().split(',').map(s=>s.trim());
 if(names.length<1||names.length>30||new Set(names).size!==names.length||names.some(n=>! /^(?:[A-Za-z][A-Za-z0-9 _-]{0,63})$/.test(n)))throw Error('Provide unique plain-text feature names (1–30 columns).');
 if(lines.length<10||lines.length>10000)throw Error('Provide 10–10,000 data rows in each window.');
 const values=names.map(()=>[]);
 for(const [i,line] of lines.entries()){
  const cells=line.split(',').map(s=>s.trim());if(cells.length!==names.length)throw Error('Wrong number of fields at row '+(i+2)+'.');
  cells.forEach((cell,j)=>{if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(cell))throw Error('Missing or non-numeric value at row '+(i+2)+'.');
   const v=Number(cell);if(!Number.isFinite(v)||Math.abs(v)>1e15)throw Error('Value outside supported finite range at row '+(i+2)+'.');values[j].push(v);
  });
 }
 return {names,n:lines.length,values};
}
// The imported numbers are finite JavaScript doubles. [v, nextUp(v)) contains
// exactly v, with no arbitrary decimal tolerance near zero or at large scales.
function nextUp(value){
 if(value===0)return Number.MIN_VALUE;
 const bits=new DataView(new ArrayBuffer(8));
 bits.setFloat64(0,value);
 bits.setBigUint64(0,bits.getBigUint64(0)+(value>0?1n:-1n));
 return bits.getFloat64(0);
}

function customReferenceEdges(values){
 const cuts=referenceBins(values),edges=new Set();
 for(let i=0;i<cuts.length;i++){
  const v=cuts[i];
  edges.add(v);
  // Repeated quantiles are a point mass. With ordinary [low, high) bins,
  // merely dropping duplicate edges groups v with values strictly above it.
  // nextUp cannot pass the next distinct cut; Set also handles adjacency.
  if(i+1<cuts.length && v===cuts[i+1])edges.add(nextUp(v));
 }
 return [...edges];
}

export function compareNumericWindows(referenceCSV,currentCSV){
 const ref=parseNumericWindow(referenceCSV),cur=parseNumericWindow(currentCSV);
 if(ref.names.length!==cur.names.length||ref.names.some(n=>!cur.names.includes(n)))throw Error('The reference and current CSV must contain the same named columns.');
 return {referenceCount:ref.n,currentCount:cur.n,distributions:ref.names.map((name,i)=>{
   const a=ref.values[i],b=cur.values[cur.names.indexOf(name)];
   const edges=customReferenceEdges(a);
   return {feature:name,...psi(a,b,edges),bins:edges.length+1};
 })};
}
