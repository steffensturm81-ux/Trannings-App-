const { test, expect } = require('@playwright/test');
const nav = (page, view) => page.locator('.bottom-nav [data-view="'+view+'"]');
const {state,diagnostics,startSession,activateSession}=require('./qa-diagnostics.cjs');
async function openApp(page) {
  await page.goto('/');
  const ack = page.locator('#ackUsage');
  if (await ack.isVisible()) await ack.click();
}
async function openSetting(page, id) {
  await nav(page,'settings').click();
  const field = page.locator('#'+id);
  await field.evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement) if(p.tagName==='DETAILS') p.open=true;});
  return field;
}
async function openCardio(page) {
  await nav(page,'home').click();
  await page.locator('#homeCardioAction').click();
  await expect(page.locator('#cardio')).toBeVisible();
}
async function completeSet(page) {
  const set=page.locator('#work article').nth(1).locator('.set').nth(1);
  await set.locator('[data-f=w]').fill('50');
  await set.locator('[data-f=r]').fill('8');
  await set.locator('[data-f=d]').check();
}
test.beforeEach(async ({page}) => { await openApp(page); });

test('cardio templates, draft, history and optional module', async ({page}) => {
  await openCardio(page);
  await page.locator('#cardioMode').selectOption('field');
  await expect(page.locator('#cardioPlan option')).toHaveCount(2);
  await page.locator('#cardioPlan').selectOption('repeat');
  await expect(page.locator('#cardioGuide')).toContainText('6 × 15–20 m');
  await page.locator('#cardioMode').selectOption('bike');
  await page.locator('#cardioPlan').selectOption('easy');
  await page.locator('#cardioMinutes').fill('25');
  await page.locator('#cardioDistance').fill('10');
  await page.locator('#cardioKcal').fill('180');
  await page.locator('#cardioNote').fill('QA test ride');
  await page.reload();
  await nav(page,'cardio').click();
  await expect(page.locator('#cardioNote')).toHaveValue('QA test ride');
  await expect(page.locator('#cardioMinutes')).toHaveValue('25');
  await page.locator('#cardioForm button[type=submit], #cardioForm button:not([type])').first().click();
  await expect(page.locator('#cardioHistory')).toContainText('QA test ride');
  await expect(page.locator('#cardioHistory')).toContainText('180 aktive kcal');
  await expect(page.locator('#cardioStatus')).toContainText('Cardio gespeichert');
  await (await openSetting(page,'cardioEnabled')).uncheck();
  await expect(page.locator('#cardioNav')).toBeHidden();
  await (await openSetting(page,'cardioEnabled')).check();
  await nav(page,'cardio').click();
  await expect(page.locator('#cardioHistory')).toContainText('QA test ride');
});

test('cardio timer persists on reload and prevents simultaneous strength session', async ({page}) => {
  await openCardio(page);
  await page.locator('#cardioStart').click();
  await expect(page.locator('#cardioStop')).toBeVisible();
  await expect(page.locator('#cardioMode')).toBeDisabled();
  await page.reload();
  await nav(page,'cardio').click();
  await expect(page.locator('#cardioStop')).toBeVisible();
  await nav(page,'train').click();
  const dialog=page.waitForEvent('dialog').then(d=>d.accept());
  await page.locator('#session').click();
  await dialog;
  await expect(page.locator('#session')).toHaveText('Training starten');
  await nav(page,'cardio').click();
  await page.locator('#cardioStop').click();
  await expect(page.locator('#cardioMinutes')).toHaveValue(/^[0-9.]+$/);
  await expect(page.locator('#cardioStatus')).toContainText('Entwurf lokal gesichert');
});

