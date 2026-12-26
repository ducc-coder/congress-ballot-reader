// Congress Ballot Reader for Tabroom. Everything runs in your browser; nothing is sent anywhere.
(() => {
// ---- core logic (no DOM) ----

// The Ballots column as sessions: "R13|5|(8)" is round 1, ranks 3 and 5, total 8.
function parseBallots(text) {
  const segments = text
    .replace(/\s+/g, '')
    .split(')')
    .filter(part => part.startsWith('R'));
  const sessions = [];
  let expectedRound = 1;

  for (const segment of segments) {
    const match = segment.match(/^R(\d+)\|(.*)\|\((\d+)$/);
    if (!match) {
      sessions.push({ raw: segment + ')' });
      continue;
    }
    const digits = match[1];
    const rest = match[2] === '' ? [] : match[2].split('|').map(Number);
    const total = +match[3];
    let best = null;

    for (let split = 1; split < digits.length; split++) {
      const round = +digits.slice(0, split);
      const first = +digits.slice(split);
      const ranks = [first, ...rest];
      const sum = ranks.reduce((a, b) => a + b, 0);
      const score = (sum === total ? 2 : 0) + (round === expectedRound ? 1 : 0);
      if (!best || score > best.score) best = { score, round, ranks, total };
    }

    sessions.push(best);
    expectedRound = best.round + 1;
  }

  return sessions;
}

// The same name typed or spaced differently counts as one person.
const normalizeName = name => (name || '').replace(/\s+/g, ' ').trim().toLowerCase();

// A set of ranks as text, whatever order they came in: two rows match when these do.
const rankKey = ranks =>
  ranks
    .slice()
    .sort((a, b) => a - b)
    .join(',');

function capitalizeName(name) {
  return name.replace(
    /(^|[\s'-])([a-z])/g,
    (match, before, letter) => before + letter.toUpperCase(),
  );
}

// Label one row: a tied pair of judges is ambiguous only when this row's ranks from them differ.
function labelRow(slotNames, ranks) {
  const labels = ranks.map(String);
  const done = new Set();

  slotNames.forEach((slotName, slot) => {
    if (done.has(slot)) return;

    if (Array.isArray(slotName)) {
      const tiedSlots = slotNames
        .map((other, i) => (Array.isArray(other) && other.join() === slotName.join() ? i : -1))
        .filter(i => i >= 0);
      tiedSlots.forEach(i => done.add(i));
      const sameRank = tiedSlots.every(i => ranks[i] === ranks[tiedSlots[0]]);
      tiedSlots.forEach((tiedSlot, order) => {
        labels[tiedSlot] = sameRank
          ? `${slotName[order]} ${ranks[tiedSlot]}`
          : `${slotName.join(' or ')} ${ranks[tiedSlot]}`;
      });
    } else labels[slot] = slotName ? `${slotName} ${ranks[slot]}` : `? ${ranks[slot]}`;
  });

  return labels.join(', ');
}

// The same labels as data: [{name, rank, parli}], name '?' for an unknown judge, "A or B" when it can't tell.
function labelParts(slotNames, ranks) {
  return labelRow(slotNames, ranks)
    .split(', ')
    .map((text, i) => {
      const match = text.match(/^(.*) (\d+)$/);
      const name = match ? match[1] : text;
      const parli = / \(parli\)$/.test(name);
      return { name: parli ? name.replace(/ \(parli\)$/, '') : name, rank: ranks[i], parli };
    });
}

// Tabroom orders each session's judges by internal judge ID. A judge who appears in more than one
// of your sessions links those sessions' orders, which can settle a tie.
function resolveTies(names) {
  for (let pass = 0; pass < 5; pass++) {
    const edges = {};
    const addEdge = (a, b) => {
      (edges[a] = edges[a] || new Set()).add(b);
    };

    for (const slotNames of Object.values(names))
      slotNames.forEach((first, i) =>
        slotNames.forEach((second, otherSlot) => {
          if (i >= otherSlot || !first || !second) return;
          const firstNames = Array.isArray(first) ? first : [first];
          const secondNames = Array.isArray(second) ? second : [second];
          if (Array.isArray(first) && Array.isArray(second) && first.join() === second.join())
            return;

          firstNames.forEach(nameA =>
            secondNames.forEach(nameB => {
              if (nameA === nameB) return;
              const slotsOfA = slotNames
                .map((other, slot) =>
                  (Array.isArray(other) ? other : [other]).includes(nameA) ? slot : -1,
                )
                .filter(slot => slot >= 0);
              const slotsOfB = slotNames
                .map((other, slot) =>
                  (Array.isArray(other) ? other : [other]).includes(nameB) ? slot : -1,
                )
                .filter(slot => slot >= 0);
              if (Math.max(...slotsOfA) < Math.min(...slotsOfB)) addEdge(nameA, nameB);
            }),
          );
        }),
      );

    const comesBefore = (a, b) => {
      const visited = new Set([a]);
      const stack = [a];

      while (stack.length) {
        const current = stack.pop();

        for (const next of edges[current] || []) {
          if (next === b) return true;
          if (!visited.has(next)) {
            visited.add(next);
            stack.push(next);
          }
        }
      }

      return false;
    };

    let changed = false;

    for (const slotNames of Object.values(names)) {
      const done = new Set();

      slotNames.forEach((slotName, slot) => {
        if (!Array.isArray(slotName) || done.has(slot)) return;
        const slots = slotNames
          .map((other, i) => (Array.isArray(other) && other.join() === slotName.join() ? i : -1))
          .filter(i => i >= 0);
        slots.forEach(i => done.add(i));
        const order = slotName
          .slice()
          .sort((a, b) => (comesBefore(a, b) ? -1 : comesBefore(b, a) ? 1 : 0));
        const total = order.every((name, i) => i === 0 || comesBefore(order[i - 1], name));
        if (total) {
          slots.forEach((slot, position) => (slotNames[slot] = order[position]));
          changed = true;
        }
      });
    }

    if (!changed) break;
  }

  return names;
}

// Name each slot of each session using the user's own ballots.
// userSessions: {round: [ranks]}, history: {round: {chamber, judges: [{name, rank}]}}
function nameSlots(userSessions, history) {
  const names = {};

  for (const session of Object.keys(history)) {
    const ranks = userSessions[session];
    if (!ranks) continue;
    const judges = history[session].judges.filter(judge => judge.rank != null);

    names[session] = ranks.map(rank => {
      const candidates = judges
        .filter(judge => judge.rank === rank)
        .map(judge => capitalizeName(judge.name.split(',')[0].trim()));
      return candidates.length === 1 ? candidates[0] : candidates.length ? candidates : null;
    });
  }

  return resolveTies(names);
}

// Find who was in the user's chamber for a group of sessions, by exact cover:
// in every judge slot, ranks 1-10 appear exactly once and ranks 12+ at most once.
function findChamber(entries, userName, sessions, maxSolutions = 300) {
  const slots = [];
  for (const session of sessions) {
    const ranks = entries[userName]?.[session];
    if (!ranks) return null;
    ranks.forEach((_, slot) => slots.push([session, slot]));
  }

  const candidates = Object.keys(entries).filter(name =>
    sessions.every(
      session =>
        entries[name][session] &&
        entries[name][session].length === entries[userName][session].length,
    ),
  );

  const listItems = name => {
    const required = [];
    const extra = [];
    slots.forEach(([session, slot], i) => {
      const rank = entries[name][session][slot];
      if (rank <= 10) required.push(i + ':' + rank);
      else if (rank >= 12) extra.push(i + ':' + rank);
    });
    return { required, extra };
  };

  const itemsByName = {};
  candidates.forEach(name => (itemsByName[name] = listItems(name)));
  const primary = new Set();
  slots.forEach((_, i) => {
    for (let rank = 1; rank <= 10; rank++) primary.add(i + ':' + rank);
  });
  const coverers = {};
  for (const item of primary) coverers[item] = [];
  candidates.forEach(name =>
    itemsByName[name].required.forEach(item => coverers[item] && coverers[item].push(name)),
  );
  const optional = candidates.filter(name => itemsByName[name].required.length === 0);
  const covered = new Set();
  const usedExtra = new Set();
  const chosen = [];
  const solutions = [];
  const fits = name =>
    itemsByName[name].required.every(item => primary.has(item) && !covered.has(item)) &&
    itemsByName[name].extra.every(item => !usedExtra.has(item));
  const choose = name => {
    itemsByName[name].required.forEach(item => covered.add(item));
    itemsByName[name].extra.forEach(item => usedExtra.add(item));
    chosen.push(name);
  };
  const unchoose = name => {
    itemsByName[name].required.forEach(item => covered.delete(item));
    itemsByName[name].extra.forEach(item => usedExtra.delete(item));
    chosen.pop();
  };
  if (!fits(userName)) return { error: 'your own ranks do not fit a single chamber' };
  choose(userName);

  (function search() {
    if (solutions.length >= maxSolutions) return;
    let bestItem = null;
    let bestNames = null;

    for (const item of primary) {
      if (covered.has(item)) continue;
      const names = coverers[item].filter(name => !chosen.includes(name) && fits(name));
      if (!bestItem || names.length < bestNames.length) {
        bestItem = item;
        bestNames = names;
      }
      if (!names.length) return;
    }

    if (!bestItem) {
      solutions.push(chosen.slice());
      return;
    }
    for (const name of bestNames) {
      choose(name);
      search();
      unchoose(name);
    }
  })();

  if (!solutions.length) return { error: 'no consistent chamber found' };
  const counts = {};
  solutions.forEach(solution => solution.forEach(name => (counts[name] = (counts[name] || 0) + 1)));
  const sure = Object.keys(counts).filter(name => counts[name] === solutions.length);
  const maybe = Object.keys(counts).filter(name => counts[name] < solutions.length);

  return {
    sure,
    maybe,
    unplaceable: optional.filter(name => name !== userName),
    solutions: solutions.length,
    capped: solutions.length >= maxSolutions,
  };
}
// Tabroom's "Session N Round results" pages name each judge in a column, chamber by chamber.
async function fetchRoundResults(getPage, tournId) {
  let links = [...document.querySelectorAll('a[href*="round_results.mhtml"]')].map(link => ({
    label: link.textContent,
    url: new URL(link.getAttribute('href'), location.href),
  }));

  if (!links.length) {
    try {
      // The results index shows one event at a time, so look under each Congress event.
      const index = await getPage('/index/tourn/results/index.mhtml?tourn_id=' + tournId);
      const eventIds = [...(index.doc.querySelector('select[name=event_id]')?.options || [])]
        .filter(option => /congress|house|senate|chamber|legis/i.test(option.textContent))
        .map(option => option.value)
        .slice(0, 4);

      for (const eventId of eventIds) {
        const eventPage = await getPage(
          '/index/tourn/results/index.mhtml?tourn_id=' + tournId + '&event_id=' + eventId,
        );

        links.push(
          ...[...eventPage.doc.querySelectorAll('a[href*="round_results.mhtml"]')].map(link => ({
            label: link.textContent,
            url: new URL(link.getAttribute('href'), eventPage.url),
          })),
        );
      }
    } catch (error) {
      if (isSignedOut(error)) throw error;
    }
  }

  const seen = new Set();

  links = links
    .filter(link => {
      const roundId = link.url.searchParams.get('round_id');
      if (!roundId || seen.has(roundId)) return false;
      seen.add(roundId);
      return true;
    })
    .slice(0, 20);

  const lastName = text => {
    const words = text.trim().split(/\s+/);
    const last = (words.length > 1 ? words.slice(1) : words).join(' ');
    return /[a-z]/.test(last) && /[A-Z]/.test(last) ? last : capitalizeName(last.toLowerCase());
  };
  const pages = [];

  for (const link of links) {
    let doc;

    try {
      doc = (await getPage(link.url.pathname + link.url.search)).doc;
    } catch (error) {
      if (isSignedOut(error)) throw error;
      continue;
    }

    const chambers = [];
    let chamber = null;

    for (const row of doc.querySelectorAll('table tr')) {
      const cells = [...row.cells];
      if (cells.length < 4) continue;

      if (cells[0].tagName === 'TH') {
        const headers = cells.map(cell => cell.textContent.trim());
        const nameCol =
          ['Name', 'Entry', 'Code'].map(header => headers.indexOf(header)).find(i => i >= 0) ?? -1;
        const firstJudgeCol = headers.indexOf('Institution') + 1;
        if (nameCol < 0 || firstJudgeCol < 1) {
          chamber = null;
          continue;
        }

        chamber = {
          nameCol,
          firstJudgeCol,
          cols: cells.slice(firstJudgeCol).map(cell => {
            const text = cell.textContent.trim();
            const fullName = cell.getAttribute('title') || text.replace(/^[A-Z]+\d*\s*[–-]\s*/, '');
            const words = fullName.trim().split(/\s+/);
            return {
              name: lastName(fullName),
              first: words.length > 1 ? words[0] : '',
              parli: /^P\s*[–-]/.test(text),
            };
          }),
          rows: [],
        };

        chambers.push(chamber);
        continue;
      }

      if (!chamber) continue;

      chamber.rows.push({
        name: (cells[chamber.nameCol]?.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^[A-Z0-9]{1,4} (?=[A-Z][a-z])/, ''),
        school: (cells[chamber.firstJudgeCol - 1]?.textContent || '').replace(/\s+/g, ' ').trim(),
        ranks: cells.slice(chamber.firstJudgeCol).map(cell => {
          const match = cell.textContent.trim().match(/^\d+/);
          return match ? +match[0] : null;
        }),
      });
    }

    pages.push({
      label:
        link.label
          .replace(/\s+/g, ' ')
          .replace(/\s*Round results\s*$/i, '')
          .trim() || 'Round',
      chambers,
    });
  }

  const roundOrder = label => {
    const number = +(label.match(/\d+/) || [0])[0];

    return /final/i.test(label)
      ? 999
      : /sem/i.test(label)
        ? 998 + number / 100
        : /qtr|quarter|^q/i.test(label)
          ? 997 + number / 100
          : number || 500;
  };

  return pages.sort((a, b) => roundOrder(a.label) - roundOrder(b.label));
}

// Match each chamber's named judge columns to the Ballots numbers. The slot order in the Ballots column
// is usually the same for a whole chamber, but not always (at NCFL 2026 some people's slots were in another
// order), so each row is matched on its own: a judge is named for a slot when the ranks agree.
function roundResultNames(pages, entries) {
  const names = {};
  const parli = {};
  const chamberIds = {};
  const first = {};
  const nameByNormalized = {};
  Object.keys(entries).forEach(name => (nameByNormalized[normalizeName(name)] = name));

  pages.forEach((page, pageIndex) =>
    page.chambers.forEach((chamber, chamberIndex) => {
      const allCols = chamber.cols.map((_, i) => i);
      const judgeCols = allCols.filter(i => !chamber.cols[i].parli);
      const parliCols = allCols.filter(i => chamber.cols[i].parli);
      const knownRows = chamber.rows
        .map(row => ({ name: nameByNormalized[normalizeName(row.name)], ranks: row.ranks }))
        .filter(row => row.name);
      if (!knownRows.length) return;
      const rounds = new Set();
      knownRows.forEach(row => Object.keys(entries[row.name]).forEach(round => rounds.add(round)));

      // Some tournaments count the parliamentarian's rank in the Ballots column, some keep it separate: try both.
      let match = null;

      for (const usedCols of parliCols.length ? [judgeCols, allCols] : [judgeCols]) {
        if (!usedCols.length) continue;
        const fits = [];

        for (const round of rounds) {
          const rows = knownRows.filter(
            row => entries[row.name][round] && entries[row.name][round].length === usedCols.length,
          );
          if (rows.length < Math.max(2, Math.ceil(knownRows.length / 2))) continue;

          if (
            rows.every(
              row =>
                rankKey(usedCols.map(col => row.ranks[col])) === rankKey(entries[row.name][round]),
            )
          )
            fits.push({ round, rows, usedCols });
        }

        if (fits.length === 1) {
          match = fits[0];
          break;
        }
      }

      if (!match) return;
      const { round, rows, usedCols } = match;
      const labelOf = col => chamber.cols[col].name + (chamber.cols[col].parli ? ' (parli)' : '');
      const extraCols = parliCols.filter(col => !usedCols.includes(col));
      names[round] = names[round] || {};
      parli[round] = parli[round] || {};
      chamberIds[round] = chamberIds[round] || {};
      chamber.cols.forEach(col => {
        if (col.first) first[round + '|' + col.name] = col.first;
      });

      rows.forEach(row => {
        const colsLeft = usedCols.slice();
        names[round][row.name] = entries[row.name][round].map(rank => {
          const index = colsLeft.findIndex(col => row.ranks[col] === rank);
          return labelOf(colsLeft.splice(index, 1)[0]);
        });
        chamberIds[round][row.name] = pageIndex + '-' + chamberIndex;

        const parliRanks = extraCols
          .filter(col => row.ranks[col] != null)
          .map(col => ({
            name: chamber.cols[col].name,
            first: chamber.cols[col].first,
            rank: row.ranks[col],
          }));

        if (parliRanks.length) parli[round][row.name] = parliRanks;
      });
    }),
  );

  return { names, parli, chamber: chamberIds, first };
}

// For results pages with no Ballots column: each entry's ranks straight from the round results pages.
function roundResultSessions(pages, name) {
  const wanted = normalizeName(name);
  const sessions = [];

  pages.forEach((page, pageIndex) =>
    page.chambers.forEach((chamber, chamberIndex) => {
      const row = chamber.rows.find(row => normalizeName(row.name) === wanted);
      if (!row) return;

      const judges = chamber.cols
        .map((col, i) => ({
          name: col.name,
          first: col.first,
          parli: col.parli,
          rank: row.ranks[i],
        }))
        .filter(judge => judge.rank != null);

      const counted = judges.filter(judge => !judge.parli);
      const parlis = judges.filter(judge => judge.parli);

      sessions.push({
        label: page.label,
        judges: counted.map(judge => ({ name: judge.name, first: judge.first, rank: judge.rank })),
        total: null,
        extra: parlis.map(judge => ({ name: judge.name, first: judge.first, rank: judge.rank })),
        chamber: pageIndex + '-' + chamberIndex,
      });
    }),
  );

  return sessions;
}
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
// ---- drawing the Judge ranks cells, and the views built on them ----
// A session is {label, judges:[{name, first, rank, parli}], total, extra:[{name, first, rank}], chamber}.
// name: a judge's last name, '?' when unknown, "A or B" when two are possible, undefined for numbers only.
// extra: parliamentarians whose rank isn't counted in the total.
const pageData = (window.__judgeRanksData = window.__judgeRanksData || {
  byRow: new Map(),
  full: false,
});

// 1 green, 9 and past red. Rank caps differ, so everything past 9 gets the same red.
function rankColor(rank) {
  const capped = Math.max(1, Math.min(9, +rank || 9));
  return `hsl(${120 - (capped - 1) * 15},65%,84%)`;
}

const isKnownName = name => !!name && name !== '?' && !/ or /.test(name);

// Tabroom's paradigm search takes a first name or initial; one match opens that judge's paradigm.
function paradigmURL(judge) {
  return (
    'https://www.tabroom.com/index/paradigm.mhtml?search_first=' +
    encodeURIComponent((judge.first || '').replace(/\.$/, '')) +
    '&search_last=' +
    encodeURIComponent(judge.name)
  );
}

function judgeText(judge) {
  return judge.name
    ? `${judge.name}${judge.parli ? ' (parli)' : ''} ${judge.rank}`
    : String(judge.rank);
}

function sessionText(session) {
  if (session.raw) return session.raw;

  return (
    `${session.label}: ${session.judges.map(judgeText).join(', ')}` +
    (session.total != null ? ` (total ${session.total})` : '') +
    (session.extra && session.extra.length
      ? `; parli ${session.extra.map(judge => judge.name + (judge.rank != null ? ' ' + judge.rank : '')).join(', ')}`
      : '')
  );
}

// Judges more than 4 ranks apart in one session (not counting the parliamentarian).
function splitInfo(session) {
  const ranks = (session.judges || [])
    .filter(judge => !judge.parli)
    .map(judge => +judge.rank)
    .filter(Number.isFinite);
  if (ranks.length < 2) return null;
  const lowest = Math.min(...ranks);
  const highest = Math.max(...ranks);
  return highest - lowest >= 5 ? { lowest, highest } : null;
}

function judgeNode(judge) {
  if (!isKnownName(judge.name)) return document.createTextNode(judge.name);
  const link = document.createElement('a');
  link.className = 'jr-judge';
  link.href = paradigmURL(judge);
  link.target = '_blank';
  link.rel = 'noopener';
  link.title =
    'Open ' + (judge.first ? judge.first + ' ' : '') + judge.name + '\u2019s paradigm on Tabroom';
  link.textContent = judge.name;
  return link;
}

function rankChip(rank) {
  const box = document.createElement('span');
  box.className = 'jr-rk';
  box.textContent = rank;
  box.style.background = rank === '\u2013' ? 'none' : rankColor(rank);
  return box;
}

const shortLabel = label => label.replace(/^Session (\d+)$/, 'S$1');

// Sessions in the order they happen: prelims ("Session 2", "Rd3") by number, then elims (octos, quarters, semis,
// final). Sorting by name alone put "Final" before "Session 1".
function roundSortKey(label) {
  const text = (label || '').toLowerCase();
  const number = +((text.match(/(\d+)\s*$/) || [])[1] || 0);

  const tier = /double/.test(text)
    ? 1
    : /oct/.test(text)
      ? 2
      : /qu?a?rt|qtr/.test(text)
        ? 3
        : /semi/.test(text)
          ? 4
          : /final/.test(text)
            ? 5
            : 0;

  return [tier, number];
}

function compareRounds(a, b) {
  const keyA = roundSortKey(a);
  const keyB = roundSortKey(b);
  return keyA[0] - keyB[0] || keyA[1] - keyB[1] || a.localeCompare(b, undefined, { numeric: true });
}

// A session's judges in the order they're drawn: the judges, then the parliamentarian, so the P is always last.
// markJudgesSeenBefore (career.js) finds each judge's tag by this order too.
const judgesInOrder = session => [
  ...session.judges.filter(judge => !judge.parli).map(judge => ({ judge, uncounted: false })),
  ...session.judges.filter(judge => judge.parli).map(judge => ({ judge, uncounted: false })),
  ...(session.extra || []).map(judge => ({ judge, uncounted: true })),
];

// One judge: name and rank kept together so a line only ever breaks between judges.
function judgeTag(judge, uncounted) {
  const tag = document.createElement('span');
  tag.className =
    'jr-pill' + (judge.name ? '' : ' jr-num') + (judge.rank == null ? ' jr-norank' : '');

  if (judge.parli || uncounted) {
    const parliMark = document.createElement('span');
    parliMark.className = 'jr-p';
    parliMark.textContent = 'P';
    parliMark.title = uncounted ? 'Parliamentarian (not counted in the total)' : 'Parliamentarian';
    tag.appendChild(parliMark);
  }

  if (judge.name) {
    const nameBox = document.createElement('span');
    nameBox.className = 'jr-nm';
    nameBox.appendChild(judgeNode(judge));
    tag.appendChild(nameBox);
  }

  // A parliamentarian with no rank on record: the name alone.
  if (judge.rank != null) tag.appendChild(rankChip(judge.rank));
  else tag.title = 'Parliamentarian: no rank on record for this session';
  return tag;
}

// One session: its label ("S1", red when the judges split), then a tag per judge. Wrapped tags line up under
// the first tag, not under the label.
function sessionLine(session) {
  const line = document.createElement('div');
  line.className = 'jr-line';
  if (session.raw) {
    line.classList.add('jr-raw');
    line.textContent = session.raw;
    return line;
  }
  const label = document.createElement('span');
  label.className = 'jr-sl';
  label.textContent = shortLabel(session.label);
  label.title = session.label + (session.total != null ? `, total ${session.total}` : '');
  const split = splitInfo(session);
  if (split) {
    label.classList.add('jr-sl-split');
    label.title += ` \u00b7 split: judges ranked from ${split.lowest} to ${split.highest}`;
  }
  const tags = document.createElement('span');
  tags.className = 'jr-tags';
  judgesInOrder(session).forEach(({ judge, uncounted }) =>
    tags.appendChild(judgeTag(judge, uncounted)),
  );
  line.append(label, tags);
  return line;
}

function fillCell(cell, sessions) {
  cell.textContent = '';
  cell.dataset.jrText = sessions.map(sessionText).join('\n');
  const box = document.createElement('div');
  box.className = 'jr-sessions';
  sessions.forEach(session => box.appendChild(sessionLine(session)));
  cell.appendChild(box);
}

// Every Judge ranks cell is styled here, since Tabroom's CSS would restyle links and spans.
// The bar's panels reset every style inside them (against Tabroom's CSS), so the tag styles are repeated there with
// #judge-ranks-panel in front. Every selector in a list needs it, not just the first.
function stylesInsidePanel(css) {
  const rules = css.replace(/\/\*[^]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g);

  return rules
    .map(rule => rule.trim())
    .filter(rule => /^(\.|a\.)jr-/.test(rule))
    .map(rule => {
      const [selectors, body] = rule.split('{');
      const prefixed = selectors
        .split(',')
        .map(selector => selector.trim())
        .map(selector => (selector.startsWith('#') ? selector : '#judge-ranks-panel ' + selector));
      return prefixed.join(', ') + ' {' + body;
    })
    .join('\n');
}

function addCellStyles() {
  if (document.getElementById('judge-ranks-cell-style')) return;
  const style = document.createElement('style');
  style.id = 'judge-ranks-cell-style';

  style.textContent = CELL_STYLES + stylesInsidePanel(CELL_STYLES);
  document.head.appendChild(style);
  window.addEventListener('resize', useSpareWidth);
}

// Lets judge tags use the column's real width. Measured with the cap on, so it never takes room from other columns.
function useSpareWidth() {
  const tables = [...document.querySelectorAll('table')].filter(
    table => table.querySelector('td > .jr-sessions') && !table.closest('#judge-ranks-panel'),
  );
  tables.forEach(table => table.style.removeProperty('--jr-room'));

  const widths = tables.map(table => {
    const cell = table.querySelector('td > .jr-sessions').parentNode;
    const style = getComputedStyle(cell);
    return Math.floor(
      cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    );
  });

  tables.forEach((table, i) => {
    if (widths[i] > 390) table.style.setProperty('--jr-room', widths[i] + 'px');
  });
}

// Tabroom's own rank columns (S1 J1, PARL...) repeat what the Judge ranks column shows, and so do the
// tiebreakers after the first; State makes room. These are hidden once everyone's ranks are filled in.
function redundantColumns(headers) {
  if (!headers.some(header => /^(Ballots|Judge ranks)$/i.test(header))) return [];
  const isJudgeColumn = header => /^(S\d+\s*J\d+|PARL|Parli|P)$/i.test(header);
  const isKept = header =>
    !header ||
    /^(Place|Entry|School|Institution|Code|Name|Seed|Chamber|Section|Room|Ballots|Judge ranks|Break)$/i.test(
      header,
    );

  // Pages without per-judge columns (most Final Places pages) still get their extra tiebreakers hidden.
  const hidden = [];
  let first = true;

  headers.forEach((header, i) => {
    if (isKept(header)) return;
    if (isJudgeColumn(header) || header === 'State') {
      hidden.push(i);
      return;
    }
    if (first) {
      first = false;
      return;
    }
    hidden.push(i);
  });

  return hidden;
}

function headerTexts(table) {
  return [...table.tHead.rows[0].cells].map(cell =>
    cell.classList.contains('jr-break') ? 'Break' : cell.textContent.trim(),
  );
}

// Wide results tables (10 judge columns plus tiebreakers) can be wider than Tabroom's main column, and then run
// under the sidebar. Put each in a box that scrolls sideways instead. Tabroom's sticky header is a separate fixed copy
// of the header row that follows the sideways scroll, so clip it to the box's edges.
function fitTables() {
  document.querySelectorAll('table').forEach(table => {
    if (
      /-sticky$/.test(table.id) ||
      !table.tHead ||
      !table.tHead.rows[0] ||
      table.closest('.jr-scroll,#judge-ranks-panel')
    )
      return;

    if (!headerTexts(table).some(header => /^(Ballots|Judge ranks|Entry)$/.test(header))) return;
    const box = document.createElement('div');
    box.className = 'jr-scroll';
    table.parentNode.insertBefore(box, table);
    box.appendChild(table);

    const clipSticky = () => {
      const sticky =
        table.id &&
        document.getElementById(table.id + '-sticky')?.closest('.tablesorter-sticky-wrapper');
      if (!sticky) return;
      const boxRect = box.getBoundingClientRect();
      const stickyRect = sticky.getBoundingClientRect();
      sticky.style.clipPath = `inset(0 ${Math.max(0, stickyRect.right - boxRect.right)}px 0 ${Math.max(0, boxRect.left - stickyRect.left)}px)`;
    };

    box.addEventListener('scroll', () => {
      window.dispatchEvent(new Event('scroll'));
      requestAnimationFrame(clipSticky);
    });
    window.addEventListener('scroll', () => requestAnimationFrame(clipSticky), { passive: true });
    window.addEventListener('resize', () => requestAnimationFrame(clipSticky));
  });
}

function compactColumns(on) {
  pageData.compact = on;
  let anyHidden = false;

  document.querySelectorAll('table').forEach(table => {
    if (!table.tHead || !table.tHead.rows[0]) return;
    const headers = headerTexts(table);
    if (!headers.some(header => /^(Judge ranks|Ballots)$/.test(header))) return;
    const hidden = new Set(redundantColumns(headers));
    if (hidden.size) anyHidden = true;
    table.classList.toggle('jr-compact', on);
    table
      .querySelectorAll('tr')
      .forEach(row =>
        [...row.cells].forEach((cell, i) => cell.classList.toggle('jr-hide', on && hidden.has(i))),
      );
  });

  window.dispatchEvent(new Event('resize'));
  return anyHidden;
}

// The note above the table: what happened, a color legend, and the switch for Tabroom's columns.
function legendItem(...parts) {
  const item = document.createElement('span');
  item.className = 'jr-lg';
  item.append(...parts);
  return item;
}

function showNote(before, text) {
  addCellStyles();
  const box = document.getElementById('judge-names-note') || document.createElement('div');
  box.id = 'judge-names-note';
  box.style.cssText =
    'margin:8px 0;padding:8px 10px;background:#fff8e1;border:1px solid #e0c060;border-radius:4px;font-size:13px;line-height:1.4;';
  box.textContent = '';
  const message = document.createElement('div');
  message.textContent = text;
  box.appendChild(message);
  const legend = document.createElement('div');
  legend.className = 'jr-legend';
  const splitSample = document.createElement('span');
  splitSample.className = 'jr-sl jr-sl-split';
  splitSample.textContent = 'S1';
  const parliSample = document.createElement('span');
  parliSample.className = 'jr-p';
  parliSample.textContent = 'P';
  legend.append(
    legendItem(...[1, 3, 5, 7, '9+'].map(rankChip), 'rank'),
    legendItem(splitSample, 'judges 5+ apart'),
    legendItem(parliSample, 'parliamentarian'),
  );
  const hasRaw = [...document.querySelectorAll('table')].some(
    table => table.tHead && table.tHead.rows[0] && redundantColumns(headerTexts(table)).length,
  );

  if (hasRaw) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jr-mini';
    const updateLabel = () => {
      button.textContent = pageData.compact === false ? 'Fewer columns' : 'All columns';
    };
    updateLabel();
    button.addEventListener('click', () => {
      compactColumns(pageData.compact === false);
      updateLabel();
    });
    legend.appendChild(button);
  }

  box.appendChild(legend);
  if (before.parentNode.classList.contains('jr-scroll')) before = before.parentNode;
  before.parentNode.insertBefore(box, before);
}

// ---- export: one line per judge's rank ----
// Names as shown while "Hide other names" is on (ui.js turns it on): everyone except you and the people you track.
// Your own school stays readable on every row (a teammate's row showing "School C" next to yours would give it away).
pageData.hide = {
  on: false,
  keep: new Set(),
  focus: [],
  keepSchools: new Set(),
  names: new Map(),
  schools: new Map(),
};

function shownName(name) {
  const hide = pageData.hide;
  if (!hide.on || !name || hide.keep.has(normalizeName(name))) return name;
  if (!hide.names.has(name)) hide.names.set(name, 'Competitor\u00a0' + (hide.names.size + 1));
  return hide.names.get(name);
}

function shownSchool(school, name) {
  const hide = pageData.hide;
  if (
    !hide.on ||
    !school ||
    (name && hide.keep.has(normalizeName(name))) ||
    hide.keepSchools.has(school)
  )
    return school;

  if (!hide.schools.has(school)) {
    const count = hide.schools.size;

    hide.schools.set(
      school,
      'School\u00a0' +
        String.fromCharCode(65 + (count % 26)) +
        (count >= 26 ? Math.floor(count / 26) + 1 : ''),
    );
  }

  return hide.schools.get(school);
}

function exportRows() {
  const lines = [['Entry', 'School', 'Session', 'Judge', 'Rank', 'Role', 'Session total', 'Split']];

  // In page order, whatever order the rows were filled in.
  const records = [...pageData.byRow.entries()]
    .filter(([row]) => row.isConnected)
    .sort(([rowA], [rowB]) =>
      rowA.compareDocumentPosition(rowB) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map(([, record]) => record);

  for (const record of records)
    for (const session of record.sessions) {
      if (session.raw) continue;
      const split = splitInfo(session) ? 'yes' : '';
      const shownEntry = shownName(record.entry);
      const school = shownSchool(record.school, record.entry);

      session.judges.forEach(judge =>
        lines.push([
          shownEntry,
          school,
          session.label,
          judge.name && judge.name !== '?' ? judge.name : '',
          judge.rank,
          judge.parli ? 'parliamentarian' : 'judge',
          session.total ?? '',
          split,
        ]),
      );

      (session.extra || []).forEach(judge =>
        lines.push([
          shownEntry,
          school,
          session.label,
          judge.name,
          judge.rank,
          'parliamentarian (not counted)',
          session.total ?? '',
          split,
        ]),
      );
    }

  return lines;
}

const toCSV = rows =>
  rows
    .map(row =>
      row
        .map(value => {
          const text = String(value ?? '');
          return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
        })
        .join(','),
    )
    .join('\r\n');

const toTSV = rows =>
  rows
    .map(row => row.map(value => String(value ?? '').replace(/[\t\n]/g, ' ')).join('\t'))
    .join('\n');

function downloadCSV(rows) {
  const fileName =
    ((document.querySelector('h2,h3')?.textContent || 'judge-ranks').trim() + ' judge ranks')
      .replace(/[^\w -]+/g, '')
      .trim()
      .replace(/\s+/g, '-') + '.csv';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv' }));
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  return fileName;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {}
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.cssText = 'position:fixed;left:-9999px;top:0;';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (error) {}
  textarea.remove();
  return copied;
}

// ---- judge view: how one judge ranked their chamber ----
// How closely one judge's ranks followed the rest of the chamber: for each person they ranked, their rank
// against the average of every other judge's (parli included) rank for that person in that session.
function measureAgreement(judgeEntry) {
  const points = judgeEntry.rows
    .filter(row => Number.isFinite(+row.rank) && row.otherRanks.length)
    .map(row => [+row.rank, row.otherRanks.reduce((a, b) => a + b, 0) / row.otherRanks.length]);
  if (points.length < 3) return null;
  const count = points.length;
  const meanRank = points.reduce((a, point) => a + point[0], 0) / count;
  const meanOthers = points.reduce((a, point) => a + point[1], 0) / count;
  let sumXY = 0;
  let sumXX = 0;
  let sumYY = 0;
  points.forEach(([x, y]) => {
    sumXY += (x - meanRank) * (y - meanOthers);
    sumXX += (x - meanRank) ** 2;
    sumYY += (y - meanOthers) ** 2;
  });
  return {
    correlation: sumXX && sumYY ? sumXY / Math.sqrt(sumXX * sumYY) : null,
    diff: points.reduce((a, [x, y]) => a + Math.abs(x - y), 0) / count,
    count,
  };
}

// Describes how a judge ranked, not how good they are: judges can rank differently for good reasons (their paradigm).
function agreementWord(correlation) {
  return correlation == null
    ? 'n/a'
    : correlation >= 0.7
      ? 'very similar'
      : correlation >= 0.4
        ? 'similar'
        : correlation >= 0.1
          ? 'somewhat different'
          : 'very different';
}

function agreementPhrase(correlation) {
  const word = agreementWord(correlation);
  return `their ranks are usually ${word} ${/similar$/.test(word) ? 'to' : 'from'} the other judges\u2019 (${correlation.toFixed(2)})`;
}

const capitalizeFirst = text => text.charAt(0).toUpperCase() + text.slice(1);

function agreementText(agree) {
  return agree && agree.correlation != null
    ? `${capitalizeFirst(agreementWord(agree.correlation))} (${agree.correlation.toFixed(2)})`
    : 'Not enough ranks';
}

// Every named judge, grouped by chamber. A judge sits in one chamber per session, so judges who ranked the
// same person in the same session were in the same chamber: that groups them whatever way the page splits
// its tables (by chamber at Glenbrooks, by placing on most Final Places pages).
function buildJudgeIndex() {
  const entries = {};
  const parents = {};
  let nextOrder = 0;
  const findRoot = key => (parents[key] === key ? key : (parents[key] = findRoot(parents[key])));
  const rows = [...pageData.byRow]
    .filter(([row]) => row.isConnected)
    .sort(([rowA], [rowB]) =>
      rowA.compareDocumentPosition(rowB) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );

  for (const [, record] of rows) {
    for (const session of record.sessions) {
      if (session.raw) continue;
      const judges = [
        ...session.judges.map(judge => ({ ...judge })),
        ...(session.extra || []).map(judge => ({ ...judge, parli: true, uncounted: true })),
      ];
      const keys = [];

      judges.forEach((judge, index) => {
        if (!isKnownName(judge.name) || judge.rank == null) return;

        const key = [
          session.label,
          judge.name,
          (judge.first || '').charAt(0),
          judge.parli ? 'P' : '',
          session.chamber || '',
        ].join('|');

        if (!parents[key]) parents[key] = key;

        const judgeEntry =
          entries[key] ||
          (entries[key] = {
            key,
            name: judge.name,
            first: judge.first,
            parli: judge.parli,
            uncounted: !!judge.uncounted,
            label: session.label,
            known: session.chamber,
            chName: session.chamberName,
            order: nextOrder++,
            rows: [],
          });

        // A judge with no rank here presided as parliamentarian without ranking: named once under the table, not per row.
        const others = judges.filter(
          (other, otherIndex) => otherIndex !== index && other.rank != null,
        );

        judges.forEach(other => {
          if (other.rank == null && isKnownName(other.name))
            (judgeEntry.noRank = judgeEntry.noRank || new Set()).add(
              other.name + (other.parli ? '|P' : ''),
            );
        });

        judgeEntry.rows.push({
          entry: record.entry,
          school: record.school,
          rank: judge.rank,
          total: session.total,
          others,
          otherRanks: others.map(other => +other.rank).filter(Number.isFinite),
        });

        keys.push(key);
      });

      keys.slice(1).forEach(key => {
        const rootA = findRoot(keys[0]);
        const rootB = findRoot(key);
        if (rootA !== rootB) parents[rootB] = rootA;
      });
    }
  }

  const groups = {};
  Object.values(entries).forEach(judgeEntry => {
    const root = findRoot(judgeEntry.key);
    (groups[root] = groups[root] || []).push(judgeEntry);
  });
  const bySession = {};
  Object.values(groups).forEach(group => {
    group.order = Math.min(...group.map(judgeEntry => judgeEntry.order));
    (bySession[group[0].label] = bySession[group[0].label] || []).push(group);
  });

  Object.values(bySession).forEach(sessionGroups => {
    sessionGroups.sort((a, b) => a.order - b.order);
    let unnamedCount = 0;

    sessionGroups.forEach(group => {
      const known = group.find(judgeEntry => judgeEntry.known)?.known;
      const chamberName = group.find(judgeEntry => judgeEntry.chName)?.chName;
      const number = known ? +known.split('-')[1] + 1 : ++unnamedCount;
      const label = chamberName || 'chamber ' + number;

      group.forEach(judgeEntry => {
        judgeEntry.chamberNo = number;
        judgeEntry.chamberLabel = label;
        judgeEntry.group = group;
        judgeEntry.agree = measureAgreement(judgeEntry);
      });
    });
  });

  return Object.values(entries).sort(
    (a, b) =>
      compareRounds(a.label, b.label) ||
      a.chamberNo - b.chamberNo ||
      a.group.order - b.group.order ||
      (a.parli ? 1 : 0) - (b.parli ? 1 : 0) ||
      a.name.localeCompare(b.name),
  );
}

function judgeLabel(judgeEntry) {
  return `${judgeEntry.name}${judgeEntry.parli ? ' (parli)' : ''}, ${judgeEntry.label}, ${judgeEntry.chamberLabel}`;
}

function showJudgePanel(anchor) {
  const judges = buildJudgeIndex();
  let panel = document.getElementById('judge-ranks-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'judge-ranks-panel';
    anchor.parentNode.insertBefore(panel, anchor.nextSibling);
  }

  if (!judges.length) {
    panel.innerHTML = '';
    const message = document.createElement('div');
    message.textContent = 'No judge names on this page yet, so there is nothing to show by judge.';
    panel.appendChild(message);
    return;
  }

  panel.innerHTML =
    '<div class="jr-ptop"><span class="jr-label">How one judge ranked their chamber</span><select aria-label="Judge"></select><button type="button" class="jr-btn jr-light jr-close" data-a="close">Close</button></div><div class="jr-pbody"></div>';
  const select = panel.querySelector('select');
  const body = panel.querySelector('.jr-pbody');
  let lastGroup = null;
  let optgroup = null;

  judges.forEach((judgeEntry, i) => {
    const groupLabel =
      judgeEntry.label +
      ', ' +
      judgeEntry.chamberLabel +
      ' (' +
      judgeEntry.group
        .filter(judge => !judge.parli)
        .map(judge => judge.name)
        .sort()
        .join(', ') +
      ')';

    if (judgeEntry.group !== lastGroup) {
      optgroup = document.createElement('optgroup');
      optgroup.label = groupLabel;
      select.appendChild(optgroup);
      lastGroup = judgeEntry.group;
    }

    const option = document.createElement('option');
    option.value = i;

    option.textContent =
      judgeEntry.name +
      (judgeEntry.parli ? ' (parli)' : '') +
      (judgeEntry.agree && judgeEntry.agree.correlation != null
        ? ', ' + agreementWord(judgeEntry.agree.correlation)
        : '') +
      ' (' +
      judgeEntry.rows.length +
      ' ranked)';

    optgroup.appendChild(option);
  });

  const draw = () => {
    const judgeEntry = judges[+select.value];
    body.textContent = '';
    const heading = document.createElement('div');
    heading.className = 'jr-phead';
    heading.append(judgeLabel(judgeEntry) + ' ');
    const paradigmLink = judgeNode(judgeEntry);
    paradigmLink.textContent = 'Paradigm';
    heading.append(paradigmLink);
    body.appendChild(heading);

    // The extension adds this judge's record at other tournaments (career.js); the console snippet doesn't.
    if (pageData.judgeExtra) {
      const record = document.createElement('div');
      record.className = 'jr-pnote';
      body.appendChild(record);
      pageData.judgeExtra(judgeEntry, record).catch(() => record.remove());
    }

    // How each judge in this chamber lined up with the others.
    const agreementTable = document.createElement('table');
    agreementTable.className = 'jr-ptable jr-agree';
    agreementTable.innerHTML =
      '<thead><tr><th>Judge</th><th title="Correlation between this judge\u2019s ranks and the average of the other judges\u2019 ranks for the same people: 1 is perfect agreement, 0 is none, below 0 is the opposite order">Ranks like the others?</th><th title="On average, how many ranks this judge was from the other judges\u2019 average for the same person">Avg. ranks apart</th><th>People</th></tr></thead><tbody></tbody>';

    judgeEntry.group
      .slice()
      .sort((x, y) => (y.agree?.correlation ?? -9) - (x.agree?.correlation ?? -9))
      .forEach(other => {
        const row = document.createElement('tr');
        if (other === judgeEntry) row.className = 'jr-sel';

        [
          other.name + (other.parli ? ' (parli)' : ''),
          agreementText(other.agree),
          other.agree ? other.agree.diff.toFixed(1) : '',
          String(other.rows.length),
        ].forEach(value => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.appendChild(cell);
        });

        agreementTable.tBodies[0].appendChild(row);
      });

    const sampleNote = document.createElement('div');
    sampleNote.className = 'jr-pnote';
    sampleNote.textContent =
      'One session is a small sample, and judges can rank differently for good reasons. Their paradigm often says why.';
    body.append(agreementTable, sampleNote);
    const ranksHeading = document.createElement('div');
    ranksHeading.className = 'jr-phead';
    ranksHeading.textContent = `${judgeEntry.name}\u2019s ranks`;
    body.appendChild(ranksHeading);
    const table = document.createElement('table');
    table.className = 'jr-ptable';
    table.innerHTML =
      '<thead><tr><th>Rank</th><th>Entry</th><th>School</th><th>Other judges</th><th>Session total</th></tr></thead><tbody></tbody>';

    judgeEntry.rows
      .slice()
      .sort((x, y) => x.rank - y.rank || x.entry.localeCompare(y.entry))
      .forEach(person => {
        const row = document.createElement('tr');

        const addCell = value => {
          const cell = document.createElement('td');
          if (value instanceof Node) cell.appendChild(value);
          else cell.textContent = value ?? '';
          row.appendChild(cell);
        };

        addCell(rankChip(person.rank));
        addCell(shownName(person.entry));
        addCell(shownSchool(person.school, person.entry));
        const tags = document.createElement('span');
        tags.className = 'jr-tags';

        [...person.others]
          .sort((x, y) => (x.parli ? 1 : 0) - (y.parli ? 1 : 0))
          .forEach(other =>
            tags.appendChild(
              judgeTag({ ...other, name: other.name === '?' ? '' : other.name }, !!other.uncounted),
            ),
          );

        addCell(tags);
        addCell(person.total);
        table.tBodies[0].appendChild(row);
      });

    body.appendChild(table);

    (judgeEntry.noRank ? [...judgeEntry.noRank] : []).forEach(key => {
      const [name, isParli] = key.split('|');
      const note = document.createElement('div');
      note.className = 'jr-pnote';
      note.textContent = `${name} ${isParli ? 'was the parliamentarian and ' : ''}gave no ranks in this session.`;
      body.appendChild(note);
    });

    const footnote = document.createElement('div');
    footnote.className = 'jr-pnote';
    footnote.textContent = judgeEntry.uncounted
      ? 'This parliamentarian\u2019s ranks aren\u2019t counted in the session totals.'
      : 'This lists only the people we know had this judge.';
    body.appendChild(footnote);
  };

  select.addEventListener('change', draw);
  panel.querySelector('[data-a="close"]').addEventListener('click', () => panel.remove());
  draw();
  panel.scrollIntoView({ block: 'nearest' });
}

// ---- who advanced: compares this results page with the next round's results ----
const LEVELS = [
  [/octo/i, 1],
  [/quarter|qtr/i, 2],
  [/semi/i, 3],
  [/final/i, 4],
];

function roundLevel(label) {
  if (/place|bid|speaker|award|qualif/i.test(label)) return -1;
  for (const [pattern, level] of LEVELS) if (pattern.test(label)) return level;
  return /prelim|session|round|chamber/i.test(label) ? 0 : -1;
}

const resultLinks = () =>
  [...document.querySelectorAll('a[href*="event_results.mhtml"]')].map(link => ({
    label: link.textContent.replace(/\s+/g, ' ').trim(),
    url: new URL(link.getAttribute('href'), location.href),
  }));

// This page's name in the sidebar ("Prelim Chamber Results", "Final Places"...).
function resultLabel() {
  const resultId = new URLSearchParams(location.search).get('result_id');

  return (
    resultLinks().find(link => link.url.searchParams.get('result_id') === resultId)?.label ||
    [...document.querySelectorAll('h4,h5')]
      .map(heading => heading.textContent.trim())
      .find(text => /results|places/i.test(text)) ||
    ''
  );
}

// Whether this page has a next round to compare with, read from the sidebar's results links.
function findNextRound() {
  const links = resultLinks();
  const current = resultLabel();
  const level = roundLevel(current);
  if (level < 0)
    return {
      error: `This page (${current || 'unknown results'}) isn't a round of chambers, so there's no next round to compare with.`,
    };
  const next = links
    .filter(link => roundLevel(link.label) > level)
    .sort((a, b) => roundLevel(a.label) - roundLevel(b.label))[0];

  if (!next)
    return {
      error:
        level === 4
          ? 'These are the finals, so nobody advances from here.'
          : 'This tournament hasn\u2019t posted results for the next round, so I can\u2019t tell who advanced.',
    };

  return { current, next };
}

async function loadBreakInfo(getPage, tournId) {
  const check = findNextRound();
  if (check.error) return check;
  const { current, next } = check;
  const doc = (await getPage(next.url.pathname + next.url.search)).doc;
  const advanced = new Set();

  doc.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow) return;
    const entryCol = [...headerRow.cells].findIndex(cell => cell.textContent.trim() === 'Entry');
    if (entryCol < 0) return;
    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      const name = normalizeName(row.cells[entryCol]?.textContent);
      if (name) advanced.add(name);
    });
  });

  if (!advanced.size) return { error: `Couldn\u2019t read the entries on the ${next.label} page.` };
  return { advanced, current, next: next.label };
}

