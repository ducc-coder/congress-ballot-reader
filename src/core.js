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
