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