// Adds a "Break" column: who advanced, and for everyone else how far they were from the last person in
// their chamber who did, using the tournament's own first tiebreaker column (e.g. RkPm).
function drawBreakColumn(info) {
  let shown = 0;
  let tiebreakerName = '';

  document.querySelectorAll('table').forEach(table => {
    if (/-sticky$/.test(table.id)) return;
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow || !table.tBodies[0]) return;
    const headers = [...headerRow.cells].map(cell =>
      cell.classList.contains('jr-break') ? '' : cell.textContent.trim(),
    );
    const entryCol = headers.indexOf('Entry');
    if (entryCol < 0) return;
    const placeCol = headers.indexOf('Place');
    const lastJudgeCol = Math.max(
      -1,
      ...headers.map((header, i) => (/^(S\d+\s*J\d+|PARL|Parli|P)$/i.test(header) ? i : -1)),
    );
    const rows = [...table.tBodies[0].rows];
    const numberIn = (row, col) => {
      const match = (row.cells[col]?.textContent || '').trim().match(/^-?\d+(\.\d+)?$/);
      return match ? +match[0] : null;
    };

    let tiebreakerCol = headers.findIndex(
      (header, i) =>
        i > lastJudgeCol &&
        lastJudgeCol >= 0 &&
        header &&
        !/^(Ballots|Judge ranks|Place|Entry|School|State|Institution)$/i.test(header) &&
        rows.every(row => numberIn(row, i) != null),
    );

    if (tiebreakerCol < 0) tiebreakerCol = placeCol;
    if (tiebreakerCol < 0) return;
    tiebreakerName = headers[tiebreakerCol];

    // Lower is better unless the column falls as Place rises.
    let lowerIsBetter = true;

    if (placeCol >= 0 && tiebreakerCol !== placeCol) {
      const ranked = rows
        .filter(row => numberIn(row, placeCol) != null && numberIn(row, tiebreakerCol) != null)
        .sort((rowA, rowB) => numberIn(rowA, placeCol) - numberIn(rowB, placeCol));
      if (
        ranked.length > 1 &&
        numberIn(ranked[0], tiebreakerCol) > numberIn(ranked[ranked.length - 1], tiebreakerCol)
      )
        lowerIsBetter = false;
    }

    const isBetter = (a, b) => (lowerIsBetter ? a < b : a > b);

    // Group by a Chamber column when one table holds several chambers.
    const chamberCol = headers.findIndex(header => /^(Chamber|Section|Room)$/i.test(header));
    const groups = {};
    rows.forEach(row => {
      const chamber = chamberCol >= 0 ? (row.cells[chamberCol]?.textContent || '').trim() : 'all';
      (groups[chamber] = groups[chamber] || []).push(row);
    });

    if (!headerRow.querySelector('th.jr-break')) {
      const breakHeader = document.createElement('th');
      breakHeader.className = 'jr-break';
      breakHeader.textContent = 'Break';
      headerRow.appendChild(breakHeader);
      const sticky = document.getElementById(table.id + '-sticky');
      const stickyRow = sticky?.tHead?.rows[0];
      if (stickyRow && !stickyRow.querySelector('th.jr-break')) {
        stickyRow.appendChild(breakHeader.cloneNode(true));
      }
    }

    const formatNumber = value =>
      Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');

    for (const group of Object.values(groups)) {
      const advancedRows = group.filter(row =>
        info.advanced.has(normalizeName(readEntryName(row.cells[entryCol]))),
      );
      const values = advancedRows
        .map(row => numberIn(row, tiebreakerCol))
        .filter(value => value != null);
      const cutoff = values.length ? values.reduce((a, b) => (isBetter(a, b) ? b : a)) : null; // the last person in who advanced

      group.forEach(row => {
        let cell = row.querySelector('td.jr-break');
        if (!cell) {
          cell = document.createElement('td');
          cell.className = 'jr-break';
          row.appendChild(cell);
        }
        cell.textContent = '';
        const value = numberIn(row, tiebreakerCol);
        const badge = document.createElement('span');

        if (advancedRows.includes(row)) {
          badge.className = 'jr-adv';
          badge.textContent = 'Advanced';
          cell.appendChild(badge);
        } else if (cutoff == null || value == null) {
          cell.textContent = 'Didn\u2019t advance';
        } else {
          const distance = Math.abs(value - cutoff);
          badge.className = 'jr-miss';

          if (value === cutoff) {
            badge.textContent = 'Tied on ' + headers[tiebreakerCol];
            badge.title = `Same ${headers[tiebreakerCol]} as the last person in this chamber who advanced; lost on a later tiebreaker.`;
          } else if (isBetter(value, cutoff)) {
            badge.textContent = 'Didn\u2019t advance';
            badge.title = `Better ${headers[tiebreakerCol]} than someone who advanced; the tournament may use other rules.`;
          } else {
            badge.textContent = `Missed by ${formatNumber(distance)}`;
            badge.title = `${headers[tiebreakerCol]} ${formatNumber(value)}; the last person in this chamber to advance had ${formatNumber(cutoff)}.`;
          }

          cell.appendChild(badge);
        }

        shown++;
      });
    }
  });

  return { shown, tbName: tiebreakerName };
}
// The name in an Entry cell, without the extension's own per-row button.
// A cell whose text "Hide other names" swapped (ui.js) keeps the real text in data-jr-name.
function readEntryName(cell) {
  if (!cell) return '';
  if (cell.dataset && cell.dataset.jrName != null) return cell.dataset.jrName;

  return [...cell.childNodes]
    .filter(node => !(node.classList && node.classList.contains('jr-row')))
    .map(node => node.textContent)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadPairingRosters(getPage, tournId, myName) {
  // Reads the tournament's posted pairings and returns {round: Set(names in your chamber)}.
  const wanted = normalizeName(myName);
  const rosters = {};
  let index;

  try {
    index = await getPage('/index/tourn/postings/index.mhtml?tourn_id=' + tournId);
  } catch (error) {
    if (isSignedOut(error)) throw error;
    return rosters;
  }

  const links = [...index.doc.querySelectorAll('a[href*="round_id"]')].map(link => ({
    label: link.textContent.replace(/\s+/g, ' ').trim(),
    url: new URL(link.getAttribute('href'), index.url),
  }));
  const groups = {};
  links.forEach(link => {
    const match = link.label.match(/^(.*?)\s*(Round|Rd|Session)\s*(\d+)$/i);
    if (!match) return;
    (groups[match[1]] = groups[match[1]] || []).push({ number: +match[3], url: link.url });
  });

  const findRoster = doc => {
    for (const row of doc.querySelectorAll('tr')) {
      const cells = [...row.cells];
      if (cells.length < 3) continue;
      const lastCell = cells[cells.length - 1];
      const names = [...lastCell.querySelectorAll('span,a,div')]
        .filter(element => !element.children.length)
        .map(element => normalizeName(element.textContent))
        .filter(Boolean);
      if (names.includes(wanted)) return new Set(names);
    }

    return null;
  };

  for (const rounds of Object.values(groups)) {
    rounds.sort((a, b) => a.number - b.number);
    const first = await getPage(rounds[0].url.pathname + rounds[0].url.search);
    const firstRoster = findRoster(first.doc);
    if (!firstRoster) continue;
    rosters[rounds[0].number] = firstRoster;
    for (const round of rounds.slice(1)) {
      const page = await getPage(round.url.pathname + round.url.search);
      const roster = findRoster(page.doc);
      if (roster) rosters[round.number] = roster;
    }
    break;
  }

  return rosters;
}

// Every Tabroom page is fetched at most once per page view, so after the first click the others are quick.
// Loads a tabroom.com page with the visitor's own sign-in, once per page view (cached), one at a time with a short
// pause between loads so a click never fires a burst of requests at Tabroom.
// Tabroom sends signed-out visitors to its login page; if the sign-in expired after this page was opened, every load
// comes back as that login page, so stop with a clear message (error.jrSignedOut) instead of reading it as empty results.
const SIGNED_OUT =
  'Your Tabroom sign-in has expired. Sign in to Tabroom again in another tab, then reload this page.';

const isSignedOut = error => !!(error && error.jrSignedOut);

let loadChain = Promise.resolve();

function makePageGetter() {
  const pages = (window.__judgeRanksPages = window.__judgeRanksPages || {});

  const load = async url => {
    const response = await fetch(url, { credentials: 'include' });
    const finalUrl = new URL(response.url);

    if (
      /^\/user\/login\//.test(finalUrl.pathname) ||
      /log ?in/i.test(finalUrl.searchParams.get('err') || '')
    ) {
      const error = new Error(SIGNED_OUT);
      error.jrSignedOut = true;
      throw error;
    }

    return {
      doc: new DOMParser().parseFromString(await response.text(), 'text/html'),
      url: response.url,
    };
  };

  return url =>
    pages[url] ||
    (pages[url] = (loadChain = loadChain
      .catch(() => {})
      .then(async () => {
        const page = await load(url);
        await new Promise(resolve => setTimeout(resolve, 250));
        return page;
      })).catch(error => {
      delete pages[url];
      throw error;
    }));
}

async function fillJudgeRanks(options = {}) {
  // options.only: a name, or a Set of names (a team): fill in just those rows (others keep what they showed).

  const wanted =
    options.only instanceof Set
      ? new Set([...options.only].map(normalizeName))
      : options.only
        ? new Set([normalizeName(options.only)])
        : null;

  const isSkipped = name => !!wanted && !wanted.has(normalizeName(name));
  let scrolled = false;

  const highlight = row => {
    row.style.background = '#fff3b0';
    if (options.scroll !== false && !scrolled) {
      row.scrollIntoView({ block: 'center' });
      scrolled = true;
    }
  };

  const findSchoolCol = headers =>
    headers.findIndex(header => /^(School|Institution)$/.test(header));
  addCellStyles();
  const remember = (row, tableIndex, name, school, sessions) =>
    pageData.byRow.set(row, { entry: name, school, table: tableIndex, sessions });
  const report = message => {
    if (options.say) options.say(message);
    else alert(message);
  };
  const getPage = makePageGetter();
  const tournId = new URLSearchParams(location.search).get('tourn_id');

  // 1. read the Ballots column of every results table on this page
  const tables = [];

  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow) return;
    const headers = [...headerRow.cells].map(cell => cell.textContent.trim());

    const ballotsCol = [...headerRow.cells].findIndex(cell => {
      const text = cell.textContent.trim();
      return (
        text === 'Ballots' || (text === 'Judge ranks' && !cell.classList.contains('judge-ranks'))
      );
    });

    if (ballotsCol < 0) return;
    let entryCol = headers.indexOf('Entry');
    if (entryCol < 0) entryCol = 1;
    tables.push({ table, ballotsCol, entryCol, schoolCol: findSchoolCol(headers) });
  });

  // Round results pages are fetched once per page view, so a second click doesn't load them again.
  const cache = (window.__judgeRanksCache = window.__judgeRanksCache || {});
  let roundPages = cache['rp' + tournId] || [];

  if (!cache['rp' + tournId]) {
    try {
      roundPages = await fetchRoundResults(getPage, tournId);
      cache['rp' + tournId] = roundPages;
    } catch (error) {
      if (isSignedOut(error)) throw error;
    }
  }

  if (!tables.length) {
    // No Ballots column: build the column from the round results pages instead.
    const entryTables = [...document.querySelectorAll('table')].filter(
      table =>
        table.tHead &&
        table.tHead.rows[0] &&
        [...table.tHead.rows[0].cells].some(cell => cell.textContent.trim() === 'Entry'),
    );

    if (!roundPages.length || !entryTables.length) {
      report('No Ballots column or round results pages for this tournament.');
      return { note: 'none' };
    }
    let namedCount = 0;

    for (const [tableIndex, table] of entryTables.entries()) {
      const headers = [...table.tHead.rows[0].cells].map(cell => cell.textContent.trim());
      const entryCol = headers.indexOf('Entry');
      const schoolCol = findSchoolCol(headers);

      if (!table.querySelector('th.judge-ranks')) {
        const newHeader = document.createElement('th');
        newHeader.className = 'judge-ranks';
        newHeader.textContent = 'Judge ranks';
        table.tHead.rows[0].appendChild(newHeader);
      }

      for (const row of table.tBodies[0] ? [...table.tBodies[0].rows] : []) {
        let cell = row.querySelector('td.judge-ranks');
        if (!cell) {
          cell = document.createElement('td');
          cell.className = 'judge-ranks';
          row.appendChild(cell);
        }
        cell.style.whiteSpace = 'normal';
        cell.style.minWidth = '220px';
        cell.style.width = '100%';
        cell.style.textAlign = 'left';
        const name = readEntryName(row.cells[entryCol]);

        if (isSkipped(name)) {
          if (!cell.dataset.shown) cell.textContent = '';
        } else {
          const sessions = roundResultSessions(roundPages, name);
          fillCell(cell, sessions);

          remember(
            row,
            tableIndex,
            name,
            schoolCol >= 0 ? readEntryName(row.cells[schoolCol]) : '',
            sessions,
          );

          cell.dataset.shown = '1';
        }

        if (cell.textContent) namedCount++;
        if (options.only && !isSkipped(name)) highlight(row);
      }
    }

    if (!options.only) {
      pageData.full = true;
      compactColumns(pageData.compact !== false);
    }
    showNote(
      entryTables[0],
      `This page has no Ballots column, so the ranks for ${namedCount} people come from the posted round results (${roundPages.map(page => page.label).join(', ')}).`,
    );
    return { note: 'round results' };
  }

  const entries = {};

  for (const { table, ballotsCol, entryCol } of tables)
    for (const row of table.tBodies[0] ? [...table.tBodies[0].rows] : []) {
      const cell = row.cells[ballotsCol];
      if (!cell) continue;
      if (!cell.dataset.raw) cell.dataset.raw = cell.textContent.trim();
      const ballotsText = cell.dataset.raw;
      if (!ballotsText.startsWith('R')) continue;
      const name = readEntryName(row.cells[entryCol]);
      entries[name] = entries[name] || {};
      parseBallots(ballotsText).forEach(session => {
        if (session.ranks) entries[name][session.round] = session.ranks;
      });
    }

  // 1b. named judge columns from the tournament's round results pages, when it posts them
  let roundNames = { names: {}, parli: {}, chamber: {}, first: {} };
  try {
    roundNames = roundResultNames(roundPages, entries);
  } catch (error) {}

  // 2. read your own ballots (judge names) from your Tabroom record for this tournament
  let history = null;
  let note = '';
  const jsonOnly = !Object.keys(entries).length;

  try {
    const home = await getPage('/user/home.mhtml');
    const links = [...home.doc.querySelectorAll('a[href*="history.mhtml"]')]
      .map(link => new URL(link.getAttribute('href'), home.url))
      .filter(url => url.searchParams.get('tourn_id') === tournId);

    for (const url of links) {
      const ballotsPage = await getPage(url.pathname + url.search);
      const rows = [...ballotsPage.doc.querySelectorAll('tr')].filter(
        row =>
          row.cells.length > 2 && /judge|rank/i.test(row.innerHTML) && row.querySelector('[title]'),
      );

      const sessions = rows
        .reverse()
        .map((row, i) => {
          const judges = [];
          let current = null;

          row.querySelectorAll('[title]').forEach(element => {
            const title = element.getAttribute('title').trim();

            if (title === 'Rank') {
              if (current) {
                const rank = parseInt(element.textContent.trim(), 10);
                current.rank = isNaN(rank) ? null : rank;
              }
            } else if (
              title !== 'Points' &&
              !/RFD|Comment|Feedback/i.test(title) &&
              title.includes(',')
            ) {
              if (!current || current.name !== title) {
                current = { name: title, rank: null };
                judges.push(current);
              }
            }
          });

          const chamber =
            [...row.cells]
              .map(cell => cell.textContent.trim())
              .find(text => /^(Chamber|Room|Section)\b/i.test(text) && text.length < 30) || '';
          return { round: i + 1, chamber, judges };
        })
        .filter(session => session.judges.length);

      if (sessions.length) {
        history = {};
        sessions.forEach(session => (history[session.round] = session));
        break;
      }
    }
  } catch (error) {
    if (isSignedOut(error)) throw error;
    note = 'Could not read your ballots (' + error.message + ').';
  }

  // 3. find which row is you, name the judge slots, and work out your chamber
  let me = null;
  let slotNames = {};
  let groups = {};
  let members = {};
  let myPresiders = {};
  let myUncounted = {};

  if (history) {
    me = Object.keys(entries).find(name =>
      Object.values(history).every(session => {
        const myRanks = session.judges.filter(judge => judge.rank != null).map(judge => judge.rank);
        return (
          !myRanks.length ||
          (entries[name][session.round] &&
            rankKey(entries[name][session.round]) === rankKey(myRanks))
        );
      }),
    );

    if (me) {
      pageData.me = me;
      slotNames = nameSlots(entries[me], history);

      // Your ballots never say who presided. A judge listed with no rank, in a session where the Ballots column
      // has one rank fewer than judges listed, is the parliamentarian whose rank isn't counted. The same person
      // in another session of that chamber presided there too (Holly 2026: Ravi, no rank in S1, counted in S2).
      {
        const lastName = name => capitalizeName(name.split(',')[0].trim());
        const presiders = {};

        Object.values(history).forEach(session => {
          const unranked = session.judges.filter(judge => judge.rank == null);

          if (
            unranked.length === 1 &&
            entries[me][session.round] &&
            session.judges.length - 1 === entries[me][session.round].length
          ) {
            (presiders[session.chamber] = presiders[session.chamber] || new Set()).add(
              lastName(unranked[0].name),
            );
            myUncounted[session.round] = {
              name: lastName(unranked[0].name),
              first: (unranked[0].name.split(',')[1] || '').trim(),
              rank: null,
            };
          }
        });

        Object.values(history).forEach(session => {
          if (presiders[session.chamber]) myPresiders[session.round] = presiders[session.chamber];
        });
      }

      Object.values(history).forEach(session => {
        if (entries[me][session.round])
          (groups[session.chamber || 'r' + session.round] =
            groups[session.chamber || 'r' + session.round] || []).push(session.round);
      });
      let rosters = {};
      try {
        rosters = await loadPairingRosters(getPage, tournId, me);
      } catch (error) {
        if (isSignedOut(error)) throw error;
      }
      const fromPairings = [];

      // Only trust the shared slot order if every slot reads as one judge's ballot (no rank 1-10 given twice).
      const oneOrder = (names, session) => {
        const slotCount = (entries[me][session] || []).length;

        for (let slot = 0; slot < slotCount; slot++) {
          const ranks = names
            .map(name => entries[name][session]?.[slot])
            .filter(rank => rank != null);
          const highest = Math.max(...ranks);
          const uncapped = ranks.filter(rank => rank < highest);
          if (new Set(uncapped).size !== uncapped.length) return false;
        }

        return true;
      };

      for (const session of Object.keys(slotNames)) {
        const roster = rosters[session];
        if (!roster) continue;

        const chamberNames = Object.keys(entries).filter(
          name =>
            roster.has(normalizeName(name)) &&
            entries[name][session] &&
            entries[name][session].length === entries[me][session]?.length,
        );

        if (!oneOrder(chamberNames, session)) {
          members[session] = new Set([me]);
          note += ` For session ${session}, only your row shows judge names.`;
          fromPairings.push(session);
          continue;
        }

        members[session] = new Set(chamberNames);
        fromPairings.push(session);
      }

      if (fromPairings.length)
        note += ` For session${fromPairings.length > 1 ? 's' : ''} ${fromPairings.join(', ')}, the posted pairings say who was in your chamber.`;

      for (const [chamber, chamberSessions] of Object.entries(groups)) {
        const sessions = chamberSessions.filter(session => !fromPairings.includes(String(session)));
        if (!sessions.length) continue;
        const found = findChamber(entries, me, sessions);

        // The key is the chamber's name, or "r"+round when your ballots don't name it.
        const where = 'your chamber' + (/^r\d+$/.test(chamber) ? '' : ` (${chamber})`);
        if (!found || found.error) {
          note += ` Couldn\u2019t tell who else was in ${where}, so only your row shows judge names.`;
          continue;
        }
        const sureNames = new Set(found.sure);
        sessions.forEach(session => (members[session] = sureNames));

        // People whose ranks fit your chamber and another one too: they keep their ranks, without names.
        const uncertainCount = found.maybe.length + found.unplaceable.length;
        note +=
          ` Judge names are shown for the ${sureNames.size === 1 ? 'one person' : sureNames.size + ' people'} in ${where}.` +
          (uncertainCount
            ? ` ${uncertainCount} more ${uncertainCount === 1 ? 'person' : 'people'} might have been in it too, but there\u2019s no way to be sure, so only their ranks are shown.`
            : '');
      }
    } else note += ' Could not find your row on this page, so judge names are left off.';
  } else if (!note)
    note = 'Could not find your ballots for this tournament, so judge names are left off.';

  if (jsonOnly) note = 'Judge names from this page.';

  // 4. draw the column
  // Big national pages: JSON with each judge's "Last,F" name, and chair:1 for the parliamentarian.
  const jsonSessions = json => {
    const bySession = JSON.parse(json);

    return Object.entries(bySession).map(([number, session]) => {
      const judgesById = session.judges || {};
      const resultsById = session.results || {};

      const judges = Object.keys(resultsById).map(judgeId => {
        const fullName = judgesById[judgeId]?.name || 'Judge';

        return {
          name: capitalizeName(fullName.split(',')[0].trim()),
          first: (fullName.split(',')[1] || '').trim(),
          rank: resultsById[judgeId].rank,
          chair: !!judgesById[judgeId]?.chair,
        };
      });

      const counted = judges
        .filter(judge => !judge.chair)
        .sort((a, b) => a.name.localeCompare(b.name));
      const parlis = judges.filter(judge => judge.chair);

      return {
        label: 'Session ' + number,
        judges: counted.map(judge => ({ name: judge.name, first: judge.first, rank: judge.rank })),
        total: counted.reduce((sum, judge) => sum + (+judge.rank || 0), 0),
        extra: parlis.map(judge => ({ name: judge.name, first: judge.first, rank: judge.rank })),
      };
    });
  };

  // Elimination pages (Semi, Final Chamber Results) list only that round in the Ballots column. When the tournament
  // posts round results pages, add each person's earlier sessions from them (prelims, then each elim up to this one),
  // so a finalist's row shows the whole tournament. A JSON session is matched to its round results page by its ranks.
  const pageLevel = roundLevel(resultLabel());
  let combinedCount = 0;
  const levelOfPage = label => Math.max(0, roundLevel(label));

  const withEarlier = (sessions, name) => {
    if (pageLevel < 1 || !roundPages.length) return sessions;
    const rankSignature = session =>
      [...session.judges, ...(session.extra || [])]
        .map(judge => judge.rank)
        .sort((a, b) => a - b)
        .join(',');
    const unmatched = [...sessions];
    const merged = [];

    roundResultSessions(
      roundPages.filter(page => levelOfPage(page.label) <= pageLevel),
      name,
    ).forEach(roundSession => {
      const index = unmatched.findIndex(
        session => rankSignature(session) === rankSignature(roundSession),
      );
      if (index >= 0) {
        const match = unmatched.splice(index, 1)[0];
        merged.push({ ...match, label: roundSession.label, chamber: roundSession.chamber });
      } else merged.push(roundSession);
    });

    if (merged.length > sessions.length) combinedCount++;
    return merged.concat(unmatched);
  };

  // First names from your own ballots ("Last, First"), for the paradigm links.
  const firstNames = {};

  if (history)
    Object.values(history).forEach(session =>
      session.judges.forEach(judge => {
        const [last, first] = judge.name.split(',');
        if (first) firstNames[session.round + '|' + capitalizeName(last.trim())] = first.trim();
      }),
    );

  // Number the real tables (one per chamber on some pages), not Tabroom's sticky-header copies.
  const tableNumbers = new Map();
  let nextNumber = 0;
  tables.forEach(({ table }) => {
    if (table.tBodies[0] && table.tBodies[0].rows.length) tableNumbers.set(table, nextNumber++);
  });

  tables.forEach(({ table, ballotsCol, entryCol, schoolCol }) => {
    const tableIndex = tableNumbers.get(table) ?? 0;

    [...table.querySelectorAll('tr')].forEach(row => {
      const cell = row.cells[ballotsCol];
      if (!cell) return;
      cell.style.setProperty('display', 'table-cell', 'important');
      cell.style.whiteSpace = 'normal';
      cell.style.minWidth = '220px';
      cell.style.width = '100%';
      cell.style.textAlign = 'left';
      if (row.parentNode.tagName === 'THEAD') {
        cell.textContent = 'Judge ranks';
        return;
      }
      const ballotsText = cell.dataset.raw || cell.textContent.trim();
      cell.dataset.raw = ballotsText;
      const name = readEntryName(row.cells[entryCol]);

      // With one person picked, other rows keep what an earlier click showed, or show their ranks without judge
      // names: Tabroom's own rank columns are hidden either way (see compactColumns below), so nothing is lost.
      if (isSkipped(name)) {
        if (!cell.dataset.shown) {
          try {
            fillCell(
              cell,
              ballotsText.startsWith('{')
                ? withEarlier(jsonSessions(ballotsText), name)
                : parseBallots(ballotsText).map(session =>
                    session.ranks
                      ? {
                          label: 'Session ' + session.round,
                          judges: session.ranks.map(rank => ({ rank })),
                          total: session.total,
                          extra: [],
                        }
                      : { raw: session.raw },
                  ),
            );
          } catch (error) {
            cell.textContent = '';
          }
        }

        return;
      }

      cell.dataset.shown = '1';
      if (options.only) highlight(row);
      const school = schoolCol >= 0 ? readEntryName(row.cells[schoolCol]) : '';

      if (ballotsText.startsWith('{')) {
        try {
          const sessions = withEarlier(jsonSessions(ballotsText), name);
          fillCell(cell, sessions);
          remember(row, tableIndex, name, school, sessions);
        } catch (error) {}
        return;
      }

      const sessions = parseBallots(ballotsText).map(session => {
        if (!session.ranks) return { raw: session.raw };
        const roundNamesHere =
          roundNames.names[session.round] && roundNames.names[session.round][name];
        const ownNames = slotNames[session.round];
        const inMyChamber =
          name === me || (members[session.round] && members[session.round].has(name));
        const judges = roundNamesHere
          ? labelParts(roundNamesHere, session.ranks)
          : ownNames && inMyChamber
            ? labelParts(ownNames, session.ranks)
            : session.ranks.map(rank => ({ rank }));

        judges.forEach(judge => {
          if (isKnownName(judge.name))
            judge.first =
              roundNames.first[session.round + '|' + judge.name] ||
              firstNames[session.round + '|' + judge.name] ||
              '';
        });

        // When the names came from your own ballots, your ballots also give the chamber's name ("Chamber 2"),
        // and who presided, when it can be worked out (see histParli above).
        const fromMyBallots = !roundNamesHere && ownNames && inMyChamber;
        const chamberName =
          (fromMyBallots && history && history[session.round]?.chamber) || undefined;
        if (fromMyBallots && myPresiders[session.round])
          judges.forEach(judge => {
            if (myPresiders[session.round].has(judge.name)) judge.parli = true;
          });
        const extra = roundNamesHere
          ? (roundNames.parli[session.round] && roundNames.parli[session.round][name]) || []
          : fromMyBallots && myUncounted[session.round]
            ? [{ ...myUncounted[session.round] }]
            : [];

        return {
          label: 'Session ' + session.round,
          judges,
          total: session.total,
          extra,
          chamber: roundNames.chamber[session.round] && roundNames.chamber[session.round][name],
          chamberName,
        };
      });

      fillCell(cell, sessions);
      remember(row, tableIndex, name, school, sessions);
      if (name === me) cell.style.fontWeight = 'bold';
    });
  });

  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow) return;

    [...headerRow.cells].forEach(cell => {
      if (cell.textContent.trim() === 'Ballots') {
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.textContent = 'Judge ranks';
      }
    });
  });

  if (combinedCount)
    note =
      `Earlier sessions (${roundPages
        .filter(page => levelOfPage(page.label) < pageLevel)
        .map(page => page.label)
        .join(', ')}) added from the round results pages. ` + note;

  const namedSessions = Object.keys(roundNames.names);

  if (namedSessions.length)
    note =
      `Judge names for everyone in session${namedSessions.length > 1 ? 's' : ''} ${namedSessions.join(', ')} come from the tournament's posted round results pages.` +
      (namedSessions.length &&
      Object.keys(slotNames).every(session => namedSessions.includes(session))
        ? ''
        : ' ' + note.trim());

  // Every row's Judge ranks cell now holds its ranks, so Tabroom's own rank columns only repeat them: hide them,
  // or the table runs under the sidebar. "Show all Tabroom columns" in the note brings them back.
  if (!options.only) pageData.full = true;
  compactColumns(pageData.compact !== false);
  showNote(tables[0].table, note.trim() || 'Done.');
  return { note };
}
// ---- My career: saved results, comparisons and judge history (extension only) ----
// Saved in chrome.storage.local, which belongs to the extension and stays on this computer; nothing is sent anywhere.
// What's saved (the names below are already in people's browsers, so they can't change):
//   tracked: [names], untracked: [names], auto: save ballots pages without asking
//   tourns: {tournId: {name, year, seen, date}}
//   people: {normalized name: {name, at: {tournId: {school, place, from, feedback (see feedback.js),
//     sessions: {label: {judges, extra, total, src}}}}}}
//   judges: {"last|F": {name, first, at: {tournId: {"Session 1", or "Session 1 P" for a parliamentarian:
//     {n: people ranked, r: agreement with the other judges, diff: average gap from them, parli, uncounted}}}}}
// It was called "season" at first, and the storage key still is, so nobody loses what they saved.
const CAREER_KEY = 'season';

