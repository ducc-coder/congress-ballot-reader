# Chrome Web Store listing

## Name
Congress Ballot Reader for Tabroom

## Summary (132 characters max)
See which judge gave each Congressional Debate competitor each rank on Tabroom results pages.

## Category
Education

## Language
English

## Description
Tabroom shows Congressional Debate results as totals. The rank each judge gave is in the page, but in a hidden
"Ballots" column with no judge names, so you can't tell which judge ranked you 2nd and which ranked you 9th.

Congress Ballot Reader adds a bar above the results table:

- Show for everyone: adds a "Judge ranks" column, for example "Session 3: Meng 5, Liubovich 5, Fusfeld 14 (total 24)".
- One person: type a competitor's name, or click the small "Judge ranks" button next to any name, to fill in and highlight just that row.
- A team: pick a school to fill in and highlight everyone from it.
- Ranks are colored from green (1) to red (9 or worse), sessions where the judges were far apart get a red session label,
  and every judge's name links to their Tabroom paradigm.
- By judge: see the order one judge ranked their chamber in, and how closely each judge agreed with the others.
- Who advanced?: marks who made the next round, and how far everyone else was from the break in their chamber.
- Copy for Sheets / Download CSV: every judge's rank, one per line, for Google Sheets or Excel.

How it names the judges:
- It reads the tournament's round results pages, which list each chamber's judges, and matches every competitor's
  ranks to them.
- At national tournaments that already put judge names in the page, it uses those directly.
- When a tournament posts no round results, it names your own chamber from your Tabroom ballots.
- The parliamentarian's rank is marked separately.

Checked against the TOC and Glenbrooks results pages, where Tabroom lists judge names itself: the extension
matched all 1,208 sessions.

Useful for debaters reading their ballots after a tournament, and for coaches looking at how judges ranked a chamber.

Privacy: it runs only on Tabroom results pages and only when you press a button. It reads tabroom.com pages with
your own sign-in and sends nothing anywhere else. It collects no data. Copies and CSV files stay on your computer.

Not affiliated with Tabroom or the National Speech & Debate Association.

## Single purpose (for the review form)
Shows the judge-by-judge ranks behind Congressional Debate results on Tabroom results pages.

## Permission justification
No extra permissions. The content script runs only on
https://www.tabroom.com/index/tourn/results/event_results.mhtml* and reads other tabroom.com result pages
from the same site.

## Data use answers
- Collects user data: No.
- Sells or transfers data: No.

## Images still needed
- At least one screenshot, 1280x800 or 640x400: a Tabroom results page with the "Judge ranks" column filled in.
- Icon: extension/icons/icon128.png (done).
