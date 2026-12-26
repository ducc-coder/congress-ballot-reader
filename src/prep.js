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