// One session can be saved under two names: Tabroom's ballots page says "Rd1" where a results page of the same
// tournament says "Session 1". Two sessions with different kinds of name and the same judges giving the same ranks
// are the same session; keep the results page's copy, which marks the parliamentarian.
// Judges with no name (ranks only) say nothing about which session it was, so only named judges count.
const sessionSignature = session =>
  (session.judges || [])
    .filter(judge => judge.rank != null && isKnownName(judge.name))
    .map(judge => judge.name.toLowerCase() + ':' + judge.rank)
    .sort()
    .join(',');

const labelKind = label => label.replace(/\s*\d+$/, '').toLowerCase();

const keepPriority = session =>
  (session.src === 'ballots' ? 0 : 4) +
  ((session.judges || []).some(judge => judge.parli) ? 2 : 0) +
  (session.total != null ? 1 : 0);

function findDuplicateSession(sessions, label, session) {
  const signature = sessionSignature(session);
  if (!signature) return null;

  return (
    Object.keys(sessions).find(
      other =>
        other !== label &&
        labelKind(other) !== labelKind(label) &&
        sessionSignature(sessions[other]) === signature,
    ) || null
  );
}

const sameJudge = (a, b) => {
  const initialA = (a.first || '').charAt(0).toUpperCase();
  const initialB = (b.first || '').charAt(0).toUpperCase();
  return (
    (a.name || '').toLowerCase() === (b.name || '').toLowerCase() &&
    (!initialA || !initialB || initialA === initialB)
  );
};

