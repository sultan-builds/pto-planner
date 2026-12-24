// Tests for pto-core.js. Run with: npm test   (uses Node's built-in test runner)
const test = require('node:test');
const assert = require('node:assert/strict');
const PTO = require('../pto-core.js');

const ALL_HOLIDAYS = PTO.HOL.map(([key]) => key);
// A policy with every federal holiday, unless a test overrides part of it.
const policy = (extra = {}) => ({ ...PTO.DEFAULT_POLICY, holidays: ALL_HOLIDAYS, ...extra });
const calcFor = (extra, today = new Date(2026, 11, 14)) => PTO.makeCalc(policy(extra), today);
const leave = (start, end, part = 'full', type = 'pto', hours = 4) => ({ start, end, part, type, hours });

test('holidays: fixed and floating dates', () => {
  const c = calcFor();
  assert.equal(c.holidayName('2026-11-26'), 'Thanksgiving'); // 4th Thursday of November
  assert.equal(c.holidayName('2026-05-25'), 'Memorial Day'); // last Monday of May
  assert.equal(c.holidayName('2027-01-18'), 'Martin Luther King Jr. Day'); // 3rd Monday of January
  assert.equal(c.holidayName('2026-09-07'), 'Labor Day'); // 1st Monday of September
  assert.equal(c.holidayName('2026-11-19'), null); // a normal Thursday
});

test('holidays: weekend dates move to Friday or Monday', () => {
  const c = calcFor();
  assert.equal(c.holidayName('2026-07-03'), 'Independence Day'); // July 4 2026 is a Saturday
  assert.equal(c.holidayName('2026-07-04'), null);
  assert.equal(c.holidayName('2027-12-24'), 'Christmas Day'); // Dec 25 2027 is a Saturday
  assert.equal(c.holidayName('2027-12-31'), "New Year's Day"); // Jan 1 2028 is a Saturday: observed the year before
  assert.equal(c.holidayName('2028-01-01'), null);
  assert.equal(c.holidayName('2034-07-04'), 'Independence Day'); // a Tuesday: stays put
});

test('holidays: only the ones the company observes', () => {
  const c = calcFor({ holidays: ['thanksgiving'] });
  assert.equal(c.holidayName('2026-11-26'), 'Thanksgiving');
  assert.equal(c.holidayName('2026-12-25'), null);
  assert.equal(c.isWork('2026-12-25'), true);
});

test('holidays: work for any year, not only the years around today', () => {
  const c = calcFor();
  assert.equal(c.holidayName('2035-11-22'), 'Thanksgiving');
  assert.equal(c.holidayName('2010-11-25'), 'Thanksgiving');
});

test('holidays: upcoming list is sorted and starts on the given date', () => {
  const c = calcFor({ holidays: ['christmas', 'newyear', 'mlk'] });
  assert.deepEqual(c.upcomingHolidays('2026-12-14', 3), [
    '2026-12-25 Christmas Day',
    "2027-01-01 New Year's Day",
    '2027-01-18 Martin Luther King Jr. Day',
  ]);
});

test('isWork: weekends and holidays are not work days', () => {
  const c = calcFor();
  assert.equal(c.isWork('2026-12-14'), true); // Monday
  assert.equal(c.isWork('2026-12-19'), false); // Saturday
  assert.equal(c.isWork('2026-12-20'), false); // Sunday
  assert.equal(c.isWork('2026-12-25'), false); // Christmas
});

test('hoursMap: full, half and set-hours days', () => {
  const c = calcFor({ hoursPerDay: 8 });
  assert.deepEqual(c.hoursMap([leave('2026-12-14', '2026-12-15')]), { '2026-12-14': 8, '2026-12-15': 8 });
  assert.deepEqual(c.hoursMap([leave('2026-12-14', '2026-12-14', 'half')]), { '2026-12-14': 4 });
  assert.deepEqual(c.hoursMap([leave('2026-12-14', '2026-12-14', 'hours', 'pto', 3)]), { '2026-12-14': 3 });
  assert.deepEqual(calcFor({ hoursPerDay: 7.5 }).hoursMap([leave('2026-12-14', '2026-12-14', 'half')]), {
    '2026-12-14': 3.75,
  });
});

