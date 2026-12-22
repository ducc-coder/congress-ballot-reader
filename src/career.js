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