// Many results pages leave the parliamentarian out of sessions where they gave no rank, or don't mark them; the
// ballots page lists them in every session. So when two copies of a session meet, keep who presided from both.
function addPresiders(session, from) {
  let added = 0;
  if (!from) return added;
  session.extra = session.extra || [];

  (from.extra || []).forEach(presider => {
    if (
      !isKnownName(presider.name) ||
      [...session.judges, ...session.extra].some(judge => sameJudge(judge, presider))
    )
      return;
    session.extra.push({ name: presider.name, first: presider.first || '', rank: presider.rank });
    added++;
  });

  (from.judges || []).forEach(presider => {
    const match =
      presider.parli &&
      isKnownName(presider.name) &&
      session.judges.find(
        judge => !judge.parli && sameJudge(judge, presider) && judge.rank === presider.rank,
      );

    if (match) {
      match.parli = true;
      added++;
    }
  });

  return added;
}

function dedupeSessions(tournament) {
  let removed = 0;

  Object.keys(tournament.sessions).forEach(label => {
    const session = tournament.sessions[label];
    if (!session) return;
    const duplicate = findDuplicateSession(tournament.sessions, label, session);
    if (!duplicate) return;
    const dropped =
      keepPriority(session) >= keepPriority(tournament.sessions[duplicate]) ? duplicate : label;
    addPresiders(
      tournament.sessions[dropped === duplicate ? label : duplicate],
      tournament.sessions[dropped],
    );
    delete tournament.sessions[dropped];
    removed++;
  });

  return removed;
}

// Your ballots page never says who presided: the parliamentarian is listed with no rank in the sessions they sat
// through, and with their one rank in the last of them (Princeton 2025: no rank in Sessions 1 and 2, 11 in Session 3).
// So a judge with no rank in one session and an unmarked rank in another session of the same kind is the
// parliamentarian there too. Results pages already mark this (glue.js); this fixes ballots imports.
function markParliamentarian(tournament) {
  const entries = Object.entries(tournament.sessions);

  entries.forEach(([label, session]) =>
    (session.judges || []).forEach(judge => {
      if (judge.parli || judge.rank == null || !isKnownName(judge.name)) return;
      const lastName = judge.name.toLowerCase();
      const initial = (judge.first || '').charAt(0).toUpperCase();

      if (
        entries.some(
          ([otherLabel, otherSession]) =>
            otherLabel !== label &&
            labelKind(otherLabel) === labelKind(label) &&
            (otherSession.extra || []).some(
              other =>
                other.rank == null &&
                (other.name || '').toLowerCase() === lastName &&
                (!initial || !other.first || other.first.charAt(0).toUpperCase() === initial),
            ),
        )
      )
        judge.parli = true;
    }),
  );
}

async function loadCareer() {
  const stored = await chrome.storage.local.get(CAREER_KEY);
  const career = stored[CAREER_KEY] || {};
  career.tracked = career.tracked || [];
  career.untracked = career.untracked || [];
  career.auto = career.auto !== false;
  career.tourns = career.tourns || {};
  career.people = career.people || {};
  career.judges = career.judges || {};

  Object.values(career.people).forEach(person =>
    Object.values(person.at || {}).forEach(tournament => {
      dedupeSessions(tournament);
      markParliamentarian(tournament);
    }),
  );

  return career;
}

// Waits until no other tab is saving (background.js hands out the turns). Returns the function that ends the turn.
const TURN_TIMEOUT = 10000;

function waitForTurn() {
  if (!chrome.runtime?.connect) return Promise.resolve(() => {}); // tests run without the extension around them

  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({ name: 'save-career' });
    const timer = setTimeout(() => {
      port.disconnect();
      reject(new Error('another tab is still saving. Try again.'));
    }, TURN_TIMEOUT);

    port.onMessage.addListener(() => {
      clearTimeout(timer);
      resolve(() => port.disconnect());
    });

    port.onDisconnect.addListener(() => {
      clearTimeout(timer);
      reject(new Error('the extension stopped. Try again.'));
    });
  });
}

function explainSaveError(error) {
  // After an update or reload, tabs that were already open are cut off from the extension until they're refreshed.
  if (!chrome.runtime?.id || /context invalidated/i.test(error.message))
    return 'the extension was updated. Refresh this page and try again.';
  if (/quota/i.test(error.message)) return 'its storage is full.';
  return error.message;
}

// Runs a change to the saved data when it's this tab's turn. An error comes out ready to show (error.jrSaveFailed).
async function runSave(action) {
  let endTurn = () => {};

  try {
    endTurn = await waitForTurn();
    return await action();
  } catch (error) {
    const failure = new Error('Couldn\u2019t save to My career: ' + explainSaveError(error));
    failure.jrSaveFailed = true;
    throw failure;
  } finally {
    endTurn();
  }
}

// Every change goes through here, so it always starts from the newest saved copy. If change returns false, nothing is stored.
const changeCareer = change =>
  runSave(async () => {
    const career = await loadCareer();
    if (change(career) !== false) await chrome.storage.local.set({ [CAREER_KEY]: career });
    return career;
  });

const describeError = error =>
  isSignedOut(error) || error.jrSaveFailed
    ? error.message
    : 'Something went wrong: ' + error.message;

// For the panel's own buttons: says at the top of the panel if the change couldn't be saved. Returns whether it was.
async function saveFromPanel(action) {
  const panel = document.getElementById('judge-ranks-panel');
  panel.querySelector('.jr-failed')?.remove();

  try {
    await action();
    return true;
  } catch (error) {
    const notice = makeElement('div', 'jr-pnote jr-failed', describeError(error));
    notice.setAttribute('role', 'alert');
    panel.querySelector('.jr-ptop').after(notice);
    return false;
  }
}

function readTournamentInfo() {
  const tournId = new URLSearchParams(location.search).get('tourn_id');
  const name =
    (document.querySelector('h2')?.textContent || '').replace(/\s+/g, ' ').trim() ||
    'Tournament ' + tournId;
  const year =
    ([...document.querySelectorAll('h5')]
      .map(heading => heading.textContent)
      .join(' ')
      .match(/\b(20\d\d)\b/) || [])[1] || '';
  return { tournId, name, year, result: resultLabel() };
}

// Newest first. Dates come from the signed-in person's own record page (records.js); a results page gives only the
// year, so without a date a tournament goes by its year and then by when it was last opened.
const tournamentYear = info => (info?.date ? new Date(info.date).getFullYear() : +info?.year || 0);

const newestFirst = career => (a, b) => {
  const tournA = career.tourns[a] || {};
  const tournB = career.tourns[b] || {};
  return (
    tournamentYear(tournB) - tournamentYear(tournA) ||
    (tournA.date && tournB.date ? tournB.date - tournA.date : 0) ||
    (tournB.seen || 0) - (tournA.seen || 0)
  );
};

const tournamentName = info =>
  info
    ? info.name + (info.year && !info.name.includes(info.year) ? ' ' + info.year : '')
    : 'another tournament';

function readPlace(row) {
  const table = row.closest('table');
  const headerRow = table && table.tHead && table.tHead.rows[0];
  if (!headerRow) return '';
  const placeCol = [...headerRow.cells].findIndex(cell => /^Place$/i.test(cell.textContent.trim()));
  return placeCol >= 0 ? (row.cells[placeCol]?.textContent || '').trim() : '';
}

const countNamedJudges = session =>
  (session.judges || []).filter(judge => isKnownName(judge.name)).length;

// Every saved session of one judge. A judge is "last name|first initial"; one saved with no initial is merged in
// only when that can't mix up two different judges.
function findJudgeSessions(career, judge) {
  const lastName = judge.name.toLowerCase();
  const initial = (judge.first || '').charAt(0).toUpperCase();
  const sameName = Object.keys(career.judges).filter(key => key.split('|')[0] === lastName);
  const initials = new Set(sameName.map(key => key.split('|')[1]).filter(Boolean));

  const keys = initial
    ? sameName.filter(key => {
        const keyInitial = key.split('|')[1];
        return keyInitial === initial || (!keyInitial && initials.size <= 1);
      })
    : initials.size <= 1
      ? sameName
      : sameName.filter(key => !key.split('|')[1]);

  const found = [];

  keys.forEach(key =>
    Object.entries(career.judges[key].at).forEach(([tournId, sessions]) =>
      Object.entries(sessions).forEach(([label, numbers]) =>
        found.push({ tournId, label: label.replace(/ P$/, ''), ...numbers }),
      ),
    ),
  );

  return found;
}

// How a judge usually ranks is only said once there are AGREE_MIN sessions to go on: one chamber is too few
// to describe a judge by.
const AGREE_MIN = 3;

function judgeSummary(career, judge, exceptTournId) {
  const sessions = findJudgeSessions(career, judge).filter(
    session => session.tournId !== exceptTournId,
  );
  if (!sessions.length) return null;
  const withAgreement = sessions.filter(session => session.r != null);
  const peopleCount = withAgreement.reduce((sum, session) => sum + session.n, 0);

  return {
    tourns: [...new Set(sessions.map(session => session.tournId))],
    sessions: sessions.length,
    people: sessions.reduce((sum, session) => sum + session.n, 0),
    correlation:
      peopleCount && withAgreement.length >= AGREE_MIN
        ? withAgreement.reduce((sum, session) => sum + session.r * session.n, 0) / peopleCount
        : null,
    agreementSessions: withAgreement.length,
    parli: sessions.filter(session => session.parli).length,
  };
}

// Saves what this page shows: tracked people's sessions, and (once everyone is filled in) every judge's numbers.
async function saveCareer() {
  const tournament = readTournamentInfo();
  if (!tournament.tournId || !pageData.byRow.size) return null;
  let added = null;
  const career = await changeCareer(latest => {
    added = addPageResults(latest, tournament);
    return !!added;
  });
  return added && { career, tournament, ...added };
}

