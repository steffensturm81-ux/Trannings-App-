const { expect, test } = require('@playwright/test');
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('rb-plan-v1') || '{}'));
async function snapshot(page) {
  return page.evaluate(() => {
    const s=JSON.parse(localStorage.getItem('rb-plan-v1')||'{}');
    const el=id=>document.getElementById(id);
    return {running:s.running||null,rest:s.rest||null,log:s.log||{},sessions:s.sessions||[],mass:s.mass??null,
      sessionButton:el('session')?.textContent,sessionTime:el('sessionTime')?.textContent,restTime:el('restTime')?.textContent,
      sessionRect:el('session')?.getBoundingClientRect().toJSON(),visibility:document.visibilityState,reportHidden:el('report')?.hidden,reportExists:Boolean(el('kcal')),
      activeView:[...document.querySelectorAll('main > section')].filter(e=>!e.hidden).map(e=>e.id),
      scrollY:window.scrollY,activeElement:document.activeElement?.id,serviceWorkerControlled:Boolean(navigator.serviceWorker?.controller),
      events:window.__qaEvents||[]};
  });
}
async function diagnostics(page) {
  const consoleErrors=[], dialogs=[], checkpoints=[];
  const install=()=>{window.__qaEvents=[];for(const type of ['pointerdown','pointerup','pointercancel','mousedown','mouseup','click','touchstart','touchend','touchcancel','input','change']) document.addEventListener(type,e=>{
    const t=e.target?.closest?.('button,input,summary,select')||e.target;
    window.__qaEvents.push({type,id:t?.id||'',key:t?.dataset?.k||'',field:t?.dataset?.f||'',text:t?.tagName==='BUTTON'?t.textContent.slice(0,100):'',checked:t?.checked,time:Date.now(),scrollY:window.scrollY,pointerType:e.pointerType||'',trusted:e.isTrusted,x:e.clientX??e.changedTouches?.[0]?.clientX,y:e.clientY??e.changedTouches?.[0]?.clientY});
    if(window.__qaEvents.length>200)window.__qaEvents.shift();
  },true);};
  await page.addInitScript(install);
  await page.evaluate(install);
  page.on('pageerror',e=>consoleErrors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
  // Preserve Playwright's default dismissal behaviour; record unexpected dialogs.
  page.on('dialog',async d=>{dialogs.push({type:d.type(),message:d.message()});await d.dismiss();});
  return {
    async mark(label){const value=await snapshot(page);checkpoints.push({label,...value});console.log('QA checkpoint '+label+' '+JSON.stringify({running:value.running,sessionButton:value.sessionButton,reportExists:value.reportExists,sessionCount:value.sessions.length}));},
    async finish(){let last;try{last=await snapshot(page);}catch(e){last={error:String(e)};}const result={checkpoints,dialogs,consoleErrors,last};await test.info().attach('qa-state-and-events',{body:JSON.stringify(result,null,2),contentType:'application/json'});if(test.info().status!==test.info().expectedStatus)console.log('QA failure diagnostics '+JSON.stringify(result));}
  };
}
async function activateSession(page) {
  // Real touch input on touch-enabled profiles; real pointer input on desktop.
  // Never force, dispatch a synthetic DOM event, retry, or bypass actionability.
  const button=page.locator('#session');
  if(test.info().project.use.hasTouch) await button.tap();
  else await button.click();
}
async function startSession(page,diag) {
  await expect(page.locator('#session')).toHaveText('Training starten');
  await diag.mark('before-start');
  await activateSession(page);
  await diag.mark('after-start-input');
  await expect(page.locator('#session'),'session start must update UI').toHaveText('Training beenden');
  await expect.poll(async()=>Boolean((await state(page)).running),'session start must persist').toBe(true);
  await diag.mark('after-start');
  return (await state(page)).running;
}
module.exports={state,diagnostics,startSession,activateSession};
