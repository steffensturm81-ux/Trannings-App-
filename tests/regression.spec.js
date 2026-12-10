const { test, expect } = require('@playwright/test');
const {state,diagnostics,startSession}=require('./qa-diagnostics.cjs');
const nav = (page, view) => page.locator('.bottom-nav [data-view="'+view+'"]');
test.beforeEach(async ({page}) => {
  await page.goto('/');
  const ack = page.locator('#ackUsage');
  if (await ack.isVisible()) await ack.click();
  await nav(page,'train').click();
});
async function explanation(page) {
  const menu = page.locator('#warmupMenu');
  if (!(await menu.evaluate(e=>e.open))) await menu.locator(':scope > summary').click();
  const inner = menu.locator('.warmup-explanation');
  if (!(await inner.evaluate(e=>e.open))) await inner.locator('summary').click();
  return inner;
}
test('four day-specific explanations and warm-up checklists', async ({page}) => {
  const expected = [/Glute Bridge/, /Armkreisen/, /Push Press/, /Landungen/];
  for (let day=0;day<4;day++) {
    await page.locator('[data-day="'+day+'"]').click();
    await expect(await explanation(page)).toContainText(expected[day]);
    await expect(page.locator('#warmupMenu input[type=checkbox]')).toHaveCount(5);
  }
});
test('warm-up knowledge navigation and source attributes', async ({page}) => {
  await (await explanation(page)).locator('[data-warmup-knowledge]').click();
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#knowledgeWarmup')).toHaveJSProperty('open',true);
  const links=page.locator('#knowledgeWarmup a');
  await expect(links).toHaveCount(3);
  for(const [i,id] of ['19996770','22812375','25694615'].entries()){
    await expect(links.nth(i)).toHaveAttribute('href','https://pubmed.ncbi.nlm.nih.gov/'+id+'/');
    await expect(links.nth(i)).toHaveAttribute('target','_blank');
    await expect(links.nth(i)).toHaveAttribute('rel',/noopener/);
  }
  await nav(page,'train').click();
  await expect(page.locator('#train')).toBeVisible();
});
test('progress isolated by day and week, persists on reload', async ({page}) => {
  await page.locator('[data-day="0"]').click();
  await page.locator('#warm-0').check();
  await expect(page.locator('#warmupCount')).toHaveText('1/5');
  await page.locator('[data-day="1"]').click();
  await expect(page.locator('#warmupCount')).toHaveText('0/5');
  await page.locator('[data-day="0"]').click();
  await expect(page.locator('#warm-0')).toBeChecked();
  await page.locator('[data-week="2"]').click();
  await expect(page.locator('#warmupCount')).toHaveText('0/5');
  await page.locator('[data-week="1"]').click();
  await expect(page.locator('#warm-0')).toBeChecked();
  await page.reload();
  await nav(page,'train').click();
  await expect(page.locator('#warm-0')).toBeChecked();
});
test('season changes and navigation do not erase warm-up progress', async ({page}) => {
  await page.locator('#warm-0').check();
  for(const phase of ['pre','in','off']){
    await page.locator('#quickSeasonPhase').selectOption(phase);
    await expect(page.locator('#warm-0')).toBeChecked();
  }
  for(const view of ['history','settings','home','train']){
    await nav(page,view).click();
    await expect(page.locator('#'+view)).toBeVisible();
  }
  await expect(page.locator('#warm-0')).toBeChecked();
});
test('warm-up completes and collapses',async ({page})=>{
  for(let i=0;i<5;i++) await page.locator('#warm-'+i).check();
  await expect(page.locator('#warmupCount')).toHaveText('5/5');
  await expect(page.locator('#warmupMenu')).toHaveJSProperty('open',false);
});
test('running session survives knowledge navigation',async ({page})=>{
  const diag=await diagnostics(page);
  try {
    const running=await startSession(page,diag);
    await page.locator('#warm-0').check();
    await (await explanation(page)).locator('[data-warmup-knowledge]').click();
    await expect(page.locator('#home')).toBeVisible();
    await diag.mark('knowledge-open');
    expect((await state(page)).running,'session state on home').toEqual(running);
    await nav(page,'train').click();
    await expect(page.locator('#train')).toBeVisible();
    await expect(page.locator('#warm-0')).toBeChecked();
    await expect(page.locator('#session')).toHaveText('Training beenden');
    expect((await state(page)).running,'session state after return').toEqual(running);
    await diag.mark('training-return');
  } finally {await diag.finish();}
});
