// ---- styles for the bar, its panels, the career page and the pairings page (extension only) ----
// Tabroom's own CSS restyles buttons and inputs, so everything inside the bar and its panels is reset first.
const BAR_STYLES = /* css */ `
  #judge-ranks-bar,
  #judge-ranks-panel {
    all: initial;
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    margin: 10px 0;
    padding: 12px 14px;
    border: 1px solid #c9d6e3;
    border-radius: 6px;
    background: #f4f8fb;
    font:
      14px/1.3 -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Helvetica,
      Arial,
      sans-serif;
    color: #1b365d;
  }

  /* Tabroom's column-resize handles are placed before the bar is added, so they overlap it; stay on top of them. */
  #judge-ranks-bar,
  #judge-ranks-panel {
    position: relative;
    z-index: 20;
  }

  /* Not inside icons: the reset would wipe an svg path's shape, which counts as a style. */
  #judge-ranks-bar *:not(:where(svg, svg *)),
  #judge-ranks-panel *:not(:where(svg, svg *)) {
    all: revert;
    box-sizing: border-box;
    font: inherit;
    color: inherit;
    margin: 0;
  }

  /* Tabroom puts an empty ::after on every div (a clearfix); in a flex row it takes a slot and a gap of its own. */
  #judge-ranks-bar::after,
  #judge-ranks-bar div::after,
  #judge-ranks-panel::after,
  #judge-ranks-panel div::after {
    content: none !important;
    display: none !important;
  }

  #judge-ranks-bar .jr-label,
  #judge-ranks-panel .jr-label {
    font-weight: 600;
  }

  #judge-ranks-bar .jr-btn,
  #judge-ranks-panel .jr-btn {
    display: inline-block;
    width: auto;
    min-width: 0;
    height: auto;
    padding: 0 12px;
    border: 1px solid #1b365d;
    border-radius: 4px;
    background: #1b365d;
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    line-height: 28px;
    white-space: nowrap;
    cursor: pointer;
    text-transform: none;
    letter-spacing: normal;
  }

  #judge-ranks-bar a.jr-btn {
    text-decoration: none;
  }

  #judge-ranks-bar .jr-btn:hover {
    background: #26497a;
  }

  #judge-ranks-bar .jr-btn.jr-light,
  #judge-ranks-panel .jr-btn.jr-light {
    background: #fff;
    color: #1b365d;
  }

  #judge-ranks-bar .jr-btn.jr-light,
  #judge-ranks-panel .jr-btn.jr-light {
    border-color: #9aaabb;
  }

  #judge-ranks-bar .jr-btn.jr-light:hover,
  #judge-ranks-panel .jr-btn.jr-light:hover {
    background: #e8eef5;
  }

  /* Things you do with the ranks once they're there (copy, download, delete) are quieter than the views. */
  #judge-ranks-bar .jr-btn.jr-quiet,
  #judge-ranks-panel .jr-btn.jr-quiet {
    padding: 0 4px;
    border-color: transparent;
    background: none;
    color: #1b365d;
  }

  #judge-ranks-bar .jr-btn.jr-quiet:hover,
  #judge-ranks-panel .jr-btn.jr-quiet:hover {
    background: none;
    text-decoration: underline;
  }

  #judge-ranks-panel .jr-btn.jr-danger {
    color: #8b2323;
  }

  #judge-ranks-bar .jr-btn:disabled,
  #judge-ranks-panel .jr-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  #judge-ranks-bar :focus-visible,
  #judge-ranks-panel :focus-visible {
    outline: 2px solid #4a7fc1;
    outline-offset: 1px;
  }

  #judge-ranks-bar .jr-break-row {
    flex-basis: 100%;
    height: 0;
  }

  #judge-ranks-bar input,
  #judge-ranks-bar select,
  #judge-ranks-panel input,
  #judge-ranks-panel select {
    height: 30px;
    padding: 0 8px;
    border: 1px solid #9aaabb;
    border-radius: 4px;
    background: #fff;
    color: #222;
    font-size: 13px;
  }

  #judge-ranks-bar input {
    width: 170px;
  }

  #judge-ranks-bar select {
    width: 180px;
  }

  #judge-ranks-panel select {
    flex: 0 1 340px;
    min-width: 0;
  }

  #judge-ranks-panel .jr-pick select {
    flex-basis: 200px;
  }

  /* A box and its button are one control: joined, and kept together when the bar wraps. */
  #judge-ranks-bar .jr-grp,
  #judge-ranks-panel .jr-grp {
    display: inline-flex;
    align-items: stretch;
  }

  #judge-ranks-bar .jr-grp > :first-child,
  #judge-ranks-panel .jr-grp > :first-child {
    border-right: 0;
    border-radius: 4px 0 0 4px;
  }

  #judge-ranks-bar .jr-grp > .jr-btn,
  #judge-ranks-panel .jr-grp > .jr-btn {
    border-radius: 0 4px 4px 0;
  }

  #judge-ranks-bar .jr-share {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    margin-left: auto;
  }

  #judge-ranks-bar .jr-status {
    flex-basis: 100%;
    color: #555;
    font-size: 13px;
  }

  #judge-ranks-bar .jr-status:empty {
    display: none;
  }

  #judge-ranks-bar .jr-anon {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    color: #1b365d;
    font-size: 13px;
  }

  #judge-ranks-bar .jr-anon input {
    width: auto;
    height: auto;
    margin: 0;
    padding: 0;
    cursor: pointer;
  }

  #judge-ranks-panel {
    display: block;
  }

  #judge-ranks-panel .jr-ptop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  #judge-ranks-panel .jr-ptop .jr-label {
    font-size: 15px;
  }

  #judge-ranks-panel .jr-close {
    margin-left: auto;
  }

  #judge-ranks-panel .jr-phead {
    margin: 18px 0 6px;
    font-size: 14px;
    font-weight: 600;
  }

  #judge-ranks-panel a {
    color: #1b365d;
    text-decoration: underline;
  }

  #judge-ranks-panel .jr-phead a {
    margin-left: 8px;
    font-weight: 400;
  }

  /* Lines between rows only; every table is as wide as the panel, so their edges line up. */
  #judge-ranks-panel table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid #d5dee8;
    background: #fff;
    font-size: 13px;
  }

  #judge-ranks-panel th,
  #judge-ranks-panel td {
    padding: 7px 10px;
    border: 0;
    border-bottom: 1px solid #e3e9f0;
    text-align: left;
    vertical-align: baseline;
  }

  #judge-ranks-panel tbody tr:last-child td {
    border-bottom: 0;
  }

  #judge-ranks-panel th {
    padding: 5px 10px;
    background: #e8eef5;
    color: #46586c;
    font-size: 12px;
    font-weight: 600;
    vertical-align: bottom;
  }

  #judge-ranks-panel .jr-ptop + div {
    margin-top: 8px;
  }

  #judge-ranks-panel .jr-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  #judge-ranks-panel .jr-vs {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 8px;
    white-space: nowrap;
  }

  #judge-ranks-panel .jr-last-r th:last-child,
  #judge-ranks-panel .jr-last-r td:last-child {
    width: 1%;
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  #judge-ranks-panel .jr-last-r td:first-child {
    width: 36%;
  }

  #judge-ranks-panel td .jr-sessions {
    max-width: none;
    margin: 0;
  }

  #judge-ranks-panel td .jr-sub {
    display: block;
    margin-top: 2px;
    color: #5a6b7d;
    font-size: 12px;
  }

  /* A judge's ranks at each tournament, one per line: rank, tournament, sessions. */
  #judge-ranks-panel .jr-hl {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  #judge-ranks-panel .jr-hl + .jr-hl {
    margin-top: 4px;
  }

  #judge-ranks-panel .jr-hl .jr-rk {
    flex: none;
    min-width: 2.2em;
  }

  #judge-ranks-panel .jr-hl .jr-when {
    color: #5a6b7d;
    font-size: 12px;
    white-space: nowrap;
  }

  #judge-ranks-panel .jr-pnote {
    margin-top: 6px;
    color: #5a6b7d;
    font-size: 12px;
  }

  #judge-ranks-panel .jr-pnote.jr-failed {
    color: #8b2323;
    font-weight: 600;
  }

  #judge-ranks-panel .jr-psub {
    margin: 12px 0 5px;
    color: #333;
    font-size: 13px;
  }

  #judge-ranks-panel tr.jr-sel td {
    background: #fff3c4;
    font-weight: 600;
  }

  #judge-ranks-panel .jr-tracked {
    margin-top: 10px;
    gap: 6px 8px;
    font-size: 13px;
  }

  #judge-ranks-panel .jr-chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 30px;
    padding: 0 4px 0 10px;
    border: 1px solid #b9c7d6;
    border-radius: 15px;
    background: #fff;
  }

  #judge-ranks-panel .jr-chip.jr-on {
    border-color: #1b365d;
    box-shadow: inset 0 0 0 1px #1b365d;
  }

  #judge-ranks-panel .jr-who {
    padding: 0;
    border: 0;
    background: none;
    color: #1b365d;
    cursor: pointer;
  }

  #judge-ranks-panel .jr-on .jr-who {
    font-weight: 600;
  }

  /* Results, Compare, Judges */
  #judge-ranks-panel .jr-tabs {
    display: inline-flex;
    gap: 4px;
    margin-left: 6px;
  }

  #judge-ranks-panel .jr-tab {
    padding: 0 12px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: #46586c;
    font-size: 13px;
    font-weight: 600;
    line-height: 30px;
    cursor: pointer;
  }

  #judge-ranks-panel .jr-tab:hover {
    background: #e8eef5;
  }

  #judge-ranks-panel .jr-tab[aria-pressed="true"] {
    background: #dde7f2;
    color: #1b365d;
  }

  #judge-ranks-panel .jr-pbody > .jr-ptop {
    margin: 12px 0;
  }

  #judge-ranks-panel .jr-more {
    margin-top: 4px;
  }

  #jr-career #judge-ranks-panel {
    margin: 0;
    padding: 16px 18px;
    background: #fff;
  }

  #jr-career #judge-ranks-panel .jr-tabs {
    margin-left: 0;
  }

  #judge-ranks-panel input.jr-wide {
    flex: 0 1 280px;
    width: auto;
  }

  #judge-ranks-panel .jr-empty {
    margin: 14px 0;
    font-size: 13px;
  }

  /* Feedback: a fold per tournament, then a block per judge. */
  #judge-ranks-panel .jr-when {
    color: #5a6b7d;
    font-size: 12px;
    font-weight: 400;
    white-space: nowrap;
  }

  #judge-ranks-panel .jr-fb {
    border-top: 1px solid #d5dee8;
  }

  #judge-ranks-panel .jr-fb > summary {
    padding: 10px 2px;
    font-weight: 600;
    cursor: pointer;
  }

  #judge-ranks-panel .jr-fb > summary .jr-when {
    margin-left: 10px;
  }

  #judge-ranks-panel .jr-fcard {
    margin: 0 0 20px 18px;
  }

  #judge-ranks-panel .jr-fhead {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  #judge-ranks-panel .jr-fhead .jr-sl {
    min-width: 42px;
  }

  #judge-ranks-panel .jr-fitem {
    margin: 8px 0 0 48px;
  }

  #judge-ranks-panel .jr-fmeta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
    font-size: 13px;
  }

  #judge-ranks-panel .jr-fmeta b {
    font-weight: 600;
  }

  #judge-ranks-panel .jr-ftext {
    max-width: 72ch;
    margin-top: 2px;
    color: #2b3b4d;
    font-size: 13.5px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  #judge-ranks-panel mark {
    background: #ffe58a;
  }

  #judge-ranks-panel .jr-x {
    padding: 0 6px;
    border: 0;
    background: none;
    color: #5a6b7d;
    font-weight: 700;
    cursor: pointer;
  }

  #judge-ranks-panel .jr-x:hover {
    color: #8b2323;
  }

  #judge-ranks-panel input {
    width: 190px;
  }

  #judge-ranks-panel input[type="checkbox"] {
    flex: none;
    width: auto;
    height: auto;
    margin: 0;
  }

  #judge-ranks-panel .jr-auto {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
  }

  #judge-ranks-panel .jr-foot {
    margin-top: 18px;
    padding-top: 12px;
    border-top: 1px solid #d5dee8;
    gap: 6px 14px;
  }

  #judge-ranks-panel .jr-foot .jr-auto {
    flex-basis: 100%;
  }

  #judge-ranks-panel .jr-foot .jr-pnote {
    margin-top: 0;
  }

  #judge-ranks-panel .jr-foot .jr-danger {
    margin-left: auto;
  }

  table td button.jr-row.jr-row {
    all: revert;
    display: block;
    width: fit-content;
    margin: 4px 0 0;
    padding: 1px 8px;
    border: 1px solid #9aaabb;
    border-radius: 10px;
    background: #fff;
    color: #1b365d;
    font:
      600 11px/1.3 -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Helvetica,
      Arial,
      sans-serif;
    white-space: normal;
    word-break: normal;
    overflow-wrap: normal;
    text-align: center;
    cursor: pointer;
    vertical-align: middle;
    width: auto;
    height: auto;
    text-transform: none;
  }

  /* The button may wrap to "Judge / ranks": Tabroom fits wide tables (10 judge columns) by squeezing every column,
     and a button that can't wrap would stop the Entry column squeezing and push the table under the sidebar. */
  table td button.jr-row.jr-row:hover {
    background: #e8eef5;
  }

  /* Judge prep on pairings pages (prep.js): the tracked person's chamber, their name, and the line under known judges. */
  tr.jr-mine > td {
    background: #fff3b0 !important;
  }

  span.jr-me {
    font-weight: 700;
  }

  .jr-prep {
    display: block;
    margin-top: 2px;
    color: #5b41a8;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.5;
    white-space: normal;
    cursor: default;
  }

  /* Paradigm preview (prep.js), shown on hover over any judge link the extension draws. */
  #jr-paradigm {
    all: initial;
    position: fixed;
    z-index: 2147483000;
    box-sizing: border-box;
    max-height: 320px;
    overflow: auto;
    padding: 10px 12px;
    border: 1px solid #b9c7d6;
    border-radius: 6px;
    background: #fff;
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.18);
    font:
      13px/1.45 -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Helvetica,
      Arial,
      sans-serif;
    color: #1b2b3c;
  }

  #jr-paradigm[hidden] {
    display: none;
  }

  #jr-paradigm .jr-pt {
    display: block;
    margin-bottom: 4px;
    font-weight: 700;
    color: #1b365d;
  }

  #jr-paradigm .jr-pb {
    display: block;
    white-space: pre-line;
  }

  #jr-paradigm .jr-pf {
    display: block;
    margin-top: 6px;
    color: #6a7a8c;
    font-size: 11.5px;
  }

  /* The all-sessions table built on round results pages, styled like Tabroom's results tables.
     Tabroom makes every table fixed-layout (equal columns); this one sizes columns to their content. */
  #judge-ranks-combined {
    width: 100%;
    table-layout: auto !important;
    margin: 4px 0 18px;
    border-collapse: collapse;
    font-size: 14px;
  }

  #judge-ranks-combined tbody tr {
    background: #fff;
  }

  #judge-ranks-combined th {
    padding: 8px;
    border-bottom: 2px solid #f0a830;
    background: #fbebcc;
    text-align: left;
    font-weight: 600;
  }

  #judge-ranks-combined td {
    padding: 8px;
    border-bottom: 1px solid #e4e4e4;
    vertical-align: middle;
  }

  #judge-ranks-combined tbody tr:nth-child(even) {
    background: #f6f6f6;
  }

  #judge-ranks-combined td:first-child,
  #judge-ranks-combined th:first-child {
    text-align: right;
    white-space: nowrap;
  }

  .jr-combined-head {
    margin: 14px 0 4px;
    font:
      600 14px/1.4 -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Helvetica,
      Arial,
      sans-serif;
    color: #1b365d;
  }
`;
