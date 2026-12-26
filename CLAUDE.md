# Congress Ballot Reader for Tabroom

Chrome extension (Manifest V3) plus a console snippet that show which judge gave each Congressional Debate
competitor each rank on Tabroom results pages (`/index/tourn/results/event_results.mhtml`).

## Layout
- `src/core.js`: decodes the hidden "Ballots" column (`R13|5|(8)` = round 1, ranks 3 and 5, total 8), caps, ties.
- `src/rr.js`: reads the tournament's "Round results" pages (`round_results.mhtml`), which name each chamber's
  judges in column headers, and matches every competitor's ranks to those judges, row by row.
- `src/view.js`: draws each cell from session data (`{label, judges:[{name, first, rank, parli}], total, extra}`):
  rank colors, "split" flags, paradigm links. Also the judge view (`showJudgePanel`), the "Who advanced?" Break
  column (`loadBreakInfo`, `drawBreakColumn`) and the export (`exportRows`). `pageData.byRow` keeps each filled row's data.
- `src/glue.js`: `fillJudgeRanks({only, say, scroll})` fills the "Judge ranks" column; `only` is a name or a Set (a team). `readEntryName()` reads a name without
  the extension's own row button.
- `src/career.js` (extension only, not in the snippet): "My career", which spans every year (it was
  "My season" before 1.2.0; the storage key and the saved field names listed at the top of the file must not
  change, or people lose what they saved). Saves tracked people's sessions and every judge's
  per-session numbers to `chrome.storage.local` (`saveCareer`, run after every bar action), marks judges a tracked
  person had before (↺), the My career panel, and the judge history line in "By judge" (`pageData.judgeExtra`). The signed-in
  competitor (`pageData.me`, from glue.js) is tracked automatically unless they untrack themselves.
  The panel has tabs (`drawResultsTab`, `drawFeedbackTab`, `drawCompareTab`, `drawJudgesTab`) and shows one tracked person at a time;
  long tables show their first rows with a "Show all" button (`makeFoldedTable`). Tournaments are newest first (`newestFirst`),
  by `date`, which only the records list page has: `initRecordsPage` fills it in for tournaments already saved. `seen` is
  only when a page was last opened.
  The panel's Compare section (`makeComparison`) works only from saved data: two people were in the same chamber when
  they have the same tournament and session with a judge in common.
  Every change to the saved data goes through `changeCareer(change)` (or `runSave` for deleting): it waits for its turn,
  reads the newest copy, changes it and stores it. Never load and store separately: before 1.2.1, tabs saving at the same
  time undid each other. The turns come from `background.js` (a `save-career` connection and a Web Lock), because
  Tabroom tabs and the My career page are different sites and can't share a lock. A failed save throws an error with
  `jrSaveFailed` and a message ready to show; `describeError` and `saveFromPanel` show it.
- `src/feedback.js` (extension only): judges' comments, read from the hidden `tr.feedback` under each session on the
  ballots page and saved as plain text in `at[tournId].feedback`, the Feedback tab, and the My career page (`initCareerPage`).
  `extension/career.html` loads the same `content.js`; `getCareerPage()` tells it apart. It's the options page, opened by
  the toolbar icon through `openOptionsPage`. It can't read Tabroom itself (no host permission), so "Update from
  Tabroom" opens the records list with `#congress-update`, which starts "Add all".
