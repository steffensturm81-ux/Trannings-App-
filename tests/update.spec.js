const { test, expect } = require('@playwright/test');
const { createServer } = require('node:http');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const baseline='97caa36c6e890f18a06063e5ea5604144a0bf415'; // released V6.20
const files=['index.html','app.js','data.js','style.css','sw.js','app.webmanifest','gridiron-preview.jpg','release-notes.json'];
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.jpg':'image/jpeg'};
test('real V6.20 to current update preserves progress and blocks activation during workout', async ({page})=>{
  test.setTimeout(60000);
  const old=Object.fromEntries(files.map(f=>[f,execFileSync('git',['show',baseline+':'+f],{maxBuffer:5*1024*1024})]));
  const current=Object.fromEntries(files.map(f=>[f,fs.readFileSync(path.resolve(f))]));
  let published=old;
  const server=createServer((req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const file=pathname==='/'?'index.html':pathname.slice(1);
    if(!Object.hasOwn(published,file)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(published[file]);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#ackUsage').click();
    await expect(page.locator('.brand small')).toContainText('V6.20');
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.locator('.bottom-nav [data-view=train]').click();
    await page.locator('#warm-0').check();
    await page.locator('#session').click();
    published=current;
    await page.locator('.bottom-nav [data-view=settings]').click();
    await page.locator('#setupUpdates > summary').click();
    await expect(page.locator('#checkUpdate')).toBeEnabled();
    await page.locator('#checkUpdate').click();
    await expect(page.locator('#updateBanner')).toBeVisible({timeout:20000});
    await expect(page.locator('#applyUpdate')).toBeDisabled();
    await page.locator('.bottom-nav [data-view=train]').click();
    page.once('dialog',d=>d.accept());
    await page.locator('#session').click();
    await expect(page.locator('#applyUpdate')).toBeEnabled({timeout:10000});
    await page.locator('#applyUpdate').click();
    await expect(page.locator('#applyUpdate')).toBeHidden({timeout:20000});
    await expect(page.locator('.brand small')).not.toContainText('V6.20');
    await page.locator('.bottom-nav [data-view=train]').click();
    await expect(page.locator('#warm-0')).toBeChecked();
    await expect(page.locator('#session')).toHaveText('Training starten');
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
