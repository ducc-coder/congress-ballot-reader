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
