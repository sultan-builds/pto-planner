// PTO planner core: date helpers, US federal holidays and balance maths.
// No page code here, so it can be tested in Node (see tests/) and loaded by index.html.
// Dates are 'YYYY-MM-DD' strings in local time (never toISOString, which shifts to UTC).
(function () {
  // ---------- date helpers ----------
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const P = (s) => {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const r2 = (n) => Math.round(n * 100) / 100;
  const lastOfMonth = (d) => addD(d, 1).getDate() === 1;

  // ---------- US federal holidays ----------
  // nth weekday of a month (wd: 0 = Sunday), last weekday of a month, and the
  // "observed" rule: Saturday moves to Friday, Sunday moves to Monday.
  const nth = (Y, m, wd, n) => {
    const f = new Date(Y, m, 1);
    return new Date(Y, m, 1 + ((wd - f.getDay() + 7) % 7) + (n - 1) * 7);
  };
  const lastWd = (Y, m, wd) => {
    const l = new Date(Y, m + 1, 0);
    return new Date(Y, m, l.getDate() - ((l.getDay() - wd + 7) % 7));
  };
  const obs = (d) => (d.getDay() === 6 ? addD(d, -1) : d.getDay() === 0 ? addD(d, 1) : d);
  const HOL = [
    ['newyear', "New Year's Day", (Y) => obs(new Date(Y, 0, 1))],
    ['mlk', 'Martin Luther King Jr. Day', (Y) => nth(Y, 0, 1, 3)],
    ['presidents', "Presidents' Day", (Y) => nth(Y, 1, 1, 3)],
    ['memorial', 'Memorial Day', (Y) => lastWd(Y, 4, 1)],
    ['juneteenth', 'Juneteenth', (Y) => obs(new Date(Y, 5, 19))],
    ['independence', 'Independence Day', (Y) => obs(new Date(Y, 6, 4))],
    ['labor', 'Labor Day', (Y) => nth(Y, 8, 1, 1)],
    ['columbus', 'Columbus Day', (Y) => nth(Y, 9, 1, 2)],
    ['veterans', 'Veterans Day', (Y) => obs(new Date(Y, 10, 11))],
    ['thanksgiving', 'Thanksgiving', (Y) => nth(Y, 10, 4, 4)],
    ['christmas', 'Christmas Day', (Y) => obs(new Date(Y, 11, 25))],
  ];

  // Common company days off that are not federal holidays.
  const EXTRA_HOL = [['dayafter', 'Day after Thanksgiving', (Y) => addD(nth(Y, 10, 4, 4), 1)]];
  const ALL_HOL = [...HOL, ...EXTRA_HOL];

  const DEFAULT_POLICY = {
    freq: 'biweekly', // weekly | biweekly | semimonthly | monthly
    payday: '', // any real payday; weekly and biweekly paydays are counted from it
    method: 'period', // 'period' = fixed hours each payday, 'worked' = 1 hour per N hours worked
    accrual: 4.62,
    perHours: 30,
    tiers: [], // [{ years: 3, accrual: 6.15 }]: a higher rate after N years at the company
    cap: 200,
    carry: 40,
    hoursPerDay: 8,
    yearStart: 1,
    waitDays: 0, // new hires can't use PTO for this many days
    holidays: ['newyear', 'memorial', 'independence', 'labor', 'thanksgiving', 'christmas'],
    customHolidays: [], // [{ date: '2026-12-24', name: 'Christmas Eve', yearly: true }]
    sickOn: false, // true = sick leave has its own balance
    sickMethod: 'worked',
    sickAccrual: 0,
    sickPerHours: 30,
    sickCap: 40,
    sickCarry: '',
  };

  // Build the calculator for one company policy. `today` is passed in so tests can fix it.
  function makeCalc(policy, today = new Date()) {
    const observed = policy.holidays || [];
    const custom = policy.customHolidays || [];
    const todayIso = iso(today);

    // Holidays from one year's rules, as { 'YYYY-MM-DD': name }. Cached per year.
    // Note: New Year's Day of year Y can be observed on Dec 31 of year Y-1.
    const byYear = {};
    const buildYear = (Y) => {
      const map = {};
      for (const [key, name, dateIn] of ALL_HOL) if (observed.includes(key)) map[iso(dateIn(Y))] = name;
      for (const h of custom) {
        const date = h.yearly ? `${pad(Y)}${h.date.slice(4)}` : h.date;
        // Skip other years' one-off days, and Feb 29 in years that don't have one.
        if (+date.slice(0, 4) === Y && iso(P(date)) === date) map[date] = h.name;
      }
      return map;
    };
    const holidays = (Y) => byYear[Y] || (byYear[Y] = buildYear(Y));
    const holidayName = (s) => {
      const Y = +s.slice(0, 4);
      return holidays(Y)[s] || holidays(Y + 1)[s] || null;
    };
    // Next n observed holidays on or after a date, as ['YYYY-MM-DD Name', ...].
    const upcomingHolidays = (from, n) => {
      const Y = +from.slice(0, 4);
      const all = { ...holidays(Y), ...holidays(Y + 1), ...holidays(Y + 2) };
      return Object.keys(all)
        .filter((s) => s >= from)
        .sort()
        .slice(0, n)
        .map((s) => `${s} ${all[s]}`);
    };
    const isWork = (s) => {
      const d = P(s).getDay();
      return d !== 0 && d !== 6 && !holidayName(s);
    };

    const hpd = () => +policy.hoursPerDay || 8;
    // Hours one leave entry costs on one day: 0 on weekends and holidays.
    const dayHours = (e, s) => {
      if (!isWork(s)) return 0;
      if (e.part === 'half') return hpd() / 2;
      return e.part === 'hours' ? +e.hours || 0 : hpd();
    };
    // { date: hours } for a list of leave entries. type: count only 'pto' or only 'sick';
    // leave it out to count every type.
    function hoursMap(leave, type) {
      const map = {};
      for (const e of leave || []) {
        if (type && e.type !== type) continue;
        for (let d = P(e.start); iso(d) <= e.end; d = addD(d, 1)) {
          const s = iso(d);
          const h = dayHours(e, s);
          if (h) map[s] = (map[s] || 0) + h;
        }
      }
      return map;
    }

    // Weekly and biweekly paydays repeat from the policy's payday, in both directions.
    // Without one, they are counted from the person's "as of" date.
    function isPayday(d, asOf) {
      const f = policy.freq;
      if (f === 'weekly' || f === 'biweekly') {
        const days = Math.round((d - P(policy.payday || asOf)) / 864e5);
        return days % (f === 'weekly' ? 7 : 14) === 0;
      }
      if (f === 'semimonthly') return d.getDate() === 15 || lastOfMonth(d);
      return lastOfMonth(d);
    }

    // ---- tenure ----
    // The date someone reaches N full years (Feb 29 starts count on Mar 1 in short years).
    const anniversary = (start, years) => {
      const d = P(start);
      return iso(new Date(d.getFullYear() + years, d.getMonth(), d.getDate()));
    };
    // PTO hours per payday on a date: the person's own rate, else the highest tenure
    // tier reached by then, else the team rate.
    function accrualOf(p, onDate = todayIso) {
      if (p.accrual !== '' && p.accrual != null) return +p.accrual;
      let rate = +policy.accrual || 0;
      if (p.startDate) {
        const reached = (policy.tiers || [])
          .filter((t) => anniversary(p.startDate, +t.years) <= onDate)
          .sort((a, b) => a.years - b.years);
        if (reached.length) rate = +reached[reached.length - 1].accrual;
      }
      return rate;
    }

    // ---- waiting period ----
    // First day a new hire can use PTO, or null if there is no waiting period to apply.
    const ptoFrom = (p) =>
      p.startDate && +policy.waitDays > 0 ? iso(addD(P(p.startDate), +policy.waitDays)) : null;
    // True if a PTO request has a work day before that date.
    const inWaitingPeriod = (p, req) => {
      const from = ptoFrom(p);
      return !!from && Object.keys(hoursMap([req], 'pto')).some((s) => s < from);
    };

    // The rules of one balance, so PTO and sick leave share the same calculation.
    function rulesFor(p, type) {
      const limit = (v) => (v === '' || v == null ? null : +v);
      if (type === 'sick')
        return {
          start: +p.sickBalance || 0,
          worked: policy.sickMethod === 'worked',
          perHours: +policy.sickPerHours,
          rate: () => +policy.sickAccrual || 0,
          cap: +policy.sickCap || 0,
          carry: limit(policy.sickCarry),
        };
      return {
        start: +p.balance || 0,
        worked: policy.method === 'worked',
        perHours: +policy.perHours,
        rate: (s) => accrualOf(p, s),
        cap: +policy.cap || 0,
        carry: limit(policy.carry),
      };
    }

    // Walk day by day from the "as of" date: paydays add, booked leave subtracts,
    // the cap and the year-start carryover limit cut the balance.
    // Returns the balance on `until`, month-end balances, and the lowest point.
    // type picks the balance: 'pto' (default) or 'sick'.
    function simulate(p, until, extra, type = 'pto') {
      const rules = rulesFor(p, type);
      const leave = [...(p.leave || []), ...(extra ? [extra] : [])];
      const used = hoursMap(leave, type);
      const off = hoursMap(leave); // time off of any type is not time worked
      const asOf = p.asOf || todayIso;
      const months = {};
      let bal = rules.start;
      let low = { v: Infinity, d: null };
      let worked = 0; // hours worked since the last payday
      for (let d = addD(P(asOf), 1); iso(d) <= until; d = addD(d, 1)) {
        const s = iso(d);
        if (d.getDate() === 1 && d.getMonth() + 1 === +policy.yearStart && rules.carry !== null)
          bal = Math.min(bal, rules.carry);
        if (isWork(s)) worked += Math.max(0, hpd() - (off[s] || 0));
        if (isPayday(d, asOf)) {
          let earned = rules.rate(s);
          if (rules.worked) earned = rules.perHours > 0 ? worked / rules.perHours : 0;
          worked = 0;
          // The cap stops new hours; it never takes away hours someone already has.
          if (rules.cap > 0) earned = Math.max(0, Math.min(earned, rules.cap - bal));
          bal += earned;
        }
        if (used[s]) bal -= used[s];
        if (lastOfMonth(d)) months[s.slice(0, 7)] = bal;
        if (bal < low.v) low = { v: bal, d: s };
      }
      return { bal: r2(bal), months, low };
    }

    // Last day of the current leave year.
    const yearEnd = () => {
      const ys = +policy.yearStart - 1;
      let e = new Date(today.getFullYear(), ys, 1);
      if (e <= today) e = new Date(today.getFullYear() + 1, ys, 1);
      return iso(addD(e, -1));
    };

    // Lowest balance from the "as of" date to the end of the leave year, or to the
    // last day of the request if that is later (so leave next year is checked too).
    const lowPoint = (p, extra, type = 'pto') => {
      const ye = yearEnd();
      return simulate(p, extra && extra.end > ye ? extra.end : ye, extra, type).low;
    };

    return {
      holidays,
      holidayName,
      upcomingHolidays,
      isWork,
      hpd,
      dayHours,
      hoursMap,
      isPayday,
      accrualOf,
      ptoFrom,
      inWaitingPeriod,
      simulate,
      yearEnd,
      lowPoint,
    };
  }

  // ---------- calendar export (.ics, the iCalendar format) ----------
  // Google Calendar, Outlook and Apple Calendar all import this plain-text format.
  // Each leave entry becomes one all-day event. Rules from RFC 5545:
  // lines end with CRLF, all-day end dates are exclusive (the day AFTER the last day),
  // and commas, semicolons, backslashes and newlines in text must be escaped.
  const icsText = (s) =>
    String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsDate = (s) => s.replace(/-/g, ''); // '2027-03-08' -> '20270308'
  // Long lines are folded: split at 74 characters, continuation lines start with a space.
  const icsFold = (line) => (line.length <= 74 ? line : line.match(/.{1,73}/g).join('\r\n '));
  const LEAVE_NAMES = { pto: 'PTO', sick: 'Sick leave', oth: 'Time off' };
  function leaveTitle(e) {
    const name = LEAVE_NAMES[e.type] || 'Time off';
    const part = e.part === 'half' ? ' (half day)' : e.part === 'hours' ? ` (${+e.hours || 0} h a day)` : '';
    return name + part + (e.note ? ` · ${e.note}` : '');
  }
  // now: a Date, used for the required DTSTAMP field (passed in so tests are fixed).
  function toICS(leave, now = new Date()) {
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); // UTC: 20261215T093000Z
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//PTO planner//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];
    for (const e of leave || []) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${e.id || e.start + '-' + e.end}@pto-planner`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${icsDate(e.start)}`,
        `DTEND;VALUE=DATE:${icsDate(iso(addD(P(e.end), 1)))}`,
        `SUMMARY:${icsText(leaveTitle(e))}`,
        'TRANSP:OPAQUE',
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  // ---------- editing bookings ----------
  // Returns a new list where the booking with entry.id is replaced by entry (same place
  // in the list). If no booking has that id, entry is added at the end. The input list
  // is not changed, so the old list can be kept for Undo.
  function upsertLeave(list, entry) {
    const out = [...(list || [])],
      i = out.findIndex((e) => e.id === entry.id);
    if (i >= 0) out[i] = entry;
    else out.push(entry);
    return out;
  }

  // ---------- backup (JSON export and import) ----------
  // A backup holds the whole team and the policy. The "app" and "version" fields let
  // readBackup() recognise its own files. Version 2 added names, start dates, sick
  // balances and the newer policy rules; version 1 files still load.
  const BACKUP_VERSION = 2;
  function makeBackup(people, policy, now = new Date()) {
    return { app: 'pto-planner', version: BACKUP_VERSION, exportedAt: now.toISOString(), policy, people };
  }

  // Backups can come from a file or a shared link, so nothing in them is trusted.
  // The year limit also stops a wrong date from making the day-by-day maths run forever.
  const ISO_RE = /^(19|20)\d{2}-\d{2}-\d{2}$/;
  const isDate = (s) => typeof s === 'string' && ISO_RE.test(s) && iso(P(s)) === s; // also rejects 2027-02-30
  const isBlank = (v) => v === '' || v === null || v === undefined;
  const isNum = (v) => !isBlank(v) && ['number', 'string'].includes(typeof v) && Number.isFinite(+v);
  const isAmount = (v) => isNum(v) && +v >= 0;
  const text = (v, max) => String(v || '').slice(0, max);

  function readLeave(e, what, fallbackId) {
    if (!e || !isDate(e.start) || !isDate(e.end)) throw new Error(`${what} has an invalid date.`);
    if (e.end < e.start) throw new Error(`${what} ends before it starts.`);
    if (!['pto', 'sick', 'oth'].includes(e.type)) throw new Error(`${what} has an unknown type.`);
    if (!['full', 'half', 'hours'].includes(e.part)) throw new Error(`${what} has an unknown day part.`);
    if (e.part === 'hours' && !(+e.hours > 0)) throw new Error(`${what} needs a number of hours.`);
    return {
      id: String(e.id || fallbackId),
      start: e.start,
      end: e.end,
      part: e.part,
      hours: +e.hours || 0,
      type: e.type,
      note: text(e.note, 80),
    };
  }

  function readPerson(p, who) {
    if (!p || typeof p.id !== 'string' || !p.id) throw new Error(`${who} has no id.`);
    if (!isNum(p.balance)) throw new Error(`${who} has no valid balance.`);
    if (!isDate(p.asOf)) throw new Error(`${who} has no valid "as of" date.`);
    if (!isBlank(p.accrual) && !isAmount(p.accrual)) throw new Error(`${who} has an invalid accrual.`);
    if (!isBlank(p.startDate) && !isDate(p.startDate)) throw new Error(`${who} has an invalid start date.`);
    if (!isBlank(p.sickBalance) && !isNum(p.sickBalance))
      throw new Error(`${who} has an invalid sick balance.`);
    const person = {
      id: p.id,
      balance: +p.balance,
      asOf: p.asOf,
      accrual: isBlank(p.accrual) ? '' : +p.accrual,
      leave: (Array.isArray(p.leave) ? p.leave : []).map((e, j) =>
        readLeave(e, `${who}, booking ${j + 1}`, `${e?.start}-${j}`),
      ),
    };
    // Optional fields are only added when they are filled in.
    if (p.name) person.name = text(p.name, 40);
    if (!isBlank(p.startDate)) person.startDate = p.startDate;
    if (!isBlank(p.sickBalance)) person.sickBalance = +p.sickBalance;
    return person;
  }

  // Missing policy fields fall back to the defaults; unknown fields and holidays are dropped.
  function readPolicy(raw) {
    const policy = {};
    for (const key of Object.keys(DEFAULT_POLICY)) policy[key] = raw?.[key] ?? DEFAULT_POLICY[key];
    if (!['weekly', 'biweekly', 'semimonthly', 'monthly'].includes(policy.freq))
      throw new Error('The policy has an unknown pay frequency.');
    for (const key of ['method', 'sickMethod'])
      if (!['period', 'worked'].includes(policy[key])) throw new Error(`The policy has an unknown ${key}.`);
    if (policy.payday !== '' && !isDate(policy.payday)) throw new Error('The policy has an invalid payday.');
    const amounts = ['accrual', 'perHours', 'cap', 'waitDays', 'sickAccrual', 'sickPerHours', 'sickCap'];
    for (const key of amounts)
      if (!isAmount(policy[key])) throw new Error(`The policy has an invalid ${key}.`);
      else policy[key] = +policy[key];
    for (const key of ['carry', 'sickCarry'])
      if (policy[key] !== '' && !isAmount(policy[key])) throw new Error(`The policy has an invalid ${key}.`);
      else if (policy[key] !== '') policy[key] = +policy[key];
    if (!(isNum(policy.hoursPerDay) && +policy.hoursPerDay > 0 && +policy.hoursPerDay <= 24))
      throw new Error('The policy has an invalid hoursPerDay.');
    if (!(Number.isInteger(+policy.yearStart) && +policy.yearStart >= 1 && +policy.yearStart <= 12))
      throw new Error('The policy has an invalid yearStart.');
    policy.hoursPerDay = +policy.hoursPerDay;
    policy.yearStart = +policy.yearStart;
    policy.sickOn = policy.sickOn === true;

    const list = (v) => (Array.isArray(v) ? v : []);
    const keys = ALL_HOL.map(([key]) => key);
    policy.holidays = list(policy.holidays).filter((key) => keys.includes(key));
    policy.customHolidays = list(policy.customHolidays).map((h) => {
      if (!h || !isDate(h.date)) throw new Error('A company holiday has an invalid date.');
      return { date: h.date, name: text(h.name, 40) || 'Company holiday', yearly: h.yearly === true };
    });
    policy.tiers = list(policy.tiers).map((t) => {
      if (!t || !(isNum(t.years) && +t.years > 0) || !isAmount(t.accrual))
        throw new Error('A tenure tier is invalid.');
      return { years: +t.years, accrual: +t.accrual };
    });
    return policy;
  }

  // Checks a backup file's text and returns { people, policy } ready to use.
  // Throws an Error with a plain-English message if anything is wrong, so the page can
  // show it and keep the current data. Nothing is half-imported.
  function readBackup(fileText) {
    let data;
    try {
      data = JSON.parse(fileText);
    } catch {
      throw new Error('This file is not a valid backup (it is not JSON).');
    }
    if (!data || data.app !== 'pto-planner') throw new Error('This file is not a PTO planner backup.');
    if (data.version > BACKUP_VERSION)
      throw new Error('This backup was made by a newer version of the planner.');
    if (!Array.isArray(data.people)) throw new Error('The backup has no team in it.');
    const people = data.people.map((p, i) => readPerson(p, `Person ${i + 1}`));
    if (new Set(people.map((p) => p.id)).size !== people.length)
      throw new Error('Two people in the backup have the same id.');
    return { people, policy: readPolicy(data.policy) };
  }

  // ---------- share links ----------
  // A whole team as text that is safe in a web address (base64url). It goes after the #,
  // the part of an address that browsers never send to the server.
  function toShareText(name, people, policy) {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...makeBackup(people, policy), name }));
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // Returns { name, people, policy }, or throws like readBackup().
  function fromShareText(shared) {
    let json;
    try {
      const binary = atob(shared.replace(/-/g, '+').replace(/_/g, '/'));
      json = new TextDecoder().decode(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)));
      JSON.parse(json);
    } catch {
      throw new Error('This link is damaged or incomplete.');
    }
    return { name: text(JSON.parse(json).name, 40) || 'Shared team', ...readBackup(json) };
  }

  const PTO = {
    pad,
    iso,
    P,
    addD,
    r2,
    lastOfMonth,
    nth,
    lastWd,
    obs,
    HOL,
    EXTRA_HOL,
    ALL_HOL,
    isDate,
    DEFAULT_POLICY,
    makeCalc,
    leaveTitle,
    toICS,
    makeBackup,
    readBackup,
    readPolicy,
    toShareText,
    fromShareText,
    upsertLeave,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PTO;
  else globalThis.PTO = PTO;
})();
