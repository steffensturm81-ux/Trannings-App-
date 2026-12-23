const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {createServer}=require('node:http');
const {state,activateSession}=require('./qa-diagnostics.cjs');

const baseline='1099ed474d0a58c0668662ac441216e9ac77b70e';
const blobs={'app.js':'34709c0b73fb7f144b7d7d67ba5fdec34072bab7','data.js':'7d2e44c32e7830fa5011901434674ec3822c3f3d','index.html':'29a3f327590b1da0440fc23fa01a72a8a7b38b66','style.css':'05151205932db3a54a6f7f99bdb71badada78035','sw.js':'430868888907e449968cdf378af2f6bd4f517315','app.webmanifest':'ff6ecb870369d342730a16a1750785c2917e1ec5','gridiron-preview.jpg':'ed40158a28b5ec3d6924c637eb2daf332e1fb4a1','release-notes.json':'ad140905b117052448e35458b74a7335a0e334e8'};
const oldFile=f=>{
  const b=process.env.GRIDIRON_V623_DIR?fs.readFileSync(path.join(process.env.GRIDIRON_V623_DIR,f)):execFileSync('git',['show',baseline+':'+f],{maxBuffer:5*1024*1024});
  expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(blobs[f]);return b;
};
const old=JSON.parse(vm.runInNewContext(oldFile('data.js').toString()+'\nJSON.stringify({D,lower,upper,EXERCISE_DISPLAY_ORDER,UPPER_WARMUP_DISPLAY_ORDER})'));
const sandbox=vm.createContext({});
vm.runInContext(fs.readFileSync('data.js','utf8'),sandbox);
const now=code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',sandbox));
const oracle={
  pre:[[[0,0,3,'3'],[0,2,3,'6'],[0,1,3,'6–8'],[0,3,2,'6 pro Bein'],[0,4,2,'8–10'],[0,5,2,'10–12'],[3,7,2,'20 Sek pro Seite']],
       [[1,0,3,'4'],[1,1,3,'5'],[1,2,3,'6'],[1,3,2,'8'],[1,4,2,'8'],[1,5,2,'12'],[2,5,2,'12–15']],
       [[3,2,3,'3'],[3,3,2,'3 pro Seite'],[3,1,2,'4'],[2,0,3,'3'],[3,6,2,'15 m'],[2,2,2,'8 pro Seite'],[2,6,2,'30 m'],[3,8,2,'8 pro Seite']]],
  in:[[[0,0,2,'3'],[0,2,2,'5'],[0,1,2,'6'],[1,1,3,'4'],[1,2,2,'5–6'],[0,4,2,'8'],[1,5,2,'12'],[3,7,2,'15 Sek pro Seite']],
      [[3,2,2,'3'],[1,0,2,'3'],[2,0,2,'3'],[2,2,2,'8 pro Seite'],[3,8,2,'8 pro Seite'],[2,5,1,'12']]]
};
const key=(w,d,i,s)=>w+'|'+d+'|'+(old.D[d].e[i][6]?'v2-':'')+i+'|'+s;
const nav=(p,v)=>p.locator('.bottom-nav [data-view="'+v+'"]');
const input=(p,k,f)=>p.locator('[data-k="'+k+'"][data-f="'+f+'"]');
const chooseDay=(p,d)=>p.locator('[data-day="'+d+'"]').click();
const week=(p,w)=>p.locator('[data-week="'+w+'"]').click();
const profile=(p,phase)=>p.locator('#quickSeasonPhase').selectOption(phase);
async function open(p,url='/'){await p.goto(url);if(await p.locator('#ackUsage').isVisible())await p.locator('#ackUsage').click();}
async function planner(p){await p.locator('#weekPlanner').evaluate(e=>e.open=true);}
async function selectGame(p,game){await planner(p);await p.locator('#weekGame').selectOption(game);}
async function setting(p,id){await nav(p,'settings').click();const field=p.locator('#'+id);await field.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});return field;}
async function backup(p){const button=await setting(p,'export');const download=p.waitForEvent('download');await button.click();const chunks=[];for await(const chunk of await (await download).createReadStream())chunks.push(chunk);return Buffer.concat(chunks);}
async function restore(p,blob){await setting(p,'import');const confirm=p.waitForEvent('dialog').then(d=>d.accept());await p.locator('#file').setInputFiles({name:'season-test.json',mimeType:'application/json',buffer:blob});await confirm;await expect.poll(async()=> (await state(p)).log).toEqual(JSON.parse(blob).log);}
async function verify(p,w,phase,{extra=false,deload=false}={}){
  const workouts=JSON.parse(JSON.stringify(oracle[phase]));
  if(extra)workouts[1].splice(3,0,[3,4,2,'6']);
  await expect(p.locator('[data-day]')).toHaveCount(workouts.length);
  const keys=[];
  for(const [slot,rows] of workouts.entries()){
    await chooseDay(p,slot);
    const articles=p.locator('#work article');
    const actual=await articles.evaluateAll(nodes=>nodes.map(a=>({name:a.querySelector('h3').textContent,description:a.querySelector('.exercise-head p').textContent,keys:[...a.querySelectorAll('[data-f=d]')].map(e=>[e.dataset.k,e.dataset.rest])})));
    expect(actual).toEqual(rows.map(([d,i,s,r])=>{const e=old.D[d].e[i],n=deload?Math.max(1,Math.round(s*.6)):s;return {name:e[0],description:n+' × '+r+' · '+e[3]+' s Pause',keys:Array.from({length:n},(_,j)=>[key(w,d,i,j),String(e[3])])};}));
    keys.push(...actual.flatMap(a=>a.keys.map(x=>x[0])));
    const warm=phase==='pre'&&slot<2?(slot===0?[0,1,2,3,4]:[0,4,1,2,3]):[0,1,2,3,4,5,6,7];
    expect(await p.locator('#warmupMenu [data-k]').evaluateAll(x=>x.map(e=>e.dataset.k))).toEqual(warm.map(i=>w+'|'+phase+'|'+slot+'|w'+i));
  }
  expect(new Set(keys).size).toBe(keys.length);
  return keys.length;
}

