const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
test('rights notice and index controls preserve app metadata and legal access', async ({page}) => {
  await page.goto('/');
  const ack = page.locator('#ackUsage');
  if (await ack.isVisible()) await ack.click();
  await expect(page.locator('head meta[name=robots]')).toHaveAttribute('content','noindex, nofollow');
  await expect(page.locator('head meta[name=tdm-reservation]')).toHaveAttribute('content','1');
  for (const [property,value] of [['og:title','GRIDIRON | Football-Training'],['og:url','https://steffensturm81-ux.github.io/Trannings-App-/'],['og:image','https://steffensturm81-ux.github.io/Trannings-App-/gridiron-preview.jpg']]) {
    await expect(page.locator('meta[property="'+property+'"]')).toHaveAttribute('content',value);
  }
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','app.webmanifest');
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href','gridiron-preview.jpg');
  await page.locator('.bottom-nav [data-view=settings]').click();
  await page.locator('#legalInfo > summary').click();
  await expect(page.locator('#rightsNotice')).toBeVisible();
  await expect(page.locator('#rightsNotice')).toContainText('© 2026 Steffen Sturm');
  await expect(page.locator('#rightsNotice')).toContainText('kostenlos');
  await page.locator('#imprint > summary').click();
  await expect(page.locator('#imprint')).toHaveJSProperty('open',true);
  await expect(page.locator('#legalInfo')).toContainText('Datenschutz & lokale Speicherung');
  await expect(page.locator('#legalInfo')).toContainText('Wichtige Trainings- und Nutzungshinweise');
  await page.locator('#setupUpdates > summary').click();
  await expect(page.locator('#checkUpdate')).toBeEnabled();
  const version=JSON.parse(fs.readFileSync('release-notes.json','utf8')).version;
  await expect(page.locator('.brand small')).toContainText('V'+version);
  await expect(page.locator('#setupUpdates > summary')).toContainText('V'+version);
  expect(fs.readFileSync('sw.js','utf8')).toContain('gridiron-v'+version.replaceAll('.','-')+'-');
});
test('ignore rules protect local files without excluding source or tests', () => {
  const ignored=['.env','backend/.env.local','secrets/token.json','server.key','node_modules/example/index.js','test-results/result.json','playwright-report/index.html','local-data/user.json','database/.local/data.db','example.sqlite','.DS_Store'];
  const allowed=['.env.example','backend/.env.production.example','index.html','app.js','data.js','style.css','sw.js','app.webmanifest','gridiron-preview.jpg','release-notes.json','LICENSE','RELEASES.md','tests/security.spec.js','playwright.config.js','.github/workflows/browser-regression.yml','backend/schema.sql','database/migrations/001.sql'];
  const check=paths=>{try{return execFileSync('git',['check-ignore','--no-index','--',...paths],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean)}catch(e){if(e.status===1)return [];throw e}};
  expect(check(ignored)).toEqual(ignored);
  expect(check(allowed)).toEqual([]);
  expect(fs.readFileSync('LICENSE','utf8')).toContain('keine Open-Source-Lizenz');
  expect(fs.existsSync('robots.txt')).toBe(false);
});