test('hoursMap: weekends and holidays cost nothing', () => {
  const c = calcFor();
  // Mon Dec 21 to Mon Dec 28 2026: 5 work days (Christmas Fri and the weekend are free)
  const map = c.hoursMap([leave('2026-12-21', '2026-12-28')]);
  assert.deepEqual(Object.keys(map), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28']);
});

test('hoursMap: sick and other leave are left out when counting PTO', () => {
  const c = calcFor();
  const list = [
    leave('2026-12-14', '2026-12-14', 'full', 'sick'),
    leave('2026-12-15', '2026-12-15', 'full', 'oth'),
    leave('2026-12-16', '2026-12-16'),
  ];
  assert.deepEqual(c.hoursMap(list, 'pto'), { '2026-12-16': 8 });
  assert.equal(Object.keys(c.hoursMap(list)).length, 3);
});

// A person with no leave, starting on a Friday that counts as their last payday.
const person = (extra = {}) => ({ balance: 10, asOf: '2027-01-08', accrual: '', leave: [], ...extra });

test('simulate: biweekly accrual adds one amount every 14 days', () => {
  const c = calcFor({ freq: 'biweekly', accrual: 5, cap: 0 });
  // Paydays after Jan 8: Jan 22, Feb 5, Feb 19, Mar 5 (8 weeks)
  assert.equal(c.simulate(person(), '2027-03-05').bal, 30);
  assert.equal(c.simulate(person(), '2027-03-04').bal, 25);
});

test('simulate: weekly, semimonthly and monthly paydays', () => {
  assert.equal(calcFor({ freq: 'weekly', accrual: 2, cap: 0 }).simulate(person(), '2027-02-05').bal, 18); // 4 Fridays
  // Semimonthly: Jan 15, Jan 31, Feb 15, Feb 28
  assert.equal(calcFor({ freq: 'semimonthly', accrual: 3, cap: 0 }).simulate(person(), '2027-02-28').bal, 22);
  // Monthly: last day of Jan, Feb and Mar
  assert.equal(calcFor({ freq: 'monthly', accrual: 4, cap: 0 }).simulate(person(), '2027-03-31').bal, 22);
});

test('simulate: the cap stops the balance growing', () => {
  const c = calcFor({ freq: 'weekly', accrual: 5, cap: 20 });
  assert.equal(c.simulate(person({ balance: 18 }), '2027-03-31').bal, 20);
});

test('simulate: carryover cuts the balance when the leave year starts', () => {
  const c = calcFor({ freq: 'monthly', accrual: 0, cap: 0, carry: 40, yearStart: 1 });
  const p = person({ balance: 100, asOf: '2027-12-01' });
  assert.equal(c.simulate(p, '2027-12-31').bal, 100);
  assert.equal(c.simulate(p, '2028-01-01').bal, 40);
  // Blank carryover means everything carries over
  assert.equal(
    calcFor({ freq: 'monthly', accrual: 0, cap: 0, carry: '' }).simulate(p, '2028-01-01').bal,
    100,
  );
  // A July leave year cuts on July 1 instead
  const july = calcFor({ freq: 'monthly', accrual: 0, cap: 0, carry: 40, yearStart: 7 });
  assert.equal(july.simulate(person({ balance: 100, asOf: '2027-06-01' }), '2027-07-01').bal, 40);
});

test('simulate: booked PTO lowers the balance and the low point is reported', () => {
  const c = calcFor({ freq: 'monthly', accrual: 8, cap: 0, hoursPerDay: 8 });
  // Mon Feb 1 to Fri Feb 12 2027: 10 work days = 80 h, then +8 on Feb 28
  const p = person({ balance: 16, asOf: '2027-01-31', leave: [leave('2027-02-01', '2027-02-12')] });
  const r = c.simulate(p, '2027-02-28');
  assert.equal(r.bal, -56);
  assert.deepEqual(r.low, { v: -64, d: '2027-02-12' });
  assert.equal(r.months['2027-02'], -56);
});

test('simulate: a request being drafted counts like booked leave', () => {
  const c = calcFor({ freq: 'monthly', accrual: 0, cap: 0 });
  const p = person({ balance: 40 });
  assert.equal(c.simulate(p, '2027-01-31', leave('2027-01-11', '2027-01-12')).bal, 24);
});

test('simulate: a personal accrual overrides the team rate', () => {
  const c = calcFor({ freq: 'monthly', accrual: 4, cap: 0 });
  assert.equal(c.accrualOf(person()), 4);
  assert.equal(c.accrualOf(person({ accrual: 6 })), 6);
  assert.equal(c.accrualOf(person({ accrual: 0 })), 0);
  assert.equal(c.simulate(person({ accrual: 6 }), '2027-01-31').bal, 16);
});

test('lowPoint: checks leave booked after the leave year ends', () => {
  // Today Dec 14 2026, leave year ends Dec 31. A June 2027 request must still be checked.
  const c = calcFor({ freq: 'monthly', accrual: 0, cap: 0, carry: '', hoursPerDay: 8 });
  const p = person({ balance: 16, asOf: '2026-12-14' });
  const low = c.lowPoint(p, leave('2027-06-07', '2027-06-11')); // 5 days = 40 h
  assert.deepEqual(low, { v: -24, d: '2027-06-11' });
  // Without a request it only looks to the end of the leave year
  assert.deepEqual(c.lowPoint(p), { v: 16, d: '2026-12-15' });
});

test('yearEnd: last day of the current leave year', () => {
  assert.equal(calcFor({ yearStart: 1 }, new Date(2026, 11, 14)).yearEnd(), '2026-12-31');
  assert.equal(calcFor({ yearStart: 7 }, new Date(2026, 11, 14)).yearEnd(), '2027-06-30');
  assert.equal(calcFor({ yearStart: 7 }, new Date(2027, 2, 1)).yearEnd(), '2027-06-30');
  assert.equal(calcFor({ yearStart: 1 }, new Date(2027, 0, 1)).yearEnd(), '2027-12-31');
});

// ---------- calendar export ----------
const NOW = new Date(Date.UTC(2026, 11, 15, 9, 30, 0)); // fixed DTSTAMP for the tests

test('toICS: a valid calendar with one all-day event per booking', () => {
  const ics = PTO.toICS([{ id: 'a1', ...leave('2027-03-08', '2027-03-10') }], NOW);
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-2), 'END:VCALENDAR');
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'every line ends with CRLF');
  assert.ok(lines.includes('UID:a1@pto-planner'));
  assert.ok(lines.includes('DTSTAMP:20261215T093000Z'));
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270308'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270311')); // end is the day after the last day
  assert.ok(lines.includes('SUMMARY:PTO'));
});

