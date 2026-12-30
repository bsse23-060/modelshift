import {chromium} from 'playwright';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const server=spawn(process.execPath,['scripts/serve.mjs'],{cwd:root,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});let browser;
try{
 const url=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('server timeout')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timeout);resolve(m[0])}})});
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:'))external.push(r.url())});
 await page.goto(url);await page.locator('.row-select').first().waitFor();assert.equal(await page.locator('.row-select').count(),4);assert.equal(await page.locator('#status').textContent(),'Distribution signal');assert.equal(await page.locator('#accuracy').textContent(),'79.0%');
 await page.locator('.psi-breakdown summary').click();assert.equal(await page.locator('#psi-rows tr').count(),10);assert.match(await page.locator('#psi-rows tr').first().locator('td').first().textContent(),/\(-inf,/);assert.match(await page.locator('#psi-rows tr').last().locator('td').first().textContent(),/inf\)/);assert.match(await page.locator('#psi-summary').textContent(),/Sum of contributions: 4.5779/);await page.locator('.psi-breakdown summary').click();
 if(process.env.CAPTURE==='1')await page.screenshot({path:path.join(root,'docs','notebook.png'),fullPage:true});
 await page.locator('[data-regime=concept]').focus();await page.locator('[data-regime=concept]').press('Enter');assert.ok(await page.locator('[data-regime=concept]').evaluate(el=>document.activeElement===el));assert.equal(await page.locator('#status').textContent(),'Performance signal');assert.equal(await page.locator('#accuracy').textContent(),'47.4%');assert.match(await page.locator('#calibration-summary').textContent(),/Current Brier/);assert.equal(await page.locator('#reliability tr').count(),10);
 await page.locator('#labels').uncheck();assert.equal(await page.locator('#accuracy').textContent(),'—');assert.equal(await page.locator('#status').textContent(),'Performance unknown');assert.match(await page.locator('#calibration-summary').textContent(),/quality unknown/);assert.equal(await page.locator('#reliability td:last-child').filter({hasText:'Unknown'}).count(),10);
 const download=page.waitForEvent('download');await page.locator('#export').click();const d=await download,p=JSON.parse(fs.readFileSync(await d.path(),'utf8'));assert.ok(p.synthetic);assert.equal(p.windows[2].metrics,null);assert.equal(p.windows[2].calibration,null);assert.equal(p.windows[2].policy.performance,null);
 await page.locator('#labels').check();await page.locator('[data-regime=mixed]').click();assert.equal(await page.locator('#status').textContent(),'Both signals');
 await page.locator('#drop').fill('40');assert.equal(await page.locator('#status').textContent(),'Both signals');
 await page.locator('#feature').selectOption('3');assert.match(await page.locator('#currentPsi').textContent(),/PSI 1.178/);
 await page.locator('#custom-real').click();await page.waitForFunction(()=>document.querySelectorAll('#custom-psi tr').length===4);
 assert.match(await page.locator('#custom-psi-summary').textContent(),/31 reference rows · 31 current rows/);
 assert.match(await page.locator('#custom-psi tr').nth(1).textContent(),/temperature.*Threshold crossed/);
 assert.equal(await page.locator('#custom-export').isEnabled(),true);
 await page.locator('#psi').fill('.8');
 const customDownload=page.waitForEvent('download');await page.locator('#custom-export').click();
 const customFile=await customDownload,customReport=JSON.parse(fs.readFileSync(await customFile.path(),'utf8'));
 assert.equal(customFile.suggestedFilename(),'modelshift-custom-psi-report.json');assert.equal(customReport.schema,'modelshift.custom-psi.v1');
 assert.equal(customReport.referenceCount,31);assert.equal(customReport.currentCount,31);assert.equal(customReport.psiThreshold,.8);
 assert.equal(customReport.distributions.length,4);assert.ok(!('model' in customReport)&&!('reference' in customReport));
 for(const dist of customReport.distributions){assert.ok(Math.abs(dist.psi-dist.bins.reduce((sum,b)=>sum+b.contribution,0))<1e-12);assert.equal(dist.thresholdCrossed,dist.psi>=.8);}
 // Compare the real example as a zero-heavy indicator, using only the visible inputs.
 for(const id of ['reference-csv','current-csv']){
   const field=page.locator('#'+id),lines=(await field.inputValue()).trim().split('\n');
   await field.fill(['over_1900_rentals',...lines.slice(1).map(r=>Number(Number(r.split(',')[0])>1900))].join('\n'));
 }
 await page.locator('#custom-compare').click();
 assert.match(await page.locator('#custom-psi tr').textContent(),/over_1900_rentals.*Threshold crossed/);
 const indicatorDownload=page.waitForEvent('download');await page.locator('#custom-export').click();
 const indicator=JSON.parse(fs.readFileSync(await (await indicatorDownload).path(),'utf8'));
 const dist=indicator.distributions[0];
 assert.equal(indicator.psiThreshold,.8);assert.ok(dist.thresholdCrossed);
 assert.deepEqual(dist.bins.map(b=>b.reference),[.5,29.5,2.5].map(v=>v/32.5));
 assert.deepEqual(dist.bins.map(b=>b.current),[.5,.5,31.5].map(v=>v/32.5));
 assert.equal(dist.bins[1].lower,0);assert.equal(dist.bins[1].upper,Number.MIN_VALUE);
 assert.equal(await page.locator('#custom-psi tr td').first().textContent(),dist.psi.toFixed(4));
 await page.locator('#current-csv').fill('z\n1');assert.equal(await page.locator('#custom-export').isDisabled(),true);await page.locator('#custom-compare').click();assert.equal(await page.locator('#custom-psi tr').count(),0);assert.match(await page.locator('#custom-status').textContent(),/10–10,000/);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true});await mobile.goto(url);await mobile.locator('.row-select').first().waitFor();assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile viewport must not overflow');if(process.env.CAPTURE==='1')await mobile.screenshot({path:path.join(root,'docs','mobile.png'),fullPage:true});
 console.log('Browser smoke passed: 4 monitoring windows, thresholds, label delay, report export, feature selection, mobile, zero external requests.');
}finally{if(browser)await browser.close();server.kill()}
