const {_electron:electron}=require('playwright');
const path=require('node:path');const fs=require('node:fs/promises');const assert=require('node:assert/strict');
const project=path.resolve(__dirname,'..');
const {version}=require('../package.json');
(async()=>{
 const app=await electron.launch({executablePath:path.join(project,'release','win-unpacked','MatrixGames.exe'),timeout:30000});
 const checks=[],requests=[],errors=[];
 try{
  const page=await app.firstWindow();page.on('request',r=>{if(/^(https?|wss?):/.test(r.url()))requests.push(r.url())});page.on('pageerror',e=>errors.push(e.message));
  await app.evaluate(async({session})=>{await session.defaultSession.clearCache();session.defaultSession.enableNetworkEmulation({offline:true})});
  await page.context().setOffline(true);
  await page.reload();
  await page.locator('.workspace:visible .decision-summary').waitFor();
  await page.getByRole('button',{name:'Киберигра',exact:true}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.workspace')).find(x=>x.offsetParent!==null)?.querySelector('.metric.accent strong')?.textContent==='66,67');
  assert.equal(await page.locator('.version').innerText(),version);await fs.mkdir(path.join(project,'docs','images'),{recursive:true});await page.screenshot({path:path.join(project,'docs','images','model.png'),fullPage:true});checks.push('Cold reload and LP computation work with network disabled and cache cleared; header shows version only');
  await page.getByRole('button',{name:'Сыграть раунд',exact:true}).click();await page.getByRole('button',{name:'Начать раунд',exact:true}).click();await page.getByRole('button',{name:'Доверить ход оптимальной смеси',exact:true}).click();await page.locator('.round-result').waitFor();checks.push('Game round and random outcome work offline');
  await page.getByRole('button',{name:'Эксперименты',exact:true}).click();await page.getByRole('button',{name:'Провести эксперимент',exact:true}).click();await page.locator('.experiment-caption').waitFor();
  await page.getByRole('button',{name:'Рассчитать чувствительность',exact:true}).click();await page.locator('.sensitivity-results tbody tr').last().waitFor();checks.push('Seeded simulation and sensitivity re-solving work offline');
  await page.getByRole('button',{name:'Бюджет защиты',exact:true}).click();await page.getByRole('heading',{name:'Распределение средств',exact:true}).waitFor();assert.deepEqual(await page.locator('.workspace:visible .allocation-list b').allTextContents(),['30','0','50','20']);checks.push('1001-plan budget game works offline');
  const saved=path.join(__dirname,'offline-budget.json');
  await app.evaluate(({session},savePath)=>{session.defaultSession.once('will-download',(_e,item)=>item.setSavePath(savePath))},saved);
  await page.getByRole('button',{name:'Сохранить JSON',exact:true}).click();
  for(let n=0;n<50;n++){try{assert.equal(JSON.parse(await fs.readFile(saved,'utf8')).plans.length,1001);break}catch(e){if(n===49)throw e;await new Promise(r=>setTimeout(r,100))}}
  const word=path.join(project,'docs','qa-artifacts','offline-report.docx');
  await fs.mkdir(path.dirname(word),{recursive:true});
  await app.evaluate(({session},savePath)=>{session.defaultSession.once('will-download',(_e,item)=>{const options=item.getSaveDialogOptions();if(!options.defaultPath.endsWith('.docx'))throw new Error('Missing Word save dialog options');item.setSavePath(savePath)})},word);
  await page.getByRole('button',{name:'Отчёт Word',exact:true}).click();
  for(let n=0;n<50;n++){try{assert.equal((await fs.readFile(word)).readUInt32LE(0),0x04034b50);break}catch(e){if(n===49)throw e;await new Promise(r=>setTimeout(r,100))}}
  checks.push('DOCX report is generated offline and uses a native save dialog with a Word filename');
  await page.locator('.workspace:visible input[type=file]').setInputFiles(saved);await page.getByRole('heading',{name:'Распределение средств',exact:true}).waitFor();checks.push('Local JSON export and import work offline');
  await page.getByRole('button',{name:'Добавить направление',exact:true}).click();
  await page.getByRole('textbox',{name:'Название направления 5',exact:true}).fill('Фишинг');
  await page.getByRole('spinbutton',{name:'Фишинг: исходный ущерб',exact:true}).fill('200');
  await page.getByRole('spinbutton',{name:'Фишинг: эффективность',exact:true}).fill('5');
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.workspace')).find(x=>x.offsetParent!==null)?.querySelector('.metric.accent strong')?.textContent==='150');
  assert.ok((await page.locator('.workspace:visible .metrics').innerText()).includes('3003 × 5'));checks.push('Adding and naming a fifth direction computes the 3003 by 5 game offline');
  await page.getByRole('button',{name:'Общий решатель',exact:true}).click();await page.getByRole('button',{name:'Загрузить контрольный пример',exact:true}).click();await page.locator('.answer-main strong').waitFor();assert.equal(await page.locator('.answer-main strong').innerText(),'13');checks.push('Original solver works offline');
  assert.deepEqual(await page.getByRole('navigation',{name:'Режимы программы'}).getByRole('button').allTextContents(),['Бюджет защиты','Киберигра','Общий решатель']);assert.equal(await page.getByRole('button',{name:'Для защиты',exact:true}).count(),0);checks.push('Only three modes remain and the removed defense tab is absent offline');
  const windowsBefore=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length);
  await page.evaluate(()=>window.open('https://example.com'));assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),windowsBefore);checks.push('New external browser windows are denied');
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  const result={version:version,passed:true,method:'Network disabled in Electron session and browser context; cache cleared before page reload',checks,outboundWebRequests:requests,uncaughtErrors:errors};
  await fs.writeFile(path.join(project,'docs','offline-checks.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exit(1)});
