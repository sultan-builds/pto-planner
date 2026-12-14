# PTO planner

A single-page team PTO (paid time off) planner for US companies. See who is off, book full days, half days or hours, and know your balance before you ask.

**Live demo:** https://sultan-builds.github.io/pto-planner/

![PTO planner screenshot](screenshot.png)

## Why I built it

I analysed about 3,500 public app-store reviews of HR and performance-management apps (US, UK, EU and Turkey). In every market the same complaints came up: no team calendar in the mobile app, no half-day or hourly leave, and balances nobody could explain. This is a small tool built from that research.

In the US there is no law requiring paid vacation, so every company sets its own accrual rules. That is why balances confuse people, and why this planner lets the team enter its own policy instead of assuming one.

## What it does

- **Team timeline:** a month view of who is off, with weekends, company holidays and clashes with your request marked.
- **Booking:** full day, half day or set hours, for PTO, sick or other leave. It shows the cost in hours, your balance afterwards and who else is off.
- **Balance projection:** walks forward day by day using pay frequency, hours earned per payday, balance cap and year-end carryover. Shows a 12-month bar chart.
- **US federal holidays:** 11 holidays computed for any year, moved to Friday or Monday when they fall on a weekend. Each company picks which ones it observes.
- **Ask Claude (optional):** natural-language questions such as "Can I take July 6-10 off?", answered from the data on the page.

## How to run it

It is one HTML file with no build step.

```
open index.html
```

Opened directly in a browser (or on GitHub Pages) it runs as a **demo** with an example team. Your changes are saved in that browser's local storage, and a "Reset to example" button clears them. The "Ask Claude" box is hidden.

## How it was built

Built as a [Claude artifact](https://claude.ai) (a shared web page). When published there, the page uses three platform features: a shared database for the team's data, user identity for names, and Claude for questions. Outside that platform those features are not available, and the page falls back to the demo.

Plain HTML, CSS and JavaScript. No framework and no dependencies except one Google Font.

## Limits

- A planning aid, not payroll. The HR system's balance is the official one.
- State and city paid sick leave laws differ and are **not** applied. Users enter their own company's rules.
- The accrual maths is a simple model (hours per payday, a cap, a carryover limit). Real policies can be more complex.