- `src/prep.js` (extension only): judge prep on Congress pairings pages (`/index/tourn/postings/round.mhtml`, a
  "Ch.|Location|Judges|Entries" table; debate pairings are left alone), using My career's saved data, and the paradigm
  preview shown on hover over any `a.jr-judge` link (`loadParadigmPreview` reads `div.paradigm` as plain text, never
  Tabroom's HTML; a search with several matches says so instead of guessing). Also `initEntriesPage`: links to Congress Wire
  and DebQuery on a Congress event's entries page (`fields.mhtml`, heading "Field in <event>"). Links only: DebQuery's terms ban
  scraping and Congress Wire has no public API, so don't load their data.
- `src/records.js` (extension only): My career from the signed-in competitor's own record. On one tournament's
  ballots page (`/user/student/history.mhtml`, a "Round|Start|Room|Chamber|Chart|Judges & Results" table per Congress
  event; judge "Last, First" in a `title`, then a `title="Rank"` element; no rank = presided) it saves that tournament
  (automatically when `auto` is on). On the records list (`/user/student/index.mhtml`, one table per student_id,
  plus header-only sticky copies) "Add all" loads each Congress tournament's ballots page through `makePageGetter`.
  Imported tournaments are marked `from:'ballots'`; `saveCareer` drops the mark when a results page saves the same
  tournament, so an import never overwrites results-page data. Sessions merge by label when the labels match, but they
  don't always: Harvard 2026's ballots page says "Rd1" where its Prelim Seeds page says "Session 1". So a session with
  a different kind of label and the same judges giving the same ranks counts as the same one (`findDuplicateSession`,
  `dedupeSessions` in career.js); the results page's copy is kept, since only it marks the parliamentarian.
  `loadCareer` also cleans up copies saved twice before this fix.
  A parliamentarian gives one rank for every session they presided over, so their no-rank sessions are folded into
  that rank wherever a judge's history is listed (`foldParliRanks`/`rankLines`: "S1–S2: 7 (parli)").
  Ballots pages never mark the parliamentarian: they list them with no rank in each session they sat through and
  with their one rank in the last (Princeton 2025). `markParliamentarian` (run in `loadCareer`) marks that rank as the parli's.
  Sessions are listed in round order (`compareRounds` in view.js: prelims by number, then octos, quarters, semis, final),
  and each session draws the parliamentarian last (`judgesInOrder`, which `markJudgesSeenBefore` also uses to find each tag).
  Many results pages leave the parliamentarian out of sessions they gave no rank in, so whenever two copies of a session
  meet (import, results page, dedupe), `addPresiders` keeps who presided from both.
  Judges with ranks but no name (`isKnownName` false) are skipped by these checks.
- `src/ui.js`: the bar above the table and the per-row "Ranks" buttons (`initResultsBar`). "Hide other names"
  (`hideOtherNames`) swaps names and schools in the page for aliases (`shownName`/`shownSchool` in view.js, also used by
  the By judge panel and exports) and keeps the real text in `data-jr-name`, which `readEntryName` reads first. The class
  is `jr-anon`: `jr-hide` is already taken by the compact-table column hiding. On round results pages
  (`round_results.mhtml`, also in the manifest) `initRoundsPage` offers "Show every session in one table": it builds a
  table with an Entry column from every posted session, then runs `initResultsBar` on it, so `fillJudgeRanks`'s no-Ballots path fills it.
- `extension/background.js`, `extension/career.html` and `extension/welcome.html` (+ `welcome.jpg`, cropped from store screenshot 1): written
  by hand, not built. The service worker opens the how-to page once on a new install (not on updates). It needs no
  permission: `chrome.tabs.create` works without "tabs".
- `src/cell-styles.js` and `src/bar-styles.js`: the stylesheets, as plain CSS in one string each. `addCellStyles` repeats the
  tag rules with `#judge-ranks-panel` in front (`stylesInsidePanel`), because the panel resets every style inside it.
- `build.sh`: rebuilds `extension/content.js` and `snippet/judge-ranks-snippet.js` from `src/`. Never edit those
  two files by hand; edit `src/` and run `sh build.sh`.

## Look of the UI
- Filled colors mean ranks only. Split sessions get a red outline, and the parliamentarian a small purple P.
- One dark button per bar (the main action). Views are outlined; copy, download and delete are plain text (`jr-quiet`).
- Panels: title left and Close right, tables full width with lines between rows only, settings and Delete in the footer.
- Session labels have a fixed minimum width, so the judge tags start at the same place in every row.
- Tabroom puts an empty `::after` on every div, which takes a slot in flex and grid rows; `addBarStyles` turns it off
  inside the bar and panel.
- A judge's tag (`judgeTag`) is one piece: P, name and rank fill its height, 7px on both sides of the name, 22px tall with or
  without a rank, each part centered on its own. The "had before" mark is a drawn icon (`seenBeforeMark`), since fonts place
  the ↺ character at different heights. Tabroom pads every link by 3px and makes it a block; the tag's link resets that.
- Judge tags wrap at 390px so they don't squeeze other columns; `useSpareWidth` raises that where the column is wider.
- A missing rank is `null`, and `+null` is 0: check with `isRank` (career.js) before doing math on a rank.

## Code style
- All of `src/` is joined into one scope by `build.sh`, so a top-level name must be unique across the files.
- Prettier with `singleQuote`, `printWidth: 100`, `arrowParens: 'avoid'`, `trailingComma: 'all'`. No abbreviations: `judge`,
  `entryCol`, `tournId`. Functions start with a verb (`readPlace`, `makeTable`, `drawJudgesTab`, `initRecordsPage`).
- Shared by every file, in core.js: `normalizeName` (compare names) and `rankKey` (compare sets of ranks).

## Working on it
- After a change: `sh build.sh`, `node --check extension/content.js`, then reload the extension in
  chrome://extensions (Load unpacked points at the `extension/` folder) and refresh the Tabroom page.
- Bump `version` in `extension/manifest.json` for each change that ships.
- Testing by injecting `extension/content.js` into a Tabroom page runs it outside the extension, so give it a stand-in
  `chrome.storage.local` (get/set/remove) first, or career.js has nowhere to save.
- Tabroom's CSS restyles buttons and inputs. Anything added to the page needs its own scoped styles
  (see `src/bar-styles.js`).

## What we learned about Tabroom (keep these in mind)
- The Ballots column has two formats: the R-string above, and JSON with judge names on big national pages.
- Some tournaments count the parliamentarian's rank inside the Ballots numbers, some list it separately.
- Slot order in the Ballots string usually follows judge ID but not always, so match each row on its own.
- Rank caps differ (some tournaments give 11 past 10th; some count anything past 8 as 9).
- Round results page variants: no Name column (names under Code), names with a code prefix ("FC Name"),
  parli columns titled "P – Name".
- Tabroom's table sorter reads `data-text` on cells, so the extension's own attributes use other names (`data-jr-text`).
- Paradigm search works as a link: `/index/paradigm.mhtml?search_first=B&search_last=Lynn` (a first initial
  narrows it; one match opens that judge's paradigm).
- Some pages put each chamber in its own table (Glenbrooks prelims, with a sticky-header copy `id="...-sticky"`
  of each); others split by placing (Final Places: finalists in one table, everyone else in another). So the judge
  view never trusts tables: judges who ranked the same person in the same session were in the same chamber
  (`buildJudgeIndex` groups them that way).
- Wide results tables (10 judge columns plus tiebreakers, Harvard finals) are wider than Tabroom's main column and
  run under the sidebar even without the extension (checked by loading the page in an iframe, where the content
  script doesn't run). `fitTables` puts them in a sideways-scrolling box and clips Tabroom's fixed sticky-header copy
  to it. Anything the extension adds inside a table cell must be able to wrap, or it stops Tabroom squeezing columns.
- Final Places, bids and similar pages have no next round, so the "Who advanced?" button is left off (`findNextRound`).
- Tabroom now asks for sign-in because of scrapers: signed-out visitors can't open results pages at all (they're sent
  to `/user/login/login.mhtml`), so the extension only ever runs for signed-in users. Load only a few pages per click
  and cache them: `makePageGetter` (glue.js) loads one page at a time with a 250 ms pause, keeps every page for the page
  view, caps round results pages at 20, and throws `jrSignedOut` when a load lands on the login page (sign-in expired
  while the page was open). Every catch around a page load rethrows that error so the bar can say so.

## Checks done
On the TOC 2026 and Glenbrooks 2026 results pages, where Tabroom lists judge names itself, the round-results
matching named the same judge for every rank in all 1,208 sessions.

## Still open
- Chrome Web Store: screenshots and promo
  tile are in `store/images/` (listing text in `store/STORE_LISTING.md`), the privacy policy is `PRIVACY.md`. Publishing is
  done by the owner on their own developer account.
- License: MIT (`LICENSE`). The repo is public, so the privacy policy link in the listing works.
