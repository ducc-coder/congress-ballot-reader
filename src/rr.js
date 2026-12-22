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
