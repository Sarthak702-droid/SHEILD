// Optional QA: NODE_PATH=/tmp/shield-qa/node_modules node planning/tests/browser.cjs
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const R=path.resolve(__dirname,'..'),url=process.env.SHIELD_PLANNING_URL||'http://127.0.0.1:4173/planning/';
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chromium'});
 try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1100},acceptDownloads:true});
 await ctx.addInitScript(()=>{if(!localStorage.getItem('shield-delivery-progress-v1'))localStorage.setItem('shield-delivery-progress-v1',JSON.stringify({checks:{'E01-0':true,'E07-0':true},gates:{0:true},statuses:{E03:'In progress',E07:'Blocked'}}))});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
 await page.goto(url);await page.locator('h1').waitFor();
 assert.match(await page.locator('footer').textContent(),/5 source documents · 137 pages/);
 assert.match(await page.locator('.stats').textContent(),/110 h/);
 const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('shield-delivery-progress-v1')));
 assert.equal(progress.legacy.checks['E01-0'],true);assert.deepEqual(progress.checks,{});assert.equal(progress.gates[0],true);assert.equal(progress.statuses.E03,'In progress');
 async function go(view,selector){await page.goto(url+'#'+view);await page.locator(selector).first().waitFor()}
 await go('epics','.epic-card');assert.equal(await page.locator('.epic-card').count(),17);
 await page.getByLabel('Phase',{exact:true}).selectOption('Build now');assert.equal(await page.locator('.epic-card').count(),9);
 await page.getByLabel('Phase',{exact:true}).selectOption('Stretch');assert.equal(await page.locator('.epic-card').count(),4);
 await page.getByLabel('Phase',{exact:true}).selectOption('Pilot');assert.equal(await page.locator('.epic-card').count(),4);
 await page.getByLabel('Phase',{exact:true}).selectOption('All phases');await page.getByLabel('Search the plan').fill('FEAT-20');assert.equal(await page.locator('.epic-card').count(),1);
 await page.getByLabel('Search the plan').fill('E14');await page.locator('.epic-card').click();await page.locator('#work-status').selectOption('In progress');await page.locator('[data-check="E14-0"]').check();assert.equal(await page.locator('[data-check="E14-0"]').evaluate(x=>x===document.activeElement),true);await page.keyboard.press('Escape');
 await page.reload();await page.locator('.epic-card').first().waitFor();await page.locator('[data-epic="E14"]').click();assert(await page.locator('[data-check="E14-0"]').isChecked());assert.equal(await page.locator('#work-status').inputValue(),'In progress');await page.keyboard.press('Escape');
 await go('features','.feature-row');assert.equal(await page.locator('.feature-row').count(),22);
 await page.getByLabel('Feature release').selectOption('M0');assert.equal(await page.locator('.feature-row').count(),15);
 await page.getByLabel('Feature release').selectOption('P1');assert.equal(await page.locator('.feature-row').count(),3);
 await page.getByLabel('Feature release').selectOption('All releases');
 await page.getByLabel('Find a feature, problem, screen or epic').fill('FEAT-12');assert.equal(await page.locator('.feature-row').count(),1);await page.locator('.feature-row').click();assert.match(await page.locator('#detail-title').textContent(),/Mitigation/);assert.match(await page.locator('.contract-text').textContent(),/MUST NOT/);assert(await page.locator('#detail [data-epic="E06"]').count());await page.locator('#detail [data-epic="E06"]').click();assert.match(await page.locator('#detail-title').textContent(),/Inspection/);await page.keyboard.press('Escape');
 await page.getByLabel('Find a feature, problem, screen or epic').fill('<script>nothing');assert.equal(await page.locator('.feature-row').count(),0);await page.getByRole('button',{name:'Clear filters'}).click();assert.equal(await page.locator('.feature-row').count(),22);
 await page.getByRole('button',{name:'Screens & states',exact:true}).click();assert.equal(await page.locator('.screen-row').count(),17);assert.equal(await page.locator('.state-list article').count(),5);
 await page.getByRole('button',{name:'API gaps',exact:true}).click();assert.equal(await page.locator('.api-card').count(),6);assert.match(await page.locator('.api-list').textContent(),/CASE expected_version/);
 await page.getByRole('button',{name:'Acceptance',exact:true}).click();assert.equal(await page.locator('.journey-card').count(),12);await page.locator('[data-journey="AC-07"]').check();await page.reload();await page.getByRole('button',{name:'Acceptance',exact:true}).click();assert(await page.locator('[data-journey="AC-07"]').isChecked());
 await page.getByRole('button',{name:'What changed',exact:true}).click();assert.equal(await page.locator('.decision-list>.scope-card').count(),6);
 await page.getByRole('button',{name:'Features',exact:true}).click();await page.screenshot({path:path.join(R,'previews/specification-desktop.png'),fullPage:false});
 await go('roadmap','.road-row');assert.equal(await page.locator('.road-row:not(.head)').count(),9);
 await go('sources','.document');assert.equal(await page.locator('.document').count(),5);for(const link of await page.locator('.document a').evaluateAll(a=>a.map(x=>x.href))){assert.equal((await ctx.request.get(link)).status(),200)}
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export progress'}).click();const dl=await downloadPromise, exported=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
 assert.equal(exported.plan.features.length,22);assert.equal(exported.progress.journeys['AC-07'],true);assert.equal(exported.progress.legacy.checks['E01-0'],true);assert.equal(exported.progress.checks['E14-0'],true);
 await page.setViewportSize({width:360,height:800});
 for(const [view,selector] of [['overview','h1'],['epics','.epic-card'],['roadmap','.road-row'],['scope','.scope-card'],['sources','.document'],['features','.spec-tabs']]){await go(view,selector);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),view+' overflows')}
 for(const name of ['Screens & states','API gaps','Acceptance','What changed','Features']){await page.getByRole('button',{name,exact:true}).click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflows')}
 await page.locator('[data-feature="FEAT-19"]').click();assert.match(await page.locator('#detail').textContent(),/English is M0/);await page.screenshot({path:path.join(R,'previews/specification-mobile.png'),fullPage:false});await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);await ctx.close();
 console.log('PASS: 17-epic release filters; canonical search; full feature/epic details; 22 features/17 screens/6 APIs/12 journeys; migration archives legacy checks; new checks, status and journey persistence; focus retention; exports; five PDF/text sources; six views and all spec tabs at 360px; zero JavaScript errors.');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
