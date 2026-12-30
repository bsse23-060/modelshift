import {experiment,policy,psiBreakdown,compareNumericWindows} from './src/engine.mjs';
const data=experiment(),$=id=>document.getElementById(id),fmt=x=>(x*100).toFixed(1)+'%',pp=x=>(x>=0?'+':'')+(x*100).toFixed(1)+' pp';
let selected='covariate';
const config=()=>({psiThreshold:Number($('psi').value),dropThreshold:Number($('drop').value)/100,labelsAvailable:$('labels').checked});
function render(){
 const c=config();$('psiValue').textContent=c.psiThreshold.toFixed(2);$('dropValue').textContent=(c.dropThreshold*100).toFixed(0)+' pp';
 $('heatmap').innerHTML=data.windows.map(w=>{const p=policy(w,c),delta=c.labelsAvailable?pp(w.accuracyDelta):'Unknown';return '<tr class="'+(w.id===selected?'selected':'')+'"><td><button class="row-select" data-regime="'+w.id+'" aria-pressed="'+(w.id===selected)+'">'+w.title+'<small>'+w.subtitle+'</small></button></td>'+w.distributions.map(d=>'<td class="psi '+(d.value>=c.psiThreshold?'hot':'')+'">'+d.value.toFixed(3)+'</td>').join('')+'<td class="delta '+(!c.labelsAvailable?'unknown':p.performance?'bad':'')+'">'+delta+'</td><td><span class="pill '+(p.shifted.length||p.performance?'alert':'')+'">'+p.decision+'</span></td></tr>'}).join('');
 $('heatmap').querySelectorAll('[data-regime]').forEach(btn=>btn.onclick=()=>{const restoreFocus=document.activeElement===btn;selected=btn.dataset.regime;const w=data.windows.find(x=>x.id===selected),d=w.distributions.findIndex(x=>x.value>=config().psiThreshold);$('feature').value=d>=0?d:0;render();if(restoreFocus)$('heatmap').querySelector('[data-regime='+selected+']').focus({preventScroll:true})});
 const w=data.windows.find(w=>w.id===selected),p=policy(w,c);
 $('regime').textContent=w.title;$('detail').textContent=w.detail;$('status').textContent=p.decision;$('status').className='pill '+(p.shifted.length||p.performance?'alert':'');
 $('baseline').textContent=fmt(data.reference.metrics.accuracy);$('accuracy').textContent=c.labelsAvailable?fmt(w.metrics.accuracy):'—';$('f1').textContent=c.labelsAvailable?fmt(w.metrics.f1):'—';
 $('confusion').innerHTML=c.labelsAvailable?'<div class="matrix">'+[['TP','Correct positive',w.metrics.tp],['FP','False positive',w.metrics.fp],['FN','False negative',w.metrics.fn],['TN','Correct negative',w.metrics.tn]].map(([a,b,n])=>'<div class="'+(a==='FP'||a==='FN'?'err':'')+'"><small>'+a+' · '+b+'</small><b>'+n+'</b></div>').join('')+'</div>':'<div class="callout">Current labels have not arrived. Accuracy, F1 and confusion counts are unknown.</div>';
 $('outcomeNote').textContent=!c.labelsAvailable?'Distribution and prediction-score monitoring cannot establish performance without outcomes.':p.shifted.length&&!p.performance?'The current feature/score distribution crossed the PSI threshold, but the accuracy-drop threshold did not trigger.':!p.shifted.length&&p.performance?'The model deteriorated without a PSI breach. Input stability alone did not protect performance.':p.shifted.length&&p.performance?'Both signals crossed their thresholds. These observations do not prove a cause.':'Neither chosen threshold crossed. This is not a guarantee that all forms of shift are absent.';
 $('weights').innerHTML=data.model.w.map((v,i)=>'<div class="weight"><span>'+['signal_x','signal_y','nuisance_z'][i]+'</span><div class="bar"><i style="width:'+Math.min(100,Math.abs(v)/1.5*100).toFixed(1)+'%"></i></div><b>'+v.toFixed(3)+'</b></div>').join('');
 renderCalibration(w,c);const d=w.distributions[Number($('feature').value)];$('currentPsi').textContent='PSI '+d.value.toFixed(3);chart(d);renderBreakdown(d);
}
function renderCalibration(w,c){
 const baseline=data.reference.calibration,current=w.calibration;
 $('calibration-summary').textContent='Reference Brier '+baseline.brier.toFixed(3)+' | ECE '+fmt(baseline.ece)+'; '+(c.labelsAvailable?'Current Brier '+current.brier.toFixed(3)+' | ECE '+fmt(current.ece):'Current probability quality unknown (labels pending).');
 const pair=b=>b.count?fmt(b.meanScore)+' / '+fmt(b.observedRate):'No observations';
 $('reliability').innerHTML=baseline.bins.map((b,i)=>'<tr><th scope="row">'+b.low.toFixed(1)+' - '+b.high.toFixed(1)+'</th><td>'+b.count+'</td><td>'+pair(b)+'</td><td>'+current.bins[i].count+'</td><td>'+ (c.labelsAvailable?pair(current.bins[i]):'Unknown')+'</td></tr>').join('');
}
function chart(d){const max=Math.max(.15,...d.p,...d.q),W=660,H=180,L=33,R=8,T=10,B=22,Y=H-T-B,dx=(W-L-R)/d.p.length;
 let svg='<svg viewBox="0 0 660 180" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g font-size="9" fill="#657192" font-family="monospace">';
 for(let i=0;i<=4;i++){const value=max*i/4,y=T+Y*(1-i/4);svg+='<path d="M'+L+' '+y+'H'+(W-R)+'" stroke="#dce1ee"/><text x="'+(L-4)+'" y="'+(y+3)+'" text-anchor="end">'+(value*100).toFixed(0)+'%</text>'}
 for(let i=0;i<d.p.length;i++){const start=L+i*dx,bar=dx*.33;for(const [j,v] of [d.p[i],d.q[i]].entries()){const h=Y*v/max;svg+='<rect x="'+(start+dx*.12+j*(bar+2))+'" y="'+(T+Y-h)+'" width="'+bar+'" height="'+h+'" fill="'+(j===0?'#adb8e2':'#586bc6')+'" rx="2"/>'}svg+='<text x="'+(start+dx/2)+'" y="174" text-anchor="middle">B'+(i+1)+'</text>'}
 $('histogram').innerHTML=svg+'</g></svg>';
}
for(const id of ['psi','drop','labels','feature'])$(id).addEventListener('input',render);
$('export').onclick=()=>{const c=config(),report={schema:data.schema,synthetic:true,config:c,reference:data.reference,model:data.model,windows:data.windows.map(w=>({id:w.id,distributions:w.distributions,metrics:c.labelsAvailable?w.metrics:null,calibration:c.labelsAvailable?w.calibration:null,accuracyDelta:c.labelsAvailable?w.accuracyDelta:null,f1Delta:c.labelsAvailable?w.f1Delta:null,policy:policy(w,c)}))};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.download='modelshift-monitoring-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
render();

function renderBreakdown(d){
 const bins=psiBreakdown(d);
 $('psi-rows').replaceChildren(...bins.map(b=>{
  const tr=document.createElement('tr');
  const range=(b.lower===null?'(-inf': '['+b.lower.toPrecision(5))+', '+(b.upper===null?'inf)':b.upper.toPrecision(5)+')');
  for(const [i,s] of [b.bin,range,fmt(b.reference),fmt(b.current),b.contribution.toFixed(4)].entries()){
   const td=document.createElement(i===0?'th':'td');if(i===0)td.scope='row';td.textContent=s;tr.append(td);
  }
  return tr;
 }));
 const top=bins.reduce((a,b)=>b.contribution>a.contribution?b:a);
 $('psi-summary').textContent='Sum of contributions: '+d.value.toFixed(4)+'. Largest: bin '+top.bin+' ('+top.contribution.toFixed(4)+'). Values depend on fixed reference edges and smoothing.';
}

let customRevision=0,customResult=null;
const customExport=document.createElement('button');
customExport.type='button';customExport.id='custom-export';customExport.textContent='Download PSI report (JSON)';
customExport.disabled=true;document.querySelector('.custom-actions').append(customExport);
function clearCustom(){
 customResult=null;customExport.disabled=true;
 $('custom-psi').replaceChildren();$('custom-psi-summary').textContent='';
}
function customCompare(){
 clearCustom();
 try{
   customResult=compareNumericWindows($('reference-csv').value,$('current-csv').value);
   renderCustom();
 }catch(e){$('custom-status').textContent=e.message;}
}
function renderCustom(){
   if(!customResult)return;
   const result=customResult;
   $('custom-psi').replaceChildren();
   customExport.disabled=false;
   $('custom-psi-summary').textContent=result.referenceCount+' reference rows · '+result.currentCount+' current rows.';
   for(const d of result.distributions){
     const tr=document.createElement('tr');
     for(const [i,v] of [d.feature,d.value.toFixed(4),String(d.bins),d.value>=config().psiThreshold?'Threshold crossed':'Below threshold'].entries()){
       const cell=document.createElement(i===0?'th':'td');if(i===0)cell.scope='row';cell.textContent=v;tr.append(cell);
     }
     $('custom-psi').append(tr);
   }
   $('custom-status').textContent='Distribution comparison only. A PSI signal does not establish prediction performance or causation.';
}
customExport.addEventListener('click',()=>{
 if(!customResult)return;
 const threshold=config().psiThreshold;
 const report={schema:'modelshift.custom-psi.v1',scope:'distribution comparison only; no classifier or performance evaluation',binningMethod:'reference deciles; repeated cuts isolate their exact numeric value',psiThreshold:threshold,pseudocount:0.5,referenceCount:customResult.referenceCount,currentCount:customResult.currentCount,distributions:customResult.distributions.map(d=>({feature:d.feature,psi:d.value,thresholdCrossed:d.value>=threshold,bins:psiBreakdown(d)}))};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.download='modelshift-custom-psi-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
for(const id of ['reference-csv','current-csv']){
 $(id).addEventListener('input',()=>{customRevision++;clearCustom();$('custom-status').textContent='Data changed. Compare again.';});
}
$('psi').addEventListener('input',()=>{renderCustom();});
$('custom-compare').addEventListener('click',()=>{customRevision++;customCompare();});
$('custom-real').addEventListener('click',async()=>{
 const token=++customRevision;
 try{
   const r=await fetch('./data/bike-example.json');if(!r.ok)throw Error('Example data unavailable.');
   const example=await r.json();if(token!==customRevision)return;
   $('reference-csv').value=example.reference;$('current-csv').value=example.current;customCompare();
 }catch(e){if(token===customRevision)$('custom-status').textContent=e.message;}
});
