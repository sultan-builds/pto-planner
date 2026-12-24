const { test, expect, open } = require('./helpers.js');

test('two teams keep their own data', async ({ page }) => {
  await open(page);
  await page.fill('#team-new', 'Sales team');
  await page.click('#team-add button');
  await expect(page.locator('#team option:checked')).toHaveText('Sales team');
  await expect(page.locator('#f-now')).toHaveText('0 h');
  await page.fill('#person-name', 'Kim');
  await page.click('#person-add button');
  await expect(page.locator('#tl')).toContainText('Kim');

  await page.selectOption('#team', { label: 'Example team' });
  await expect(page.locator('#f-now')).toHaveText('40 h');
  await expect(page.locator('#tl')).not.toContainText('Kim');
  await page.reload();
  await expect(page.locator('#team option')).toHaveText(['Example team', 'Sales team']);
});

test('time off can be booked for someone else', async ({ page }) => {
  await open(page);
  await page.selectOption('#who', { label: 'Maya' });
  await expect(page.locator('#f-now')).toHaveText('20 h');
  await expect(page.locator('#f-booked')).toHaveText('16 h');
  await page.fill('#bk-start', '2027-02-01');
  await page.click('#bk-save');
  await expect(page.locator('#f-booked')).toHaveText('24 h');
  await page.selectOption('#who', { label: 'You' });
  await expect(page.locator('#f-booked')).toHaveText('0 h');
});

test('Undo is dropped when switching person, so it cannot change the wrong one', async ({ page }) => {
  await open(page);
  await page.fill('#bk-start', '2027-02-01');
  await page.click('#bk-save');
  await page.getByRole('button', { name: 'Remove Feb 1' }).click();
  await expect(page.locator('#toast-u')).toBeVisible();
  await page.selectOption('#who', { label: 'Maya' });
  await expect(page.locator('#toast')).toBeHidden();
});

test('deleting a team can be undone', async ({ page }) => {
  await open(page);
  await expect(page.locator('#team-del')).toBeDisabled(); // the last team can't be deleted
  await page.fill('#team-new', 'Sales team');
  await page.click('#team-add button');
  await page.click('#team-del');
  await expect(page.locator('#team option')).toHaveCount(1);
  await page.click('#toast-u');
  await expect(page.locator('#team option')).toHaveCount(2);
});

test('a share link opens the same team in another browser, next to its own teams', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.click('#share');
  await expect(page.locator('#toast-t')).toContainText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain('#team=');

  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.clock.setFixedTime(new Date('2027-01-08T12:00:00'));
  await other.goto(link);
  await expect(other.locator('#f-now')).toHaveText('40 h');
  await expect(other.locator('#tl')).toContainText('Maya');
  await expect(other.locator('#tl')).toContainText('Sender');
  await expect(other.locator('#team option')).toHaveCount(2);
  expect(other.url()).not.toContain('#team'); // a reload must not add it twice
  await other.reload();
  await expect(other.locator('#team option')).toHaveCount(2);
});

test('a damaged share link shows a message and changes nothing', async ({ page }) => {
  await open(page);
  await page.goto('/#team=abc');
  await expect(page.locator('#toast-t')).toContainText('damaged');
  await expect(page.locator('#team option')).toHaveCount(1);
});

test('names and notes from a shared team are shown as text, never run as HTML', async ({ page }) => {
  const evil = '<img src=x onerror=alert(1)>';
  const leave = [
    { id: '"><b>', start: '2027-01-11', end: '2027-01-11', part: 'full', hours: 0, type: 'pto', note: evil },
  ];
  await open(page, { customHolidays: [{ date: '2027-01-12', name: evil, yearly: true }] }, [
    { id: '"><i>', name: evil, balance: 1, asOf: '2027-01-08', accrual: '', leave },
  ]);
  await expect(page.locator('#mine')).toContainText('<img');
  await expect(page.locator('body img')).toHaveCount(0);
});
