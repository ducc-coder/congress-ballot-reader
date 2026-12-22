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