test('strength and rest timers persist and report has correct kcal and volume', async ({page}) => {
  const diag=await diagnostics(page);
  try {
    const mass=await openSetting(page,'bodyMass');
    await mass.fill('100'); await mass.blur();
    expect((await state(page)).mass).toBe(100);
    await nav(page,'train').click();
    const running=await startSession(page,diag);
    await completeSet(page);
    const checkbox=page.locator('#work article').nth(1).locator('.set').nth(1).locator('[data-f=d]');
    const key=await checkbox.getAttribute('data-k');
    await expect.poll(async()=> (await state(page)).log[key]?.d,'completed set must persist').toBe(true);
    expect((await state(page)).running).toEqual(running);
    await expect(page.locator('#restDock')).toBeVisible();
    await diag.mark('both-timers-started');
    const timerAtStart=await page.locator('#restTime').textContent();
    await expect(page.locator('#restTime')).not.toHaveText(timerAtStart,{timeout:5000});
    await expect(page.locator('#sessionTime')).not.toHaveText('0:00',{timeout:5000});
    const before=await state(page);
    expect(before.running.start).toBe(running.start);
    await diag.mark('timers-progressing');
    await nav(page,'home').click();
    await page.reload();
    await nav(page,'train').click();
    await expect(page.locator('#session')).toHaveText('Training beenden');
    await expect(page.locator('#restDock')).toBeVisible();
    const after=await state(page);
    expect(after.running.start).toBe(before.running.start);
    expect(after.rest.end).toBe(before.rest.end);
    await expect(page.locator('#sessionTime')).not.toHaveText('0:00');
    await diag.mark('after-reload');
    await page.locator('#restStop').click();
    await expect(page.locator('#restDock')).toBeHidden();
    await activateSession(page);
    await diag.mark('after-stop-input');
    await expect.poll(async()=> (await state(page)).sessions?.length,'session end must persist a report').toBe(1);
    expect((await state(page)).running).toBeFalsy();
    await expect(page.locator('#report')).toBeVisible();
    await page.locator('#met').selectOption('5');
    const entry=(await state(page)).sessions.at(-1);
    expect(entry.start).toBe(running.start);
    expect(entry.report.sets).toBe(1);
    expect(entry.report.reps).toBe(8);
    expect(entry.report.volume).toBe(400);
    const kcal=Math.round((5-1)*3.5*100/200*entry.seconds/60);
    expect(entry.report.kcal).toBe(kcal);
    await expect(page.locator('#kcal')).toHaveText('≈ '+kcal+' aktive kcal');
    await expect(page.locator('#yazio')).toHaveValue(/400 kg Last/);
    await page.locator('[data-day="1"]').click();
    await expect(page.locator('#report')).toBeHidden();
    await nav(page,'history').click();
    await page.locator('[data-report]').first().click();
    await expect(page.locator('#report')).toBeVisible();
    await expect(page.locator('#yazio')).toHaveValue(/400 kg Last/);
    await diag.mark('history-report-restored');
  } finally {await diag.finish();}
});

test('no weight means no calorie estimate until weight is entered', async ({page}) => {
  const diag=await diagnostics(page);
  try {
    await nav(page,'train').click();
    const running=await startSession(page,diag);
    await completeSet(page);
    const checkbox=page.locator('#work article').nth(1).locator('.set').nth(1).locator('[data-f=d]');
    const key=await checkbox.getAttribute('data-k');
    await expect(checkbox).toBeChecked();
    await expect.poll(async()=> (await state(page)).log[key]?.d,'completed set must persist').toBe(true);
    const logged=(await state(page)).log[key];
    expect(Number(logged.w)).toBe(50);
    expect(Number(logged.r)).toBe(8);
    expect((await state(page)).running).toEqual(running);
    await diag.mark('set-saved-before-stop');
    await activateSession(page);
    await diag.mark('after-stop-input');
    await expect.poll(async()=> (await state(page)).sessions?.length,'session end must persist a report').toBe(1);
    expect((await state(page)).running).toBeFalsy();
    await expect(page.locator('#report')).toBeVisible();
    await diag.mark('report-created');
    await expect(page.locator('#kcal')).toHaveText('Keine Kalorienschätzung');
    await expect(page.locator('#copyKcal')).toBeDisabled();
    await page.locator('#reportMass').fill('90');
    await page.locator('#saveReportMass').click();
    await expect(page.locator('#copyKcal')).toBeEnabled();
    expect((await state(page)).sessions[0].report.mass).toBe(90);
  } finally {await diag.finish();}
});