test('toICS: end date crosses months and years correctly', () => {
  const ics = PTO.toICS([{ id: 'b', ...leave('2027-12-30', '2027-12-31') }], NOW);
  assert.ok(ics.includes('DTEND;VALUE=DATE:20280101'));
});

test('toICS: titles show the leave type and part of the day', () => {
  assert.equal(PTO.leaveTitle(leave('2027-01-04', '2027-01-04', 'half')), 'PTO (half day)');
  assert.equal(PTO.leaveTitle(leave('2027-01-04', '2027-01-04', 'hours', 'pto', 3)), 'PTO (3 h a day)');
  assert.equal(PTO.leaveTitle(leave('2027-01-04', '2027-01-04', 'full', 'sick')), 'Sick leave');
  assert.equal(PTO.leaveTitle({ ...leave('2027-01-04', '2027-01-04'), note: 'Trip' }), 'PTO · Trip');
});

test('toICS: special characters in notes are escaped', () => {
  const ics = PTO.toICS(
    [{ id: 'c', ...leave('2027-01-04', '2027-01-04'), note: 'Paris, France; back\\Monday' }],
    NOW,
  );
  assert.ok(ics.includes('SUMMARY:PTO · Paris\\, France\\; back\\\\Monday'));
});

test('toICS: long lines are folded to 75 characters', () => {
  const ics = PTO.toICS([{ id: 'd', ...leave('2027-01-04', '2027-01-04'), note: 'x'.repeat(120) }], NOW);
  for (const line of ics.split('\r\n')) assert.ok(line.length <= 75, `too long: ${line.length}`);
  // Unfolding (joining continuation lines) gives the full title back
  assert.ok(ics.replace(/\r\n /g, '').includes('SUMMARY:PTO · ' + 'x'.repeat(120)));
});

