# Changelog

Versions follow [Semantic Versioning](https://semver.org/).

## 1.0.0 (2026-12-24)

### Added

- Policy rules: a real payday date, accrual by hours worked, tenure tiers, company days off, a separate sick balance, and a waiting period for new hires.
- Several teams, adding and removing people, and planning on behalf of someone else.
- Share by link, print view, offline use and installing as an app.
- Light, dark or system theme.
- Keyboard use of the calendar; Esc closes messages. Clicking a day starts a booking.
- Browser tests, accessibility checks, ESLint, Prettier and a coverage limit in CI.

### Changed

- The page is split into `index.html`, `style.css` and `app.js`.
- Backups are now version 2. Version 1 files still load.

### Fixed

- A balance that starts above the cap keeps its hours instead of being cut at the next payday.
- Unsaved policy edits are no longer lost when the page redraws.
- Typing a year in the booking form no longer slows the page down.

## 0.1.0 (2026-12-15)

- Team calendar, booking and editing, balance projection, US federal holidays, `.ics` export, and backup and restore.