test('season templates preserve all original identities and exhaustively avoid team and game conflicts',()=>{
  expect(now('{D,lower,upper,EXERCISE_DISPLAY_ORDER,UPPER_WARMUP_DISPLAY_ORDER}')).toEqual(old);
  for(const phase of ['pre','in']){
    const workouts=now('seasonWorkouts({phase:'+JSON.stringify(phase)+',extra:false})');
    expect(workouts.map(w=>w.rows.map(r=>[r.sourceDay,r.sourceIndex,r.exercise[1],r.exercise[2]]))).toEqual(oracle[phase]);
    const pairs=workouts.flatMap(w=>w.rows.map(r=>[r.sourceDay,r.sourceIndex].join('|')));
    expect(new Set(pairs).size).toBe(pairs.length);
  }
  expect(now("seasonWorkouts({phase:'off'}).flatMap(w=>w.rows).reduce((a,r)=>a+r.exercise[1],0)")).toBe(97);
  expect(now("seasonWorkouts({phase:'in',extra:true}).flatMap(w=>w.rows).reduce((a,r)=>a+r.exercise[1],0)")).toBe(30);
  // 3 profiles × 4 game options × 128 weekday subsets × 4 prior game options.
  const violations=now(`(()=>{const failures=[];for(const phase of ['off','pre','in'])for(const game of ['unset','none','sa','so'])for(let bits=0;bits<128;bits++)for(const prev of ['unset','none','sa','so']){const team=WEEKDAY_NAMES.map((_,i)=>i).filter(i=>bits&(1<<i));const days=suggestedGymDays({phase,game,team},prev);const chosen=days.filter(x=>x!==null);const g=game==='none'?null:game==='so'?6:5;if(phase==='off'){const limit=['sa','so'].includes(game)?g-2:6;const free=WEEKDAY_NAMES.map((_,i)=>i).filter(i=>!team.includes(i)&&i<=limit);if(days.length!==4||chosen.length!==Math.min(4,free.length)||chosen.some((d,i)=>!free.includes(d)||i>0&&d<=chosen[i-1]))failures.push({phase,game,team,prev,days});if(game==='unset'&&team.join()==='2,4'&&days.join()!=='0,1,3,5')failures.push({phase,game,team,prev,days});continue;}if(days.length!==(phase==='pre'?3:2)||chosen.some(d=>team.includes(d)||g!==null&&d>g-2)||new Set(chosen).size!==chosen.length||phase==='in'&&(days[0]!==null&&(g!==null&&days[0]>g-3||['sa','so'].includes(prev)&&days[0]===0)||days[1]!==null&&days[1]-days[0]<2))failures.push({phase,game,team,prev,days});}return failures})()`);
  expect(violations).toEqual([]);
});

