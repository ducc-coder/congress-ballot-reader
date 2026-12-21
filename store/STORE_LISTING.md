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

- Show for everyone: adds a "Judge ranks" column, for example "S3: Rivera 5, Chen 5, Okafor 14".
- One person: type a competitor's name, or click the small "Judge ranks" button next to any name, to fill in and highlight just that row.
- A team: pick a school to fill in and highlight everyone from it.
- Ranks are colored from green (1) to red (9 or worse), sessions where the judges were far apart get a red session label,
  and every judge's name links to their Tabroom paradigm.
- By judge: see the order one judge ranked their chamber in, and how closely each judge agreed with the others.
- Who advanced?: marks who made the next round, and how far everyone else was from the break in their chamber.
- Round results pages: puts every session of a tournament into one table when it posts results only that way.
- My season: your judges and ranks across every tournament you open, and judges you've had before. One click on
  your Tabroom Competitor Records page adds every Congress tournament you've entered.
- Compare two people: side by side, with who each judge ranked higher when they shared a chamber.
- Judge prep: on a Congress round's pairings page, your chamber is highlighted and judges you've had before show
  the ranks they gave you and how they usually rank.
- Paradigm preview: hover a judge's name to read the start of their paradigm without leaving the page.
- Judge records: each judge's agreement with other judges and parliamentarian sessions, across tournaments you've opened.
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

Privacy: it runs only on Tabroom results, pairings and your own record pages. It reads tabroom.com pages with your own sign-in and
sends nothing anywhere else. "My season" is saved only in your browser's extension storage and never leaves your computer; you can
delete it from the panel at any time. Copies and CSV files stay on your computer.

Not affiliated with Tabroom or the National Speech & Debate Association.

## Single purpose (for the review form)
Shows the judge-by-judge ranks behind Congressional Debate results on Tabroom results pages.

## Permission justification
storage: saves "My season" (results of people the user chooses to track, and judge statistics from pages they
open) in chrome.storage.local on the user's own computer. Nothing is uploaded. The content script runs only on
https://www.tabroom.com/index/tourn/results/event_results.mhtml*,
https://www.tabroom.com/index/tourn/results/round_results.mhtml* and
https://www.tabroom.com/index/tourn/postings/round.mhtml* (pairings), and on the signed-in user's own record
pages https://www.tabroom.com/user/student/index.mhtml* and https://www.tabroom.com/user/student/history.mhtml*.
It reads other tabroom.com result, ballot and paradigm pages from the same site.

## Privacy policy URL
https://github.com/ducc-coder/congress-ballot-reader/blob/main/PRIVACY.md

## Data use answers
- Collects user data: No. Season data is stored only locally in chrome.storage.local and is never transmitted.
- Sells or transfers data: No.

## Images (store/images/)
- Small promo tile, 440x280: promo-tile-440x280.png (done).
- Icon: extension/icons/icon128.png (done).
- Screenshots, 1280x800 (done). Every student and judge name is replaced with a made-up one, and the paradigm in
  screenshot 3 is sample text:
  1. screenshot-1-judge-ranks.png: "Show for everyone", every session from prelims to the final.
  2. screenshot-2-by-judge.png: one chamber in each judge's order, with agreement.
  3. screenshot-3-pairings-prep.png: judge prep marks and a paradigm preview.
  4. screenshot-4-compare.png: My season, Compare two people.