// Puts this page's tracked people and judges into career. Returns null if there was nothing to add.
function addPageResults(career, tournament) {
  if (
    pageData.me &&
    !career.tracked.some(name => normalizeName(name) === normalizeName(pageData.me)) &&
    !career.untracked.includes(normalizeName(pageData.me))
  )
    career.tracked.push(pageData.me);

  const tracked = new Set(career.tracked.map(normalizeName));
  const savedNames = [];

  for (const [row, record] of pageData.byRow) {
    if (!row.isConnected || !tracked.has(normalizeName(record.entry))) continue;
    const person =
      career.people[normalizeName(record.entry)] ||
      (career.people[normalizeName(record.entry)] = { name: record.entry, at: {} });
    const personTournament =
      person.at[tournament.tournId] ||
      (person.at[tournament.tournId] = { school: record.school, sessions: {} });

    record.sessions.forEach(session => {
      if (session.raw) return;
      const old = personTournament.sessions[session.label];

      // Don't swap judge names for bare numbers when another page of the same tournament named them.
      if (old && countNamedJudges(old) > countNamedJudges(session)) return;

      personTournament.sessions[session.label] = {
        judges: session.judges.map(judge => ({
          name: judge.name,
          first: judge.first || '',
          rank: judge.rank,
          parli: !!judge.parli,
        })),
        extra: (session.extra || []).map(judge => ({
          name: judge.name,
          first: judge.first || '',
          rank: judge.rank,
        })),
        total: session.total ?? null,
      };

      addPresiders(personTournament.sessions[session.label], old);
    });

    if (/final places/i.test(tournament.result)) {
      const place = readPlace(row);
      if (place) personTournament.place = place;
    }
    dedupeSessions(personTournament);
    delete personTournament.from; // saved from a results page now, so a later ballots import won't overwrite it (records.js)
    if (!personTournament.school) personTournament.school = record.school;
    savedNames.push(record.entry);
  }

  let judgeCount = 0;

  if (pageData.full)
    for (const judgeEntry of buildJudgeIndex()) {
      const key =
        judgeEntry.name.toLowerCase() + '|' + (judgeEntry.first || '').charAt(0).toUpperCase();
      const judge =
        career.judges[key] ||
        (career.judges[key] = { name: judgeEntry.name, first: judgeEntry.first || '', at: {} });
      if (judgeEntry.first && !judge.first) judge.first = judgeEntry.first;

      (judge.at[tournament.tournId] = judge.at[tournament.tournId] || {})[
        judgeEntry.label + (judgeEntry.parli ? ' P' : '')
      ] = {
        n: judgeEntry.rows.length,
        r: judgeEntry.agree?.correlation ?? null,
        diff: judgeEntry.agree?.diff ?? null,
        parli: !!judgeEntry.parli,
        uncounted: !!judgeEntry.uncounted,
      };

      judgeCount++;
    }

  if (!savedNames.length && !judgeCount) return null;

  career.tourns[tournament.tournId] = {
    ...career.tourns[tournament.tournId],
    name: tournament.name,
    year: tournament.year,
    seen: Date.now(),
  };

  return { saved: [...new Set(savedNames)], judges: judgeCount };
}

// A parliamentarian gives one rank for all the sessions they presided over, so a session where they have no rank
// isn't a missing rank. Folds those sessions into the rank they gave: "S1\u2013S2: 7 (parli)", or "no rank" once if
// they never gave one. list: [{tournId, label, rank, parli}]; returns one entry per rank, in tournament order.
const byLabel = compareRounds;

function foldParliRanks(list) {
  const byTournament = new Map();
  list.forEach(item => {
    if (!byTournament.has(item.tournId)) byTournament.set(item.tournId, []);
    byTournament.get(item.tournId).push(item);
  });
  const folded = [];

  byTournament.forEach((items, tournId) => {
    items = [...items].sort((a, b) => byLabel(a.label, b.label));
    const unranked = items.filter(item => item.rank == null);
    const ranked = items.filter(item => item.rank != null);
    const parliRanked = ranked.filter(item => item.parli);

    const onlyRank =
      parliRanked.length === 1
        ? parliRanked[0]
        : !parliRanked.length && ranked.length === 1 && unranked.length
          ? ranked[0]
          : null;

    ranked.forEach(item => {
      if (item === onlyRank) return;
      folded.push({ tournId, labels: [item.label], rank: item.rank, parli: item.parli });
    });

    if (onlyRank)
      folded.push({
        tournId,
        labels: [...unranked, onlyRank].map(item => item.label).sort(byLabel),
        rank: onlyRank.rank,
        parli: true,
      });
    else if (unranked.length && !ranked.length)
      folded.push({
        tournId,
        labels: unranked.map(item => item.label),
        rank: null,
        parli: true,
      });
  });

  return folded;
}

// One line per tournament: "Holly Festival 2026, S1: 3, S2\u2013S3: 5 (parli)".
function rankLines(career, list, currentTournId) {
  const byTournament = new Map();
  foldParliRanks(list).forEach(item => {
    if (!byTournament.has(item.tournId)) byTournament.set(item.tournId, []);
    byTournament.get(item.tournId).push(item);
  });
  const shorten = label => label.replace(/^Session /, 'S');

  return [...byTournament].map(
    ([tournId, items]) =>
      `${tournamentName(career.tourns[tournId])}${tournId === currentTournId ? ' (this tournament)' : ''}, ` +
      items
        .sort((a, b) => byLabel(a.labels[0], b.labels[0]))
        .map(
          item =>
            (item.labels.length > 1
              ? shorten(item.labels[0]) + '\u2013' + shorten(item.labels[item.labels.length - 1])
              : shorten(item.labels[0])) +
            ': ' +
            (item.rank ?? 'no rank') +
            (item.parli ? ' (parli)' : ''),
        )
        .join(', '),
  );
}

// The same history as a list, for tables: each rank's color, the tournament, then the sessions.
function rankList(career, list) {
  const box = makeElement('div');
  const shorten = label => label.replace(/^Session /, 'S');

  foldParliRanks(list).forEach(item => {
    const line = makeElement('div', 'jr-hl');
    line.appendChild(rankChip(item.rank ?? '\u2013'));
    line.append(tournamentName(career.tourns[item.tournId]));

    const when = makeElement(
      'span',
      'jr-when',
      item.labels.length > 1
        ? shorten(item.labels[0]) + '\u2013' + shorten(item.labels[item.labels.length - 1])
        : shorten(item.labels[0]),
    );

    line.appendChild(when);
    if (item.parli) {
      const parliMark = makeElement('span', 'jr-p', 'P');
      parliMark.title = 'Parliamentarian';
      line.appendChild(parliMark);
    }
    box.appendChild(line);
  });

  return box;
}

// The "had before" mark, drawn instead of typed: fonts place the \u21ba character at different heights.
function seenBeforeMark() {
  const mark = makeElement('span', 'jr-seen');
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG, 'svg');
  const path = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M2.8 9.2a5.3 5.3 0 1 0 1.4-4.9L2 6.4M2 2.6v3.8h3.8');
  svg.appendChild(path);
  mark.appendChild(svg);
  return mark;
}

// Marks, on tracked people's rows, each judge they've had at another tournament.
function markJudgesSeenBefore(career, tournId) {
  let anyMarked = false;

  for (const [row, record] of pageData.byRow) {
    const person = career.people[normalizeName(record.entry)];
    if (!row.isConnected || !person) continue;
    const cell = [...row.cells].find(cell => cell.dataset.jrText != null);
    if (!cell) continue;
    const lines = cell.querySelectorAll('.jr-sessions > .jr-line');

    record.sessions.forEach((session, i) => {
      if (session.raw || !lines[i]) return;
      const pills = lines[i].querySelectorAll('.jr-pill');

      judgesInOrder(session).forEach(({ judge }, k) => {
        const tag = pills[k];
        if (!tag || !isKnownName(judge.name) || tag.querySelector('.jr-seen')) return;
        const initial = (judge.first || '').charAt(0).toUpperCase();
        const earlier = [];

        Object.entries(person.at).forEach(([otherTournId, tournament]) => {
          if (otherTournId === tournId) return;

          Object.entries(tournament.sessions).forEach(([label, session]) =>
            [...session.judges, ...session.extra].forEach(other => {
              if (
                other.name === judge.name &&
                (!initial || !other.first || other.first.charAt(0).toUpperCase() === initial)
              )
                earlier.push({
                  tournId: otherTournId,
                  label,
                  rank: other.rank,
                  parli: !!other.parli,
                });
            }),
          );
        });

        if (!earlier.length) return;
        const history = rankLines(career, earlier);
        const mark = seenBeforeMark();
        mark.title = `${record.entry.split(' ')[0]} had ${judge.name} before: ${history.join('; ')}`;
        tag.querySelector('.jr-nm').appendChild(mark);
        anyMarked = true;
      });
    });
  }

  const legend = anyMarked && document.querySelector('#judge-names-note .jr-legend');
  if (legend && !legend.querySelector('.jr-seen')) {
    legend.insertBefore(legendItem(seenBeforeMark(), 'had before'), legend.querySelector('button'));
  }
}

// Called after every fill: save, mark, and say what was saved.
async function afterFill() {
  const result = await saveCareer();
  if (!result) return '';
  markJudgesSeenBefore(result.career, result.tournament.tournId);
  return result.saved.length ? `Saved ${result.saved.join(', ')} to My career.` : '';
}

// Judge history across tournaments, under the judge's name in the "By judge" panel.
pageData.judgeExtra = async (judgeEntry, box) => {
  const career = await loadCareer();
  const tournId = new URLSearchParams(location.search).get('tourn_id');
  const summary = judgeSummary(career, judgeEntry, tournId);
  if (!summary) {
    box.remove();
    return;
  }

  box.textContent =
    `At ${summary.tourns.length} other tournament${summary.tourns.length > 1 ? 's' : ''} you\u2019ve opened (${summary.tourns.map(id => tournamentName(career.tourns[id])).join(', ')}): ${summary.sessions} session${summary.sessions > 1 ? 's' : ''}, ${summary.people} people ranked` +
    (summary.correlation != null
      ? `; ${agreementPhrase(summary.correlation)}`
      : `; fewer than ${AGREE_MIN} sessions, so nothing yet on how they usually rank`) +
    (summary.parli ? `, parliamentarian in ${summary.parli}` : '') +
    '.';
};

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

function makeTable(headers, rows) {
  const table = makeElement('table', 'jr-ptable');
  const headerRow = makeElement('tr');
  headers.forEach(header => headerRow.appendChild(makeElement('th', null, header)));
  table.appendChild(makeElement('thead')).appendChild(headerRow);
  const body = table.appendChild(makeElement('tbody'));

  rows.forEach(values => {
    const row = makeElement('tr');

    values.forEach(value => {
      const cell = makeElement('td');
      if (value instanceof Node) cell.appendChild(value);
      else cell.textContent = value ?? '';
      row.appendChild(cell);
    });

    body.appendChild(row);
  });

  return table;
}

// A missing rank is null, and +null is 0, so it has to be ruled out before the number check.
const isRank = rank => rank != null && rank !== '' && Number.isFinite(+rank);

// The same table cut to its first rows, with a button for the rest.
function makeFoldedTable(headers, rows, limit, noun) {
  const box = makeElement('div', 'jr-cut');
  const table = makeTable(headers, rows);
  box.appendChild(table);

  if (rows.length > limit + 1) {
    const extraRows = [...table.tBodies[0].rows].slice(limit);
    const button = makeElement('button', 'jr-btn jr-quiet jr-more');
    button.type = 'button';

    const setOpen = open => {
      extraRows.forEach(row => {
        row.style.display = open ? '' : 'none';
      });
      button.textContent = open ? 'Show fewer' : `Show all ${rows.length} ${noun}`;
      button.setAttribute('aria-expanded', open);
    };

    button.addEventListener('click', () =>
      setOpen(button.getAttribute('aria-expanded') !== 'true'),
    );
    setOpen(false);
    box.appendChild(button);
  }

  return box;
}

const average = numbers =>
  numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;

// Two tracked people side by side, from their saved sessions: overall numbers, tournaments both went to, sessions
// in the same chamber (same tournament and session, with a judge in common) and who each judge ranked higher there,
// and judges both have had anywhere.
function makeComparison(career, nameA, nameB) {
  const box = makeElement('div');
  const personA = career.people[normalizeName(nameA)];
  const personB = career.people[normalizeName(nameB)];
  const firstA = nameA.split(' ')[0];
  const firstB = nameB.split(' ')[0] === firstA ? nameB : nameB.split(' ')[0];
  const judgeKey = judge =>
    judge.name.toLowerCase() + '|' + (judge.first || '').charAt(0).toUpperCase();

  const getStats = person => {
    const ranks = [];
    const places = [];
    let sessionCount = 0;

    Object.values(person.at).forEach(tournament => {
      if (tournament.place) places.push(tournament.place);

      Object.values(tournament.sessions).forEach(session => {
        sessionCount++;
        session.judges.forEach(judge => {
          if (isRank(judge.rank)) ranks.push(+judge.rank);
        });
      });
    });

    const bestPlace = places
      .map(x => ({ place: x, number: parseInt(x, 10) }))
      .filter(x => !isNaN(x.number))
      .sort((a, b) => a.number - b.number)[0];

    return {
      tourns: Object.keys(person.at).length,
      sessions: sessionCount,
      average: average(ranks),
      firstPlaces: ranks.filter(rank => rank === 1).length,
      bestPlace: bestPlace ? bestPlace.place : '',
    };
  };

  const statsA = getStats(personA);
  const statsB = getStats(personB);
  const oneDecimal = number => (number == null ? '' : number.toFixed(1));

  // Places are saved only from Final Places pages, so leave place rows and columns out when none were saved.
  box.appendChild(
    makeTable(
      ['', nameA, nameB],
      [
        ['Tournaments saved', String(statsA.tourns), String(statsB.tourns)],
        ['Sessions', String(statsA.sessions), String(statsB.sessions)],
        ['Average rank', oneDecimal(statsA.average), oneDecimal(statsB.average)],
        ['1st-place ranks', String(statsA.firstPlaces), String(statsB.firstPlaces)],
        ...(statsA.bestPlace || statsB.bestPlace
          ? [['Best final place', statsA.bestPlace, statsB.bestPlace]]
          : []),
      ],
    ),
  );

  // Tournaments both went to
  const sharedTourns = Object.keys(personA.at)
    .filter(id => personB.at[id])
    .sort(newestFirst(career));

  const tournamentAverage = tournament => {
    const ranks = [];
    Object.values(tournament.sessions).forEach(session =>
      session.judges.forEach(judge => {
        if (isRank(judge.rank)) ranks.push(+judge.rank);
      }),
    );
    return average(ranks);
  };

  if (sharedTourns.length) {
    box.appendChild(
      makeElement('div', 'jr-psub', `Tournaments both went to (${sharedTourns.length})`),
    );
    const hasPlaces = sharedTourns.some(id => personA.at[id].place || personB.at[id].place);

    box.appendChild(
      makeFoldedTable(
        [
          'Tournament',
          ...(hasPlaces ? [firstA + ' place'] : []),
          firstA + ' average',
          ...(hasPlaces ? [firstB + ' place'] : []),
          firstB + ' average',
        ],
        sharedTourns.map(id => [
          tournamentName(career.tourns[id]),
          ...(hasPlaces ? [personA.at[id].place || ''] : []),
          oneDecimal(tournamentAverage(personA.at[id])),
          ...(hasPlaces ? [personB.at[id].place || ''] : []),
          oneDecimal(tournamentAverage(personB.at[id])),
        ]),
        5,
        'tournaments',
      ),
    );
  } else box.appendChild(makeElement('div', 'jr-pnote', 'No saved tournament has both of them.'));

  // Same chamber: same tournament and session, and at least one judge in common.
  const rows = [];
  let aheadA = 0;
  let aheadB = 0;
  let ties = 0;

  sharedTourns.forEach(id =>
    Object.entries(personA.at[id].sessions)
      .sort(([x], [y]) => compareRounds(x, y))
      .forEach(([label, sessionA]) => {
        const sessionB = personB.at[id].sessions[label];
        if (!sessionB) return;
        const judgesOfB = new Map(
          [...sessionB.judges, ...(sessionB.extra || [])]
            .filter(judge => isKnownName(judge.name))
            .map(judge => [judgeKey(judge), judge]),
        );
        const sharedJudges = [
          ...sessionA.judges,
          ...(sessionA.extra || []).map(judge => ({ ...judge, parli: true })),
        ].filter(judge => isKnownName(judge.name) && judgesOfB.has(judgeKey(judge)));
        if (!sharedJudges.length) return;
        let higherA = 0;
        let higherB = 0;

        // The parliamentarian last, and only where they ranked: in their other sessions there is nothing to compare.
        const tags = makeElement('span', 'jr-tags');

        sharedJudges
          .sort((a, b) => (a.parli ? 1 : 0) - (b.parli ? 1 : 0))
          .forEach(judge => {
            const rankA = judge.rank;
            const rankB = judgesOfB.get(judgeKey(judge)).rank;
            if (isRank(rankA) && isRank(rankB)) {
              if (+rankA < +rankB) higherA++;
              else if (+rankB < +rankA) higherB++;
              else ties++;
            }
            if (rankA == null && rankB == null) return;
            const pair = makeElement('span', 'jr-vs');
            if (judge.parli) {
              const parliMark = makeElement('span', 'jr-p', 'P');
              parliMark.title = 'Parliamentarian';
              pair.appendChild(parliMark);
            }
            pair.append(judge.name, rankChip(rankA ?? '\u2013'), rankChip(rankB ?? '\u2013'));
            tags.appendChild(pair);
          });

        aheadA += higherA;
        aheadB += higherB;

        rows.push([
          tournamentName(career.tourns[id]),
          label.replace(/^Session /, 'S'),
          tags,
          higherA > higherB ? firstA : higherB > higherA ? firstB : 'even',
        ]);
      }),
  );

  if (rows.length) {
    box.appendChild(
      makeElement(
        'div',
        'jr-psub',
        `In the same chamber ${rows.length} time${rows.length > 1 ? 's' : ''}: judges ranked ${firstA} higher ${aheadA} time${aheadA === 1 ? '' : 's'}, ${firstB} higher ${aheadB} time${aheadB === 1 ? '' : 's'}` +
          (ties ? `, the same ${ties} time${ties === 1 ? '' : 's'}` : '') +
          '.',
      ),
    );

    box.appendChild(
      makeFoldedTable(
        ['Tournament', 'Session', `Each judge: ${firstA}, then ${firstB}`, 'Ahead'],
        rows,
        5,
        'sessions',
      ),
    );
  } else if (sharedTourns.length)
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote',
        'They were never in the same chamber in the saved sessions (or the judges weren\u2019t named).',
      ),
    );

  // Judges both have had, anywhere
  const ranksByJudge = person => {
    const byJudge = new Map();

    Object.entries(person.at).forEach(([tournId, tournament]) =>
      Object.entries(tournament.sessions).forEach(([label, session]) =>
        [...session.judges, ...(session.extra || [])].forEach(judge => {
          if (!isKnownName(judge.name)) return;
          const key = judgeKey(judge);

          (
            byJudge.get(key) ||
            byJudge.set(key, { name: judge.name, first: judge.first, list: [] }).get(key)
          ).list.push({
            tournId,
            label,
            rank: judge.rank,
            parli: !!judge.parli || (session.extra || []).includes(judge),
          });
        }),
      ),
    );

    return byJudge;
  };

  const judgesA = ranksByJudge(personA);
  const judgesB = ranksByJudge(personB);
  const common = [...judgesA.keys()]
    .filter(key => judgesB.has(key))
    .map(key => ({ judge: judgesA.get(key), a: judgesA.get(key).list, b: judgesB.get(key).list }))
    .sort((x, y) => y.a.length + y.b.length - (x.a.length + x.b.length));

  if (common.length) {
    const rankChips = items => {
      const tags = makeElement('span', 'jr-tags');
      foldParliRanks(items).forEach(item => tags.appendChild(rankChip(item.rank ?? '\u2013')));
      return tags;
    };
    const meanRank = items =>
      average(items.filter(item => isRank(item.rank)).map(item => +item.rank));
    box.appendChild(makeElement('div', 'jr-psub', `Judges both have had (${common.length})`));

    box.appendChild(
      makeFoldedTable(
        ['Judge', firstA + '\u2019s ranks', firstB + '\u2019s ranks', 'Ranked higher on average'],
        common.map(({ judge, a, b }) => {
          const meanA = meanRank(a);
          const meanB = meanRank(b);

          return [
            judge.name,
            rankChips(a),
            rankChips(b),
            meanA == null || meanB == null
              ? ''
              : meanA < meanB
                ? firstA
                : meanB < meanA
                  ? firstB
                  : 'even',
          ];
        }),
        6,
        'judges',
      ),
    );
  }

  return box;
}

// The panel shows one thing at a time: one person's results, Compare, or the judges. Which one is kept while the page is open.
const careerView = { tab: 'results', who: '' };

