const { test, expect } = require('@playwright/test');
const { createServer } = require('node:http');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const baseline = 'dc42c8b6d02571cd0d8d706aa506f3860e49abc4'; // published V6.22
const oldBlobs = {
  'index.html':'0a8818c6364eb188ed12cb8334ec90871e9758f4',
  'app.js':'ce56da19a9b5a6f7e6149321ee65b7c0ac60537f',
  'data.js':'f06882c7a99109e45529e4774da4a66214ed651a',
  'style.css':'05151205932db3a54a6f7f99bdb71badada78035',
  'sw.js':'88c3e9746fb34ba6304b0d9cb043c4fea70fd268',
  'app.webmanifest':'ff6ecb870369d342730a16a1750785c2917e1ec5',
  'gridiron-preview.jpg':'ed40158a28b5ec3d6924c637eb2daf332e1fb4a1',
  'release-notes.json':'dd06b7356ae9b6ca28e3a0bfcdb942576c29a11b'
};
function oldFile(file) {
  // CI uses the immutable published commit. For local testing without Git history,
  // permit a copy only when its Git blob hash matches the published file exactly.
  const content = process.env.GRIDIRON_V622_DIR
    ? fs.readFileSync(path.join(process.env.GRIDIRON_V622_DIR,file))
    : execFileSync('git',['show',baseline+':'+file],{maxBuffer:5*1024*1024});
  const hash = createHash('sha1').update('blob '+content.length+'\0').update(content).digest('hex');
  if (hash !== oldBlobs[file]) throw new Error('V6.22 fixture mismatch: '+file);
  return content;
}
const oldPlan = JSON.parse(vm.runInNewContext(oldFile('data.js').toString()+'\nJSON.stringify({D,lower,upper})'));
// Independent acceptance oracle: approved original indices and pauses in display order.
const orders = [[0,2,1,3,4,5,6],[0,1,2,3,4,5,6],[0,2,1,3,6,4,5],[0,2,3,1,6,4,5,7,8]];
const pauses = [[120,180,150,120,90,60,60],[120,180,150,120,120,60,60],[180,120,120,90,120,60,60],[120,120,120,120,180,120,120,60,60]];
const warmOrders = [[0,1,2,3,4],[0,4,1,2,3],[0,4,1,2,3],[0,1,2,3,4]];
const key = (w,d,e,s) => w+'|'+d+'|'+(oldPlan.D[d].e[e][6]?'v2-':'')+e+'|'+s;
const warmKey = (w,d,i) => w+'|'+d+'|w'+i;
const isRep = e => !/Sek|sec|\bm\b/i.test(e[2]);
const nav = (page,view) => page.locator('.bottom-nav [data-view="'+view+'"]');
const version = JSON.parse(fs.readFileSync('release-notes.json','utf8')).version;
const saved = page => page.evaluate(()=>JSON.parse(localStorage.getItem('rb-plan-v1')));
const entries = (week) => oldPlan.D.flatMap((day,d)=>day.e.flatMap((e,i)=>Array.from({length:e[1]},(_,s)=>({key:key(week,d,i,s),d,i,s,e}))));
const warmEntries = (week) => oldPlan.D.flatMap((day,d)=>Array.from({length:5},(_,i)=>warmKey(week,d,i)));
const allKeys = week => [...entries(week).map(e=>e.key),...warmEntries(week)];

