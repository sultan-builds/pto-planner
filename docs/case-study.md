# Case study: from app reviews to a PTO planner

## The question

Which problems do people keep having with HR and performance-management software, and is one of them small enough to solve with a simple tool?

## The research

I built a Python pipeline that collects public reviews, removes the ones that can't help, uses AI to pull out each complaint, groups similar complaints and ranks the groups.

- **Sources:** the Google Play and App Store review feeds and the Hacker News search API. Review sites whose terms forbid scraping were left out.
- **Size:** 8,718 unique reviews collected and 3,376 analysed, across a general set and four markets (US, UK, EU and Turkey). Very short and high-rated reviews were filtered out, because the goal was to find complaints. In the EU data the number of reviews per app was also capped.
- **Ranking:** how often a problem comes up (50%), how severe it is (30%) and how recent (20%).

## What came up

Time off was not the biggest problem overall. Broken logins and crashes ranked high too, but only the vendors can fix those. Time off was different: it came up in three markets, and a separate tool could help.

| Market | Group of complaints                                         | Rank | Complaints |
| ------ | ----------------------------------------------------------- | ---- | ---------- |
| US     | Time off and team absence calendar hidden or wrong          | 3    | 56         |
| US     | Leave balances, payroll info and team calendar hard to find | 8    | 39         |
| UK     | Can't see team holidays or book hours off                   | 10   | 50         |
| EU     | Leave requests too rigid (half days, overtime, part-time)   | 10   | 48         |

Turkey had no separate time-off group in its results.

Three needs stood out: **see who else is off**, **book less than a full day**, and **understand the balance**.

## Why the US

US federal law does not require paid vacation, so each company writes its own rules: how much is earned per payday, a cap, what carries over. A tool that assumes one set of rules is wrong for most teams. So the policy became something the team enters, and everything else follows from it.

## From complaint to feature

| Complaint (summarised)                            | What the planner does                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Others' time off can only be seen on a computer   | A month view of the whole team, on a phone too, with clashes marked while you pick dates |
| Specific hours off can't be booked                | Full days, half days or set hours                                                        |
| The balance is wrong and impossible to understand | Shows the cost and the balance afterwards before you book, plus a month-by-month chart   |

## Decisions worth explaining

- **The maths is separate from the page.** `pto-core.js` knows nothing about HTML, so it can be tested with fixed dates. This is where mistakes would hurt most.
- **Walk day by day instead of using a formula.** Paydays, caps, carryover, holidays and tenure all interact. A loop over days is easier to read and check, and a year is only 365 steps.
- **No server.** The public version saves in the browser, and a share link carries the team inside the link itself. That costs nothing to run and keeps data off a server. The price is that a shared team is a copy, not a live calendar.
- **Imported data is not trusted.** Backups and links are checked field by field, and names and notes are always shown as text.

## Bugs that tests and checks caught

- The low-balance warning only looked as far as the end of the leave year, so a January trip booked in December showed no warning.
- A 20-person team printed on two pages. A test that counts the PDF's pages found it.

## Limits of the research

- Reviews come from people motivated enough to write one, and I kept mostly low ratings. The numbers show which complaints are common among unhappy users, not how common they are among all users.
- The complaints were extracted and grouped with AI help, so the counts are approximate.
- Reviews show that a problem exists, not that people would use this tool. The next step is to watch real people try it.