async function showCareerPanel(anchor) {
  addCellStyles();
  const career = await loadCareer();
  let panel = document.getElementById('judge-ranks-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'judge-ranks-panel';
    anchor.parentNode.insertBefore(panel, anchor.nextSibling);
  }
  panel.innerHTML = '';
  const redraw = () => showCareerPanel(anchor);
  const fullPage = getCareerPage();
  const topRow = makeElement('div', 'jr-ptop');
  if (!fullPage) topRow.append(makeElement('span', 'jr-label', 'My career'));
  const tabs = makeElement('span', 'jr-tabs');
  const body = makeElement('div', 'jr-pbody');

  const VIEWS = {
    results: ['Results', drawResultsTab],
    feedback: ['Feedback', drawFeedbackTab],
    compare: ['Compare', drawCompareTab],
    judges: ['Judges', drawJudgesTab],
  };

  const show = key => {
    careerView.tab = key;
    [...tabs.children].forEach(button =>
      button.setAttribute('aria-pressed', button.dataset.v === key),
    );
    body.textContent = '';
    VIEWS[key][1](career, body, redraw);
  };

  Object.entries(VIEWS).forEach(([key, [label]]) => {
    const button = makeElement('button', 'jr-tab', label);
    button.type = 'button';
    button.dataset.v = key;
    button.addEventListener('click', () => show(key));
    tabs.appendChild(button);
  });

  const closeButton = makeElement('button', 'jr-btn jr-light jr-close', 'Close');
  closeButton.type = 'button';
  closeButton.addEventListener('click', () => panel.remove());
  const openButton = makeElement('button', 'jr-btn jr-quiet jr-close', 'Open in its own tab');
  openButton.type = 'button';
  openButton.title = 'You can also click the extension\u2019s icon in your toolbar';
  openButton.addEventListener('click', () => chrome.runtime.sendMessage('open-career'));
  closeButton.classList.remove('jr-close');
  topRow.append(tabs);
  if (!fullPage) topRow.append(openButton, closeButton);
  panel.append(topRow, body);
  show(careerView.tab);

  // Settings
  const autoLabel = makeElement('label', 'jr-auto');
  const checkbox = makeElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = career.auto;
  checkbox.addEventListener('change', async () => {
    const auto = checkbox.checked;
    const saved = await saveFromPanel(() =>
      changeCareer(latest => {
        latest.auto = auto;
      }),
    );
    if (!saved) checkbox.checked = !auto;
  });
  autoLabel.append(
    checkbox,
    'Fill in and save automatically when I open a tracked person\u2019s results or my own Tabroom record',
  );
  const tournCount = Object.keys(career.tourns).length;
  const footer = makeElement('div', 'jr-ptop jr-foot');

  footer.append(
    autoLabel,
    makeElement(
      'span',
      'jr-pnote',
      `${tournCount} tournament${tournCount === 1 ? '' : 's'} saved, only in this browser. Nothing is sent anywhere.`,
    ),
  );

  if (tournCount) {
    const review = makeElement('span', 'jr-pnote');
    const link = makeElement('a', null, 'Leave a review');
    link.href = 'https://chromewebstore.google.com/detail/llanbjkcchojpnklenejdmanliefojbl/reviews';
    link.target = '_blank';
    link.rel = 'noopener';
    review.append('Finding it useful? ', link);
    footer.appendChild(review);
  }

  const deleteButton = makeElement('button', 'jr-btn jr-quiet jr-danger', 'Delete saved data');
  deleteButton.type = 'button';

  deleteButton.addEventListener('click', async () => {
    if (
      !confirm(
        'Delete every saved tournament, tracked person and judge from this browser? This can\u2019t be undone.',
      )
    )
      return;

    if (await saveFromPanel(() => runSave(() => chrome.storage.local.remove(CAREER_KEY)))) redraw();
  });

  footer.appendChild(deleteButton);
  panel.appendChild(footer);
  if (!fullPage) panel.scrollIntoView({ block: 'nearest' });
}

// Results: the people tracked (click one to see them), then that person's tournaments and the judges they've had again.
function drawResultsTab(career, box, redraw) {
  const sameName = (a, b) => normalizeName(a) === normalizeName(b);
  const hasResults = name => Object.keys(career.people[normalizeName(name)]?.at || {}).length > 0;
  const selected =
    career.tracked.find(name => sameName(name, careerView.who)) ||
    career.tracked.find(name => pageData.me && sameName(name, pageData.me) && hasResults(name)) ||
    career.tracked.find(hasResults) ||
    career.tracked[0];
  const trackedRow = makeElement('div', 'jr-ptop jr-tracked');

  career.tracked.forEach(name => {
    const chip = makeElement('span', 'jr-chip' + (name === selected ? ' jr-on' : ''));
    const nameButton = makeElement('button', 'jr-who', name);
    nameButton.type = 'button';
    nameButton.setAttribute('aria-pressed', name === selected);
    nameButton.addEventListener('click', () => {
      careerView.who = name;
      box.textContent = '';
      drawResultsTab(career, box, redraw);
    });
    const removeButton = makeElement('button', 'jr-x', '\u00d7');
    removeButton.type = 'button';
    removeButton.title =
      'Stop tracking ' + name + ' (their saved results stay until you delete saved data)';
    removeButton.setAttribute('aria-label', 'Stop tracking ' + name);

    removeButton.addEventListener('click', async () => {
      const saved = await saveFromPanel(() =>
        changeCareer(latest => {
          latest.tracked = latest.tracked.filter(other => !sameName(other, name));
          if (!latest.untracked.includes(normalizeName(name)))
            latest.untracked.push(normalizeName(name));
        }),
      );
      if (saved) redraw();
    });

    chip.append(nameButton, removeButton);
    trackedRow.appendChild(chip);
  });

  const input = makeElement('input');
  input.setAttribute('list', 'judge-ranks-names');
  input.placeholder = 'Track another person\u2026';
  input.setAttribute('aria-label', 'Track another person');
  const trackButton = makeElement('button', 'jr-btn jr-light', 'Track');
  trackButton.type = 'button';

  trackButton.addEventListener('click', async () => {
    const name = input.value.trim();
    if (!name) return;
    const saved = await saveFromPanel(() =>
      changeCareer(latest => {
        if (!latest.tracked.some(other => sameName(other, name))) latest.tracked.push(name);
        latest.untracked = latest.untracked.filter(other => other !== normalizeName(name));
      }),
    );
    if (!saved) return;
    careerView.who = name;
    redraw();
  });

  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      trackButton.click();
    }
  });

  const group = makeElement('span', 'jr-grp');
  group.append(input, trackButton);
  trackedRow.append(group);
  box.appendChild(trackedRow);

  if (!selected && getCareerPage()) {
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote jr-empty',
        'Nothing saved yet. Click \u201cUpdate from Tabroom\u201d above to add every Congress tournament on your record.',
      ),
    );

    return;
  }

  if (!selected) {
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote',
        'Nobody is tracked yet. Track yourself or a teammate to save their results here.',
      ),
    );

    return;
  }

  if (!hasResults(selected)) {
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote',
        `Nothing saved for ${selected} yet. Open a results page they\u2019re on and click \u201cShow everyone\u201d.`,
      ),
    );

    return;
  }

  const person = career.people[normalizeName(selected)];
  const tournIds = Object.keys(person.at).sort(newestFirst(career));

  const table = makeFoldedTable(
    ['Tournament', 'Ranks', 'Average'],
    tournIds.map(tournId => {
      const tournament = person.at[tournId];
      const sessionsBox = makeElement('div', 'jr-sessions');
      const ranks = [];

      Object.entries(tournament.sessions)
        .sort(([x], [y]) => compareRounds(x, y))
        .forEach(([label, session]) => {
          sessionsBox.appendChild(
            sessionLine({
              label,
              judges: session.judges,
              extra: session.extra,
              total: session.total,
            }),
          );

          session.judges.forEach(judge => {
            if (isRank(judge.rank)) ranks.push(+judge.rank);
          });
        });

      const mean = average(ranks);

      // Places are only saved from Final Places pages, so they sit under the name instead of in a mostly empty column.
      const nameCell = makeElement('span', null, tournamentName(career.tourns[tournId]));

      if (tournament.place)
        nameCell.appendChild(
          makeElement(
            'span',
            'jr-sub',
            /^\d+$/.test(tournament.place)
              ? 'Place ' + tournament.place
              : /^\d/.test(tournament.place)
                ? tournament.place + ' place'
                : tournament.place,
          ),
        );

      return [nameCell, sessionsBox, mean == null ? '' : mean.toFixed(1)];
    }),
    getCareerPage() ? 10 : 5,
    'tournaments',
  );

  table.firstChild.classList.add('jr-last-r');
  box.appendChild(table);

  // Judges they've had at more than one tournament
  const byJudge = {};

  tournIds.forEach(tournId =>
    Object.entries(person.at[tournId].sessions).forEach(([label, session]) =>
      [...session.judges, ...session.extra].forEach(judge => {
        if (!isKnownName(judge.name)) return;
        const key = judge.name + '|' + (judge.first || '').charAt(0).toUpperCase();
        (byJudge[key] = byJudge[key] || {
          name: judge.name,
          tournIds: new Set(),
          list: [],
        }).tournIds.add(tournId);

        byJudge[key].list.push({
          tournId,
          label,
          rank: judge.rank,
          parli: !!judge.parli,
        });
      }),
    ),
  );

  const repeatJudges = Object.values(byJudge)
    .filter(judge => judge.tournIds.size > 1)
    .sort((a, b) => b.tournIds.size - a.tournIds.size || b.list.length - a.list.length);

  if (repeatJudges.length) {
    box.appendChild(
      makeElement(
        'div',
        'jr-phead',
        `Judges ${selected.split(' ')[0]} has had at more than one tournament`,
      ),
    );

    box.appendChild(
      makeFoldedTable(
        ['Judge', 'Ranks'],
        repeatJudges.map(judge => [judge.name, rankList(career, judge.list)]),
        4,
        'judges',
      ),
    );
  }
}

function drawCompareTab(career, box) {
  const withResults = career.tracked.filter(
    name => Object.keys(career.people[normalizeName(name)]?.at || {}).length,
  );

  if (withResults.length < 2) {
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote',
        'Comparing needs two tracked people with saved results. Track a second person under Results, then open a results page they\u2019re on and click \u201cShow everyone\u201d.',
      ),
    );

    return;
  }

  const row = makeElement('div', 'jr-ptop jr-pick');

  const makePicker = (selectedIndex, label) => {
    const select = makeElement('select');
    select.setAttribute('aria-label', label);

    withResults.forEach((name, index) => {
      const option = makeElement('option', null, name);
      option.value = name;
      if (index === selectedIndex) option.selected = true;
      select.appendChild(option);
    });

    return select;
  };

  const selectA = makePicker(0, 'First person');
  const selectB = makePicker(1, 'Second person');
  row.append(selectA, makeElement('span', null, 'vs'), selectB);
  box.appendChild(row);
  const output = makeElement('div');
  box.appendChild(output);

  const draw = () => {
    output.textContent = '';
    if (selectA.value === selectB.value) {
      output.appendChild(makeElement('div', 'jr-pnote', 'Pick two different people.'));
      return;
    }
    output.appendChild(makeComparison(career, selectA.value, selectB.value));
  };

  selectA.addEventListener('change', draw);
  selectB.addEventListener('change', draw);
  draw();
}

// Every judge seen, across tournaments
function drawJudgesTab(career, box) {
  const judges = Object.values(career.judges)
    .map(judge => ({ judge, summary: judgeSummary(career, judge, null) }))
    .filter(item => item.summary)
    .sort(
      (a, b) =>
        b.summary.tourns.length - a.summary.tourns.length ||
        b.summary.sessions - a.summary.sessions ||
        a.judge.name.localeCompare(b.judge.name),
    );

  if (!judges.length) {
    box.appendChild(
      makeElement(
        'div',
        'jr-pnote',
        'No judges saved yet. Click \u201cShow everyone\u201d on a few results pages to see how each judge usually ranks.',
      ),
    );

    return;
  }

  const input = makeElement('input');
  input.placeholder = `Find one of ${judges.length} judges\u2026`;
  input.setAttribute('aria-label', 'Find a judge');
  const row = makeElement('div', 'jr-ptop jr-pick');
  row.appendChild(input);
  if (judges.length > 10) box.appendChild(row);
  const holder = makeElement('div');
  box.appendChild(holder);

  const draw = () => {
    const query = input.value.trim().toLowerCase();
    const matches = judges.filter(item => !query || item.judge.name.toLowerCase().includes(query));
    holder.textContent = '';
    if (!matches.length) {
      holder.appendChild(makeElement('div', 'jr-pnote', 'No saved judge matches that name.'));
      return;
    }

    holder.appendChild(
      makeFoldedTable(
        [
          'Judge',
          'Tournaments',
          'Sessions',
          'People ranked',
          'Ranks like the others?',
          'As parliamentarian',
        ],
        matches.map(({ judge, summary }) => [
          (judge.first ? judge.first.charAt(0).toUpperCase() + judge.first.slice(1) + ' ' : '') +
            judge.name,
          String(summary.tourns.length),
          String(summary.sessions),
          String(summary.people),
          summary.correlation == null
            ? `Needs ${AGREE_MIN} sessions (${summary.agreementSessions} so far)`
            : `${capitalizeFirst(agreementWord(summary.correlation))} (${summary.correlation.toFixed(2)})`,
          summary.parli ? String(summary.parli) : '',
        ]),
        10,
        'judges',
      ),
    );
  };

  input.addEventListener('input', draw);
  draw();
}

// On page open: fill in tracked people who are on this page, so their results are saved without a click.
async function findTrackedOnPage(say) {
  const career = await loadCareer();
  if (!career.auto || !career.tracked.length) return;
  const found = new Set();

  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow || /-sticky$/.test(table.id)) return;
    const entryCol = [...headerRow.cells].findIndex(cell => cell.textContent.trim() === 'Entry');
    if (entryCol < 0) return;
    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      const name = readEntryName(row.cells[entryCol]);
      if (name && career.tracked.some(tracked => normalizeName(tracked) === normalizeName(name)))
        found.add(name);
    });
  });

  return found.size ? found : null;
}
// ---- judges' written feedback (extension only) ----
// Tabroom's ballots page holds every judge's comments in a hidden row under each session. records.js saves them as
// plain text (never Tabroom's HTML) with the tournament: at[tournId].feedback = {label: [{name, first, rank, items}]},
// items = [{kind:'Speech 1' | 'Reason for rank' | 'Comments', points, topic, text}].

// A comment's HTML as text: one line per paragraph, list items as bullets, indented the way they were nested.
function noteText(root) {
  let text = '';
  const newLine = () => {
    if (text && !text.endsWith('\n')) text += '\n';
  };

  const walk = (node, depth) =>
    node.childNodes.forEach(child => {
      if (child.nodeType === 3) {
        const piece = child.nodeValue.replace(/\s+/g, ' ');
        text += !text || /\s$/.test(text) ? piece.replace(/^ /, '') : piece;
        return;
      }
      if (child.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(child.tagName)) return;
      if (child.tagName === 'BR') {
        text += '\n';
        return;
      }

      if (child.tagName === 'LI') {
        newLine();
        text += '  '.repeat(Math.max(0, depth - 1)) + '\u2022 ';
        walk(child, depth);
        newLine();
        return;
      }

      const isBlock = /^(P|DIV|UL|OL|H\d|TR|BLOCKQUOTE)$/.test(child.tagName);
      if (isBlock) newLine();
      walk(child, depth + (/^[UO]L$/.test(child.tagName) ? 1 : 0));
      if (isBlock) newLine();
    });

  walk(root, 0);
  const lines = text
    .split('\n')
    .map(line => line.trimEnd())
    .filter(line => !/^\s*\u2022?\s*$/.test(line));
  const indent = Math.min(
    ...lines.filter(line => /^\s*\u2022/.test(line)).map(line => line.match(/^ */)[0].length),
  );
  return lines
    .map(line => (Number.isFinite(indent) && /^\s*\u2022/.test(line) ? line.slice(indent) : line))
    .join('\n');
}

// The hidden row under one session: a block per judge (h5 "Last, First"), and in it a part per speech or comment.
function readFeedback(row) {
  const textOf = element => (element?.textContent || '').replace(/\s+/g, ' ').trim();

  return [...row.querySelectorAll('h5')]
    .map(heading => {
      const [last, first] = textOf(heading)
        .split(',')
        .map(part => part.trim());

      const items = [...heading.closest('div').querySelectorAll('.ltbordertop')]
        .map(part => {
          const body = part.querySelector('.ninetenths');
          const text = body ? noteText(body) : '';
          const headings = [...part.children].filter(element => element !== body).map(textOf);
          const speech = (headings[0] || '').match(/^Speech #?(\d+)/);
          const points = headings.map(text => text.match(/^([\d.]+) points?$/)).find(Boolean);

          return {
            kind: speech
              ? 'Speech ' + speech[1]
              : /^Reason/.test(headings[0])
                ? 'Reason for rank'
                : 'Comments',
            points: points ? +points[1] : null,
            topic: textOf(part.querySelector('.threefifths')),
            text,
          };
        })
        // Tabroom fills an empty "Reason for Rank/Decision" with a bare number, which says nothing.
        .filter(
          item =>
            !(item.kind === 'Reason for rank' && /^\d+$/.test(item.text)) &&
            (item.text || item.topic || item.points != null),
        );

      return { name: capitalizeName(last || ''), first: capitalizeName(first || ''), items };
    })
    .filter(judge => judge.name && judge.items.length);
}

// Feedback is saved under the ballots page's session name. Where a results page named the session differently
// ("Session 3" for "Final"), find it by a judge who gave the same rank there.
function findFeedbackSession(tournament, label, judges) {
  if (tournament.sessions[label]) return label;

  return (
    Object.keys(tournament.sessions).find(other =>
      judges.some(
        writer =>
          isRank(writer.rank) &&
          isKnownName(writer.name) &&
          tournament.sessions[other].judges.some(
            judge => sameJudge(judge, writer) && +judge.rank === +writer.rank,
          ),
      ),
    ) || label
  );
}

// Every saved note of one person, newest tournament first, in round order: {tournId, label, writer, parli}.
function listFeedback(career, person) {
  return Object.keys(person.at)
    .filter(id => person.at[id].feedback)
    .sort(newestFirst(career))
    .flatMap(tournId => {
      const tournament = person.at[tournId];

      return Object.entries(tournament.feedback)
        .map(([savedLabel, writers]) => [
          findFeedbackSession(tournament, savedLabel, writers),
          writers,
        ])
        .sort(([x], [y]) => compareRounds(x, y))
        .flatMap(([label, writers]) => {
          const session = tournament.sessions[label];
          const isParli = writer =>
            !!session &&
            (session.judges.some(judge => judge.parli && sameJudge(judge, writer)) ||
              (session.extra || []).some(judge => sameJudge(judge, writer)));
          return writers
            .map(writer => ({ tournId, label, writer, parli: isParli(writer) }))
            .sort((a, b) => a.parli - b.parli);
        });
    });
}

const feedbackView = { who: '', judge: '', query: '' };

function drawFeedbackTab(career, box) {
  const view = feedbackView;
  const people = career.tracked.filter(name =>
    Object.values(career.people[normalizeName(name)]?.at || {}).some(
      tournament => tournament.feedback,
    ),
  );

  if (!people.length) {
    const note = makeElement('div', 'jr-pnote jr-empty', 'No feedback saved yet. ');
    const link = makeElement('a', null, 'Update from your Tabroom record');
    link.href = UPDATE_URL;
    link.target = '_blank';
    link.rel = 'noopener';
    note.append(link, ' to add what every judge wrote to you.');
    box.appendChild(note);
    return;
  }

  const selected = people.find(name => name === view.who) || people[0];
  const ballots = listFeedback(career, career.people[normalizeName(selected)]);
  const judgeKey = writer => writer.name.toLowerCase() + '|' + writer.first.toLowerCase();
  const judges = new Map();
  ballots.forEach(ballot => {
    if (!judges.has(judgeKey(ballot.writer))) judges.set(judgeKey(ballot.writer), ballot.writer);
  });
  if (!judges.has(view.judge)) view.judge = '';
  const row = makeElement('div', 'jr-ptop jr-pick');

  const addOption = (select, value, text, isSelected) => {
    const option = makeElement('option', null, text);
    option.value = value;
    option.selected = isSelected;
    select.appendChild(option);
  };

  if (people.length > 1) {
    const personSelect = makeElement('select');
    personSelect.setAttribute('aria-label', 'Whose feedback');
    people.forEach(name => addOption(personSelect, name, name, name === selected));
    personSelect.addEventListener('change', () => {
      view.who = personSelect.value;
      box.textContent = '';
      drawFeedbackTab(career, box);
    });
    row.appendChild(personSelect);
  }

  const search = makeElement('input');
  search.type = 'search';
  search.placeholder = 'Search feedback, like \u201ceye contact\u201d';
  search.setAttribute('aria-label', 'Search feedback');
  search.className = 'jr-wide';
  search.value = view.query;
  const judgeSelect = makeElement('select');
  judgeSelect.setAttribute('aria-label', 'Judge');
  addOption(judgeSelect, '', `All judges (${judges.size})`, !view.judge);

  [...judges]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([key, writer]) =>
      addOption(
        judgeSelect,
        key,
        writer.name + (writer.first ? ', ' + writer.first : ''),
        key === view.judge,
      ),
    );

  const count = makeElement('span', 'jr-pnote');
  row.append(search, judgeSelect, count);
  box.appendChild(row);
  const output = makeElement('div');
  box.appendChild(output);

  const draw = () => {
    view.query = search.value;
    view.judge = judgeSelect.value;
    const query = view.query.trim().toLowerCase();
    const matches = text => (text || '').toLowerCase().includes(query);
    const filtered = !!(query || view.judge);

    // A search keeps only the parts that match; a judge's or tournament's name keeps everything under it.
    const hits = ballots
      .filter(ballot => !view.judge || judgeKey(ballot.writer) === view.judge)
      .map(ballot => ({
        ...ballot,
        items:
          !query ||
          matches(ballot.writer.first + ' ' + ballot.writer.name) ||
          matches(tournamentName(career.tourns[ballot.tournId]))
            ? ballot.writer.items
            : ballot.writer.items.filter(item => matches(item.text) || matches(item.topic)),
      }))
      .filter(ballot => ballot.items.length);

    output.textContent = '';
    const byTournament = new Map();
    hits.forEach(ballot => {
      if (!byTournament.has(ballot.tournId)) byTournament.set(ballot.tournId, []);
      byTournament.get(ballot.tournId).push(ballot);
    });
    count.textContent = filtered
      ? `${hits.length} ballot${hits.length === 1 ? '' : 's'} at ${byTournament.size} tournament${byTournament.size === 1 ? '' : 's'}`
      : '';
    if (!hits.length) {
      output.appendChild(makeElement('div', 'jr-pnote', 'No feedback matches that.'));
      return;
    }

    // Everything at once is very long, so only the newest tournament starts open unless something is being looked up.
    [...byTournament].forEach(([tournId, tournBallots], i) => {
      const details = makeElement('details', 'jr-fb');
      details.open = filtered || i === 0;
      const summary = makeElement('summary', null, tournamentName(career.tourns[tournId]));

      summary.appendChild(
        makeElement(
          'span',
          'jr-when',
          `${tournBallots.length} ballot${tournBallots.length === 1 ? '' : 's'}`,
        ),
      );

      details.appendChild(summary);
      tournBallots.forEach(ballot => details.appendChild(makeFeedbackCard(ballot, query)));
      output.appendChild(details);
    });
  };

  search.addEventListener('input', draw);
  judgeSelect.addEventListener('change', draw);
  draw();
}

function makeFeedbackCard({ label, writer, parli, items }, query) {
  const card = makeElement('div', 'jr-fcard');
  const heading = makeElement('div', 'jr-fhead');
  heading.append(
    makeElement('span', 'jr-sl', shortLabel(label)),
    judgeTag({ name: writer.name, first: writer.first, rank: writer.rank, parli }, false),
  );
  card.appendChild(heading);

  items.forEach(item => {
    const itemBox = makeElement('div', 'jr-fitem');
    const meta = makeElement('div', 'jr-fmeta');
    meta.appendChild(makeElement('b', null, item.kind));
    if (item.topic) {
      const topic = makeElement('span');
      addMarkedText(topic, item.topic, query);
      meta.appendChild(topic);
    }
    if (item.points != null)
      meta.appendChild(
        makeElement('span', 'jr-when', `${item.points} point${item.points === 1 ? '' : 's'}`),
      );
    itemBox.appendChild(meta);

    if (item.text) {
      const textBox = makeElement('div', 'jr-ftext');
      itemBox.appendChild(textBox);

      // A line each, so a wrapped bullet lines up under its own text.
      item.text.split('\n').forEach(line => {
        const bullet = line.match(/^( *)\u2022 /);
        const lineBox = makeElement('div');
        addMarkedText(lineBox, line.trim(), query);
        if (bullet) {
          lineBox.style.paddingLeft = 12 + bullet[1].length * 8 + 'px';
          lineBox.style.textIndent = '-10px';
        }
        textBox.appendChild(lineBox);
      });
    }

    card.appendChild(itemBox);
  });

  return card;
}

