# PTO planner

[![Tests](https://github.com/sultan-builds/pto-planner/actions/workflows/test.yml/badge.svg)](https://github.com/sultan-builds/pto-planner/actions/workflows/test.yml)

A single-page team PTO (paid time off) planner for US companies. See who is off, book full days, half days or hours, and know your balance before you ask.

**Live demo:** https://sultan-builds.github.io/pto-planner/

![Booking time off: the cost, the balance afterwards and a clash with a teammate, then the booking on the calendar](demo.gif)

<details>
<summary>More screenshots</summary>

| Desktop                         | Phone                                |
| ------------------------------- | ------------------------------------ |
| ![Desktop view](screenshot.png) | ![Phone view](screenshot-mobile.png) |

</details>

## Why I built it

I analysed about 3,500 public app-store reviews of HR and performance-management apps (US, UK, EU and Turkey). In every market the same complaints came up: no team calendar in the mobile app, no half-day or hourly leave, and balances nobody could explain. This is a small tool built from that research.

In the US there is no law requiring paid vacation, so every company sets its own accrual rules. That is why balances confuse people, and why this planner lets the team enter its own policy instead of assuming one.

## What it does

- **Team timeline:** a month view of who is off, with weekends, company holidays and clashes with your request marked.
- **Booking:** full day, half day or set hours, for PTO, sick or other leave. It shows the cost in hours, your balance afterwards and who else is off.
- **Editing:** change any booking from your list; the check counts the new version instead of the old one, and a change can be undone.
- **Balance projection:** walks forward day by day using pay frequency, hours earned per payday, balance cap and year-end carryover. Shows a 12-month bar chart.
- **Export to calendar:** download your booked time off as an `.ics` file for Google Calendar, Outlook or Apple Calendar.
- **Backup and restore:** download the whole team and policy as a JSON file and load it back. Files are fully checked first, a bad file is refused with a message saying what is wrong, and a restore can be undone.
- **US federal holidays:** 11 holidays computed for any year, moved to Friday or Monday when they fall on a weekend. Each company picks which ones it observes.
- **Ask Claude (optional):** natural-language questions such as "Can I take July 6-10 off?", answered from the data on the page.

## How to run it

There is no build step: one HTML page plus one script.

```
open index.html
```

Opened directly in a browser (or on GitHub Pages) it runs as a **demo** with an example team. Your changes are saved in that browser's local storage. "Download backup" and "Restore backup" move them to another browser, and "Reset to example" clears them. The "Ask Claude" box is hidden.

## Project structure

- `index.html`: the page (layout, styles, rendering and saving)
- `pto-core.js`: the maths, with no page code: dates, US federal holidays, hours per booking, the balance projection, the `.ics` export and backup checking
- `tests/pto-core.test.js`: unit tests for `pto-core.js`
- `.github/workflows/test.yml`: runs the tests on every push

## Run the tests

Needs Node.js 18 or newer; nothing to install.

```
npm test
```

The tests cover holiday dates (including weekend moves such as New Year's Day 2028 being observed on Dec 31, 2027), the cost of full, half and hourly days, weekly / biweekly / twice-monthly / monthly accrual, the balance cap, year-start carryover, negative balances, the `.ics` calendar export (escaping, line folding, all-day end dates), and reading backup files (bad dates, unknown types, files from newer versions).

## How it was built

Built as a [Claude artifact](https://claude.ai) (a shared web page). When published there, the page uses three platform features: a shared database for the team's data, user identity for names, and Claude for questions. Outside that platform those features are not available, and the page falls back to the demo.

Plain HTML, CSS and JavaScript. No framework and no dependencies except one Google Font.

## Limits

- A planning aid, not payroll. The HR system's balance is the official one.
- State and city paid sick leave laws differ and are **not** applied. Users enter their own company's rules.
- The accrual maths is a simple model (hours per payday, a cap, a carryover limit). Real policies can be more complex.