test('each seasonal workout, deload, game choice and historical week remains correctly assigned',async({page})=>{
  test.setTimeout(90000);
  await open(page);await nav(page,'train').click();
  await profile(page,'pre');expect(await verify(page,1,'pre')).toBe(52);
  await page.locator('#deload').click();expect(await verify(page,1,'pre',{deload:true})).toBe(30);
  await page.locator('#deload').click();
  await profile(page,'in');expect(await verify(page,1,'in')).toBe(28);
  await selectGame(page,'none');await page.locator('#weekExtra').check();expect(await verify(page,1,'in',{extra:true})).toBe(30);
  await selectGame(page,'sa');await expect(page.locator('#weekExtra')).toHaveCount(0);expect(await verify(page,1,'in')).toBe(28);
  await selectGame(page,'so');await expect(page.locator('#weekPlanSummary')).toContainText('Sonntag');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('[data-team-day="2"]').uncheck();await page.locator('[data-team-day="3"]').check();
  await chooseDay(page,0);await input(page,'1|in|0|w0','d').check();
  await profile(page,'off');await expect(page.locator('#weekPlanSummary')).toContainText('In-Season');
  await expect(page.locator('#weekProfileNotice')).toContainText('bleibt');
  await week(page,2);await expect(page.locator('[data-day]')).toHaveCount(4);await profile(page,'pre');expect(await verify(page,2,'pre')).toBe(52);
  await input(page,'2|pre|2|w0','d').check();
  await week(page,1);await planner(page);await expect(page.locator('#weekGame')).toHaveValue('so');await expect(page.locator('#weekGame')).toBeDisabled();
  await chooseDay(page,0);await expect(input(page,'1|in|0|w0','d')).toBeChecked();
  const saved=await state(page);expect(saved.weekPlans['1']).toMatchObject({phase:'in',game:'so',team:[3,4]});expect(saved.weekPlans['2'].phase).toBe('pre');
  await page.reload();await nav(page,'train').click();await expect(page.locator('#weekPlanSummary')).toContainText('In-Season');
  await expect(input(page,'1|in|0|w0','d')).toBeChecked();
});

