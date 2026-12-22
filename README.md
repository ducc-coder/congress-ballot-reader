# Congress Ballot Reader for Tabroom

Learn from your Congressional Debate results and get ready for your next judges. Your Tabroom ballots show what each
judge gave you; this extension shows the rest of the chamber too, judge by judge, so you can see what each judge
rewarded, where you sat in their order, and how close you were to breaking.

**[Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/congress-ballot-reader-fo/llanbjkcchojpnklenejdmanliefojbl)** (Chrome, Edge and Brave).

It adds a bar above the results table:

- **Show for everyone:** fills in a "Judge ranks" column, e.g. "Session 3: Rivera 5, Chen 5, Okafor 14 (total 24)".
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
- **Hide other names:** for screenshots and sharing. Everyone except you and the people you track shows as
  "Competitor 1, 2…" and their schools as "School A, B…" (your own school stays), in the table, the By judge panel
  and copies/downloads. Untick to bring the names back.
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
  judge, and how the judge usually ranks next to the rest of the chamber ("ranks like the other judges" ... "ranks very differently",
  once there are 3 sessions to go on, with how many).
  Hover the line for every tournament and session.
- **Paradigm preview:** hover any judge's name the extension shows (results, By judge, pairings) to read the start
  of their paradigm without leaving the page. Click the name for the full paradigm on Tabroom.

## Where the judge names come from
Only from Tabroom pages you could open yourself while signed in; the extension puts them together. When a
tournament doesn't post enough to name every chamber, it names your own chamber from your Tabroom ballots.
The parliamentarian is marked "(parli)" when the tournament counts their rank, or listed after the total when it doesn't.

## Using it kindly
Everything it shows is already on Tabroom for anyone signed in; the extension only puts it in one place. Other
competitors' ranks are there to help you understand what judges reward, not to rate people. Please don't post
screenshots of someone else's ranks without asking them (tick "Hide other names" first). The extension won't rank
competitors against each other across tournaments, and it describes how a judge ranks only once it has three
sessions to go on.

## Install (for testing)
1. Download this repository (Code > Download ZIP) and unzip it.
2. Open chrome://extensions and turn on Developer mode.
3. Click "Load unpacked" and pick the `extension` folder.
4. Open any Congress results page on Tabroom and use the bar above the table.

## Privacy
Runs only on Tabroom results, pairings and your own record pages. It reads pages from tabroom.com with your own sign-in and sends nothing
anywhere else. It loads at most a few pages per click, or when you open a results page a tracked person is on.
"My season" is saved in the extension's own storage in your browser (the `storage` permission), never uploaded.
"Delete saved data" in that panel removes all of it, and so does removing the extension.

Not affiliated with Tabroom or the National Speech & Debate Association.

## Console snippet (no install)
`snippet/judge-ranks-snippet.js` does what "Show for everyone" does, without installing anything: open a Congress
results page, open the browser console, paste the file's contents and press Enter. The other buttons (team, by
judge, who advanced, export, my season) are in the extension only.

## Repository layout
- `src/`: the source. `core.js` and `rr.js` work out each rank and its judge, `view.js` draws
  the cells and the judge view, break column and export, `glue.js` fills the table,
  `season.js` keeps the season and judge history (extension only), `ui.js` draws the button bar.
- `extension/`: the Chrome extension (Manifest V3). `content.js` is built from `src/`.
- `snippet/`: the console version, also built from `src/`.
- `store/`: text for the Chrome Web Store listing.
- `build.sh`: rebuilds `extension/content.js` and the snippet after you edit `src/`.

## How it was checked
On the TOC 2026 and Glenbrooks 2026 results, where the right answer is known, it named the right judge in all
1,208 sessions.

## License
MIT. See [LICENSE](LICENSE).
