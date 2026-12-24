// PTO planner page: rendering, events and saving. The maths is in pto-core.js.
{
  // ---------- small helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  // Date helpers, holidays and balance maths live in pto-core.js (tested in tests/).
  const { iso, P, addD, r2, ALL_HOL } = PTO;
  const today = () => iso(new Date());
  const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const fmtD = (s) => {
    const d = P(s);
    return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
  };

  // ---------- calculator for the current policy ----------
  // Rebuilt with newCalc() whenever the team policy changes.
  let calc = null;
  const newCalc = () => {
    calc = PTO.makeCalc(S.policy);
  };

  // ---------- state ----------
  const DEFAULT_POLICY = PTO.DEFAULT_POLICY;
  const S = {
    mode: 'demo',
    policy: { ...DEFAULT_POLICY },
    people: [],
    me: 'me',
    names: {},
    canAdmin: true,
    month: null,
    last: null,
  };

  // Example team for signed-out visitors and copies-to-be (saved only in this browser, see saveLocal).
  function demoPeople() {
    const t = new Date(),
      m = (dOff, len, type = 'pto', part = 'full') => {
        let s = addD(t, dOff);
        while (s.getDay() === 0 || s.getDay() === 6) s = addD(s, 1);
        return {
          id: Math.random().toString(36).slice(2),
          start: iso(s),
          end: iso(addD(s, len)),
          part,
          hours: 4,
          type,
          note: '',
        };
      };
    const asOf = iso(addD(t, -20));
    return [
      { id: 'me', name: 'You', balance: 64, asOf, accrual: '', leave: [m(9, 2, 'pto'), m(40, 4, 'pto')] },
      { id: 'p1', name: 'Maya', balance: 90, asOf, accrual: '', leave: [m(8, 4, 'pto'), m(33, 0, 'sick')] },
      {
        id: 'p2',
        name: 'Jordan',
        balance: 40,
        asOf,
        accrual: '',
        leave: [m(2, 0, 'pto', 'half'), m(20, 6, 'pto')],
      },
      { id: 'p3', name: 'Priya', balance: 120, asOf, accrual: '', leave: [m(14, 1, 'oth'), m(45, 3, 'pto')] },
      {
        id: 'p4',
        name: 'Sam',
        balance: 22,
        asOf,
        accrual: '',
        leave: [m(27, 0, 'sick'), m(10, 0, 'pto', 'half')],
      },
    ];
  }
  const DEMO_NAMES = { me: 'You', p1: 'Maya', p2: 'Jordan', p3: 'Priya', p4: 'Sam' };

  const meP = () =>
    S.people.find((p) => p.id === S.me) || { id: S.me, balance: 0, asOf: today(), accrual: '', leave: [] };
  // Live data: names come from Claude profiles. Saved in this browser: the name is on the person.
  const nameOf = (id) => {
    if (S.mode === 'live') return id === S.me ? 'You' : S.names[id] || 'Teammate';
    return S.people.find((p) => p.id === id)?.name || DEMO_NAMES[id] || 'Teammate';
  };

  // ---------- balance maths ----------
  const hpd = () => calc.hpd();
  const hoursMap = (leave, type) => calc.hoursMap(leave, type);
  const accrualOf = (p) => calc.accrualOf(p);
  const simulate = (p, until, extra, type) => calc.simulate(p, until, extra, type);
  const sum = (map) => Object.values(map).reduce((total, h) => total + h, 0);
  const yearEnd = () => calc.yearEnd();
  const fmtH = (h) => {
    const d = r2(h / hpd());
    return `${r2(h)} h · ${d} day${d === 1 ? '' : 's'}`;
  };

  // ---------- header figures ----------
  function renderFigs() {
    const p = meP(),
      t = today(),
      ye = yearEnd();
    const now = simulate(p, t),
      end = simulate(p, ye);
    const ahead = Object.entries(hoursMap(p.leave, 'pto'))
      .filter(([s]) => s > t)
      .reduce((a, [, h]) => a + h, 0);
    $('f-now').textContent = `${r2(now.bal)} h`;
    $('f-ye').textContent = `${r2(end.bal)} h`;
    $('f-ye-l').textContent = `On ${fmtD(ye)}, after booked time off`;
    $('f-booked').textContent = `${r2(ahead)} h`;
    $('f-acc').textContent = `${r2(accrualOf(p))} h`;
    const fq = {
      weekly: 'Earned each weekly payday',
      biweekly: 'Earned every two weeks',
      semimonthly: 'Earned twice a month',
      monthly: 'Earned each month',
    };
    $('f-acc-l').textContent = fq[S.policy.freq] || 'Earned each payday';
    if (S.policy.method === 'worked') {
      $('f-acc').textContent = '1 h';
      $('f-acc-l').textContent = `Earned per ${S.policy.perHours} hours worked`;
    }
    $('f-sick-w').classList.toggle('hide', !S.policy.sickOn);
    $('f-sick-w').parentElement.classList.toggle('five', S.policy.sickOn);
    if (S.policy.sickOn) $('f-sick').textContent = `${simulate(p, t, null, 'sick').bal} h`;
  }

  // ---------- timeline ----------
  function pending() {
    // the request being drafted in the form, if dates are set
    const s = $('bk-start').value,
      e = $('bk-end').value || s;
    // While a year is being typed the field briefly holds dates like 0002-03-01: ignore those,
    // and anything longer than a year, so the day-by-day maths stays fast.
    if (!PTO.isDate(s) || !PTO.isDate(e) || e < s || (P(e) - P(s)) / 864e5 > 366) return null;
    return {
      start: s,
      end: e,
      part: $('bk-part').value,
      hours: +$('bk-hours').value || 0,
      type: $('bk-type').value,
      note: $('bk-note').value.trim(),
    };
  }
  const dayName = (s) =>
    P(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const spot = { row: 0, day: new Date().getDate() - 1 }; // the calendar cell that Tab goes to
  function placeSpot(focus) {
    $('tl').querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    const cell = $('tl').rows[spot.row + 1]?.cells[spot.day + 1];
    cell?.setAttribute('tabindex', '0');
    if (focus) cell?.focus();
  }
  function renderTimeline() {
    const m = S.month,
      Y = m.getFullYear(),
      M = m.getMonth(),
      n = new Date(Y, M + 1, 0).getDate(),
      t = today();
    $('tl-title').textContent = `Who's off in ${MONTHS[M]} ${Y}`;
    const days = Array.from({ length: n }, (_, i) => iso(new Date(Y, M, i + 1)));
    const req = pending(),
      reqDays = req ? hoursMap([req]) : {};
    const head = `<tr><th class="nm" scope="col">Team</th>${days
      .map((s) => {
        const d = P(s);
        return `<th scope="col" class="${s === t ? 'td' : ''}" aria-label="${dayName(s)}${s === t ? ', today' : ''}">${'SMTWTFS'[d.getDay()]}<br>${d.getDate()}</th>`;
      })
      .join('')}</tr>`;
    const ppl = [...S.people].sort((a, b) =>
      a.id === S.me ? -1 : b.id === S.me ? 1 : nameOf(a.id).localeCompare(nameOf(b.id)),
    );
    if (!ppl.some((p) => p.id === S.me)) ppl.unshift(meP());
    const rows = ppl
      .map((p) => {
        const byDay = {};
        for (const e of p.leave || [])
          for (let d = P(e.start); iso(d) <= e.end; d = addD(d, 1)) {
            const s = iso(d);
            if (calc.isWork(s)) byDay[s] = e;
          }
        const who = nameOf(p.id);
        // One day of one person: a CSS class, a hover text, and a label for screen readers.
        const cell = (s) => {
          const d = P(s).getDay(),
            e = byDay[s],
            holiday = calc.holidayName(s);
          let cls = '',
            what = 'available',
            tip = '';
          if (d === 0 || d === 6) [cls, what] = ['w', 'weekend'];
          else if (holiday) [cls, what, tip] = ['h', holiday, holiday];
          else if (e) {
            const clash = p.id !== S.me && reqDays[s];
            what = { pto: 'PTO', sick: 'Sick', oth: 'Other' }[e.type] || 'Off';
            if (e.part === 'half') what += ', half day';
            if (e.part === 'hours') what += `, ${e.hours} h`;
            if (e.note) what += ' · ' + e.note;
            tip = `${who}: ${what}`;
            if (clash) what += ', clashes with your request';
            cls = `${e.type}${e.part !== 'full' ? ' half' : ''}${clash ? ' clash' : ''}`;
          }
          return `<td class="c ${esc(cls)}" tabindex="-1" data-day="${s}" aria-label="${esc(`${who}, ${dayName(s)}: ${what}`)}"${tip ? ` title="${esc(tip)}"` : ''}></td>`;
        };
        return `<tr${p.id === S.me ? ' class="me"' : ''}><th scope="row" class="nm" title="${esc(who)}">${esc(who)}</th>${days.map(cell).join('')}</tr>`;
      })
      .join('');
    const hadFocus = $('tl').contains(document.activeElement);
    $('tl').innerHTML = head + rows;
    // Tab reaches one cell only; the arrow keys move it (see "calendar keyboard use").
    spot.row = Math.min(spot.row, ppl.length - 1);
    spot.day = Math.min(spot.day, n - 1);
    placeSpot(hadFocus);
  }

  // ---------- booking form check ----------
  let editing = null; // id of the booking being edited, or null when adding a new one
  // My data without the booking being edited: the form's draft replaces it in the check.
  const meForCheck = () => {
    const p = meP();
    return editing ? { ...p, leave: (p.leave || []).filter((e) => e.id !== editing) } : p;
  };
  function renderCheck() {
    const req = pending(),
      box = $('bk-check');
    $('bk-hours-w').classList.toggle('hide', $('bk-part').value !== 'hours');
    if (!req) {
      box.innerHTML =
        '<p class="note">Pick dates to see the cost, your balance after, and who else is off.</p>';
      return;
    }
    const cost = sum(hoursMap([req]));
    const p = meForCheck();
    // Which balance the request uses: PTO, the separate sick balance, or none.
    const type = req.type === 'sick' && S.policy.sickOn ? 'sick' : 'pto';
    const uses = req.type === type;
    const after = simulate(p, req.end, req, type);
    const low = calc.lowPoint(p, req, type);
    const clashes = [];
    const reqDays = hoursMap([req]);
    for (const o of S.people)
      if (o.id !== S.me) {
        const ds = Object.keys(hoursMap(o.leave)).filter((s) => reqDays[s]);
        if (ds.length)
          clashes.push(
            `${nameOf(o.id)} (${ds.length === 1 ? fmtD(ds[0]) : fmtD(ds[0]) + '–' + fmtD(ds[ds.length - 1])})`,
          );
      }
    const label = type === 'sick' ? 'Sick balance' : 'Balance';
    let h = `<p class="note">This request uses</p><p class="big">${uses ? fmtH(cost) : '0 h of PTO'}</p>`;
    if (!uses)
      h += `<p class="note">${req.type === 'sick' ? 'Sick' : 'Other'} time shows on the calendar but doesn't use PTO here.</p>`;
    h += `<p>${label} after ${fmtD(req.end)}: <b class="${after.bal < 0 ? 'warn' : ''}">${after.bal} h</b></p>`;
    if (calc.inWaitingPeriod(p, req))
      h += `<p class="warn">New hires can't use PTO yet: yours starts on ${fmtD(calc.ptoFrom(p))}, ${calc.ptoFrom(p).slice(0, 4)}.</p>`;
    if (low.v < 0)
      h += `<p class="warn">Your ${type === 'sick' ? 'sick ' : ''}balance goes below zero on ${fmtD(low.d)} (${r2(low.v)} h). Ask your manager whether ${type === 'sick' ? 'a negative balance' : 'negative PTO'} is allowed.</p>`;
    h += clashes.length
      ? `<p class="warn">Also off: ${esc(clashes.join(', '))}</p>`
      : `<p>No one else is off on these days.</p>`;
    if (!cost && uses) h += `<p class="note">These dates are weekends or company holidays.</p>`;
    box.innerHTML = h;
  }

  // ---------- balance bars + my list ----------
  function renderBars() {
    const p = meP(),
      t = new Date(),
      until = iso(new Date(t.getFullYear(), t.getMonth() + 12, 0));
    const sim = simulate(p, until),
      rows = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(t.getFullYear(), t.getMonth() + i, 1);
      const k = iso(d).slice(0, 7);
      if (k in sim.months) rows.push([d, sim.months[k]]);
    }
    const cap = +S.policy.cap || 0,
      max = Math.max(cap, ...rows.map((r) => Math.abs(r[1])), 1);
    $('bars-note').textContent =
      `Balance at the end of each month, including time you've booked.${cap ? ` Cap: ${cap} h.` : ''}`;
    $('bars').innerHTML =
      rows
        .map(
          ([d, v]) =>
            `<div class="r${v < 0 ? ' neg' : ''}"><span>${MONTHS[d.getMonth()].slice(0, 3)} ’${String(d.getFullYear()).slice(2)}</span><div class="t"><div class="f" style="width:${Math.min(100, (Math.abs(v) / max) * 100).toFixed(1)}%"></div></div><span class="v">${r2(v)} h</span></div>`,
        )
        .join('') || '<p class="note">Set your starting balance below.</p>';
    const t0 = today(),
      list = [...(p.leave || [])].sort((a, b) => a.start.localeCompare(b.start));
    const col = { pto: 'var(--pru)', sick: 'var(--sick)', oth: 'var(--oth)' };
    for (const id of ['ics', 'ics-note']) $(id).classList.toggle('hide', !list.length);
    if (editing && !list.some((e) => e.id === editing)) stopEditing();
    $('mine').innerHTML = list.length
      ? list
          .map((e) => {
            const h = sum(hoursMap([e]));
            return `<li${e.id === editing ? ' class="editing"' : ''}><span class="dot" style="background:${col[e.type] || col.oth}"></span><div><b>${fmtD(e.start)}${e.end !== e.start ? ' – ' + fmtD(e.end) : ''}</b>${e.end < t0 ? ' <span class="note">(past)</span>' : ''}<br><span class="note">${e.type === 'pto' ? r2(h) + ' h PTO' : e.type === 'sick' ? r2(h) + ' h sick' : 'Other'}${e.note ? ' · ' + esc(e.note) : ''}</span></div><button data-edit="${esc(e.id)}" aria-label="Edit ${esc(fmtD(e.start))}">Edit</button><button data-del="${esc(e.id)}" aria-label="Remove ${esc(fmtD(e.start))}">Remove</button></li>`;
          })
          .join('')
      : '<li><div class="note">Nothing booked yet. Pick dates in the form above.</div></li>';
  }

  // ---------- settings forms ----------
  // Forms with unsaved edits are left alone when the page is redrawn.
  const unsaved = { me: false, po: false };
  // [input id, policy field] for the plain policy inputs.
  const POLICY_FIELDS = [
    ['po-freq', 'freq'],
    ['po-payday', 'payday'],
    ['po-method', 'method'],
    ['po-acc', 'accrual'],
    ['po-per', 'perHours'],
    ['po-cap', 'cap'],
    ['po-carry', 'carry'],
    ['po-hpd', 'hoursPerDay'],
    ['po-ys', 'yearStart'],
    ['po-wait', 'waitDays'],
    ['po-smethod', 'sickMethod'],
    ['po-sacc', 'sickAccrual'],
    ['po-sper', 'sickPerHours'],
    ['po-scap', 'sickCap'],
    ['po-scarry', 'sickCarry'],
  ];
  let lineNo = 0; // gives each added line's inputs their own ids
  const REMOVE = '<button type="button" data-remove>Remove</button></div>';
  function tierLine(t = { years: '', accrual: '' }) {
    const n = ++lineNo;
    return `<div class="line"><div><label for="ty-${n}">After (years)</label><input type="number" id="ty-${n}" data-k="years" min="0.5" step="0.5" required value="${esc(t.years)}"></div>
      <div><label for="ta-${n}">Hours each payday</label><input type="number" id="ta-${n}" data-k="accrual" min="0" step="0.01" required value="${esc(t.accrual)}"></div>${REMOVE}`;
  }
  function customLine(h = { date: '', name: '', yearly: true }) {
    const n = ++lineNo;
    return `<div class="line"><div><label for="cd-${n}">Date</label><input type="date" id="cd-${n}" data-k="date" min="2000-01-01" max="2099-12-31" required value="${esc(h.date)}"></div>
      <div><label for="cn-${n}">Name</label><input id="cn-${n}" data-k="name" maxlength="40" required value="${esc(h.name)}"></div>
      <label class="tick"><input type="checkbox" data-k="yearly"${h.yearly ? ' checked' : ''}>Every year</label>${REMOVE}`;
  }
  // Read a list of lines back as objects, for example [{ years: '3', accrual: '6' }].
  const readLines = (id) =>
    [...$(id).querySelectorAll('.line')].map((line) =>
      Object.fromEntries(
        [...line.querySelectorAll('[data-k]')].map((el) => [
          el.dataset.k,
          el.type === 'checkbox' ? el.checked : el.value,
        ]),
      ),
    );

  // Show only the policy fields that matter for the chosen options.
  function showPolicyFields() {
    const show = (id, on) => $(id).classList.toggle('hide', !on);
    show('po-payday-w', ['weekly', 'biweekly'].includes($('po-freq').value));
    show('po-acc-w', $('po-method').value === 'period');
    show('po-tiers-w', $('po-method').value === 'period');
    show('po-per-w', $('po-method').value === 'worked');
    show('po-sick-w', $('po-sick').checked);
    show('po-sacc-w', $('po-smethod').value === 'period');
    show('po-sper-w', $('po-smethod').value === 'worked');
  }

  function fillForms() {
    const p = meP(),
      po = S.policy;
    if (!unsaved.me) {
      $('me-name').value = p.name || '';
      $('me-bal').value = p.balance;
      $('me-asof').value = p.asOf || today();
      $('me-acc').value = p.accrual ?? '';
      $('me-start').value = p.startDate ?? '';
      $('me-sick').value = p.sickBalance ?? '';
    }
    $('me-sick-w').classList.toggle('hide', !po.sickOn);
    if (!unsaved.po) {
      for (const [id, field] of POLICY_FIELDS) $(id).value = po[field] ?? '';
      $('po-sick').checked = po.sickOn;
      $('po-hols').innerHTML = ALL_HOL.map(
        ([k, name]) =>
          `<label><input type="checkbox" id="ph-${k}" value="${k}"${po.holidays.includes(k) ? ' checked' : ''}>${esc(name)}</label>`,
      ).join('');
      $('po-tiers').innerHTML = po.tiers.map((t) => tierLine(t)).join('');
      $('po-custom').innerHTML = po.customHolidays.map((h) => customLine(h)).join('');
      showPolicyFields();
    }
    for (const el of $('po').querySelectorAll('input,select,button')) el.disabled = !S.canAdmin;
    $('po-note').textContent = S.canAdmin
      ? "US law doesn't require paid vacation, so every company sets its own rules. Enter yours here."
      : 'Only the page owner and editors can change the team policy.';
  }

  function renderAll() {
    renderFigs();
    renderTimeline();
    renderCheck();
    renderBars();
    fillForms();
    renderChips();
    renderTeams();
  }

  // ---------- saving ----------
  let db = null,
    user = null,
    chain = Promise.resolve();
  const queue = (fn) => (chain = chain.then(fn, fn));
  async function saveMe(next) {
    // next: the full person, as mine() returns it
    const i = S.people.findIndex((p) => p.id === S.me);
    if (i >= 0) S.people[i] = { ...next, id: S.me };
    else S.people.push({ ...next, id: S.me });
    renderAll();
    if (S.mode !== 'live') {
      saveLocal();
      return true;
    }
    const body = { ...next };
    delete body.id; // the id is already the document's name
    try {
      await queue(() => db.doc('people/' + S.me).set(body));
      return true;
    } catch (e) {
      toast(
        e?.code === 'quota_exceeded'
          ? 'Storage is full; remove old entries.'
          : 'Could not save. Check your connection and try again.',
      );
      return false;
    }
  }
  // A copy of my data that is safe to change (with the required fields filled in).
  const mine = () => {
    const p = meP();
    return {
      ...p,
      balance: p.balance ?? 0,
      asOf: p.asOf || today(),
      accrual: p.accrual ?? '',
      leave: [...(p.leave || [])],
    };
  };

  let undoFn = null,
    toastT = 0;
  function toast(msg, undo) {
    $('toast-t').textContent = msg;
    undoFn = undo || null;
    $('toast-u').classList.toggle('hide', !undo);
    $('toast').style.display = 'flex';
    startToastTimer();
  }
  function hideToast() {
    clearTimeout(toastT);
    $('toast').style.display = 'none';
    undoFn = null;
  }
  // The message closes by itself, but not while the mouse or the keyboard is on it.
  function startToastTimer() {
    clearTimeout(toastT);
    toastT = setTimeout(() => {
      if ($('toast').matches(':hover, :focus-within')) startToastTimer();
      else hideToast();
    }, 6000);
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') hideToast();
  });

  // ---------- Ask Claude ----------
  let sample = null,
    askCtl = null;
  function renderChips() {
    const t = new Date(),
      nm = new Date(t.getFullYear(), t.getMonth() + 2, 1);
    let mon = nm;
    while (mon.getDay() !== 1) mon = addD(mon, 1);
    const qs = [
      `Can I take ${fmtD(iso(mon))}–${fmtD(iso(addD(mon, 4)))} off?`,
      `How much PTO will I have on ${fmtD(yearEnd())}?`,
      `Will I lose hours to the cap or carryover limit?`,
      `Which week next month has the fewest people off?`,
    ];
    $('chips').innerHTML = qs
      .map((q) => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`)
      .join('');
  }
  function askContext() {
    const p = meP(),
      t = today(),
      sim = simulate(p, iso(new Date(new Date().getFullYear(), new Date().getMonth() + 13, 0)));
    const hol = calc.upcomingHolidays(t, 12);
    return {
      today: t,
      hoursPerDay: hpd(),
      policy: S.policy,
      leaveYearEnds: yearEnd(),
      me: {
        balanceToday: simulate(p, t).bal,
        startingBalance: p.balance,
        asOf: p.asOf,
        accrualPerPayday: accrualOf(p),
        startDate: p.startDate || null,
        sickBalanceToday: S.policy.sickOn ? simulate(p, t, null, 'sick').bal : null,
        leave: p.leave,
        projectedEndOfMonth: sim.months,
      },
      team: S.people
        .filter((o) => o.id !== S.me)
        .map((o) => ({
          name: nameOf(o.id),
          leave: (o.leave || [])
            .filter((e) => e.end >= t)
            .map((e) => ({ start: e.start, end: e.end, part: e.part, type: e.type })),
        })),
      companyHolidays: hol,
    };
  }
  async function ask(q) {
    q = q.trim();
    if (!q || !sample) return;
    askCtl?.abort();
    askCtl = new AbortController();
    const out = $('ask-out');
    out.textContent = 'Thinking…';
    $('ask-go').disabled = true;
    const prompt = `You help one employee plan paid time off with a team PTO planner for a US company.
Answer the question using only the data below. Be brief: at most 120 words, plain sentences, no headings or markdown.
Give hours and days (one day = ${hpd()} hours). Booked PTO already counts in the projections. Balances follow the company policy given; US federal law does not require paid vacation. If the question is about legal rights such as state paid sick leave, say rules differ by state and suggest checking the state labor department. If the data can't answer it, say what to enter in the planner.
DATA:
${JSON.stringify(askContext())}
QUESTION: ${q}`;
    try {
      const r = await sample(prompt, {
        signal: askCtl.signal,
        cache: false,
        onText: ({ text }) => {
          out.textContent = text;
        },
      });
      out.textContent = r.text || 'No answer came back. Try asking again.';
    } catch (e) {
      if (e?.name === 'AbortError') return;
      out.textContent =
        e?.code === 'rate_limited'
          ? 'Too many questions for now. Try again in a minute.'
          : e?.code === 'not_granted'
            ? 'Asking Claude is not available in this view.'
            : 'Something went wrong asking Claude. Try again.';
      if (e?.code === 'not_granted') $('ask-sec').classList.add('hide');
    } finally {
      $('ask-go').disabled = false;
    }
  }

  // ---------- events ----------
  for (const id of ['bk-start', 'bk-end', 'bk-part', 'bk-hours', 'bk-type'])
    $(id).addEventListener('input', () => {
      if (id === 'bk-start' && PTO.isDate($('bk-start').value)) {
        if (!$('bk-end').value || $('bk-end').value < $('bk-start').value)
          $('bk-end').value = $('bk-start').value;
        const d = P($('bk-start').value);
        S.month = new Date(d.getFullYear(), d.getMonth(), 1);
      }
      renderTimeline();
      renderCheck();
    });
  $('bk').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const req = pending();
    if (!req) {
      $('bk-check').innerHTML = '<p class="warn">Choose a first day, and a last day on or after it.</p>';
      return;
    }
    if (req.part === 'hours' && !(req.hours > 0)) {
      $('bk-check').innerHTML = '<p class="warn">Enter how many hours per day.</p>';
      return;
    }
    const before = mine(),
      next = mine(),
      wasEditing = editing;
    // Editing keeps the booking's id, so upsertLeave replaces it; a new booking gets a new id.
    req.id = editing || Math.random().toString(36).slice(2, 10);
    next.leave = PTO.upsertLeave(next.leave, req);
    $('bk-save').disabled = true;
    const ok = await saveMe(next);
    $('bk-save').disabled = false;
    if (!ok) return;
    stopEditing();
    renderAll();
    const when = `${fmtD(req.start)}${req.end !== req.start ? '–' + fmtD(req.end) : ''}`;
    if (wasEditing) toast(`Updated to ${when}.`, () => saveMe(before));
    else toast(`Added ${when}.`);
  });
  // Fill the form with a booking and switch it to edit mode.
  function startEditing(id) {
    const e = (meP().leave || []).find((x) => x.id === id);
    if (!e) return;
    editing = id;
    $('bk-start').value = e.start;
    $('bk-end').value = e.end;
    $('bk-part').value = e.part;
    $('bk-hours').value = e.hours || 4;
    $('bk-type').value = e.type;
    $('bk-note').value = e.note || '';
    $('bk-title').textContent = 'Edit time off';
    $('bk-save').textContent = 'Save changes';
    $('bk-cancel').classList.remove('hide');
    $('bk').classList.add('editing');
    const d = P(e.start);
    S.month = new Date(d.getFullYear(), d.getMonth(), 1);
    renderAll();
    $('bk').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('bk-start').focus({ preventScroll: true });
  }
  // Back to "add a new booking", with an empty form.
  function stopEditing() {
    editing = null;
    for (const id of ['bk-start', 'bk-end', 'bk-note']) $(id).value = '';
    $('bk-part').value = 'full';
    $('bk-type').value = 'pto';
    $('bk-title').textContent = 'Book time off';
    $('bk-save').textContent = 'Add to calendar';
    $('bk-cancel').classList.add('hide');
    $('bk').classList.remove('editing');
  }
  $('bk-cancel').addEventListener('click', () => {
    stopEditing();
    renderAll();
  });
  $('mine').addEventListener('click', async (ev) => {
    const editId = ev.target.closest('[data-edit]')?.dataset.edit;
    if (editId) {
      startEditing(editId);
      return;
    }
    const id = ev.target.closest('[data-del]')?.dataset.del;
    if (!id) return;
    const before = mine(),
      next = mine();
    next.leave = next.leave.filter((e) => e.id !== id);
    if (await saveMe(next)) toast('Time off removed.', () => saveMe(before));
  });
  // Save text as a file: the browser downloads it with the given name.
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000); // free the memory once the download has started
  }
  // Calendar export: the .ics text is built in pto-core.js.
  $('ics').addEventListener('click', () => {
    download('my-time-off.ics', PTO.toICS(meP().leave), 'text/calendar');
    toast('Calendar file downloaded. Open it to add your time off to your calendar.');
  });
  $('toast-u').addEventListener('click', () => {
    const undo = undoFn;
    hideToast();
    undo?.();
  });
  $('me').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const next = mine();
    next.balance = r2(+$('me-bal').value || 0);
    next.asOf = $('me-asof').value || today();
    next.accrual = $('me-acc').value === '' ? '' : r2(+$('me-acc').value);
    if (S.mode !== 'live') next.name = $('me-name').value.trim() || nameOf(S.me);
    // Optional fields are left out when empty.
    delete next.startDate;
    if ($('me-start').value) next.startDate = $('me-start').value;
    if (S.policy.sickOn) next.sickBalance = r2(+$('me-sick').value || 0);
    unsaved.me = false;
    $('me-msg').textContent = (await saveMe(next))
      ? S.mode === 'live'
        ? 'Saved.'
        : 'Saved in this browser.'
      : '';
  });
  $('po').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const raw = Object.fromEntries(POLICY_FIELDS.map(([id, field]) => [field, $(id).value]));
    raw.sickOn = $('po-sick').checked;
    raw.holidays = [...$('po-hols').querySelectorAll('input:checked')].map((i) => i.value);
    raw.tiers = readLines('po-tiers');
    raw.customHolidays = readLines('po-custom');
    // Same checks as for a backup file; empty numbers become 0.
    for (const field of ['accrual', 'perHours', 'cap', 'waitDays', 'sickAccrual', 'sickPerHours', 'sickCap'])
      raw[field] = +raw[field] || 0;
    let next;
    try {
      next = PTO.readPolicy(raw);
    } catch (e) {
      $('po-msg').textContent = e.message;
      return;
    }
    unsaved.po = false;
    S.policy = next;
    newCalc();
    renderAll();
    if (S.mode !== 'live') {
      saveLocal();
      $('po-msg').textContent = 'Saved in this browser.';
      return;
    }
    try {
      await queue(() => db.doc('team/policy').set(next));
      $('po-msg').textContent = 'Saved for the whole team.';
    } catch {
      $('po-msg').textContent = 'Could not save. Only the owner and editors can change the policy.';
    }
  });
  // Mark a form as having unsaved edits, and update which policy fields are shown.
  for (const id of ['me', 'po']) $(id).addEventListener('input', () => (unsaved[id] = true));
  $('po').addEventListener('input', showPolicyFields);
  $('po').addEventListener('click', (ev) => {
    const add = { 'po-tier-add': ['po-tiers', tierLine], 'po-custom-add': ['po-custom', customLine] }[
      ev.target.id
    ];
    if (add) {
      const [id, line] = add;
      $(id).insertAdjacentHTML('beforeend', line());
      $(id).lastElementChild.querySelector('input').focus();
      unsaved.po = true;
    } else if (ev.target.closest('[data-remove]')) {
      ev.target.closest('.line').remove();
      unsaved.po = true;
    }
  });
  const goToMonth = (d) => {
    S.month = new Date(d.getFullYear(), d.getMonth(), 1);
    renderTimeline();
  };
  const moveMonth = (n) => goToMonth(new Date(S.month.getFullYear(), S.month.getMonth() + n, 1));
  $('tl-prev').addEventListener('click', () => moveMonth(-1));
  $('tl-next').addEventListener('click', () => moveMonth(1));
  $('tl-today').addEventListener('click', () => goToMonth(new Date()));
  $('tl-print').addEventListener('click', () => window.print());

  // ---------- calendar keyboard use ----------
  // Choosing a day (click or Enter) puts it in the booking form.
  function chooseDay(cell) {
    $('bk-start').value = cell.dataset.day;
    if (!editing || $('bk-end').value < cell.dataset.day) $('bk-end').value = cell.dataset.day;
    $('bk-start').dispatchEvent(new Event('input', { bubbles: true }));
    $('bk-start').focus({ preventScroll: true });
    $('bk').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  $('tl').addEventListener('click', (ev) => {
    const cell = ev.target.closest('[data-day]');
    if (cell) chooseDay(cell);
  });
  $('tl').addEventListener('keydown', (ev) => {
    const cell = ev.target.closest('[data-day]');
    if (!cell || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const lastRow = $('tl').rows.length - 2,
      lastDay = $('tl').rows[0].cells.length - 2;
    const moves = {
      ArrowLeft: () => (spot.day = Math.max(0, spot.day - 1)),
      ArrowRight: () => (spot.day = Math.min(lastDay, spot.day + 1)),
      ArrowUp: () => (spot.row = Math.max(0, spot.row - 1)),
      ArrowDown: () => (spot.row = Math.min(lastRow, spot.row + 1)),
      Home: () => (spot.day = 0),
      End: () => (spot.day = lastDay),
      PageUp: () => moveMonth(-1),
      PageDown: () => moveMonth(1),
      Enter: () => chooseDay(cell),
      ' ': () => chooseDay(cell),
    };
    const move = moves[ev.key];
    if (!move) return;
    ev.preventDefault();
    move();
    if (ev.key !== 'Enter' && ev.key !== ' ') placeSpot(true);
  });
  $('ask').addEventListener('submit', (ev) => {
    ev.preventDefault();
    ask($('ask-q').value);
  });
  $('chips').addEventListener('click', (ev) => {
    const q = ev.target.closest('[data-q]')?.dataset.q;
    if (q) {
      $('ask-q').value = q;
      ask(q);
    }
  });

  // ---------- start: example first, then live data when signed in ----------
  $('po-ys').innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  {
    const t = new Date();
    S.month = new Date(t.getFullYear(), t.getMonth(), 1);
  }
  // ---------- teams saved in this browser ----------
  // Outside Claude (e.g. GitHub Pages) there is no shared database, so teams are kept in
  // localStorage: { current: id, teams: [{ id, name, me, people, policy }] }.
  // S always holds the team on screen; saveLocal() copies it back into the list.
  const LS_KEY = 'pto-planner-teams-v1';
  const OLD_KEY = 'pto-planner-demo-v1'; // one team only, used before version 1.0
  const inClaude = !!window.claude?.use;
  const newId = () => Math.random().toString(36).slice(2, 10);
  const exampleTeam = () => ({
    id: newId(),
    name: 'Example team',
    me: 'me',
    people: demoPeople(),
    policy: { ...DEFAULT_POLICY },
  });
  function loadTeams() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (saved?.teams?.length) return saved;
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      if (Array.isArray(old?.people)) {
        const team = { ...exampleTeam(), people: old.people, policy: old.policy };
        return { current: team.id, teams: [team] };
      }
    } catch {}
    const team = exampleTeam();
    return { current: team.id, teams: [team] };
  }
  let store = loadTeams();
  const currentTeam = () => store.teams.find((t) => t.id === store.current) || store.teams[0];
  function saveLocal() {
    Object.assign(currentTeam(), { me: S.me, people: S.people, policy: S.policy });
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store));
    } catch {
      toast('This browser could not save your changes. Download a backup to keep them.');
    }
  }
  // Put the current team on screen, dropping half-finished edits from the previous one.
  function showTeam() {
    hideToast(); // an Undo from the previous person or team must not run on this one
    const team = currentTeam();
    store.current = team.id;
    S.people = team.people;
    S.policy = { ...DEFAULT_POLICY, ...team.policy };
    S.me = team.people.some((p) => p.id === team.me) ? team.me : team.people[0]?.id || 'me';
    unsaved.me = unsaved.po = false;
    $('me-msg').textContent = $('po-msg').textContent = '';
    newCalc();
    stopEditing();
    renderAll();
  }
  // Run a change to the saved teams, and offer to undo it.
  function changeTeams(change, message) {
    saveLocal();
    const before = JSON.stringify(store);
    change();
    showTeam();
    saveLocal();
    toast(message, () => {
      store = JSON.parse(before);
      showTeam();
      saveLocal();
    });
  }
  function addTeam(team, message) {
    changeTeams(() => {
      const added = { id: newId(), me: team.people[0]?.id || 'me', ...team };
      store.teams.push(added);
      store.current = added.id;
    }, message);
  }
  function renderTeams() {
    if (S.mode === 'live') return;
    const option = (id, name, on) =>
      `<option value="${esc(id)}"${on ? ' selected' : ''}>${esc(name)}</option>`;
    const team = currentTeam();
    $('team').innerHTML = store.teams.map((t) => option(t.id, t.name, t === team)).join('');
    $('who').innerHTML = S.people.map((p) => option(p.id, nameOf(p.id), p.id === S.me)).join('');
    $('people').innerHTML = S.people
      .map(
        (p) =>
          `<li><div>${esc(nameOf(p.id))}</div><button type="button" data-person="${esc(p.id)}" aria-label="Remove ${esc(nameOf(p.id))}"${S.people.length < 2 ? ' disabled' : ''}>Remove</button></li>`,
      )
      .join('');
    if (document.activeElement !== $('team-name')) $('team-name').value = team.name;
    $('team-del').disabled = store.teams.length < 2;
  }
  $('team').addEventListener('change', () => {
    saveLocal();
    store.current = $('team').value;
    showTeam();
    saveLocal();
  });
  $('who').addEventListener('change', () => {
    S.me = $('who').value;
    saveLocal();
    showTeam();
  });
  $('person-add').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('person-name').value.trim();
    if (!name) return;
    S.people.push({ id: newId(), name, balance: 0, asOf: today(), accrual: '', leave: [] });
    $('person-name').value = '';
    saveLocal();
    renderAll();
    toast(`${name} added. Choose them in "Planning as" to set their balance.`);
  });
  $('people').addEventListener('click', (ev) => {
    const id = ev.target.closest('[data-person]')?.dataset.person;
    if (!id) return;
    const name = nameOf(id);
    changeTeams(() => {
      const team = currentTeam();
      team.people = team.people.filter((p) => p.id !== id);
    }, `${name} removed.`);
  });
  $('team-rename').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('team-name').value.trim();
    if (!name) return;
    currentTeam().name = name;
    saveLocal();
    renderTeams();
    toast('Team renamed.');
  });
  $('team-add').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('team-new').value.trim();
    if (!name) return;
    $('team-new').value = '';
    const you = { id: 'me', name: 'You', balance: 0, asOf: today(), accrual: '', leave: [] };
    addTeam({ name, people: [you], policy: { ...DEFAULT_POLICY } }, `${name} created.`);
  });
  $('team-del').addEventListener('click', () => {
    const team = currentTeam();
    changeTeams(() => {
      store.teams = store.teams.filter((t) => t !== team);
      store.current = store.teams[0].id;
    }, `${team.name} deleted.`);
  });
  $('reset').addEventListener('click', () => {
    changeTeams(() => {
      const { people, policy, me } = exampleTeam();
      Object.assign(currentTeam(), { people, policy, me });
    }, 'Back to the example data.');
  });

  $('mode-note').textContent = inClaude
    ? 'Example team with sample people and dates.'
    : 'Your changes are saved in this browser only. The example team has sample people and dates.';
  $('local-tools').classList.toggle('hide', inClaude);
  for (const id of ['team-sec', 'me-name-w']) $(id).classList.toggle('hide', inClaude);
  showTeam();

  // ---------- share by link ----------
  // The team travels inside the link itself (after the #), so there is no server.
  $('share').addEventListener('click', async () => {
    // "You" would be confusing for the person who opens the link.
    const people = S.people.map((p) => ({ ...p, name: nameOf(p.id) === 'You' ? 'Sender' : nameOf(p.id) }));
    const link = `${location.href.split('#')[0]}#team=${PTO.toShareText(currentTeam().name, people, S.policy)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied. Anyone with it can see this team, including notes and sick days.');
    } catch {
      window.prompt('Copy this link:', link); // clipboard blocked, for example on file://
    }
  });
  // Opening a shared link adds the team next to your own; nothing is overwritten.
  function openSharedTeam() {
    if (inClaude || !location.hash.startsWith('#team=')) return;
    const shared = location.hash.slice(6);
    history.replaceState(null, '', location.pathname + location.search); // so a reload doesn't add it again
    try {
      const team = PTO.fromShareText(shared);
      if (!team.people.length) throw new Error('This link has no people in it.');
      addTeam(team, `Opened ${team.name}. Your own teams are still in the Team list.`);
    } catch (e) {
      toast(`Could not open the shared team: ${e.message}`);
    }
  }
  openSharedTeam();
  window.addEventListener('hashchange', openSharedTeam);

  // ---------- offline use ----------
  // The service worker (sw.js) keeps a copy of the app, so it opens without a connection.
  if (!inClaude && 'serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.register('sw.js').catch(() => {}); // the app works without it

  // Theme: system (default), light or dark. theme.js applies the saved choice on the next visit.
  const THEME_KEY = 'pto-planner-theme';
  $('theme').value = document.documentElement.dataset.theme || 'system';
  $('theme').addEventListener('change', () => {
    const theme = $('theme').value;
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {}
  });

  // Backup: the whole team and policy as a JSON file.
  $('backup').addEventListener('click', () => {
    const text = JSON.stringify(PTO.makeBackup(S.people, S.policy), null, 2);
    download(`pto-planner-backup-${today()}.json`, text, 'application/json');
    toast('Backup downloaded.');
  });
  // Restore: pick a file, check it fully (pto-core.js), then replace the data. Undo brings the old data back.
  $('restore').addEventListener('click', () => $('restore-file').click());
  $('restore-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = ''; // clear, so picking the same file again still works
    if (!file) return;
    let data;
    try {
      data = PTO.readBackup(await file.text());
    } catch (e) {
      toast(`Could not restore: ${e.message}`);
      return;
    }
    if (!data.people.length) {
      toast('Could not restore: the backup has no people in it.');
      return;
    }
    const n = data.people.reduce((total, p) => total + p.leave.length, 0);
    changeTeams(
      () => Object.assign(currentTeam(), data),
      `Restored ${data.people.length} ${data.people.length === 1 ? 'person' : 'people'} and ${n} booking${n === 1 ? '' : 's'}.`,
    );
  });

  const setNote = (t) => {
    $('mode-note').textContent = t;
  };
  async function loadNames() {
    const ids = S.people.map((p) => p.id).filter((id) => id !== S.me);
    if (!ids.length || !user?.profiles) return;
    try {
      const ps = await user.profiles(ids);
      for (const id of ids) S.names[id] = ps?.[id]?.name || 'Teammate';
    } catch {}
    renderAll();
  }
  (async () => {
    sample = (await window.claude?.use?.('sample').catch(() => null)) ?? null;
    if (!sample) $('ask-sec').classList.add('hide');
    [db, user] = await Promise.all([
      window.claude?.use?.('db').catch(() => null),
      window.claude?.use?.('user').catch(() => null),
    ]);
    if (!db || !user) {
      if (inClaude)
        setNote('Example team with sample people and dates. Sign in to Claude to plan with your own team.');
      return;
    }
    const canWrite = await user.can?.('data.write').catch(() => null);
    const id = await user.id?.().catch(() => null);
    if (canWrite === false || !id) {
      setNote(
        "You are viewing an example team. Make your own copy of this app to plan your team's time off.",
      );
      return;
    }
    S.canAdmin = !!(await user.canEdit?.().catch(() => false));
    // switch to live data
    S.mode = 'live';
    S.me = id;
    S.people = [];
    S.names = {};
    S.policy = { ...DEFAULT_POLICY };
    newCalc();
    setNote('Loading your team…');
    renderAll();
    let ready = 0;
    const timer = setTimeout(
      () => setNote("Your team data can't be reached yet. What you see may be out of date."),
      10000,
    );
    const done = (snap) => {
      if (!snap.metadata.fromCache && ++ready >= 2) {
        clearTimeout(timer);
        setNote(
          S.people.some((p) => p.id === S.me)
            ? "Your team's live calendar. Changes save automatically."
            : 'Start by entering your balance in "Your starting point" below, then book time off.',
        );
      }
    };
    db.doc('team/policy').onSnapshot(
      (snap) => {
        if (snap.exists) S.policy = { ...DEFAULT_POLICY, ...snap.data() };
        newCalc();
        renderAll();
        done(snap);
      },
      () => {
        clearTimeout(timer);
        setNote('Team policy could not load; using default rules.');
      },
    );
    db.collection('people').onSnapshot(
      (snap) => {
        S.people = snap.docs.map((d) => ({ id: d.id, ...d.data(), leave: [...(d.data().leave || [])] }));
        renderAll();
        loadNames();
        done(snap);
      },
      () => {
        clearTimeout(timer);
        setNote('Team calendar could not load. Try opening the page again later.');
      },
    );
  })();
}