test('toICS: no bookings still gives a valid empty calendar', () => {
  const ics = PTO.toICS([], NOW);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(!ics.includes('BEGIN:VEVENT'));
});

// ---------- backup ----------
const TEAM = [
  {
    id: 'me',
    balance: 64,
    asOf: '2026-12-01',
    accrual: '',
    leave: [{ id: 'x', ...leave('2027-03-08', '2027-03-10'), note: 'Trip' }],
  },
  { id: 'p1', balance: 12.5, asOf: '2026-12-01', accrual: 6, leave: [] },
];
const backupText = (change = (b) => b) =>
  JSON.stringify(change(PTO.makeBackup(TEAM, policy({ cap: 120 }), NOW)));

test('backup: a saved backup reads back the same team and policy', () => {
  const b = PTO.makeBackup(TEAM, policy({ cap: 120 }), NOW);
  assert.equal(b.app, 'pto-planner');
  assert.equal(b.version, 2);
  assert.equal(b.exportedAt, '2026-12-15T09:30:00.000Z');
  const r = PTO.readBackup(backupText());
  assert.deepEqual(r.people, TEAM);
  assert.equal(r.policy.cap, 120);
  assert.deepEqual(r.policy.holidays, ALL_HOLIDAYS);
});

test('backup: files that are not backups are refused with a clear message', () => {
  assert.throws(() => PTO.readBackup('not json'), /not JSON/);
  assert.throws(() => PTO.readBackup('{"people":[]}'), /not a PTO planner backup/);
  assert.throws(() => PTO.readBackup(backupText((b) => ({ ...b, version: 3 }))), /newer version/);
  assert.throws(() => PTO.readBackup(backupText((b) => ({ ...b, people: 'x' }))), /no team/);
});

test('backup: bad bookings are refused and say which one', () => {
  const withLeave = (e) => backupText((b) => ({ ...b, people: [{ ...TEAM[0], leave: [e] }] }));
  assert.throws(
    () => PTO.readBackup(withLeave(leave('2027-02-30', '2027-03-01'))),
    /Person 1, booking 1 has an invalid date/,
  );
  assert.throws(() => PTO.readBackup(withLeave(leave('2027-03-10', '2027-03-08'))), /ends before it starts/);
  assert.throws(
    () => PTO.readBackup(withLeave(leave('2027-03-08', '2027-03-08', 'full', 'vacation'))),
    /unknown type/,
  );
  assert.throws(
    () => PTO.readBackup(withLeave(leave('2027-03-08', '2027-03-08', 'hours', 'pto', 0))),
    /needs a number of hours/,
  );
});

test('backup: bad people and policies are refused', () => {
  assert.throws(
    () => PTO.readBackup(backupText((b) => ({ ...b, people: [{ ...TEAM[0], balance: 'lots' }] }))),
    /no valid balance/,
  );
  assert.throws(
    () => PTO.readBackup(backupText((b) => ({ ...b, people: [{ ...TEAM[0], id: '' }] }))),
    /has no id/,
  );
  assert.throws(
    () => PTO.readBackup(backupText((b) => ({ ...b, policy: { ...b.policy, freq: 'daily' } }))),
    /pay frequency/,
  );
});

test('backup: missing policy fields use defaults and unknown holidays are dropped', () => {
  const r = PTO.readBackup(
    backupText((b) => ({ ...b, policy: { freq: 'monthly', holidays: ['christmas', 'easter'] } })),
  );
  assert.equal(r.policy.freq, 'monthly');
  assert.equal(r.policy.hoursPerDay, PTO.DEFAULT_POLICY.hoursPerDay);
  assert.deepEqual(r.policy.holidays, ['christmas']);
});

