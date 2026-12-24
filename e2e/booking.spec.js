const { test, expect, open } = require('./helpers.js');

test('booking leave lowers the balance, and removing it can be undone', async ({ page }) => {
  await open(page);
  await expect(page.locator('#f-now')).toHaveText('40 h');
  await page.fill('#bk-start', '2027-01-15'); // Friday
  await page.fill('#bk-end', '2027-01-20'); // Wednesday, after a weekend and MLK Day
  await expect(page.locator('#bk-check')).toContainText('24 h');
  await expect(page.locator('#bk-check')).toContainText('Balance after Jan 20: 20 h'); // 40 + 4 - 24
  await expect(page.locator('#bk-check')).toContainText('Also off: Maya');
  await page.click('#bk-save');
  await expect(page.locator('#f-booked')).toHaveText('24 h');

  await page.reload(); // saved in the browser
  await expect(page.locator('#f-booked')).toHaveText('24 h');

  await page.getByRole('button', { name: 'Remove Jan 15' }).click();
  await expect(page.locator('#f-booked')).toHaveText('0 h');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#f-booked')).toHaveText('24 h');
});

test('editing a booking replaces it', async ({ page }) => {
  await open(page);
  await page.fill('#bk-start', '2027-02-01');
  await page.click('#bk-save');
  await page.getByRole('button', { name: 'Edit Feb 1' }).click();
  await page.selectOption('#bk-part', 'half');
  await page.click('#bk-save');
  await expect(page.locator('#mine li')).toHaveCount(1);
  await expect(page.locator('#f-booked')).toHaveText('4 h');
});

test('a half-typed year does not freeze or change the page', async ({ page }) => {
  await open(page);
  await page.fill('#bk-end', '2027-02-03');
  await page.evaluate(() => {
    const el = document.getElementById('bk-start');
    el.value = '0002-02-01';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#bk-check')).toContainText('Pick dates');
  await expect(page.locator('#tl-title')).toContainText('January 2027');
});
