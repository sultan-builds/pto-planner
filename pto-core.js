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

  const DEFAULT_POLICY = {
    freq: 'biweekly',
    accrual: 4.62,
    cap: 200,
    carry: 40,
    hoursPerDay: 8,
    yearStart: 1,
    holidays: ['newyear', 'memorial', 'independence', 'labor', 'thanksgiving', 'christmas'],
  };

  // Build the calculator for one company policy. `today` is passed in so tests can fix it.
  function makeCalc(policy, today = new Date()) {
    const observed = policy.holidays || [];
    const todayIso = iso(today);

    // Holidays from one year's rules, as { 'YYYY-MM-DD': name }. Cached per year.
    // Note: New Year's Day of year Y can be observed on Dec 31 of year Y-1.
    const byYear = {};
    const holidays = (Y) =>
      byYear[Y] ||
      (byYear[Y] = Object.fromEntries(
        HOL.filter(([k]) => observed.includes(k)).map(([, name, f]) => [iso(f(Y)), name]),
      ));
    const holidayName = (s) => {
      const Y = +s.slice(0, 4);
      return holidays(Y)[s] || holidays(Y + 1)[s] || null;
    };
    // Next n observed holidays on or after a date, as ['YYYY-MM-DD Name', ...].
    const upcomingHolidays = (from, n) => {
      const Y = +from.slice(0, 4),
        all = { ...holidays(Y), ...holidays(Y + 1), ...holidays(Y + 2) };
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
    const dayHours = (e, s) =>
      !isWork(s) ? 0 : e.part === 'half' ? hpd() / 2 : e.part === 'hours' ? +e.hours || 0 : hpd();
    // { date: hours } for a list of leave entries (onlyPto: skip sick / other).
    function hoursMap(leave, onlyPto) {
      const map = {};
      for (const e of leave || []) {
        if (onlyPto && e.type !== 'pto') continue;
        for (let d = P(e.start); iso(d) <= e.end; d = addD(d, 1)) {
          const s = iso(d);
          const h = dayHours(e, s);
          if (h) map[s] = (map[s] || 0) + h;
        }
      }
      return map;
    }
    // Weekly and biweekly paydays count from the person's "as of" date.
    function isPayday(d, asOf) {
      const f = policy.freq;
      if (f === 'weekly' || f === 'biweekly') {
        const diff = Math.round((d - P(asOf)) / 864e5);
        return diff > 0 && diff % (f === 'weekly' ? 7 : 14) === 0;
      }
      if (f === 'semimonthly') return d.getDate() === 15 || lastOfMonth(d);
      return lastOfMonth(d);
    }
    const accrualOf = (p) => (p.accrual === '' || p.accrual == null ? +policy.accrual || 0 : +p.accrual);

    // Walk day by day from the "as of" date: paydays add, booked PTO subtracts,
    // the cap and the year-start carryover limit cut the balance.
    // Returns the balance on `until`, month-end balances, and the lowest point.
    function simulate(p, until, extra) {
      let bal = +p.balance || 0,
        low = { v: Infinity, d: null };
      const used = hoursMap([...(p.leave || []), ...(extra ? [extra] : [])], true),
        months = {};
      const acc = accrualOf(p),
        cap = +policy.cap || 0,
        carry = policy.carry === '' || policy.carry == null ? null : +policy.carry;
      const asOf = p.asOf || todayIso;
      for (let d = addD(P(asOf), 1); iso(d) <= until; d = addD(d, 1)) {
        const s = iso(d);
        if (d.getDate() === 1 && d.getMonth() + 1 === +policy.yearStart && carry !== null)
          bal = Math.min(bal, carry);
        if (isPayday(d, asOf)) {
          bal += acc;
          if (cap > 0) bal = Math.min(bal, cap);
        }
        if (used[s]) bal -= used[s];
        if (lastOfMonth(d)) months[s.slice(0, 7)] = bal;
        if (bal < low.v) low = { v: bal, d: s };
      }
      return { bal: r2(bal), months, low };
    }
    // Last day of the current leave year.
    const yearEnd = () => {
      const t = today,
        ys = +policy.yearStart - 1;
      let e = new Date(t.getFullYear(), ys, 1);
      if (e <= t) e = new Date(t.getFullYear() + 1, ys, 1);
      return iso(addD(e, -1));
    };

    // Lowest balance from the "as of" date to the end of the leave year, or to the
    // last day of the request if that is later (so leave next year is checked too).
    const lowPoint = (p, extra) => {
      const ye = yearEnd(),
        until = extra && extra.end > ye ? extra.end : ye;
      return simulate(p, until, extra).low;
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
  // readBackup() recognise its own files and, later, upgrade older versions.
  const BACKUP_VERSION = 1;
  function makeBackup(people, policy, now = new Date()) {
    return { app: 'pto-planner', version: BACKUP_VERSION, exportedAt: now.toISOString(), policy, people };
  }

  // Checks a backup file's text and returns { people, policy } ready to use.
  // Throws an Error with a plain-English message if anything is wrong, so the page can
  // show it and keep the current data. Nothing is half-imported.
  const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
  const isDate = (s) => typeof s === 'string' && ISO_RE.test(s) && iso(P(s)) === s; // also rejects 2027-02-30
  const isNum = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(+v);
  function readBackup(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('This file is not a valid backup (it is not JSON).');
    }
    if (!data || data.app !== 'pto-planner') throw new Error('This file is not a PTO planner backup.');
    if (data.version > BACKUP_VERSION)
      throw new Error('This backup was made by a newer version of the planner.');
    if (!Array.isArray(data.people)) throw new Error('The backup has no team in it.');

    const people = data.people.map((p, i) => {
      const who = `Person ${i + 1}`;
      if (!p || typeof p.id !== 'string' || !p.id) throw new Error(`${who} has no id.`);
      if (!isNum(p.balance)) throw new Error(`${who} has no valid balance.`);
      if (!isDate(p.asOf)) throw new Error(`${who} has no valid "as of" date.`);
      if (p.accrual !== '' && p.accrual != null && !isNum(p.accrual))
        throw new Error(`${who} has an invalid accrual.`);
      const leave = (p.leave || []).map((e, j) => {
        const what = `${who}, booking ${j + 1}`;
        if (!isDate(e.start) || !isDate(e.end)) throw new Error(`${what} has an invalid date.`);
        if (e.end < e.start) throw new Error(`${what} ends before it starts.`);
        if (!['pto', 'sick', 'oth'].includes(e.type)) throw new Error(`${what} has an unknown type.`);
        if (!['full', 'half', 'hours'].includes(e.part)) throw new Error(`${what} has an unknown day part.`);
        if (e.part === 'hours' && !(+e.hours > 0)) throw new Error(`${what} needs a number of hours.`);
        return {
          id: String(e.id || `${e.start}-${j}`),
          start: e.start,
          end: e.end,
          part: e.part,
          hours: +e.hours || 0,
          type: e.type,
          note: String(e.note || '').slice(0, 80),
        };
      });
      return {
        id: p.id,
        balance: +p.balance,
        asOf: p.asOf,
        accrual: p.accrual === '' || p.accrual == null ? '' : +p.accrual,
        leave,
      };
    });

    // Missing policy fields fall back to the defaults; unknown holidays are dropped.
    const raw = data.policy || {};
    const policy = { ...DEFAULT_POLICY, ...raw };
    if (!['weekly', 'biweekly', 'semimonthly', 'monthly'].includes(policy.freq))
      throw new Error('The policy has an unknown pay frequency.');
    for (const k of ['accrual', 'cap', 'hoursPerDay', 'yearStart'])
      if (!isNum(policy[k])) throw new Error(`The policy has an invalid ${k}.`);
    const keys = HOL.map(([k]) => k);
    policy.holidays = (Array.isArray(raw.holidays) ? raw.holidays : DEFAULT_POLICY.holidays).filter((k) =>
      keys.includes(k),
    );
    return { people, policy };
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
    DEFAULT_POLICY,
    makeCalc,
    leaveTitle,
    toICS,
    makeBackup,
    readBackup,
    upsertLeave,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PTO;
  else globalThis.PTO = PTO;
})();
