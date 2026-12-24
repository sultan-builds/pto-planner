const { test, expect, open, PEOPLE } = require('./helpers.js');

test('sick leave can have its own balance', async ({ page }) => {
  await open(page);
  await page.check('#po-sick');
  await page.click('#po-save');
  await page.fill('#me-sick', '16');
  await page.click('#me-save');
  await expect(page.locator('#f-sick')).toHaveText('16 h');
  await page.fill('#bk-start', '2027-01-11');
  await page.selectOption('#bk-type', 'sick');
  await expect(page.locator('#bk-check')).toContainText('Sick balance after Jan 11: 8 h');
  await page.click('#bk-save');
  await expect(page.locator('#f-booked')).toHaveText('0 h'); // no PTO used
});

test('a company day off costs nothing and shows on the calendar', async ({ page }) => {
  await open(page);
  await page.click('#po-custom-add');
  await page.fill('#po-custom [data-k=date]', '2027-01-22');
  await page.fill('#po-custom [data-k=name]', 'Founders Day');
  await page.click('#po-save');
  await expect(page.locator('#po-msg')).toContainText('Saved');
  await expect(page.locator('#tl [title*="Founders Day"]').first()).toBeVisible();
  await page.fill('#bk-start', '2027-01-21');
  await page.fill('#bk-end', '2027-01-22');
  await expect(page.locator('#bk-check .big')).toHaveText('8 h · 1 day');
});

test('tenure tiers and the waiting period use the start date', async ({ page }) => {
  await open(page, { waitDays: 90 });
  await page.fill('#me-start', '2027-01-04');
  await page.click('#me-save');
  await page.fill('#bk-start', '2027-02-01');
  await expect(page.locator('#bk-check')).toContainText('yours starts on Apr 4, 2027');

  await page.click('#po-tier-add');
  await page.fill('#po-tiers [data-k=years]', '3');
  await page.fill('#po-tiers [data-k=accrual]', '6.5');
  await page.click('#po-save');
  await expect(page.locator('#f-acc')).toHaveText('4 h');
  await page.fill('#me-start', '2023-01-04');
  await page.click('#me-save');
  await expect(page.locator('#f-acc')).toHaveText('6.5 h');
});

test('PTO can be earned by hours worked', async ({ page }) => {
  await open(page);
  await page.selectOption('#po-method', 'worked');
  await expect(page.locator('#po-acc')).toBeHidden();
  await page.fill('#po-per', '40');
  await page.click('#po-save');
  await expect(page.locator('#f-acc-l')).toHaveText('Earned per 40 hours worked');
});

test('unsaved policy edits survive a booking', async ({ page }) => {
  await open(page, {}, PEOPLE);
  await page.fill('#po-cap', '123');
  await page.fill('#bk-start', '2027-02-01');
  await page.click('#bk-save');
  await expect(page.locator('#po-cap')).toHaveValue('123');
});
