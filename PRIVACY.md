# Privacy policy: Congress Ballot Reader for Tabroom

Effective December 20, 2026. Updated for version 1.1.0.

Congress Ballot Reader is a browser extension that shows which judge gave each Congressional Debate competitor each
rank on Tabroom.com. This policy covers what it reads, what it keeps, and where that goes.

## The short version
The extension has no server. It sends nothing to the developer or to anyone else, has no analytics or tracking, and
shows no ads. Everything it saves stays in your own browser.

## What it reads
- **Tabroom pages you open.** It runs only on Tabroom results pages (`event_results.mhtml`), round results pages
  (`round_results.mhtml`), pairings pages (`postings/round.mhtml`), entries pages (`fields.mhtml`), and your own Tabroom record pages
  (`user/student/index.mhtml` and `user/student/history.mhtml`, which list your tournaments and your ballots).
- **Other Tabroom pages, when you ask.** When you click one of its buttons (or hover a judge's name for a paradigm
  preview), it loads other tabroom.com pages for the same tournament: round results, pairings, your own ballots,
  and judges' paradigm pages. These loads go only to tabroom.com, with your own Tabroom sign-in, the same as if you
  opened the pages yourself. It loads them one at a time and keeps them only until you leave the page.

## What it saves
"My career" (called "My season" before version 1.2.0) is saved in the extension's own storage in your browser (`chrome.storage.local`):
- the names of the people you choose to track (you, automatically, unless you turn that off), and their places and
  judge ranks from the tournaments you open;
- the feedback judges wrote to you on your own ballots, when you add tournaments from your own Tabroom record;
- for each judge on a page where you used "Show for everyone": how many people they ranked, how closely their ranks
  agreed with the other judges', and whether they were the parliamentarian;
- the names of those tournaments, and your settings.

This data never leaves your computer. It is not synced to your Google account or to any server. You can delete all
of it at any time with "Delete saved data" in the My career panel, and it is deleted when you remove the extension.

## Copies and downloads
"Copy for Sheets" puts the table on your clipboard, and "Download CSV" saves a file to your computer, only when you
click them. Neither sends anything anywhere.

## What it does not do
- It does not collect, transmit, sell or share personal information.
- It does not read your Tabroom password or any page outside tabroom.com.
- It does not use cookies of its own, remote code, or third-party services. The Congress Wire and DebQuery buttons on
  entries pages are ordinary links: they open those sites in a new tab when you click, and the extension sends them nothing.

## Children
Many Tabroom users are high school students. Because the extension collects nothing and sends nothing, it gathers
no information about anyone, children included.

## Changes
If this policy changes, the new version will be posted here with a new effective date.

## Contact
Questions: open an issue at https://github.com/ducc-coder/congress-ballot-reader/issues.

Congress Ballot Reader is not affiliated with Tabroom or the National Speech & Debate Association.
