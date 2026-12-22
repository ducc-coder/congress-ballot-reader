// ---- styles for what's drawn inside Tabroom's tables ----
// Everything the extension adds has a class starting with jr-. Tabroom restyles plain elements, so these undo that.
const CELL_STYLES = /* css */ `
  /* A line's width is capped so the column wraps instead of squeezing the other columns; useSpareWidth lifts the
     cap where the column came out wider anyway. */
  .jr-scroll {
    max-width: 100%;
    overflow-x: auto;
  }

  /* One grid per cell, so every session's label sits in one column and every session's judges start at the same place.
     The label column fits "Final" and "Qtr1", so judges start at the same place from row to row too. */
  .jr-sessions {
    display: grid;
    grid-template-columns: minmax(42px, auto) 1fr;
    align-items: baseline;
    gap: 4px 6px;
    max-width: max(390px, var(--jr-room, 390px));
    margin: 3px 0;
    line-height: 1.3;
  }

  /* Tabroom gives every div an empty ::after (a clearfix), which would take a grid cell of its own. */
  .jr-line {
    display: contents;
  }

  .jr-line::before,
  .jr-line::after,
  .jr-sessions::after,
  .jr-sessions::before {
    content: none !important;
    display: none !important;
  }

  .jr-line.jr-raw {
    display: block;
    grid-column: 1/-1;
  }

  .jr-tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
  }

  /* Tabroom breaks words anywhere (word-break:break-word), which let the table shrink School to one letter. */
  table.jr-compact > * > tr > th,
  table.jr-compact > * > tr > td {
    word-break: normal;
    overflow-wrap: normal;
  }

  table.jr-compact > thead > tr > th,
  table.jr-compact > thead > tr > th .tablesorter-header-inner {
    white-space: nowrap;
    word-break: normal;
  }

  .jr-sl {
    justify-self: start;
    padding: 0 5px;
    border: 1px solid transparent;
    border-radius: 4px;
    color: #5a6b7d;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.6;
    white-space: nowrap;
  }

  .jr-rk {
    display: inline-block;
    min-width: 1.7em;
    padding: 0 4px;
    border-radius: 3px;
    color: #1b1b1b;
    font-size: 12px;
    font-weight: 700;
    text-align: center;
    line-height: 1.5;
  }

  .jr-p {
    display: inline-block;
    padding: 0 3px;
    border-radius: 3px;
    background: #e7e1f6;
    color: #4b3a80;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.5;
  }

  /* A judge's tag is one piece: P, name and rank fill its height edge to edge, with the same space on both sides of
     the name, so a tag without a rank or without a P is as tall and as evenly spaced as the rest. */
  .jr-pill {
    display: inline-flex;
    align-items: stretch;
    overflow: hidden;
    white-space: nowrap;
    border: 1px solid #cdd8e3;
    border-radius: 4px;
    background: #fff;
    font-size: 12.5px;
    line-height: 20px;
  }

  /* Each part centers its own text, so P, name, mark and rank share one middle line whatever their font size. */
  .jr-pill .jr-nm,
  .jr-pill .jr-rk,
  .jr-pill .jr-p {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 20px;
    line-height: 20px;
  }

  .jr-pill .jr-nm {
    gap: 4px;
    padding: 0 7px;
  }

  .jr-pill .jr-rk {
    min-width: 24px;
    padding: 0 3px;
    border-radius: 0;
  }

  .jr-pill .jr-p {
    min-width: 16px;
    padding: 0 1px;
    border-radius: 0;
  }

  /* An underline drawn as text, not a border: Tabroom's tall line height left a border hanging far below the name. */
  a.jr-judge {
    color: #1b365d;
    text-decoration: underline dotted #8a9bb0 1px;
    text-underline-offset: 2px;
  }

  /* Inside a tag the box already marks the name, so the underline waits for the mouse.
     Tabroom pads every link by 3px and makes it a block, which made tags taller than their rank. */
  .jr-pill a.jr-judge {
    display: block;
    margin: 0;
    padding: 0;
    border: 0;
    line-height: 20px;
    text-decoration: none;
  }

  a.jr-judge:hover,
  a.jr-judge:focus-visible,
  .jr-pill a.jr-judge:hover,
  .jr-pill a.jr-judge:focus-visible {
    text-decoration: underline solid #1b365d 1px;
  }

  /* Outlined, not filled: filled colors mean ranks. */
  .jr-sl.jr-sl-split {
    border-color: #8b2323;
    background: #fff;
    color: #8b2323;
  }

  /* Once a row shows its ranks, its own Ranks button has nothing left to do. */
  tr:has(.jr-sessions) button.jr-row.jr-row {
    display: none;
  }

  .jr-hide {
    display: none !important;
  }

  .jr-seen {
    display: inline-flex;
    align-items: center;
    color: #6b4fbf;
  }

  .jr-prep .jr-rk {
    vertical-align: baseline;
  }

  .jr-prep .jr-seen,
  #judge-ranks-bar .jr-seen {
    vertical-align: -1px;
  }

  #judge-ranks-bar .jr-seen {
    display: inline-flex;
    color: #6b4fbf;
  }

  .jr-seen svg,
  #judge-ranks-bar .jr-seen svg {
    display: block;
    width: 11px;
    height: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  td.jr-break {
    white-space: nowrap;
    text-align: left;
    font-size: 12px;
  }

  td .jr-adv {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 8px;
    background: #d6f0d6;
    color: #1d5a1d;
    font-weight: 600;
  }

  td .jr-miss {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 8px;
    background: #fbe3c8;
    color: #7a3e00;
    font-weight: 600;
  }

  #judge-names-note .jr-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
    margin-top: 6px;
    color: #555;
  }

  #judge-names-note .jr-lg {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  #judge-names-note button.jr-mini {
    all: revert;
    margin-left: auto;
    padding: 2px 9px;
    border: 1px solid #b9a24f;
    border-radius: 4px;
    background: #fff;
    color: #5a4a10;
    font:
      600 12px/1.4 -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Helvetica,
      Arial,
      sans-serif;
    cursor: pointer;
  }

  #judge-names-note button.jr-mini:hover {
    background: #fff3c4;
  }
`;