test('backup: long notes are cut to 80 characters', () => {
  const r = PTO.readBackup(
    backupText((b) => ({
      ...b,
      people: [{ ...TEAM[0], leave: [{ ...leave('2027-03-08', '2027-03-08'), note: 'y'.repeat(200) }] }],
    })),
  );
  assert.equal(r.people[0].leave[0].note.length, 80);
});

// ---------- editing bookings ----------
test('upsertLeave: replaces the booking with the same id, in the same place', () => {
  const list = [
    { id: 'a', ...leave('2027-01-04', '2027-01-04') },
    { id: 'b', ...leave('2027-02-01', '2027-02-05') },
    { id: 'c', ...leave('2027-03-01', '2027-03-01') },
  ];
  const edited = { id: 'b', ...leave('2027-02-08', '2027-02-09', 'half'), note: 'Moved' };
  const out = PTO.upsertLeave(list, edited);
  assert.deepEqual(
    out.map((e) => e.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(out[1], edited);
  assert.equal(list[1].start, '2027-02-01', 'the original list is not changed (needed for Undo)');
});

test('upsertLeave: a booking with a new id is added at the end', () => {
  const out = PTO.upsertLeave([{ id: 'a', ...leave('2027-01-04', '2027-01-04') }], {
    id: 'z',
    ...leave('2027-05-03', '2027-05-03'),
  });
  assert.deepEqual(
    out.map((e) => e.id),
    ['a', 'z'],
  );
  assert.deepEqual(
    PTO.upsertLeave(undefined, { id: 'z' }).map((e) => e.id),
    ['z'],
  );
});

test('backup: version 1 files, without the newer fields, still load', () => {
  const old = {
    app: 'pto-planner',
    version: 1,
    policy: { freq: 'weekly', accrual: 2, cap: 100, carry: 40, hoursPerDay: 8, yearStart: 1, holidays: [] },
    people: TEAM,
  };
  const r = PTO.readBackup(JSON.stringify(old));
  assert.deepEqual(r.people, TEAM);
  assert.equal(r.policy.method, 'period');
  assert.equal(r.policy.sickOn, false);
  assert.deepEqual(r.policy.tiers, []);
});

test('backup: the newer fields survive a round trip', () => {
  const p = policy({
    payday: '2027-01-08',
    tiers: [{ years: 3, accrual: 6 }],
    customHolidays: [{ date: '2026-12-24', name: 'Christmas Eve', yearly: true }],
    sickOn: true,
  });
  const people = [{ ...TEAM[0], name: 'Alex', startDate: '2024-02-29', sickBalance: 12 }];
  const r = PTO.readBackup(JSON.stringify(PTO.makeBackup(people, p, NOW)));
  assert.deepEqual(r.people, people);
  assert.deepEqual(r.policy, p);
});

test('backup: bad values in the newer fields are refused', () => {
  const withPolicy = (extra) => backupText((b) => ({ ...b, policy: { ...b.policy, ...extra } }));
  const withPerson = (extra) => backupText((b) => ({ ...b, people: [{ ...TEAM[0], ...extra }] }));
  const cases = [
    [withPolicy({ payday: 'friday' }), /invalid payday/],
    [withPolicy({ method: 'magic' }), /unknown method/],
    [withPolicy({ cap: -5 }), /invalid cap/],
    [withPolicy({ carry: 'some' }), /invalid carry/],
    [withPolicy({ hoursPerDay: 0 }), /invalid hoursPerDay/],
    [withPolicy({ yearStart: 13 }), /invalid yearStart/],
    [withPolicy({ customHolidays: [{ date: '2027-13-01' }] }), /company holiday/],
    [withPolicy({ tiers: [{ years: 0, accrual: 5 }] }), /tenure tier/],
    [withPerson({ asOf: '0001-01-01' }), /"as of" date/],
    [withPerson({ startDate: 'soon' }), /start date/],
    [withPerson({ sickBalance: 'x' }), /sick balance/],
    [withPerson({ accrual: -1 }), /invalid accrual/],
    [backupText((b) => ({ ...b, people: [TEAM[0], TEAM[0]] })), /same id/],
  ];
  for (const [file, message] of cases) assert.throws(() => PTO.readBackup(file), message);
});

// ---------- payday date ----------
test('payday: biweekly paydays follow the real payday, not the "as of" date', () => {
  const c = calcFor({ freq: 'biweekly', payday: '2027-01-15', accrual: 5, cap: 0 });
  // As of Jan 8; paydays are Jan 15 and Jan 29
  assert.equal(c.simulate(person(), '2027-01-14').bal, 10);
  assert.equal(c.simulate(person(), '2027-01-15').bal, 15);
  assert.equal(c.simulate(person(), '2027-01-29').bal, 20);
});

test('payday: a payday in the past or the future gives the same schedule', () => {
  for (const payday of ['2025-01-17', '2027-01-15', '2028-06-30']) {
    const c = calcFor({ freq: 'biweekly', payday, accrual: 5, cap: 0 });
    assert.equal(c.simulate(person(), '2027-01-29').bal, 20, payday);
  }
});

// ---------- accrual by hours worked ----------
test('worked: 1 hour per 30 worked, counted at each payday', () => {
  const c = calcFor({ method: 'worked', perHours: 30, freq: 'weekly', cap: 0, holidays: [] });
  // Jan 9-15 has 5 work days = 40 h worked, so 40 / 30 = 1.33 h
  assert.equal(c.simulate(person({ balance: 0 }), '2027-01-15').bal, 1.33);
  assert.equal(c.simulate(person({ balance: 0 }), '2027-02-05').bal, 5.33); // 160 / 30
});

test('worked: holidays and any kind of time off are not hours worked', () => {
  const c = calcFor({ method: 'worked', perHours: 8, freq: 'weekly', cap: 0, holidays: ['mlk'] });
  assert.equal(c.simulate(person({ balance: 0 }), '2027-01-15').bal, 5);
  const sick = person({ balance: 0, leave: [leave('2027-01-11', '2027-01-11', 'half', 'sick')] });
  assert.equal(c.simulate(sick, '2027-01-15').bal, 4.5);
  // The next week has MLK Day on Monday: 4 days worked
  assert.equal(c.simulate(person({ balance: 0 }), '2027-01-22').bal, 9);
  const zero = calcFor({ method: 'worked', perHours: 0, freq: 'weekly', cap: 0 });
  assert.equal(zero.simulate(person(), '2027-01-22').bal, 10);
});

// ---------- tenure tiers ----------
test('tiers: the rate goes up on the work anniversary', () => {
  const tiers = [
    { years: 5, accrual: 8 },
    { years: 3, accrual: 6 },
  ];
  const c = calcFor({ freq: 'monthly', accrual: 4, cap: 0, tiers });
  const p = person({ startDate: '2024-02-15' });
  assert.equal(c.accrualOf(p, '2027-02-14'), 4);
  assert.equal(c.accrualOf(p, '2027-02-15'), 6);
  assert.equal(c.accrualOf(p, '2029-02-15'), 8);
  assert.equal(c.simulate(p, '2027-02-28').bal, 20); // 10 + 4 in January + 6 in February
});

test('tiers: need a start date, and a personal rate wins', () => {
  const c = calcFor({ accrual: 4, tiers: [{ years: 1, accrual: 9 }] });
  assert.equal(c.accrualOf(person(), '2030-01-01'), 4);
  assert.equal(c.accrualOf(person({ startDate: '2020-01-01', accrual: 5 }), '2030-01-01'), 5);
});

// ---------- company holidays ----------
test('company holidays: yearly and one-off days cost nothing', () => {
  const c = calcFor({
    holidays: ['christmas', 'dayafter'],
    customHolidays: [
      { date: '2020-12-24', name: 'Christmas Eve', yearly: true },
      { date: '2027-05-14', name: 'Company picnic', yearly: false },
      { date: '2024-02-29', name: 'Leap day', yearly: true },
    ],
  });
  assert.equal(c.holidayName('2026-12-24'), 'Christmas Eve');
  assert.equal(c.holidayName('2027-12-24'), 'Christmas Eve');
  assert.equal(c.holidayName('2027-05-14'), 'Company picnic');
  assert.equal(c.holidayName('2028-05-14'), null);
  assert.equal(c.holidayName('2028-02-29'), 'Leap day');
  assert.equal(c.holidayName('2027-03-01'), null);
  assert.equal(c.holidayName('2026-11-27'), 'Day after Thanksgiving');
  assert.deepEqual(Object.keys(c.hoursMap([leave('2026-12-23', '2026-12-25')])), ['2026-12-23']);
});

// ---------- sick balance ----------
test('sick: has its own balance, rate and cap', () => {
  const c = calcFor({
    freq: 'monthly',
    accrual: 8,
    cap: 0,
    sickMethod: 'period',
    sickAccrual: 4,
    sickCap: 14,
  });
  const p = person({
    balance: 40,
    sickBalance: 10,
    leave: [leave('2027-01-11', '2027-01-11', 'full', 'sick')],
  });
  assert.equal(c.simulate(p, '2027-01-11').bal, 40); // PTO is not touched
  assert.equal(c.simulate(p, '2027-01-11', null, 'sick').bal, 2);
  assert.equal(c.simulate(p, '2027-03-31', null, 'sick').bal, 14); // 2 + 4 + 4 + 4
  assert.equal(c.simulate(p, '2027-06-30', null, 'sick').bal, 14); // stays at the cap
  const low = c.lowPoint(
    person({ asOf: '2026-12-01' }),
    leave('2026-12-15', '2026-12-15', 'full', 'sick'),
    'sick',
  );
  assert.deepEqual(low, { v: -8, d: '2026-12-15' });
});

test('sick: its own carryover limit applies at the start of the leave year', () => {
  const c = calcFor({ freq: 'monthly', sickMethod: 'period', sickAccrual: 0, sickCap: 0, sickCarry: 24 });
  const p = person({ asOf: '2027-12-01', sickBalance: 60 });
  assert.equal(c.simulate(p, '2028-01-01', null, 'sick').bal, 24);
});

test('cap: hours someone already has above the cap are kept, but no more are added', () => {
  const c = calcFor({ freq: 'monthly', accrual: 8, cap: 100, carry: '' });
  assert.equal(c.simulate(person({ balance: 120 }), '2027-03-31').bal, 120);
});

// ---------- waiting period ----------
test('waiting period: warns only for PTO on work days before it ends', () => {
  const c = calcFor({ waitDays: 90 });
  const p = person({ startDate: '2027-01-04' });
  assert.equal(c.ptoFrom(p), '2027-04-04');
  assert.equal(c.inWaitingPeriod(p, leave('2027-04-02', '2027-04-06')), true);
  assert.equal(c.inWaitingPeriod(p, leave('2027-04-03', '2027-04-06')), false); // Apr 3 is a Saturday
  assert.equal(c.inWaitingPeriod(p, leave('2027-03-01', '2027-03-01', 'full', 'sick')), false);
  assert.equal(c.ptoFrom(person()), null); // no start date
  assert.equal(calcFor({ waitDays: 0 }).ptoFrom(p), null);
});

// ---------- share links ----------
test('share link: a team survives the round trip, and the text is safe in a URL', () => {
  const people = [{ ...TEAM[0], name: 'Zoë 😀' }];
  const shared = PTO.toShareText('Café team', people, policy());
  assert.match(shared, /^[A-Za-z0-9_-]+$/);
  const r = PTO.fromShareText(shared);
  assert.equal(r.name, 'Café team');
  assert.deepEqual(r.people, people);
  assert.deepEqual(r.policy, policy());
});

test('share link: a damaged link is refused, and a missing name gets a default', () => {
  const shared = PTO.toShareText('', TEAM, policy());
  assert.equal(PTO.fromShareText(shared).name, 'Shared team');
  assert.throws(() => PTO.fromShareText(shared.slice(0, 50)), /damaged/);
  assert.throws(() => PTO.fromShareText('%%%'), /damaged/);
});
