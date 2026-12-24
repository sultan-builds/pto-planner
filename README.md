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

I analysed about 3,400 public reviews, nearly all from the app stores, of HR and performance-management apps. In the US, UK and EU data the same time-off complaints kept coming up: no team calendar in the mobile app, no half-day or hourly leave, and balances nobody could explain. This is a small tool built from that research. The full story is in the [case study](docs/case-study.md).

In the US there is no law requiring paid vacation, so every company sets its own accrual rules. That is why balances confuse people, and why this planner lets the team enter its own policy instead of assuming one.

## What it does

- **Team timeline:** a month view of who is off, with weekends, company holidays and clashes with your request marked.
- **Booking:** full day, half day or set hours, for PTO, sick or other leave. It shows the cost in hours, your balance afterwards and who else is off.
- **Editing:** change any booking from your list; the check counts the new version instead of the old one, and a change can be undone.
- **Balance projection:** walks forward day by day from your starting balance, and shows a 12-month bar chart.
- **Your company's rules:** pay frequency and a real payday date, fixed or per-hours-worked accrual, more PTO with years of service, a balance cap, carryover, a waiting period for new hires, and an optional separate sick balance.
- **Holidays:** 11 US federal holidays computed for any year and moved to Friday or Monday when they fall on a weekend, plus your own company days off.
- **Several teams:** each with its own people, bookings and policy.
- **Share by link:** the whole team travels inside the link, after the `#`, so it is never sent to a server. Anyone with the link can read it, including notes and sick days.
- **Export, backup and print:** an `.ics` file for your calendar, a JSON backup that is fully checked before it is restored, and a one-page printout of the month.
- **Works offline:** can be installed from Chrome as an app.
- **Keyboard and screen reader use:** arrow keys move through the calendar. Light, dark or system theme.
- **Ask Claude (optional):** natural-language questions such as "Can I take July 6-10 off?", answered from the data on the page.

## How to run it

There is no build step and nothing to install. Download the project and open `index.html` in a browser.

To also get the offline mode, which needs a web address, use the small local server (Node.js 22 or newer):

```
npm start
```

It runs as a **demo** with an example team. Your changes are saved in that browser's local storage, and "Download backup" and "Restore backup" move them to another browser. The "Ask Claude" box is hidden.

## Project structure

| File                            | What it does                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| `index.html`                    | The page's content                                                                       |
| `style.css`                     | How it looks, including dark mode and print                                              |
| `app.js`                        | Drawing the page, buttons and saving                                                     |
| `pto-core.js`                   | The maths, with no page code: dates, holidays, balances, `.ics`, backups and share links |
| `theme.js`                      | Applies the saved theme before the page is drawn                                         |
| `sw.js`, `manifest.webmanifest` | Offline use and installing                                                               |
| `tests/`                        | Unit tests for `pto-core.js`                                                             |
| `e2e/`                          | Browser tests of the real page                                                           |
| `scripts/`                      | The local server, and the script that draws the icons and preview image                  |

## Run the tests

```
npm install
npm test          # the maths
npm run e2e       # the real page, in your installed Chrome
npm run lint      # code style and common mistakes
npm run coverage  # fails below 90% of pto-core.js
```

GitHub Actions runs lint, coverage and the browser tests on every push. The browser tests include an automated accessibility check (axe) in both themes. See [CONTRIBUTING.md](CONTRIBUTING.md) to make a change.

## How it was built

Built as a [Claude artifact](https://claude.ai) (a shared web page). When published there, the page uses three platform features: a shared database for the team's data, user identity for names, and Claude for questions. Outside that platform those features are not available, and the page falls back to the demo.

Plain HTML, CSS and JavaScript. The page itself uses no framework and no libraries, only one Google Font. The npm packages are development tools.

## Limits

- A planning aid, not payroll. The HR system's balance is the official one.
- State and city paid sick leave laws differ and are **not** applied. Users enter their own company's rules.
- Real policies can be more complex than the options here.
- Outside Claude there is no shared database. A share link is a copy: later changes don't reach people who already opened it.
