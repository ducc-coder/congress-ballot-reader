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
