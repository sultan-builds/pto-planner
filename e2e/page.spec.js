const { AxeBuilder } = require('@axe-core/playwright');
const { test, expect, open } = require('./helpers.js');

for (const theme of ['light', 'dark'])
  test(`no accessibility problems found by axe (${theme})`, async ({ page }) => {
    await open(page, { sickOn: true, tiers: [{ years: 3, accrual: 6 }] });
    await page.selectOption('#theme', theme);
    await page.fill('#bk-start', '2027-01-20'); // shows the clash warning too
    await page.click('#po-custom-add');
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  });

test('the theme choice is remembered', async ({ page }) => {
  await open(page);
  await page.selectOption('#theme', 'dark');
  await page.reload();
  await expect(page.locator('#theme')).toHaveValue('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 18, 23)');
  await page.selectOption('#theme', 'system');
  await page.reload();
  await expect(page.locator('#theme')).toHaveValue('system');
});

test('the calendar works with the keyboard', async ({ page }) => {
  await open(page);
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await page.focus('#tl-print');
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('You, Fri, Jan 8: available');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  expect(await focused()).toBe('Maya, Sun, Jan 31: weekend');
  await page.keyboard.press('PageDown');
  await expect(page.locator('#tl-title')).toContainText('February 2027');
  expect(await focused()).toBe('Maya, Sun, Feb 28: weekend'); // February is shorter
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(page.locator('#bk-start')).toHaveValue('2027-02-01');
  await expect(page.locator('#bk-start')).toBeFocused();
});

test('Esc closes the message', async ({ page }) => {
  await open(page);
  await page.fill('#bk-start', '2027-02-01');
  await page.click('#bk-save');
  await expect(page.locator('#toast')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#toast')).toBeHidden();
});

test('the month prints on one page', async ({ page }) => {
  const team = Array.from({ length: 20 }, (_, i) => ({
    id: `p${i}`,
    name: `Person ${i + 1}`,
    balance: 0,
    asOf: '2027-01-08',
    accrual: '',
    leave: [],
  }));
  await open(page, {}, team);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#tl')).toBeVisible();
  await expect(page.locator('#bk')).toBeHidden();
  await expect(page.locator('header')).toBeHidden();
});

test('the app opens offline after the first visit', async ({ page, context }) => {
  await open(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#f-now')).toHaveText('40 h');
});

test('a backup file restores the team, and a bad file changes nothing', async ({ page }) => {
  await open(page);
  const download = page.waitForEvent('download');
  await page.click('#backup');
  const file = await (await download).path();
  await page.click('#reset');
  await expect(page.locator('#f-now')).not.toHaveText('40 h');
  await page.setInputFiles('#restore-file', file);
  await expect(page.locator('#f-now')).toHaveText('40 h');
  await page.setInputFiles('#restore-file', {
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('nope'),
  });
  await expect(page.locator('#toast-t')).toContainText('Could not restore');
  await expect(page.locator('#f-now')).toHaveText('40 h');
});

test('no sideways scrolling on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, { sickOn: true });
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra).toBeLessThanOrEqual(0);
});