// Text with the searched words highlighted.
function addMarkedText(node, text, query) {
  if (!query) {
    node.textContent = text;
    return;
  }
  const lowerText = text.toLowerCase();
  let start = 0;
  let found;

  while ((found = lowerText.indexOf(query, start)) >= 0) {
    node.append(
      text.slice(start, found),
      makeElement('mark', null, text.slice(found, found + query.length)),
    );
    start = found + query.length;
  }

  node.append(text.slice(start));
}

// ---- the My career page (career.html), opened from the toolbar icon ----
const UPDATE_URL = 'https://www.tabroom.com/user/student/index.mhtml#congress-update';

const getCareerPage = () => document.getElementById('jr-career');

async function initCareerPage() {
  addBarStyles();
  const header = getCareerPage().querySelector('header');
  await showCareerPanel(header);

  // Tournaments added in another tab show up when you come back to this one.
  let stale = false;
  chrome.storage.onChanged?.addListener(() => {
    if (document.hidden) stale = true;
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && stale) {
      stale = false;
      showCareerPanel(header);
    }
  });
}
// ---- judge prep on pairings pages, and paradigm previews (extension only) ----
// Pairings pages (/index/tourn/postings/round.mhtml) list each chamber's judges by full name ("Thomas Parker"), the
// parliamentarian marked with a gavel icon, and the chamber's entries. Using what "My career" saved from results pages,
// each judge a tracked person has had before gets a line with their ranks from that judge and the judge's usual
// agreement, and the tracked people's chambers are highlighted.

// Paradigm preview: hovering any judge link the extension draws (a.jr-judge) shows the start of that judge's paradigm.
// It loads the paradigm search (with a first name or initial it usually opens the judge directly), through
// makePageGetter, so it's cached, paced and stops cleanly on an expired sign-in.
const PARADIGM_CHARS = 900;

async function loadParadigmPreview(href) {
  const getPage = makePageGetter();
  const url = new URL(href, location.href);
  let page = await getPage(url.pathname + url.search);
  const searchedName = [url.searchParams.get('search_first'), url.searchParams.get('search_last')]
    .filter(Boolean)
    .join(' ');
  const findParadigm = doc => doc.querySelector('div.paradigm');

  if (!findParadigm(page.doc) && !page.doc.querySelector('.screens.paradigm')) {
    // A search page: one match can be opened; several can't be told apart from here.
    const matches = [
      ...new Set(
        [...page.doc.querySelectorAll('a[href*="paradigm.mhtml?judge_person_id="]')].map(link =>
          link.getAttribute('href'),
        ),
      ),
    ];

    if (!matches.length)
      return { title: searchedName, text: 'No paradigm on Tabroom under this name.' };
    if (matches.length > 1)
      return {
        title: searchedName,
        text: `${matches.length} judges on Tabroom match this name. Click to pick the right one.`,
      };
    const judgeUrl = new URL(matches[0], page.url);
    page = await getPage(judgeUrl.pathname + judgeUrl.search);
  }

  const doc = page.doc;
  const box = findParadigm(doc);
  const title =
    (doc.querySelector('.main h2, .main h3, h2, h3')?.textContent || searchedName)
      .replace(/\s+/g, ' ')
      .trim() || searchedName;

  // "Last reviewed on Sat December 5, 2026 at 2:10 AM CST": keep the date.
  const reviewed =
    ((doc.querySelector('.screens.paradigm')?.textContent || '')
      .replace(/\s+/g, ' ')
      .match(/Last (?:reviewed|changed) on \w+ (\w+ \d{1,2}, \d{4})/) || [])[1] || '';
  if (!box || !box.textContent.trim())
    return { title, text: 'This judge hasn\u2019t written a paradigm.', url: page.url };

  // Keep paragraph breaks: one line per paragraph or list item, as plain text (never Tabroom's HTML).
  const parts = [...box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6')]
    .filter(element => !element.querySelector('p,li'))
    .map(element => element.textContent.replace(/\s+/g, ' ').trim())
    .filter(text => text && !/^Paradigm Statement$/i.test(text));
  let text = parts.length ? parts.join('\n') : box.textContent.replace(/\s+/g, ' ').trim();
  const cut = text.length > PARADIGM_CHARS;
  if (cut) text = text.slice(0, PARADIGM_CHARS).replace(/\s+\S*$/, '') + '\u2026';
  return { title, text, url: page.url, reviewed, cut };
}

function initParadigmHover() {
  if (window.__jrParadigmHover) return;
  window.__jrParadigmHover = true;
  const popup = document.createElement('div');
  popup.id = 'jr-paradigm';
  popup.hidden = true;
  document.body.appendChild(popup);
  let showTimer = null;
  let hideTimer = null;
  let current = null;

  const hide = () => {
    clearTimeout(showTimer);
    hideTimer = setTimeout(() => {
      popup.hidden = true;
      current = null;
    }, 250);
  };

  const place = link => {
    const linkRect = link.getBoundingClientRect();
    const width = Math.min(420, innerWidth - 24);
    popup.style.width = width + 'px';
    popup.style.left = Math.max(12, Math.min(linkRect.left, innerWidth - width - 12)) + 'px';
    const below = innerHeight - linkRect.bottom > 260 || linkRect.top < 260;
    popup.style.top =
      (below
        ? linkRect.bottom + 6
        : Math.max(12, linkRect.top - 6 - Math.min(320, popup.offsetHeight || 320))) + 'px';
  };

  const show = async link => {
    current = link;
    popup.textContent = '';
    const title = document.createElement('div');
    title.className = 'jr-pt';
    title.textContent = link.textContent.trim();
    const body = document.createElement('div');
    body.className = 'jr-pb';
    body.textContent = 'Loading paradigm\u2026';
    popup.append(title, body);
    popup.hidden = false;
    place(link);

    try {
      const preview = await loadParadigmPreview(link.href);
      if (current !== link) return;
      title.textContent = preview.title;
      body.textContent = preview.text;

      if (preview.url) {
        const footer = document.createElement('div');
        footer.className = 'jr-pf';
        footer.textContent =
          (preview.reviewed ? 'Last reviewed ' + preview.reviewed + '. ' : '') +
          (preview.cut ? 'Click the name for the full paradigm.' : '');
        if (footer.textContent) popup.appendChild(footer);
      }

      place(link);
    } catch (error) {
      if (current === link)
        body.textContent = isSignedOut(error) ? error.message : 'Couldn\u2019t load the paradigm.';
    }
  };

  document.addEventListener('mouseover', event => {
    const link = event.target.closest && event.target.closest('a.jr-judge');
    if (event.target.closest && event.target.closest('#jr-paradigm')) {
      clearTimeout(hideTimer);
      return;
    }
    if (!link) {
      if (current) hide();
      return;
    }
    clearTimeout(hideTimer);
    if (link === current) return;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => show(link), 350);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      popup.hidden = true;
      current = null;
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      if (current) place(current);
    },
    { passive: true },
  );
}

// A tracked person's ranks from one judge, from every saved tournament: [{tournId, label, rank, parli}].
function findRanksFrom(career, personName, judge) {
  const person = career.people[normalizeName(personName)];
  if (!person) return [];
  const lastName = judge.name.toLowerCase();
  const initial = (judge.first || '').charAt(0).toUpperCase();
  const found = [];

  Object.entries(person.at).forEach(([tournId, tournament]) =>
    Object.entries(tournament.sessions).forEach(([label, session]) =>
      [...(session.judges || []), ...(session.extra || [])].forEach(other => {
        if (
          (other.name || '').toLowerCase() === lastName &&
          (!initial || !other.first || other.first.charAt(0).toUpperCase() === initial)
        )
          found.push({ tournId, label, rank: other.rank, parli: !!other.parli });
      }),
    ),
  );

  return found;
}

// How a judge's ranks usually line up with the other judges' in the same chamber (agreement, see view.js).
// Shown only from AGREE_MIN sessions on (career.js), with how many sessions it's based on.
const AGREEMENT_SHORT = {
  'very similar': 'ranks like the other judges',
  similar: 'ranks mostly like the others',
  'somewhat different': 'ranks somewhat differently',
  'very different': 'ranks very differently',
};

async function initPairingsPrep() {
  if (document.getElementById('judge-ranks-bar')) return;

  const table = [...document.querySelectorAll('table')].find(
    table =>
      !/-sticky$/.test(table.id) &&
      table.tHead &&
      table.tHead.rows[0] &&
      (() => {
        const headers = headerTexts(table);
        return headers.includes('Judges') && headers.includes('Entries');
      })(),
  );

  if (!table) return; // not a Congress chamber pairing (debate pairings look different)
  const headers = headerTexts(table);
  const judgesCol = headers.indexOf('Judges');
  const entriesCol = headers.indexOf('Entries');
  addBarStyles();
  addCellStyles();
  initParadigmHover();
  let career;
  try {
    career = await loadCareer();
  } catch (error) {
    career = null;
  }
  const tracked = career ? career.tracked : [];
  const trackedSet = new Set(tracked.map(normalizeName));
  const tournId = new URLSearchParams(location.search).get('tourn_id');
  const myChambers = [];
  let knownCount = 0;
  let judgeCount = 0;

  for (const row of table.tBodies[0]?.rows || []) {
    const judgesCell = row.cells[judgesCol];
    const entriesCell = row.cells[entriesCol];
    if (!judgesCell || !entriesCell) continue;
    const entries = [...entriesCell.querySelectorAll('span')]
      .filter(span => !span.children.length)
      .map(span => span.textContent.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const trackedHere = entries.filter(name => trackedSet.has(normalizeName(name)));

    if (trackedHere.length) {
      row.classList.add('jr-mine');
      myChambers.push({
        row,
        names: trackedHere,
        number: (row.cells[0]?.textContent || '').trim(),
      });
      [...entriesCell.querySelectorAll('span')].forEach(span => {
        if (trackedSet.has(normalizeName(span.textContent))) span.classList.add('jr-me');
      });
    }

    // Judges: one span each, the parliamentarian's with a gavel icon.
    [...judgesCell.children]
      .filter(span => span.textContent.trim())
      .forEach(judgeSpan => {
        if (judgeSpan.querySelector('a.jr-judge')) return;
        const fullName = judgeSpan.textContent.replace(/\s+/g, ' ').trim();
        const words = fullName.split(' ');
        const judge = {
          name: words.length > 1 ? words.slice(1).join(' ') : fullName,
          first: words.length > 1 ? words[0] : '',
        };
        judgeCount++;
        const parli = !!judgeSpan.querySelector('.fa-gavel');

        // Turn the name into a paradigm link (the gavel icon stays in front of it).
        const link = document.createElement('a');
        link.className = 'jr-judge';
        link.href = paradigmURL(judge);
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = fullName;
        [...judgeSpan.childNodes]
          .filter(node => node.nodeType === 3 && node.textContent.trim())
          .forEach(node => node.remove());
        judgeSpan.appendChild(link);
        if (!career) return;
        const summary = judgeSummary(career, judge, null);
        const trackedRanks = tracked
          .map(name => ({ name, ranks: findRanksFrom(career, name, judge) }))
          .filter(item => item.ranks.length);
        const parts = [];

        trackedRanks.forEach(({ name, ranks }) =>
          parts.push([
            name.split(' ')[0] + ' ',
            ...foldParliRanks(ranks).flatMap((item, i) => [
              ...(i ? [' '] : []),
              rankChip(item.rank ?? '\u2013'),
            ]),
          ]),
        );

        if (summary && summary.correlation != null)
          parts.push(
            `${AGREEMENT_SHORT[agreementWord(summary.correlation)]} (${summary.agreementSessions} sessions)`,
          );
        if (summary && summary.parli && !parli) parts.push('parli \u00d7' + summary.parli);

        // Only judges with something to say get a line (a tracked person's ranks, or how they usually rank).
        if (!parts.length) return;
        knownCount++;
        const line = document.createElement('span');
        line.className = 'jr-prep';
        line.append(seenBeforeMark(), ' ');
        parts.forEach((part, i) => line.append(...(i ? [', '] : []), ...[].concat(part)));
        const tooltip = [];

        trackedRanks.forEach(({ name, ranks }) => {
          const count = foldParliRanks(ranks).length;
          tooltip.push(
            `${name} had ${judge.name} ${count} time${count > 1 ? 's' : ''}: ` +
              rankLines(career, ranks, tournId).join('; ') +
              '.',
          );
        });

        if (summary)
          tooltip.push(
            `Seen at ${summary.tourns.length} tournament${summary.tourns.length > 1 ? 's' : ''} you've opened: ${summary.sessions} session${summary.sessions > 1 ? 's' : ''}, ${summary.people} people ranked` +
              (summary.correlation != null
                ? `; ${agreementPhrase(summary.correlation)}`
                : `; fewer than ${AGREE_MIN} sessions, so nothing yet on how they usually rank`) +
              (summary.parli
                ? `, parliamentarian ${summary.parli} time${summary.parli > 1 ? 's' : ''}`
                : '') +
              '.',
          );

        line.title = tooltip.join('\n');
        judgeSpan.appendChild(line);
      });
  }

  // The bar: where your chamber is, and what the marks mean.
  const bar = document.createElement('div');
  bar.id = 'judge-ranks-bar';
  const label = document.createElement('span');
  label.className = 'jr-label';
  label.textContent = 'Judge prep:';
  bar.appendChild(label);

  myChambers.forEach(chamber => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jr-btn';
    button.textContent =
      (tracked.length > 1 ? chamber.names.join(', ') + ': ' : '') +
      'Go to chamber ' +
      chamber.number;
    button.addEventListener('click', () =>
      chamber.row.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
    bar.appendChild(button);
  });

  const status = document.createElement('span');
  status.className = 'jr-status';

  status.textContent =
    !career || !Object.keys(career.tourns).length
      ? 'Hover a judge\u2019s name for their paradigm. Judges you\u2019ve had before get marked here once My career has saved some tournaments: open their results pages and click Show everyone.'
      : (knownCount
          ? ` marks ${knownCount} of these ${judgeCount} judges: you\u2019ve seen their ranks before (hover for details). `
          : `None of these ${judgeCount} judges are in My career yet. `) +
        'Hover a judge\u2019s name for their paradigm.';

  if (knownCount) status.prepend(seenBeforeMark());
  bar.appendChild(status);
  const barPlace = table.closest('.jr-scroll') || table;
  barPlace.parentNode.insertBefore(bar, barPlace);
}

// ---- entries pages (/index/tourn/fields.mhtml): where to look up the people in a Congress field ----
// Plain links to other people's ranking sites. Nothing is read from them or sent to them, and neither has a page per tournament.
const RANKING_SITES = [
  {
    name: 'Congress Wire',
    url: 'https://congresswire.org/tournaments',
    title: 'National rankings and upcoming fields. Opens congresswire.org in a new tab.',
  },
  {
    name: 'DebQuery',
    url: 'https://debquery.online/',
    title: 'Ratings and break rates. Opens debquery.online in a new tab.',
  },
];

function initEntriesPage() {
  if (document.getElementById('judge-ranks-bar')) return;
  const heading = [...document.querySelectorAll('.main h5')].find(element =>
    /^\s*Field in\b/.test(element.textContent),
  );
  const table = document.getElementById('fieldsort');
  if (!table || !heading || !CONGRESS_DIVISION.test(heading.textContent)) return;

  addBarStyles();
  const bar = makeElement('div');
  bar.id = 'judge-ranks-bar';
  bar.append(makeElement('span', 'jr-label', 'Look up this field:'));

  RANKING_SITES.forEach(site => {
    const link = makeElement('a', 'jr-btn jr-light', site.name);
    link.href = site.url;
    link.title = site.title;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    bar.appendChild(link);
  });

  table.parentNode.insertBefore(bar, table);
}
// ---- My career from your own Tabroom record (extension only) ----
// Two of the signed-in competitor's own pages: one tournament's ballots (/user/student/history.mhtml, every session
// with each judge's full name and rank) and the list of every tournament entered (/user/student/index.mhtml, linking
// to those). Saving them fills My career without opening results pages. They don't say how a judge ranked the rest of
// the chamber, so no judge statistics are saved from them, and a results page opened later adds those.

const CONGRESS_DIVISION = /congress|house|senate|legislat/i;

// Each Congress event's table on a ballots page: "Round | Start | Room | Chamber | Chart | Judges & Results".
// A judge's name is in a title ("Last, First") followed by a title="Rank" element; a judge with no rank presided.
function readHistory(doc) {
  const main = doc.querySelector('.main') || doc.body; // the sidebar has h4s of its own
  const person = (main.querySelector('h4')?.textContent || '').replace(/\s+/g, ' ').trim();
  const tourn = (main.querySelector('h6')?.textContent || '').replace(/\s+/g, ' ').trim();
  const sessions = {};
  const feedback = {};

  [...doc.querySelectorAll('table')]
    .filter(table => {
      const header = table.tHead?.textContent || '';
      return /Chamber/.test(header) && /Judges/.test(header);
    })
    .forEach(table =>
      [...(table.tBodies[0]?.rows || [])]
        .filter(row => row.cells.length > 3)
        .forEach(row => {
          const label = row.cells[0].textContent.replace(/\s+/g, ' ').trim();
          if (!label) return;
          const judges = [];
          let current = null;

          row.querySelectorAll('[title]').forEach(element => {
            const title = element.getAttribute('title').replace(/\s+/g, ' ').trim();

            if (title === 'Rank') {
              if (current) {
                const rank = parseInt(element.textContent.trim(), 10);
                current.rank = isNaN(rank) ? null : rank;
              }
            } else if (title.includes(',') && !/RFD|Comment|Feedback|Points/i.test(title)) {
              if (!current || current.full !== title) {
                current = { full: title, rank: null };
                judges.push(current);
              }
            }
          });

          const feedbackRow = row.nextElementSibling;
          const writers = feedbackRow?.classList.contains('feedback')
            ? readFeedback(feedbackRow)
            : [];

          if (writers.length)
            feedback[label] = writers.map(writer => ({
              ...writer,
              rank:
                judges.find(judge => {
                  const [last, first] = judge.full.split(',');
                  return (
                    capitalizeName(last.trim()) === writer.name &&
                    capitalizeName((first || '').trim()) === writer.first
                  );
                })?.rank ?? null,
            }));

          if (!judges.length) return;
          const toJudge = judge => ({
            name: capitalizeName(judge.full.split(',')[0].trim()),
            first: capitalizeName((judge.full.split(',')[1] || '').trim()),
            rank: judge.rank,
          });
          const judge = judges.filter(ranked => ranked.rank != null);
          if (!judge.length) return; // results not posted yet

          sessions[label] = {
            judges: judge.map(judge => ({ ...toJudge(judge), parli: false })),
            extra: judges.filter(judge => judge.rank == null).map(toJudge),
            total: null,
            chamber: (row.cells[3]?.textContent || '').replace(/\s+/g, ' ').trim(),
          };
        }),
    );

  return { person, tourn, sessions, feedback };
}

// Adds one tournament's sessions and feedback to a person. A session already saved from a results page keeps its ranks
// and only gains the parliamentarian. Returns {sessionCount: added or completed, ballotCount: judges whose feedback is new}.
function addBallotHistory(career, tournId, history, meta) {
  if (!history.person || !Object.keys(history.sessions).length)
    return { sessionCount: 0, ballotCount: 0 };
  const key = normalizeName(history.person);
  if (career.untracked.includes(key)) return { sessionCount: 0, ballotCount: 0 };
  if (!career.tracked.some(name => normalizeName(name) === key))
    career.tracked.push(history.person);
  const person = career.people[key] || (career.people[key] = { name: history.person, at: {} });
  const tournament =
    person.at[tournId] || (person.at[tournId] = { school: '', sessions: {}, from: 'ballots' });

  // markParliamentarian may have marked the saved copy since, which doesn't make it a different session.
  const comparable = session =>
    JSON.stringify([
      session.judges.map(judge => [judge.name, judge.first, judge.rank]),
      (session.extra || []).map(judge => [judge.name, judge.first, judge.rank]),
    ]);
  let sessionCount = 0;

  Object.entries(history.sessions).forEach(([label, session]) => {
    const saved = tournament.sessions[label];
    const imported = { judges: session.judges, extra: session.extra, total: null, src: 'ballots' };
    const duplicate = !saved && findDuplicateSession(tournament.sessions, label, imported);
    if (duplicate) {
      if (addPresiders(tournament.sessions[duplicate], imported)) sessionCount++;
      return;
    } // already saved from a results page under another name

    if (
      saved &&
      (tournament.from
        ? comparable(saved) === comparable(imported)
        : countNamedJudges(saved) >= countNamedJudges(session))
    ) {
      if (!tournament.from && addPresiders(saved, imported)) sessionCount++;
      return;
    }

    tournament.sessions[label] = imported;
    sessionCount++;
  });

  let ballotCount = 0;
  Object.entries(history.feedback).forEach(([label, writers]) => {
    const saved = JSON.stringify(tournament.feedback?.[label] || []);
    ballotCount += writers.filter(writer => !saved.includes(JSON.stringify(writer))).length;
  });
  if (ballotCount) tournament.feedback = { ...tournament.feedback, ...history.feedback };
  const info = career.tourns[tournId] || {};

  career.tourns[tournId] = {
    name: info.name || history.tourn || meta.name || 'Tournament ' + tournId,
    year: info.year || meta.year || '',
    seen: info.seen || Date.now(),
    ...(info.date || meta.date ? { date: info.date || meta.date } : {}),
  };

  return { sessionCount, ballotCount };
}

// "3 sessions and 8 ballots of feedback"
const describeAdded = (sessionCount, ballotCount) =>
  [
    sessionCount ? `${sessionCount} session${sessionCount > 1 ? 's' : ''}` : '',
    ballotCount ? `${ballotCount} ballot${ballotCount > 1 ? 's' : ''} of feedback` : '',
  ]
    .filter(Boolean)
    .join(' and ');

function makeRecordsBar(place, label) {
  addBarStyles();
  const bar = document.createElement('div');
  bar.id = 'judge-ranks-bar';
  const title = document.createElement('span');
  title.className = 'jr-label';
  title.textContent = label;
  bar.appendChild(title);
  const status = document.createElement('span');
  status.className = 'jr-status';
  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'jr-btn jr-light';
  openButton.textContent = 'My career';

  openButton.addEventListener('click', async () => {
    try {
      await showCareerPanel(bar);
    } catch (error) {
      status.textContent = 'Something went wrong: ' + error.message;
    }
  });

  place.parentNode.insertBefore(bar, place);
  return { bar, status, openButton };
}

// One tournament's ballots page: save it (when "fill in automatically" is on), or offer a button.
async function initBallotsPage() {
  const history = readHistory(document);
  if (!Object.keys(history.sessions).length) return;
  const firstTable = [...document.querySelectorAll('table')].find(
    table => /Chamber/.test(table.tHead?.textContent || '') && table.tBodies[0],
  );
  const { bar, status, openButton } = makeRecordsBar(firstTable, 'Congress ballots:');
  const tournId = new URLSearchParams(location.search).get('tourn_id');

  // This page gives no date (only "Sat 9:15 AM"), so the year is left for the records page to fill in.
  const save = async () => {
    let sessionCount = 0;
    let ballotCount = 0;

    const career = await changeCareer(latest => {
      ({ sessionCount, ballotCount } = addBallotHistory(latest, tournId, history, {}));
      return sessionCount + ballotCount > 0;
    });

    if (!sessionCount && !ballotCount) {
      status.textContent = career.untracked.includes(normalizeName(history.person))
        ? `${history.person} isn\u2019t tracked (you turned that off in My career).`
        : 'Already in My career.';
      return;
    }

    status.textContent = `Saved ${describeAdded(sessionCount, ballotCount)} to My career.`;
  };

  const trySaving = async () => {
    try {
      await save();
      return true;
    } catch (error) {
      status.textContent = describeError(error);
      return false;
    }
  };

  const { auto } = await loadCareer();

  // The button is also there to try again when the automatic save failed.
  if (!auto || !(await trySaving())) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jr-btn';
    button.textContent = 'Save to My career';

    button.addEventListener('click', async () => {
      button.disabled = true;
      button.disabled = await trySaving();
    });

    bar.appendChild(button);
  }

  bar.append(openButton, status);
}

