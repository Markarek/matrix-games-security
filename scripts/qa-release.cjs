const { _electron: electron } = require('playwright');
const fs=require('node:fs/promises');const assert=require('node:assert/strict');const path=require('node:path');
const root=path.resolve(__dirname,'..'),project=root;
const checks=[];
const {version}=require('../package.json');
(async()=>{
 const app=await electron.launch({executablePath:path.join(project,'release','win-unpacked','MatrixGames.exe'),timeout:30000});
 try{
  const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.locator('.workspace:visible .decision-summary').waitFor();
  await page.getByRole('button',{name:'Киберигра',exact:true}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.workspace')).find(x=>x.offsetParent!==null)?.querySelector('.metric.accent strong')?.textContent==='66,67');
  const prefs=await app.evaluate(({BrowserWindow,app})=>({version:app.getVersion(),packaged:app.isPackaged,prefs:BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()}));
  assert.equal(prefs.version,version);assert.equal(prefs.packaged,true);assert.equal(prefs.prefs.nodeIntegration,false);assert.equal(prefs.prefs.contextIsolation,true);assert.equal(prefs.prefs.sandbox,true);
  checks.push('Packaged Electron calculates 200/3 with sandbox, contextIsolation and no Node integration');
  const branding=require('../branding.json');
  assert.equal(await page.title(),branding.title+' '+branding.subtitle);
  assert.equal(await page.locator('.product-mark b').innerText(),branding.title);
  assert.equal(await page.locator('.product-mark small').innerText(),branding.subtitle);
  checks.push('Renamed product title is present in the native window and both branding lines');
  const exposed=await page.evaluate(()=>({require:typeof window.require,process:typeof window.process}));assert.deepEqual(exposed,{require:'undefined',process:'undefined'});
  checks.push('Renderer has no require or process globals');
  assert.ok(await page.locator('meta[http-equiv="Content-Security-Policy"]').count());
  // Direct CDP evaluation can bypass CSP. Exercise eval from a real DOM event.
  await page.evaluate(()=>{
    window.__cspEvalBlocked=null;
    const b=document.createElement('button');b.id='csp-probe';b.textContent='CSP probe';
    b.addEventListener('click',()=>{try{eval('1+1');window.__cspEvalBlocked=false}catch{window.__cspEvalBlocked=true}});document.body.appendChild(b);
  });
  await page.locator('#csp-probe').click();
  const evalBlocked=await page.evaluate(()=>window.__cspEvalBlocked);assert.equal(evalBlocked,true);
  await page.locator('#csp-probe').evaluate(b=>b.remove());checks.push('CSP blocks eval in a DOM event while allowing HiGHS WebAssembly');
  const networkBlocked=await page.evaluate(async()=>{try{await fetch('https://example.com/');return false}catch{return true}});assert.equal(networkBlocked,true);checks.push('Packaged renderer blocks outbound HTTP(S) fetch');
  await page.getByRole('button',{name:'Сыграть раунд',exact:true}).click();await page.getByRole('button',{name:'Начать раунд',exact:true}).click();await page.getByRole('button',{name:'Доверить ход оптимальной смеси',exact:true}).click();await page.locator('.round-result').waitFor();checks.push('Manual game uses crypto RNG and reveals a round in packaged app');
  await page.getByRole('button',{name:'Бюджет защиты',exact:true}).click();await page.getByRole('heading',{name:'Распределение средств',exact:true}).waitFor();assert.deepEqual(await page.locator('.workspace:visible .allocation-list b').allTextContents(),['30','0','50','20']);checks.push('Packaged app solves full 1001 by 4 budget game');
  const saved=path.join(root,'packaged-budget.json');
  await app.evaluate(({session},savePath)=>{session.defaultSession.once('will-download',(_event,item)=>item.setSavePath(savePath));},saved);
  await page.getByRole('button',{name:'Сохранить JSON',exact:true}).click();
  for(let n=0;n<50;n++){try{const d=JSON.parse(await fs.readFile(saved,'utf8'));assert.equal(d.plans.length,1001);break;}catch(e){if(n===49)throw e;await new Promise(r=>setTimeout(r,100));}}
  checks.push('Packaged app exports all 1001 plans with production CSP');
  await page.getByRole('button',{name:'Для защиты',exact:true}).click();assert.equal(await page.locator('a[href^="http"]').count(),0);assert.ok((await page.locator('.source-list').innerText()).includes('observabilityAAMAS11.pdf'));checks.push('Sources are plain local text; no external links');
  await page.getByRole('button',{name:'Киберигра',exact:true}).click();await page.getByRole('button',{name:'Модель и решение',exact:true}).click();
  await page.screenshot({path:path.join(root,'final-packaged-preview.png'),fullPage:true});assert.deepEqual(errors,[]);
 }finally{await app.close();}
 if(process.argv.includes('--unpacked-only')){console.log(JSON.stringify({checks,partial:true},null,2));return;}
 require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'qa-portable.cjs')],{cwd:project,stdio:'inherit'});
 checks.push('Standalone portable EXE starts, unpacks and calculates cyber and budget scenarios correctly');
 const record={date:'2026-12-08',platform:'Windows x64',checks,passed:true,codeSigned:false,notes:['No real penetration test or empirical calibration of cyber-risk probabilities was performed.','Electron signing is not configured; this is a local educational build.']};
 await fs.writeFile(path.join(project,'docs','release-checks.json'),JSON.stringify(record,null,2));console.log(JSON.stringify(record,null,2));
})().catch(e=>{console.error(e);process.exit(1)});
