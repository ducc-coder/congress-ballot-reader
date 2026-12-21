# Congress Ballot Reader for Tabroom

Tabroom's Congress results pages hide every judge's raw rank in a column called "Ballots", with no judge names.
This extension adds a bar above the results table:

- **Show for everyone:** fills in a "Judge ranks" column, e.g. "Session 3: Meng 5, Liubovich 5, Fusfeld 14 (total 24)".
  Each rank is colored from green (1) to red (9 or worse), a session where the judges were 5 or more ranks apart is
  marked by a red session label ("S2"), and each judge's name links to their paradigm on Tabroom.
- **One person:** type a competitor's name to show only their row, highlighted.
- **A team:** pick a school to fill in and highlight everyone from it.
- **Judge ranks button on every row:** click it next to any name to fill in just that person. Earlier rows stay filled in.
- **By judge:** pick a judge and see the order they ranked their chamber in, next to the other judges' ranks, plus
  an agreement score for every judge in that chamber (how closely their ranks followed the other judges').
- **Compact table:** once everyone is filled in, Tabroom's own per-judge rank columns are hidden, since the Judge
  ranks column shows the same numbers with names. One click brings them back.
- **Who advanced?:** adds a "Break" column. It reads the next round's results page (for example Semifinals) to mark
  who advanced, and shows everyone else how far they were from the last person in their chamber who did, in the
  tournament's own first tiebreaker (for example RkPm).
- **Copy for Sheets / Download CSV:** every judge's rank, one per line (entry, school, session, judge, rank, role,
  session total, split), ready for Google Sheets or Excel.
- **Whole tournament on elimination pages:** Semi and Final Chamber Results pages list only that round's ballots.
  When the tournament posts round results pages, each row also gets that person's earlier sessions (prelims, then
  each elim up to this one), so a finalist's row shows their whole tournament.
- **Round results pages:** some tournaments (MSDL States, for one) post Congress results only as "Round results"
  pages, one session at a time. There the extension offers "Show every session in one table": everyone across
  every posted session, with their judges and ranks, sorted by average rank, and the usual bar on top.
- **My season:** your results across every tournament you open, saved in this browser. You're tracked
  automatically, and you can add teammates. Each tournament shows your judges, ranks and average rank. On a results
  page, a ↺ next to a judge means you've had them before (hover it for the earlier ranks). Tracked people are
  filled in without a click when you open a results page they're on (you can turn that off).
- **Judges across tournaments:** each time you use "Show for everyone", every judge's numbers on that page are
  saved: people ranked, agreement with the rest of the chamber, and whether they were the parliamentarian.
  "By judge" and "My season" show each judge's record across all the tournaments you've opened.
- **Your whole season in one click:** on your Tabroom "Competitor Records" page (Tabroom's home link takes you
  there), "Add all Congress tournaments" reads your ballots for every Congress tournament you've entered and saves
  which judge gave you which rank. Opening one tournament's ballots page saves that one by itself. These pages don't
  show your place or how judges ranked the rest of the chamber; opening the tournament's results page later adds those.
- **Compare two people:** in "My season", pick any two tracked people to see their numbers side by side
  (average rank, 1st-place ranks, best place), the tournaments both went to, every session they were in the same
  chamber with who each judge ranked higher, and the judges both have had.
- **Judge prep on pairings pages:** on a Congress round's pairings page, the chambers of the people you track are
  highlighted (with a button to jump there), and each judge they've had before gets a line: their ranks from that
  judge, and how the judge usually ranks next to the rest of the chamber ("agrees strongly" ... "often disagrees").
  Hover the line for every tournament and session.
- **Paradigm preview:** hover any judge's name the extension shows (results, By judge, pairings) to read the start
  of their paradigm without leaving the page. Click the name for the full paradigm on Tabroom.

## Where the judge names come from
1. The tournament's "Round results" pages, when posted. They name each chamber's judges, and the extension matches
   each person's ranks to them. This names every judge for every person.
2. Big national tournaments (Nationals, Harvard elims) put judge names in the Ballots column itself.
3. Otherwise, your own Tabroom ballot page (you need to be signed in). This names your chamber only.
4. Pages with no Ballots column (e.g. district tournaments) get a column built from the round results pages.

The parliamentarian is marked "(parli)" when the tournament counts their rank, or listed after the total when it doesn't.

## Install (for testing)
1. Download this repository (Code > Download ZIP) and unzip it.
2. Open chrome://extensions and turn on Developer mode.
3. Click "Load unpacked" and pick the `extension` folder.
4. Open any Congress results page on Tabroom and use the bar above the table.

## Privacy
Runs only on Tabroom results pages. It reads pages from tabroom.com with your own sign-in and sends nothing
anywhere else. It loads at most a few pages per click, or when you open a results page a tracked person is on.
"My season" is saved in the extension's own storage in your browser (the `storage` permission), never uploaded.
"Delete saved data" in that panel removes all of it, and so does removing the extension.

Not affiliated with Tabroom or the National Speech & Debate Association.

## Console snippet (no install)
`snippet/judge-ranks-snippet.js` does what "Show for everyone" does, without installing anything: open a Congress
results page, open the browser console, paste the file's contents and press Enter. The other buttons (team, by
judge, who advanced, export, my season) are in the extension only.

## Repository layout
- `src/`: the source. `core.js` decodes the Ballots column, `rr.js` reads round results pages, `view.js` draws
  the cells and the judge view, break column and export, `glue.js` fills the table,
  `season.js` keeps the season and judge history (extension only), `ui.js` draws the button bar.
- `extension/`: the Chrome extension (Manifest V3). `content.js` is built from `src/`.
- `snippet/`: the console version, also built from `src/`.
- `store/`: text for the Chrome Web Store listing.
- `build.sh`: rebuilds `extension/content.js` and the snippet after you edit `src/`.

## How it was checked
On the TOC 2026 and Glenbrooks 2026 results pages, which list judge names in the Ballots column, the round-results
matching gave the same judge for every rank in all 1,208 sessions.

## License
MIT. See [LICENSE](LICENSE).