// The list of every tournament entered: add all the Congress ones at once, one page at a time.
function initRecordsPage() {
  const tournaments = [];
  const seen = new Set();

  // Skip the table sorter's sticky-header copies, which have a header and no body.
  const tables = [...document.querySelectorAll('table')].filter(
    table => /Division/.test(table.tHead?.textContent || '') && table.tBodies[0],
  );

  tables.forEach(table => {
    const headers = [...table.tHead.rows[0].cells].map(cell => cell.textContent.trim());
    const divisionCol = headers.indexOf('Division');
    const dateCol = headers.indexOf('Date');

    [...table.tBodies[0].rows].forEach(row => {
      const link = row.querySelector('a[href*="history.mhtml"]');
      if (!link) return;
      if (!CONGRESS_DIVISION.test(row.cells[divisionCol]?.textContent || '')) return;
      const url = new URL(link.getAttribute('href'), location.href);
      const key = url.searchParams.get('tourn_id') + '|' + url.searchParams.get('student_id');
      if (seen.has(key)) return;
      seen.add(key);
      const date = (row.cells[dateCol]?.textContent || '').replace(/\s+/g, ' ').trim();

      tournaments.push({
        url: url.pathname + url.search,
        tournId: url.searchParams.get('tourn_id'),
        name: row.cells[0].textContent.replace(/\s+/g, ' ').trim(),
        year: (date.match(/\b(20\d\d)\b/) || [])[1] || '',
        date: Date.parse(date) || null,
      });
    });
  });

  if (!tournaments.length) return;

  // This is the only page with tournament dates, so give them to the ones already saved.
  // If it can't be saved, the next visit does it.
  changeCareer(career => {
    let changed = false;

    tournaments.forEach(tournament => {
      const info = career.tourns[tournament.tournId];
      if (info && tournament.date && info.date !== tournament.date) {
        info.date = tournament.date;
        changed = true;
      }
    });

    return changed;
  }).catch(() => {});

  const { bar, status, openButton } = makeRecordsBar(tables[0], 'Congress ballots:');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'jr-btn';
  button.textContent = `Add all ${tournaments.length} Congress tournament${tournaments.length > 1 ? 's' : ''}`;
  button.title =
    'Reads your ballots for each one (one page at a time) and saves which judge gave you which rank, and their feedback. Saved in this browser only.';
  bar.append(button, openButton, status);

  button.addEventListener('click', async () => {
    button.disabled = true;

    try {
      const getPage = makePageGetter();
      let tournTotal = 0;
      let sessionTotal = 0;
      let ballotTotal = 0;
      let withoutRanks = 0;

      for (const [i, tournament] of tournaments.entries()) {
        status.textContent = `Reading ${i + 1} of ${tournaments.length}: ${tournament.name}\u2026`;
        const { doc } = await getPage(tournament.url);
        const history = readHistory(doc);
        if (!Object.keys(history.sessions).length) {
          withoutRanks++;
          continue;
        }
        let sessionCount = 0;
        let ballotCount = 0;

        await changeCareer(career => {
          ({ sessionCount, ballotCount } = addBallotHistory(
            career,
            tournament.tournId,
            history,
            tournament,
          ));
          return sessionCount + ballotCount > 0;
        });

        if (sessionCount || ballotCount) {
          tournTotal++;
          sessionTotal += sessionCount;
          ballotTotal += ballotCount;
        }
      }

      status.textContent =
        (tournTotal
          ? `Added ${describeAdded(sessionTotal, ballotTotal)} from ${tournTotal} tournament${tournTotal > 1 ? 's' : ''} to My career.`
          : 'Everything here is already in My career.') +
        (withoutRanks ? ` ${withoutRanks} had no ranks posted.` : '');
      await showCareerPanel(bar);
    } catch (error) {
      status.textContent = describeError(error);
      button.disabled = false;
    }
  });

  // "Update from Tabroom" on the career page opens this page with this at the end of the address.
  if (location.hash === '#congress-update') {
    history.replaceState(null, '', location.pathname + location.search);
    button.click();
  }
}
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
// ---- toolbar shown above Tabroom results tables ----
function addBarStyles() {
  if (!document.getElementById('judge-ranks-style')) {
    const style = document.createElement('style');
    style.id = 'judge-ranks-style';

    style.textContent = BAR_STYLES;
    document.head.appendChild(style);
  }
}

function barMarkup({ hasTeams, hasNextRound }) {
  const teamPicker = `
    <span class="jr-grp">
      <select data-r="team" aria-label="One team">
        <option value="">or a team\u2026</option>
      </select>
      <button type="button" class="jr-btn jr-light" data-a="team">Show</button>
    </span>`;

  const breakButton = `
    <button type="button" class="jr-btn jr-light" data-a="break"
      title="Mark who advanced to the next round, and how far everyone else was from the break"
    >Who advanced?</button>`;

  return `
    <span class="jr-label">Judge ranks:</span>
    <button type="button" class="jr-btn" data-a="all">Show everyone</button>
    <span class="jr-grp">
      <input list="judge-ranks-names" placeholder="or one person\u2026" aria-label="One person">
      <button type="button" class="jr-btn jr-light" data-a="one">Show</button>
    </span>
    ${hasTeams ? teamPicker : ''}
    <span class="jr-break-row"></span>

    <button type="button" class="jr-btn jr-light" data-a="judge"
      title="Pick a judge and see the order they ranked their chamber in"
    >By judge</button>
    ${hasNextRound ? breakButton : ''}
    <button type="button" class="jr-btn jr-light" data-a="career"
      title="Your results across tournaments, and every judge\u2019s record, saved in this browser only"
    >My career</button>

    <span class="jr-share">
      <label class="jr-anon"
        title="Share a chamber without showing who everyone else is: other people become Competitor 1, 2\u2026 here and in copies. You and the people you track keep your names."
      ><input type="checkbox" data-r="hide">Hide other names</label>
      <button type="button" class="jr-btn jr-quiet" data-a="copy"
        title="Copy every judge\u2019s rank, one per line, to paste into Google Sheets or Excel"
      >Copy for Sheets</button>
      <button type="button" class="jr-btn jr-quiet" data-a="csv"
        title="Download every judge\u2019s rank as a CSV file"
      >Download CSV</button>
    </span>
    <span id="judge-ranks-status" class="jr-status" role="status"></span>
    <datalist id="judge-ranks-names"></datalist>`;
}

function initResultsBar() {
  const isResults = [...document.querySelectorAll('table')].some(
    table =>
      table.tHead &&
      table.tHead.rows[0] &&
      [...table.tHead.rows[0].cells].some(cell =>
        /^(Ballots|Entry)$/.test(cell.textContent.trim()),
      ),
  );

  if (!isResults || document.getElementById('judge-ranks-bar')) return;
  const firstTable = [...document.querySelectorAll('table')].find(
    table => table.tHead && table.tHead.rows[0],
  );

  // Every name on the page, and each school's names, read from the Entry and School columns.
  const people = [];

  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow || /-sticky$/.test(table.id)) return;
    const headers = [...headerRow.cells].map(cell => cell.textContent.trim());
    const entryCol = headers.indexOf('Entry');
    const schoolCol = headers.findIndex(header => /^(School|Institution)$/.test(header));
    if (entryCol < 0) return;

    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      const name = readEntryName(row.cells[entryCol]);
      if (name)
        people.push({
          name,
          school: schoolCol >= 0 ? readEntryName(row.cells[schoolCol]) : '',
        });
    });
  });

  const names = [...new Set(people.map(person => person.name))].sort();
  const schools = [...new Set(people.map(person => person.school).filter(Boolean))].sort();
  addBarStyles();
  const bar = document.createElement('div');
  bar.id = 'judge-ranks-bar';

  bar.innerHTML = barMarkup({ hasTeams: schools.length > 0, hasNextRound: !findNextRound().error });

  const nameList = bar.querySelector('datalist');
  names.forEach(name => {
    const option = document.createElement('option');
    option.value = name;
    nameList.appendChild(option);
  });
  const teamSelect = bar.querySelector('[data-r="team"]');

  if (teamSelect)
    schools.forEach(school => {
      const option = document.createElement('option');
      option.value = school;
      option.textContent =
        school + ' (' + people.filter(person => person.school === school).length + ')';
      teamSelect.appendChild(option);
    });

  firstTable.parentNode.insertBefore(bar, firstTable);
  const status = bar.querySelector('#judge-ranks-status');

  bar.querySelector('[data-r="hide"]').addEventListener('change', async event => {
    await hideOtherNames(event.target.checked);
    status.textContent = event.target.checked
      ? 'Names hidden, here and in copies.'
      : 'Names shown.';
  });

  bar.querySelector('input').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      bar.querySelector('[data-a="one"]').click();
    }
  });

  // Runs one task at a time and reports in the status line. A click made while another task is loading
  // (such as the automatic fill when the page opens) waits its turn instead of being dropped.
  let queue = Promise.resolve();
  const task = (start, action) => (queue = queue.then(() => runTask(start, action)));

  const runTask = async (start, action) => {
    status.textContent = start;

    try {
      const message = await action();
      status.textContent = message || (status.textContent === start ? 'Done.' : status.textContent);

      // Save tracked people and judges to My career (career.js), and say so.
      try {
        const savedNote = await afterFill();
        if (savedNote) status.textContent = status.textContent + ' ' + savedNote;
      } catch (error) {
        status.textContent = status.textContent + ' ' + describeError(error);
      }
      status.textContent = status.textContent.trim();
    } catch (error) {
      status.textContent = describeError(error);
    }
  };

  const say = message => {
    status.textContent = message;
  };

  const fill = (only, scroll) =>
    task(
      only ? 'Loading ' + (only instanceof Set ? 'the team' : only) + '…' : 'Loading…',
      async () => {
        document.querySelectorAll('tr').forEach(row => (row.style.background = ''));
        pageData.hide.focus = only instanceof Set ? [...only] : only ? [only] : [];
        await fillJudgeRanks({ only, scroll, say });
        if (pageData.hide.on) await hideOtherNames(true);
      },
    );

  // Export and the judge view need every row filled in first.
  const ensureAll = async () => {
    if (!pageData.full) {
      status.textContent = 'Filling in everyone first…';
      await fillJudgeRanks({ say: () => {} });
    }
  };

  bar.addEventListener('click', event => {
    const action = event.target.dataset && event.target.dataset.a;
    if (!action) return;
    if (action === 'all') return fill(null, true);

    if (action === 'one') {
      const only = bar.querySelector('input').value.trim();
      if (!only) {
        status.textContent = 'Type a name first.';
        return;
      }
      return fill(only, true);
    }

    if (action === 'team') {
      const school = teamSelect.value;
      if (!school) {
        status.textContent = 'Pick a school first.';
        return;
      }
      return fill(
        new Set(people.filter(person => person.school === school).map(person => person.name)),
        true,
      );
    }

    if (action === 'judge')
      return task('Loading…', async () => {
        await ensureAll();
        showJudgePanel(bar);
        return ' ';
      });

    if (action === 'break')
      return task('Checking who advanced…', async () => {
        const info = await loadBreakInfo(
          makePageGetter(),
          new URLSearchParams(location.search).get('tourn_id'),
        );
        if (info.error) return info.error;
        addCellStyles();
        const result = drawBreakColumn(info);

        return result.shown
          ? `Added a Break column by comparing with the ${info.next} page` +
              (result.tbName && result.tbName !== 'Place'
                ? `, measured in ${result.tbName} (the tournament\u2019s first tiebreaker).`
                : '.')
          : 'Couldn\u2019t find the Place or tiebreaker columns on this page.';
      });

    if (action === 'copy')
      return task('Loading…', async () => {
        await ensureAll();
        const rows = exportRows();
        if (rows.length < 2) return 'Nothing to copy yet.';
        if (await copyText(toTSV(rows)))
          return `Copied ${rows.length - 1} ranks for Sheets or Excel.`;
        return `Your browser blocked copying, so I downloaded ${downloadCSV(rows)} instead.`;
      });

    if (action === 'career')
      return task('Opening My career\u2026', async () => {
        await showCareerPanel(bar);
        return ' ';
      });

    if (action === 'csv')
      return task('Loading…', async () => {
        await ensureAll();
        const rows = exportRows();
        if (rows.length < 2) return 'Nothing to export yet.';
        return `Downloaded ${downloadCSV(rows)} (${rows.length - 1} ranks).`;
      });
  });

  // A small button next to every name shows that one person's judge ranks.
  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow) return;
    const entryCol = [...headerRow.cells].findIndex(cell => cell.textContent.trim() === 'Entry');
    if (entryCol < 0) return;

    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      const cell = row.cells[entryCol];
      const name = readEntryName(cell);
      if (!name || cell.querySelector('.jr-row')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'jr-row';
      button.textContent = 'Ranks';
      button.title = 'Show ' + name + '\u2019s judge ranks';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        fill(name, false);
      });
      cell.appendChild(button);
    });
  });

  // Tracked people on this page are filled in (and saved) without a click.
  findTrackedOnPage()
    .then(names => {
      if (names) fill(names, false);
    })
    .catch(error => say(describeError(error)));
}

// ---- "Hide other names", for screenshots and shared copies ----
// Everyone except you and the people you track becomes "Competitor 1", "Competitor 2"… (numbered in page order) and
// their school "School A", "School B"…, in the table, the By judge panel and copies/downloads. The real text stays on
// each cell (data-jr-name) so everything that reads names keeps working, and unticking puts it back.
// Puts text into a cell's first piece of text (outside the row's own button) and empties the rest; null restores it.
function swapCellText(cell, text) {
  if (!cell.jrOrig) {
    cell.jrOrig = [];
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode())
      if (!walker.currentNode.parentElement.closest('.jr-row'))
        cell.jrOrig.push([walker.currentNode, walker.currentNode.nodeValue]);
  }

  let done = false;

  cell.jrOrig.forEach(([node, original]) => {
    if (text == null) {
      node.nodeValue = original;
      return;
    }
    if (!original.trim()) return;
    node.nodeValue = done ? '' : original.replace(original.trim(), text);
    done = true;
  });
}

async function hideOtherNames(on) {
  const hide = pageData.hide;
  hide.on = on;

  if (on) {
    let tracked = [];
    if (typeof loadCareer === 'function') {
      try {
        tracked = (await loadCareer()).tracked || [];
      } catch (error) {}
    }

    // You, the people you track, and whoever you just looked up (one person or a team) keep their names.
    hide.keep = new Set(
      [pageData.me, ...tracked, ...hide.focus].filter(Boolean).map(normalizeName),
    );
  }

  // Numbered in page order, so the winner is Competitor 1 on a Final Places page.
  hide.names.clear();
  hide.schools.clear();
  hide.keepSchools.clear();
  const rows = [];

  document.querySelectorAll('table').forEach(table => {
    const headerRow = table.tHead && table.tHead.rows[0];
    if (!headerRow || /-sticky$/.test(table.id)) return;
    const headers = [...headerRow.cells].map(cell => cell.textContent.trim());
    const entryCol = headers.indexOf('Entry');
    const schoolCol = headers.findIndex(header => /^(School|Institution)$/.test(header));
    if (entryCol < 0) return;

    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      const cell = row.cells[entryCol];
      const schoolCell = schoolCol >= 0 ? row.cells[schoolCol] : null;
      if (!cell) return;
      const name = readEntryName(cell);
      if (!name) return;
      cell.dataset.jrName = name;
      if (schoolCell) schoolCell.dataset.jrName = readEntryName(schoolCell);
      rows.push({ cell, schoolCell, name });
      if (schoolCell && hide.keep.has(normalizeName(name)))
        hide.keepSchools.add(schoolCell.dataset.jrName);
    });
  });

  // Numbered by row, counting the people who keep their names, so 2nd place is Competitor 2 whoever is named above.
  const seen = new Set();

  rows.forEach(({ name }) => {
    if (seen.has(name)) return;
    seen.add(name);
    const position = seen.size;
    if (!hide.keep.has(normalizeName(name))) hide.names.set(name, 'Competitor\u00a0' + position);
  });

  rows.forEach(({ cell, schoolCell, name }) => {
    swapCellText(cell, on ? shownName(name) : null);
    if (schoolCell)
      swapCellText(schoolCell, on ? shownSchool(schoolCell.dataset.jrName, name) : null);
  });

  // The By judge panel redraws with the new names.
  const select = document.querySelector('#judge-ranks-panel select');
  if (select) select.dispatchEvent(new Event('change'));
}

// Round results pages (one session, chamber by chamber) get one button: build a table of everyone across every
// session posted, then the usual bar on it. MSDL States posts its Congress results only this way.
function initRoundsPage() {
  if (document.getElementById('judge-ranks-bar')) return;

  const sessionTable = [...document.querySelectorAll('table')].find(
    table =>
      !/-sticky$/.test(table.id) &&
      /Institution/.test(table.rows[0]?.textContent || '') &&
      /\b[SP]\d*\s*[\u2013-]/.test(table.rows[0]?.textContent || ''),
  );

  if (!sessionTable) return;
  addBarStyles();
  const bar = document.createElement('div');
  bar.id = 'judge-ranks-bar';
  bar.innerHTML =
    '<span class="jr-label">Judge ranks:</span><button type="button" class="jr-btn" data-a="combine">Show every session in one table</button><span id="judge-ranks-status" class="jr-status">One row per person, with every judge\u2019s rank from every session this tournament posted.</span>';
  sessionTable.parentNode.insertBefore(bar, sessionTable);
  const status = bar.querySelector('#judge-ranks-status');

  bar.querySelector('[data-a="combine"]').addEventListener('click', async event => {
    event.target.disabled = true;
    status.textContent = 'Loading the round results pages\u2026';

    try {
      const tournId = new URLSearchParams(location.search).get('tourn_id');
      const cache = (window.__judgeRanksCache = window.__judgeRanksCache || {});
      const roundPages =
        cache['rp' + tournId] ||
        (cache['rp' + tournId] = await fetchRoundResults(makePageGetter(), tournId));
      const people = new Map();

      roundPages.forEach(page =>
        page.chambers.forEach(chamber =>
          chamber.rows.forEach(row => {
            if (!row.name) return;
            const key = row.name.toLowerCase();
            const person = people.get(key) || { name: row.name, school: row.school, ranks: [] };
            chamber.cols.forEach((col, i) => {
              if (!col.parli && row.ranks[i] != null) person.ranks.push(row.ranks[i]);
            });
            people.set(key, person);
          }),
        ),
      );

      if (!people.size) {
        status.textContent = 'Couldn\u2019t read anyone from the round results pages.';
        event.target.disabled = false;
        return;
      }
      const averageRank = person =>
        person.ranks.length ? person.ranks.reduce((a, b) => a + b, 0) / person.ranks.length : 99;
      const sortedPeople = [...people.values()].sort(
        (a, b) => averageRank(a) - averageRank(b) || a.name.localeCompare(b.name),
      );
      const table = document.createElement('table');
      table.id = 'judge-ranks-combined';
      table.innerHTML =
        '<thead><tr><th title="Average of every judge\u2019s rank (parliamentarians not counted), across every session posted">Avg. rank</th><th>Entry</th><th>School</th></tr></thead><tbody></tbody>';

      sortedPeople.forEach(person => {
        const row = document.createElement('tr');

        [
          averageRank(person) === 99 ? '' : averageRank(person).toFixed(1),
          person.name,
          person.school,
        ].forEach(value => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.appendChild(cell);
        });

        table.tBodies[0].appendChild(row);
      });

      const heading = document.createElement('div');
      heading.className = 'jr-combined-head';
      heading.textContent = `Everyone across ${roundPages.map(page => page.label).join(', ')} (${sortedPeople.length} people), by average rank. Tabroom\u2019s own table for this session is below.`;
      bar.replaceWith(heading);
      heading.after(table);
      initResultsBar();
      document.querySelector('#judge-ranks-bar [data-a="all"]').click();
    } catch (error) {
      status.textContent = describeError(error);
      event.target.disabled = false;
    }
  });
}

if (getCareerPage()) initCareerPage();
else if (/\/user\/student\/history\.mhtml/.test(location.pathname)) initBallotsPage();
else if (/\/user\/student\/index\.mhtml/.test(location.pathname)) initRecordsPage();
else if (/\/postings\/round\.mhtml/.test(location.pathname)) initPairingsPrep();
else if (/\/tourn\/fields\.mhtml/.test(location.pathname)) initEntriesPage();
else if (/round_results\.mhtml/.test(location.pathname)) {
  initRoundsPage();
  initParadigmHover();
} else {
  initResultsBar();
  if (document.getElementById('judge-ranks-bar')) {
    addCellStyles();
    fitTables();
    initParadigmHover();
  }
}
})();