function fixture() {
  const log = {};
  const end = Date.UTC(2026,11,1,12);
  for (const week of [1,2]) {
    entries(week).forEach(({key,e},n)=>{
      const d = week===1 || n%3!==0;
      // Unique weights per exercise/set/week and varied reps, including time/distance.
      log[key]={w:String(10+week*100+n/2),r:String(3+(n+week)%19),d,...(d?{completedAt:end-week*1000-n}:{})};
    });
    warmEntries(week).forEach((key,n)=>{const d=(n+week)%3!==0;log[key]={d,...(d?{completedAt:end-week*1000-n}:{})};});
  }
  // Old-format keys for replaced exercises must coexist, but never alias v2 keys.
  log['2|0|4|0']={w:'999',r:'99',d:true};
  log['2|3|1|0']={w:'888',r:'88',d:true};
  const included=entries(1).filter(x=>x.d===0);
  const reps=included.filter(x=>isRep(x.e)).reduce((a,x)=>a+Number(log[x.key].r),0);
  const volume=included.filter(x=>isRep(x.e)).reduce((a,x)=>a+Number(log[x.key].r)*Number(log[x.key].w),0);
  const seconds=3600,mass=100;
  const density=volume/60,performanceScore=density/mass+reps/60*.15+included.length/60*.8;
  const recommendedMet=performanceScore>=3.2?6:performanceScore>=1.7?5:3.5;
  return {phase:'off',week:2,day:0,log,mx:{bp:'120',pp:'90'},dur:{'1|0':seconds,'1|3':1234},mass,sound:false,
    sessions:[{key:'1|0',start:end-seconds*1000,end,seconds,report:{sets:included.length,reps,volume,mass,met:5,recommendedMet,density,performanceScore,kcal:420}}],
    cardioEnabled:true,cardioSessions:[{mode:'bike',plan:'easy',end,minutes:25,distance:10,pulse:130,rpe:4,note:'V6.22 QA Cardio',kcal:180}]};
}
async function ack(page) { const el=page.locator('#ackUsage'); if(await el.isVisible()) await el.click(); }
async function openSetting(page,id) {
  await nav(page,'settings').click();
  const field=page.locator('#'+id);
  await field.evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement) if(p.tagName==='DETAILS') p.open=true;});
  return field;
}
async function exportBackup(page) {
  const button=await openSetting(page,'export');
  const pending=page.waitForEvent('download'); await button.click();
  const download=await pending;
  expect(download.suggestedFilename()).toBe('gridiron-training-backup.json');
  const chunks=[]; for await(const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}
async function importBackup(page,buffer) {
  await openSetting(page,'import');
  const confirmation=page.waitForEvent('dialog').then(d=>{expect(d.message()).toContain('Backup ersetzen');return d.accept();});
  await page.locator('#file').setInputFiles({name:'v622-qa.json',mimeType:'application/json',buffer});
  await confirmation;
  await expect.poll(async()=> (await saved(page)).log).toEqual(JSON.parse(buffer).log);
}
async function selectDay(page,d) { await page.locator('[data-day="'+d+'"]').click(); }
async function snapshot(page) {
  return page.evaluate(()=>{
    const inputData=e=>({key:e.dataset.k,field:e.dataset.f,value:e.type==='checkbox'?e.checked:e.value,placeholder:e.placeholder,rest:e.dataset.rest||null});
    return {
      work:[...document.querySelectorAll('#work article')].map(a=>({name:a.querySelector('h3').textContent,description:a.querySelector('.exercise-head p').textContent,pause:Number(a.querySelector('[data-pause]').dataset.pause),fields:[...a.querySelectorAll('input[data-k]')].map(inputData)})),
      warm:[...document.querySelectorAll('#warmupMenu .warm')].map(a=>({name:a.querySelector('strong').textContent,description:a.querySelector('small').textContent,...inputData(a.querySelector('input'))})),
      progress:document.querySelector('#progressText').textContent,
      warmCount:document.querySelector('#warmupCount').textContent
    };
  });
}
async function verifyWeek(page,week,data,{deload=false,old=false}={}) {
  await nav(page,'train').click();
  let exercises=0,sets=0,warm=0;
  for(let d=0;d<4;d++){
    await selectDay(page,d);
    const snap=await snapshot(page);
    const order=old?oldPlan.D[d].e.map((_,i)=>i):orders[d];
    const warmOrder=old?[0,1,2,3,4]:warmOrders[d];
    const warmup=d===0||d===3?oldPlan.lower:oldPlan.upper;
    const expectedKeys=[];
    expect(snap.work.map(x=>x.name)).toEqual(order.map(i=>oldPlan.D[d].e[i][0]));
    for(const [pos,i] of order.entries()){
      const e=oldPlan.D[d].e[i],actual=snap.work[pos],pause=old?e[3]:pauses[d][pos],count=deload?Math.min(2,e[1]):e[1];
      exercises++;sets+=count;
      expect(actual.description).toBe(count+' × '+e[2]+' · '+pause+' s Pause');
      expect(actual.pause).toBe(pause);
      expect(actual.fields).toHaveLength(count*3);
      for(let s=0;s<count;s++){
        const k=key(week,d,i,s),value=data.log[k]||{};
        expectedKeys.push(k);
        const previous=Array.from({length:week-1},(_,n)=>data.log[key(week-1-n,d,i,s)]).find(v=>v?.d&&Number(v.w)>0);
        const expectedWeight=previous?(deload?Math.round(Number(previous.w)*.8*2)/2:Number(previous.w)):(e[4]&&data.mx[e[4]]?Math.round(Number(data.mx[e[4]])*(deload?.6:.725)/2.5)*2.5:'kg');
        expect(actual.fields.slice(s*3,s*3+3)).toEqual([
          {key:k,field:'d',value:Boolean(value.d),placeholder:'',rest:String(pause)},
          {key:k,field:'w',value:String(value.w??''),placeholder:String(expectedWeight),rest:null},
          {key:k,field:'r',value:String(value.r??''),placeholder:e[2],rest:null}
        ]);
      }
    }
    expect(new Set(expectedKeys).size).toBe(expectedKeys.length);
    expect(snap.warm).toEqual(warmOrder.map(i=>({name:warmup[i][0],description:warmup[i][1],key:warmKey(week,d,i),field:'d',value:Boolean(data.log[warmKey(week,d,i)]?.d),placeholder:'',rest:null})));
    warm+=snap.warm.length;
    const keys=[...expectedKeys,...warmOrder.map(i=>warmKey(week,d,i))];
    expect(snap.progress).toBe(keys.filter(k=>data.log[k]?.d).length+' von '+keys.length+' Einträgen erledigt');
  }
  expect([exercises,sets,warm]).toEqual([30,deload?60:97,20]);
  const volume=entries(week).filter(x=>isRep(x.e)&&data.log[x.key]?.d).reduce((a,x)=>a+Number(data.log[x.key].w)*Number(data.log[x.key].r),0);
  await expect(page.locator('#homeVolume')).toHaveText(Math.round(volume).toLocaleString('de-DE')+' kg');

}
async function historySnapshot(page) {
  await nav(page,'history').click();
  const stats=await page.locator('#historyContent').innerText();
  await page.locator('[data-report]').first().click();
  const yazio=await page.locator('#yazio').inputValue();
  const report=await page.locator('#report .report-stats').innerText();
  await page.locator('#closeReport').click();
  return {stats,yazio,report};
}
async function withV622Server(run) {
  const files=Object.keys(oldBlobs);
  const old=Object.fromEntries(files.map(f=>[f,oldFile(f)]));
  const current=Object.fromEntries(files.map(f=>[f,fs.readFileSync(f)]));
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.jpg':'image/jpeg'};
  let published=old,disconnected=false;
  const server=createServer((req,res)=>{
    if(disconnected){req.socket.destroy();return;}
    const pathname=new URL(req.url,'http://localhost').pathname;
    const f=pathname==='/'?'index.html':pathname.slice(1);
    if(!Object.hasOwn(published,f)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(f)],'Cache-Control':'no-store'});
    res.end(published[f]);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {await run('http://127.0.0.1:'+server.address().port+'/',()=>{published=current;},()=>{disconnected=true;});}
  finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}

test('V6.22 original arrays, all 30 identities and 117 keys are unchanged',()=>{
  const now=JSON.parse(vm.runInNewContext(fs.readFileSync('data.js','utf8')+'\nJSON.stringify({D,lower,upper,EXERCISE_DISPLAY_ORDER,UPPER_WARMUP_DISPLAY_ORDER})'));
  expect(now.EXERCISE_DISPLAY_ORDER).toEqual(orders);
  expect(now.UPPER_WARMUP_DISPLAY_ORDER).toEqual(warmOrders[1]);
  expect(now.lower).toEqual(oldPlan.lower);expect(now.upper).toEqual(oldPlan.upper);
  for(let d=0;d<4;d++)for(const [pos,i] of orders[d].entries()){
    const current=now.D[d].e[i],old=oldPlan.D[d].e[i];
    expect(current[3]).toBe(pauses[d][pos]);
    expect(current.map((v,n)=>n===3?old[3]:v)).toEqual(old);
  }
  expect(now.D.map(({e,...d})=>d)).toEqual(oldPlan.D.map(({e,...d})=>d));
  expect(entries(1)).toHaveLength(97);expect(warmEntries(1)).toHaveLength(20);expect(new Set(allKeys(1)).size).toBe(117);
  expect(entries(1).filter(e=>e.key.includes('v2-')).map(e=>e.key)).toEqual(['1|0|v2-4|0','1|0|v2-4|1','1|0|v2-4|2','1|3|v2-1|0','1|3|v2-1|1','1|3|v2-1|2']);
  const source=fs.readFileSync('app.js','utf8'),oldSource=oldFile('app.js').toString();
  for(const name of ['STORAGE_KEY','exerciseKey','logKey']){
    const line=new RegExp('^const '+name+' = .+$','m');
    expect(source.match(line)?.[0]).toBe(oldSource.match(line)?.[0]);
  }
});

test('V6.22 update and backup preserve every exercise, warm-up, weight suggestion, history and YAZIO report',async ({page,context,browserName})=>{
  test.setTimeout(180000);
  await withV622Server(async (url,publish,disconnect)=>{
    const data=fixture();
    await page.goto(url);await ack(page);
    await expect(page.locator('.brand small')).toContainText('V6.22');
    await page.evaluate(value=>localStorage.setItem('rb-plan-v1',JSON.stringify(value)),data);
    await page.reload();
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    // Verify the fixture in the actual old application before exporting it.
    await verifyWeek(page,2,data,{old:true});
    const oldHistory=await historySnapshot(page);
    expect(oldHistory.yazio).toContain('420 aktive kcal');
    const backup=await exportBackup(page);
    const before=JSON.parse(backup);
    expect(before.log).toEqual(data.log);
    expect(before.sessions).toEqual(data.sessions);
    expect(before.cardioSessions).toEqual(data.cardioSessions);
    await nav(page,'train').click();
    // An active rest timer must prevent update activation.
    await page.locator('#quickRest').click();
    publish();
    const check=await openSetting(page,'checkUpdate');
    await expect(check).toBeEnabled();await check.click();
    await expect(page.locator('#updateBanner')).toBeVisible({timeout:20000});
    await expect(page.locator('#applyUpdate')).toBeDisabled();
    await nav(page,'train').click();await page.locator('#restStop').click();
    await expect(page.locator('#applyUpdate')).toBeEnabled({timeout:10000});
    await page.locator('#applyUpdate').click();
    await expect(page.locator('.brand small')).toContainText('V'+version,{timeout:20000});
    expect((await saved(page)).log).toEqual(before.log);
    expect((await saved(page)).sessions).toEqual(before.sessions);
    expect((await saved(page)).cardioSessions).toEqual(before.cardioSessions);
    // Mutate a value on the candidate so import must truly restore the old backup.
    await nav(page,'train').click();
    await selectDay(page,0);
    await page.locator('[data-k="1|0|2|0"][data-f=w]').fill('321');
    expect((await saved(page)).log['1|0|2|0'].w).toBe('321');
    // Real exported V6.22 backup is imported through the current UI.
    await importBackup(page,backup);
    expect((await saved(page)).log).toEqual(before.log);
    expect((await saved(page)).sessions).toEqual(before.sessions);
    expect((await saved(page)).dur).toEqual(before.dur);
    expect((await saved(page)).mx).toEqual(before.mx);
    expect((await saved(page)).cardioSessions).toEqual(before.cardioSessions);
    expect(await historySnapshot(page)).toEqual(oldHistory);
    await nav(page,'cardio').click();
    await expect(page.locator('#cardioHistory')).toContainText('V6.22 QA Cardio');
    await nav(page,'train').click();
    // historySnapshot opened week 1. Check both populated weeks and week 3 suggestions.
    await verifyWeek(page,1,before);
    await page.locator('[data-week="2"]').click();
    await verifyWeek(page,2,before);
    await page.locator('[data-week="3"]').click();
    await verifyWeek(page,3,before);
    await page.locator('#deload').click();
    await verifyWeek(page,3,before,{deload:true});
    await page.locator('#deload').click();
    for(const phase of ['pre','in','off']){
      await page.locator('#quickSeasonPhase').selectOption(phase);
      await expect(page.locator('#hint')).toContainText('kein Muskelversagen');
      expect((await saved(page)).log).toEqual(before.log);
    }
    // Preserve all legacy data even after an offline reload of the new PWA.
    disconnect();
    if(browserName!=='webkit') await context.setOffline(true);
    try {
      expect(await page.evaluate(()=>fetch('/qa-uncached-probe',{cache:'no-store'}).then(()=>false,()=>true))).toBe(true);
      await page.reload();
      await expect(page.locator('.brand small')).toContainText('V'+version);
      await verifyWeek(page,3,before);
      expect((await saved(page)).log).toEqual(before.log);
    } finally {await context.setOffline(false);}
    const exported=JSON.parse(await exportBackup(page));
    expect(exported.log).toEqual(before.log);expect(exported.sessions).toEqual(before.sessions);
    expect(exported.cardioSessions).toEqual(before.cardioSessions);
  });
});

test('new display positions write original keys and all 30 pause buttons use approved durations', async ({page})=>{
  test.setTimeout(90000);
  await page.goto('/');await ack(page);
  await nav(page,'train').click();
  for(let d=0;d<4;d++){
    await selectDay(page,d);
    // Exercise every manual pause button, then stop it without changing logs.
    // Batch the dispatch to avoid unrelated mobile scrolling time.
    const actual=await page.evaluate(()=>{
      const result=[];
      for(const button of document.querySelectorAll('#work [data-pause]')){
        button.click();result.push(JSON.parse(localStorage.getItem('rb-plan-v1')).rest.seconds);
        document.querySelector('#restStop').click();
      }
      return result;
    });
    expect(actual).toEqual(pauses[d]);
  }
  await selectDay(page,3);
  const {startSession,activateSession,diagnostics}=require('./qa-diagnostics.cjs');
  const diag=await diagnostics(page);
  try {
  await startSession(page,diag);
  const toss=page.locator('#work article').nth(3);
  await expect(toss.locator('h3')).toHaveText('Medizinball Scoop Toss');
  await toss.locator('[data-f=w]').first().fill('17');
  await toss.locator('[data-f=r]').first().fill('5');
  await toss.locator('[data-f=d]').first().check();
  expect((await saved(page)).log['1|3|v2-1|0']).toMatchObject({w:'17',r:'5',d:true});
  expect((await saved(page)).rest.seconds).toBe(120);
  expect((await saved(page)).log['1|3|3|0']).toBeUndefined();
  await page.locator('#restStop').click();
  const sled=page.locator('#work article').nth(4);
  await expect(sled.locator('h3')).toHaveText('Sled Push');
  await sled.locator('[data-f=w]').first().fill('80');
  await sled.locator('[data-f=r]').first().fill('15');
  await sled.locator('[data-f=d]').first().check();
  expect((await saved(page)).log['1|3|6|0']).toMatchObject({w:'80',r:'15',d:true});
  expect((await saved(page)).rest.seconds).toBe(180);
  await page.locator('#restStop').click();
  await activateSession(page);
  await expect.poll(async()=> (await saved(page)).sessions.length).toBe(1);
  expect((await saved(page)).sessions[0].report).toMatchObject({sets:2,reps:5,volume:85});
  await expect(page.locator('#yazio')).toHaveValue(/2 Sätze \| 5 Wdh\. \| 85 kg Last/);
  await page.locator('#closeReport').click();
  } finally {await diag.finish();}
  await selectDay(page,1);
  const rotation=page.locator('#warmupMenu .warm').nth(1);
  await expect(rotation.locator('strong')).toHaveText('Brustwirbel-Rotation');
  await rotation.locator('input').check();
  expect((await saved(page)).log['1|1|w4'].d).toBe(true);
  expect((await saved(page)).log['1|1|w1']).toBeUndefined();
  await page.reload();await nav(page,'train').click();
  await expect(page.locator('#warm-4')).toBeChecked();
  await selectDay(page,3);
  await expect(page.locator('[data-k="1|3|v2-1|0"][data-f=w]')).toHaveValue('17');
});
