(async () => {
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
await fillJudgeRanks();
})();
