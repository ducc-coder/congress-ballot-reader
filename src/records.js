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
