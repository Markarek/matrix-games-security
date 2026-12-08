const {chromium}=require('playwright');
const {spawn}=require('node:child_process');const net=require('node:net');const fs=require('node:fs/promises');const path=require('node:path');const assert=require('node:assert/strict');
const project=path.resolve(__dirname,'..');
const {version}=require('../package.json');
(async()=>{
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));
 const proc=spawn(path.join(project,'release',`MatrixGames-${version}.exe`),[`--remote-debugging-port=${port}`,'--remote-debugging-address=127.0.0.1'],{windowsHide:true,stdio:'ignore'});
 let browser;
 try{
  let endpoint;
  for(let n=0;n<40;n++){
   try{const response=await fetch(`http://127.0.0.1:${port}/json/version`);const info=await response.json();endpoint=info.webSocketDebuggerUrl;if(endpoint)break;}catch{}
   await new Promise(r=>setTimeout(r,500));
  }
  assert.ok(endpoint,'Portable process did not expose its loopback debugging endpoint');
  browser=await chromium.connectOverCDP(endpoint);
  const context=browser.contexts()[0];let page=context.pages()[0];if(!page)page=await context.waitForEvent('page');
  await page.locator('.workspace:visible .decision-summary').waitFor();
  await page.getByRole('button',{name:'Киберигра',exact:true}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.workspace')).find(x=>x.offsetParent!==null)?.querySelector('.metric.accent strong')?.textContent==='66,67');
  assert.ok((await page.locator('.version').innerText()).includes(version));
  await page.getByRole('button',{name:'Бюджет защиты',exact:true}).click();await page.getByRole('heading',{name:'Распределение средств',exact:true}).waitFor();
  assert.deepEqual(await page.locator('.workspace:visible .allocation-list b').allTextContents(),['30','0','50','20']);
  const checked={date:'2026-12-08',portableStarted:true,cyberValue:66.66666666666667,budgetInvestments:[30,0,50,20],version,debugging:'loopback only; testing process closed after check'};
  await fs.writeFile(path.join(project,'docs','portable-checks.json'),JSON.stringify(checked,null,2));console.log(JSON.stringify(checked));
 }finally{
  if(browser){try{const session=await browser.newBrowserCDPSession();await session.send('Browser.close');}catch{}await browser.close().catch(()=>{});}
  if(proc.exitCode===null){await Promise.race([new Promise(r=>proc.once('exit',r)),new Promise(r=>setTimeout(r,3000))]);if(proc.exitCode===null)proc.kill();}
 }
})().catch(e=>{console.error(e);process.exit(1)});