test('backup download, restore and invalid backup rejection', async ({page}) => {
  await nav(page,'train').click();
  await page.locator('#warm-0').check();
  const exportButton=await openSetting(page,'export');
  const pending=page.waitForEvent('download');
  await exportButton.click();
  const download=await pending;
  expect(download.suggestedFilename()).toBe('gridiron-training-backup.json');
  const stream=await download.createReadStream();
  const chunks=[]; for await (const chunk of stream) chunks.push(chunk);
  const data=Buffer.concat(chunks);
  expect(JSON.parse(data.toString()).log['1|0|w0'].d).toBe(true);
  await nav(page,'train').click();
  await page.locator('#warm-0').uncheck();
  await openSetting(page,'import');
  const confirm=page.waitForEvent('dialog').then(d=>d.accept());
  await page.locator('#file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:data});
  await confirm;
  await expect.poll(async()=> (await state(page)).log['1|0|w0'].d).toBe(true);
  const rejected=page.waitForEvent('dialog').then(d=>{expect(d.message()).toContain('Backup konnte nicht gelesen');return d.accept();});
  await page.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await rejected;
  await nav(page,'train').click();
  await expect(page.locator('#warm-0')).toBeChecked();
});

test('offline app shell and saved progress survive reload', async ({page,context,browserName}) => {
  // WebKit's setOffline+reload can fail inside the automation engine.
  // A separate real local origin allows us to simulate network loss at the server,
  // without changing production files or intercepting the service worker.
  const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
  let disconnected=false;
  const files=['index.html','app.js','data.js','style.css','sw.js','app.webmanifest','gridiron-preview.jpg','release-notes.json'];
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.jpg':'image/jpeg'};
  const server=http.createServer((req,res)=>{
    if(disconnected){req.socket.destroy();return;}
    const pathname=new URL(req.url,'http://localhost').pathname;
    const name=pathname==='/'?'index.html':pathname.slice(1);
    if(!files.includes(name)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(name)],'Cache-Control':'no-store'});
    res.end(fs.readFileSync(name));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#ackUsage').click();
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await nav(page,'train').click();
    await page.locator('#warm-0').check();
    disconnected=true;
    if(browserName!=='webkit') await context.setOffline(true);
    // Verify that an uncached request truly cannot reach the origin.
    expect(await page.evaluate(()=>fetch('/qa-uncached-probe',{cache:'no-store'}).then(()=>false,()=>true))).toBe(true);
    await page.reload();
    await nav(page,'train').click();
    await expect(page.locator('#warm-0')).toBeChecked();
    await nav(page,'home').click();
    await page.locator('#trainingKnowledge > summary').click();
    await page.locator('#knowledgeWarmup > summary').click();
    await expect(page.locator('#knowledgeWarmup')).toContainText('Trainingsvorbereitung');
  } finally {await context.setOffline(false);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('manual update check completes without deleting local progress', async ({page}) => {
  await nav(page,'train').click();
  await page.locator('#warm-0').check();
  const check=await openSetting(page,'checkUpdate');
  await expect(page.locator('#updateStatus')).not.toHaveText('Update-Suche wird vorbereitet.');
  await expect(check).toBeEnabled();
  await check.click();
  await expect(page.locator('#updateStatus')).toHaveText('Kein neues Update gefunden.');
  await nav(page,'train').click();
  await expect(page.locator('#warm-0')).toBeChecked();
});

test('navigation and mobile layout have no uncaught JavaScript errors or horizontal overflow', async ({page}) => {
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.reload();
  for(const view of ['train','history','settings','home']){
    await nav(page,view).click();
    await expect(page.locator('#'+view)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  }
  await openCardio(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
