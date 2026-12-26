# Chrome Web Store listing

## Name
Congress Ballot Reader for Tabroom

## Summary (132 characters max)
Learn from your Congressional Debate ballots on Tabroom: every judge's ranks in your chamber, and prep for your next judges.

## Category
Education

## Language
English

## Description
Learn from your Congressional Debate ballots on Tabroom and get ready for your next judges. Tabroom shows you what each judge gave you. This shows the rest of the chamber too: what each judge rewarded, where you landed in their order, and how close you were to breaking. Made for speech and debate competitors and coaches in Congress (Student Congress).

On any Congress results page:
- Judge ranks: every judge's rank next to every name, for everyone, one person or a team. Each judge links to their paradigm.
- By judge: the order one judge ranked their chamber in.
- Who advanced?: who made the next round, and how close everyone else was.
- Copy for Sheets / Download CSV: every rank, one per line.
- Hide other names: share a chamber or a judge's order without showing who everyone else is.

Before a round:
- Judge prep: on a Congress pairings page, your chamber is highlighted, and judges you've had before show the ranks they gave you.
- Paradigm preview: hover a judge's name to read their paradigm.

Across your career:
- My career: your ranks and judges from every tournament, added in one click from your Tabroom record.
- Every judge's feedback in one place: search what they wrote, speech by speech. Open it any time from the toolbar icon.
- Compare two people side by side.

Tested on TOC and Glenbrooks results: it named the right judge in all 1,208 sessions.

Using it kindly: other people's ranks are there to help you learn what judges reward. Please don't post them with names attached.

Privacy: runs only on Tabroom, with your own sign-in, and sends nothing anywhere. Your career is saved only in your browser.

Not affiliated with Tabroom or the National Speech & Debate Association.

## Single purpose (for the review form)
Shows the judge-by-judge ranks behind Congressional Debate results on Tabroom results pages.

## Permission justification
storage: saves "My career" (results of people the user chooses to track, and judge statistics from pages they
open) in chrome.storage.local on the user's own computer. Nothing is uploaded. The content script runs only on
https://www.tabroom.com/index/tourn/results/event_results.mhtml*,
https://www.tabroom.com/index/tourn/results/round_results.mhtml*,
https://www.tabroom.com/index/tourn/postings/round.mhtml* (pairings) and
https://www.tabroom.com/index/tourn/fields.mhtml* (entries), and on the signed-in user's own record
pages https://www.tabroom.com/user/student/index.mhtml* and https://www.tabroom.com/user/student/history.mhtml*.
It reads other tabroom.com result, ballot and paradigm pages from the same site.

## Privacy policy URL
https://github.com/ducc-coder/congress-ballot-reader/blob/main/PRIVACY.md

## Data use answers
- Collects user data: No. Career data is stored only locally in chrome.storage.local and is never transmitted.
- Sells or transfers data: No.

## Images (store/images/)
- Small promo tile, 440x280: promo-tile-440x280.png (done).
- Icon: extension/icons/icon128.png (done).
- Screenshots, 1280x800 (done). Every student and judge name is replaced with a made-up one, and the paradigm in
  screenshot 3 is sample text:
  1. screenshot-1-judge-ranks.png: "Show everyone", every session from prelims to the final.
  2. screenshot-2-by-judge.png: one chamber in each judge's order, and how closely each judge's ranks matched the others.
  3. screenshot-3-pairings-prep.png: judge prep marks and a paradigm preview.
  4. screenshot-4-compare.png: My career, Compare two people.
  5. screenshot-5-feedback.png: the My career page, what each judge wrote (invented sample feedback).
