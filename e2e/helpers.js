// Shared setup for the browser tests: a fixed date and a fixed team, so numbers never change.
const { test: base, expect } = require('@playwright/test');
const PTO = require('../pto-core.js');

const NOW = new Date('2027-01-08T12:00:00');
const POLICY = {
  ...PTO.DEFAULT_POLICY,
  freq: 'biweekly',
  payday: '2027-01-15',
  accrual: 4,
  cap: 0,
  carry: '',
  holidays: ['mlk'],
};
const PEOPLE = [
  { id: 'me', name: 'You', balance: 40, asOf: '2027-01-08', accrual: '', leave: [] },
  {
    id: 'p1',
    name: 'Maya',
    balance: 20,
    asOf: '2027-01-08',
    accrual: '',
    leave: [
      { id: 'a', start: '2027-01-20', end: '2027-01-21', part: 'full', hours: 0, type: 'pto', note: '' },
    ],
  },
];

const test = base.extend({
  // Every test also fails if the page logs an error.
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // Web fonts are not needed here, and leaving them out keeps the tests offline.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ body: '' }));
    await page.clock.setFixedTime(NOW);
    await use(page);
    expect(errors).toEqual([]);
  },
});

// Open the page with the fixed team already saved in the browser.
async function open(page, policy = {}, people = PEOPLE) {
  await page.goto('/');
  await page.evaluate(
    (data) => {
      localStorage.clear();
      localStorage.setItem('pto-planner-demo-v1', JSON.stringify(data));
    },
    { people, policy: { ...POLICY, ...policy } },
  );
  await page.reload();
}

module.exports = { test, expect, open, PEOPLE, POLICY };