test('real V6.23 upgrade preserves old selected season data, then logs and backs up mixed sessions offline',async({page,context,browserName})=>{
  test.setTimeout(150000);
  const files=Object.keys(blobs),oldFiles=Object.fromEntries(files.map(f=>[f,oldFile(f)])),newFiles=Object.fromEntries(files.map(f=>[f,fs.readFileSync(f)]));
  const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.jpg':'image/jpeg'};
  let published=oldFiles,offline=false;
  const server=createServer((req,res)=>{if(offline){req.socket.destroy();return;}const f=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(!published[f]){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':types[path.extname(f)],'Cache-Control':'no-store'});res.end(published[f]);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await open(page,'http://127.0.0.1:'+server.address().port+'/');
    await expect(page.locator('.brand small')).toContainText('V6.23');
    const log={};let n=0;
    for(const [d,day] of old.D.entries()){
      for(const [i,e] of day.e.entries())for(let s=0;s<e[1];s++){log[key(1,d,i,s)]={w:String(20+(n++/2)),r:String(3+n%9),d:n%3!==0};}
      for(let i=0;i<5;i++)log['1|'+d+'|w'+i]={d:i%2===0};
    }
    log['1|0|4|0']={w:'999',r:'99',d:true};
    log['1|0|2|0']={w:'80',r:'5',d:true};log['1|1|1|0']={w:'65',r:'8',d:true};
    const end=Date.UTC(2026,11,1,12),report={sets:1,reps:5,volume:400,mass:100,met:5,recommendedMet:5,density:10,performanceScore:2,kcal:200};
    const fixture={phase:'in',week:1,day:0,log,mx:{},mass:100,sound:false,dur:{'1|0':3600},sessions:[{key:'1|0',start:end-3600000,end,seconds:3600,report}],cardioEnabled:true,cardioSessions:[]};
    await page.evaluate(s=>localStorage.setItem('rb-plan-v1',JSON.stringify(s)),fixture);
    await page.reload();await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    const oldBackup=await backup(page);expect(JSON.parse(oldBackup).log).toEqual(log);
    published=newFiles;await (await setting(page,'checkUpdate')).click();
    await expect(page.locator('#applyUpdate')).toBeEnabled({timeout:20000});await page.locator('#applyUpdate').click();
    await expect(page.locator('.brand small')).toContainText('V'+JSON.parse(fs.readFileSync('release-notes.json','utf8')).version,{timeout:20000});
    await nav(page,'train').click();await expect(page.locator('[data-day]')).toHaveCount(4);await expect(page.locator('#weekPlanSummary')).toContainText('Off-Season');
    expect((await state(page)).log).toEqual(log);expect((await state(page)).sessions).toEqual(fixture.sessions);
    await restore(page,oldBackup);await nav(page,'train').click();await week(page,2);await expect(page.locator('[data-day]')).toHaveCount(2);
    await chooseDay(page,0);await expect(input(page,'2|0|2|0','w')).toHaveAttribute('placeholder','80');await expect(input(page,'2|1|1|0','w')).toHaveAttribute('placeholder','kg');
    await input(page,'2|in|0|w0','d').check();await activateSession(page);await expect(page.locator('#session')).toHaveText('Training beenden');
    expect((await state(page)).running.key).toBe('2|in|0');
    for(const [k,w,r] of [['2|0|2|0','80','5'],['2|1|1|0','65','4'],['2|0|v2-4|0','40','8']]){
      await input(page,k,'w').fill(w);await input(page,k,'r').fill(r);await input(page,k,'d').check();
    }
    await expect(page.locator('#restStop')).toBeVisible();await page.locator('#restStop').click();
    await activateSession(page);await expect(page.locator('#yazio')).toBeVisible();
    const after=await state(page);expect(after.sessions.at(-1)).toMatchObject({key:'2|in|0',report:{sets:3,reps:17,volume:980}});
    await page.locator('#closeReport').click();
    await chooseDay(page,1);await input(page,'2|in|1|w0','d').check();
    const blob=await backup(page);await restore(page,blob);const restored=await state(page);
    expect(restored.log).toEqual(JSON.parse(blob).log);expect(restored.sessions).toEqual(JSON.parse(blob).sessions);expect(restored.weekPlans).toEqual(JSON.parse(blob).weekPlans);
    await nav(page,'train').click();await chooseDay(page,1);await expect(input(page,'2|in|1|w0','d')).toBeChecked();
    offline=true;if(browserName!=='webkit')await context.setOffline(true);
    expect(await page.evaluate(()=>fetch('/no-cache-test',{cache:'no-store'}).then(()=>false,()=>true))).toBe(true);
    await page.reload();await nav(page,'train').click();await expect(input(page,'2|in|1|w0','d')).toBeChecked();
    await chooseDay(page,0);await expect(input(page,'2|0|v2-4|0','w')).toHaveValue('40');
    expect((await state(page)).sessions.at(-1).report.volume).toBe(980);
    const confirm=page.waitForEvent('dialog').then(d=>d.accept());await page.locator('#reset').click();await confirm;
    const reset=await state(page);expect(reset.log['2|0|v2-4|0']).toBeUndefined();expect(reset.log['2|in|0|w0']).toBeUndefined();expect(reset.log['2|in|1|w0'].d).toBe(true);expect(reset.log['1|0|2|0']).toEqual(log['1|0|2|0']);expect(reset.sessions).toEqual(fixture.sessions);
  }finally{if(browserName!=='webkit')await context.setOffline(false);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});


test('team-day edits immediately reschedule Off-Season, Pre-Season and In-Season without moving saved workout data',async({page})=>{
  test.setTimeout(90000);
  await open(page);await nav(page,'train').click();await planner(page);
  const tabs=()=>page.locator('#days [data-day]').evaluateAll(nodes=>nodes.map(e=>({day:e.firstChild.textContent.trim(),name:e.querySelector('small').textContent})));
  const days=async()=> (await tabs()).map(x=>x.day);
  const labels=async()=> (await tabs()).map(x=>x.name);
  const defaultLabels=await labels();
  expect(await days()).toEqual(['Mo','Di','Do','Sa']);
  await input(page,'1|0|w0','d').check();
  await input(page,'1|0|2|0','w').fill('85');
  const log=(await state(page)).log;
  // Move Wednesday team practice to Monday. Calendar must move, while IDs stay put.
  await page.locator('[data-team-day="2"]').uncheck();
  await page.locator('[data-team-day="0"]').check();
  const moved=await days();expect(moved).not.toContain('Mo');expect(moved).not.toContain('Fr');expect(moved).not.toEqual(['Mo','Di','Do','Sa']);
  expect(await labels()).toEqual(defaultLabels);
  expect((await state(page)).log).toEqual(log);
  await expect(input(page,'1|0|w0','d')).toBeChecked();
  await expect(input(page,'1|0|2|0','w')).toHaveValue('85');
  expect((await page.locator('.season-schedule li').first().innerText()).trim()).toBe('Mo\nMannschaftstraining');
  await nav(page,'home').click();await expect(page.locator('#homeStatus')).toContainText(moved[0]);await nav(page,'train').click();
  await page.reload();await nav(page,'train').click();await planner(page);
  expect(await days()).toEqual(moved);
  // Deselect the conflicting team day; previously preferred day becomes available again.
  await page.locator('[data-team-day="0"]').uncheck();
  expect(await days()).toEqual(['Mo','Di','Do','Sa']);
  await page.locator('[data-team-day="0"]').check();expect(await days()).toEqual(moved);
  // Move on and log another week; previous saved planning is stable and read-only.
  await week(page,2);await profile(page,'pre');await selectGame(page,'none');
  await page.locator('[data-team-day="0"]').uncheck();await page.locator('[data-team-day="2"]').check();
  expect(await days()).toEqual(['Mo','Di','Do']);
  await page.locator('[data-team-day="3"]').check();expect(await days()).not.toContain('Do');
  await profile(page,'in');await page.locator('[data-team-day="3"]').uncheck();
  expect(await days()).toEqual(['Di','Do']);
  await page.locator('[data-team-day="1"]').check();expect(await days()).not.toContain('Di');
  await page.locator('[data-team-day="3"]').check();expect(await days()).not.toContain('Do');
  await input(page,'2|in|0|w0','d').check();
  await week(page,1);await planner(page);expect(await days()).toEqual(moved);
  await expect(page.locator('[data-team-day="0"]')).toBeDisabled();
  expect((await state(page)).log['1|0|2|0']).toEqual(log['1|0|2|0']);
  // Historical V7.0 plan without an added calendar must keep the original weekday mapping.
  const legacy=await state(page);delete legacy.weekPlans['1'].offGymDays;
  await page.evaluate(s=>localStorage.setItem('rb-plan-v1',JSON.stringify(s)),legacy);
  await page.reload();await nav(page,'train').click();expect(await days()).toEqual(['Mo','Di','Do','Sa']);
  await expect(input(page,'1|0|2|0','w')).toHaveValue('85');
});

test('published V7.0 update fixes calendar conflicts and preserves mixed and Off-Season records',async({page,context,browserName})=>{
  test.setTimeout(120000);
  const commit='f3f2b63bf22b6b793056168b2dbfc203b091fc8f';
  const publishedBlobs={'app.js':'653a9d47ab367f8b91cbe4c05533545855332112','data.js':'e007cf8d2f7b31286e4d18a2ebed49af063e4ed6','index.html':'ea107616543c514aaf2c5e807bcd88aa56b706b3','style.css':'fcfa8319b5e149e1868e8140474fdb6033f90916','sw.js':'d54c8af5939e0557bdc6572381b00547fa0e6ae3','app.webmanifest':blobs['app.webmanifest'],'gridiron-preview.jpg':blobs['gridiron-preview.jpg'],'release-notes.json':'dd000c1d6eb4209150dfd89a6b67aab0d3f2aa97'};
  const files=Object.keys(publishedBlobs),oldFiles=Object.fromEntries(files.map(f=>{
    const b=process.env.GRIDIRON_V70_DIR?fs.readFileSync(path.join(process.env.GRIDIRON_V70_DIR,f)):execFileSync('git',['show',commit+':'+f],{maxBuffer:5*1024*1024});
    expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(publishedBlobs[f]);return [f,b];
  })),newFiles=Object.fromEntries(files.map(f=>[f,fs.readFileSync(f)]));
  const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.jpg':'image/jpeg'};
  let published=oldFiles,offline=false;
  const server=createServer((req,res)=>{if(offline){req.socket.destroy();return;}const f=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(!published[f]){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':types[path.extname(f)],'Cache-Control':'no-store'});res.end(published[f]);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await open(page,'http://127.0.0.1:'+server.address().port+'/');
    await expect(page.locator('.brand small')).toHaveText('Football Performance · V7.0');
    const end=Date.UTC(2026,11,15,12);
    const log={'1|in|0|w0':{d:true},'1|0|2|0':{w:'80',r:'5',d:true},'2|0|w0':{d:true},'2|0|2|0':{w:'85',r:'8',d:true}};
    const plans={'1':{version:1,phase:'in',game:'none',team:[2,4],extra:false},'2':{version:1,phase:'off',game:'unset',team:[0,4],extra:false}};
    const fixture={phase:'off',week:2,day:0,log,mx:{},mass:100,sound:false,dur:{'1|in|0':600},sessions:[{key:'1|in|0',start:end-600000,end,seconds:600,report:{sets:1,reps:5,volume:400,mass:100,met:5,recommendedMet:5,density:40,performanceScore:2,kcal:33}}],weekPlans:plans,teamDays:[0,4]};
    await page.evaluate(s=>localStorage.setItem('rb-plan-v1',JSON.stringify(s)),fixture);
    await page.reload();await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await nav(page,'train').click();await expect(page.locator('#days [data-day="0"]')).toContainText('Mo');
    const original=await backup(page);
    published=newFiles;await (await setting(page,'checkUpdate')).click();
    await expect(page.locator('#applyUpdate')).toBeEnabled({timeout:20000});await page.locator('#applyUpdate').click();
    await expect(page.locator('.brand small')).toHaveText('Football Performance · V'+JSON.parse(fs.readFileSync('release-notes.json','utf8')).version,{timeout:20000});
    await nav(page,'train').click();
    const calendar=()=>page.locator('#days [data-day]').evaluateAll(nodes=>nodes.map(e=>e.firstChild.textContent.trim()));
    expect(await calendar()).not.toContain('Mo');expect(await calendar()).not.toContain('Fr');
    expect((await state(page)).log).toEqual(log);expect((await state(page)).sessions).toEqual(fixture.sessions);
    await restore(page,original);await nav(page,'train').click();expect(await calendar()).not.toContain('Mo');
    await planner(page);await page.locator('[data-team-day="0"]').uncheck();expect(await calendar()).toEqual(['Mo','Di','Do','Sa']);
    const fixed=await backup(page);expect(JSON.parse(fixed).weekPlans['2'].offGymDays).toEqual([0,1,3,5]);
    await restore(page,fixed);await nav(page,'train').click();expect(await calendar()).toEqual(['Mo','Di','Do','Sa']);expect((await state(page)).log).toEqual(log);
    offline=true;if(browserName!=='webkit')await context.setOffline(true);
    expect(await page.evaluate(()=>fetch('/no-cache-test',{cache:'no-store'}).then(()=>false,()=>true))).toBe(true);
    await page.reload();await nav(page,'train').click();expect(await calendar()).toEqual(['Mo','Di','Do','Sa']);await expect(input(page,'2|0|2|0','w')).toHaveValue('85');
  }finally{if(browserName!=='webkit')await context.setOffline(false);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});


test('Get Started is concise, explains season and weekly planning, and links to setup and training',async({page})=>{
  await open(page);
  const guide=page.locator('#getStarted');
  await guide.locator('summary').click();
  await expect(guide.locator('ol > li')).toHaveCount(5);
  for(const label of ['Off-Season (4 Einheiten)','Pre-Season (3)','In-Season (bis zu 2)','Mannschaftstraining','Samstag, Sonntag, Spielfrei oder Noch nicht geplant','Die Gym-Tage passen sich automatisch an','Backup exportieren'])await expect(guide).toContainText(label);
  const words=(await guide.locator('.guide-content').innerText()).trim().split(/\s+/).length;
  expect(words).toBeLessThan(250);
  await expect(guide).not.toContainText('Vorgabe: 102 kg');
  const before=await state(page);
  await guide.getByRole('button',{name:'Setup öffnen'}).click();await expect(page.locator('#settings')).toBeVisible();
  await nav(page,'home').click();
  if(!await guide.locator('.guide-content').isVisible())await guide.locator('summary').click();
  await guide.getByRole('button',{name:'Zum Training'}).click();await expect(page.locator('#train')).toBeVisible();
  await planner(page);await expect(page.locator('#weekGame')).toBeVisible();await expect(page.locator('[data-team-day]')).toHaveCount(7);
  const after=await state(page);expect(after.log).toEqual(before.log);expect(after.sessions).toEqual(before.sessions);
});
