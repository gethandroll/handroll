// The book of matches: what the records say of who has won, with nothing of the page in it.

/**
 * The matches in the records and the ones this phone has still to send, newest first. A match has a name of its own, and
 * one that two windows both wrote down counts once. `mine` says whether the person here played it: others in a shared app
 * keep theirs in the same book.
 */
export function read(records, unsent = [], me = null) {
  const seen = new Set();
  const own = unsent.map((match) => ({ ...match, mine: true }));
  const kept = [...records].sort((a, b) => b.created - a.created).map((r) => ({ ...r.data, mine: r.pending === true || (r.created_by ?? null) === me }));
  return [...own, ...kept].filter(({ match }) => !seen.has(match) && seen.add(match));
}

/** How the two gardens stand, whoever sat in them; nothing before the first match. */
export function rivalry(matches) {
  const [seven, nine] = ['7', '9'].map((n) => matches.filter((m) => m.against === 'person' && m.winner === n).length);
  if (!seven && !nine) return '';
  return seven === nine ? `Seven and nine are level, ${seven} each.` : `Number ${seven > nine ? 7 : 9} leads ${Math.max(seven, nine)} to ${Math.min(seven, nine)}.`;
}

/** The matches of the person here against one of the phone's three: `{ won, lost }`. */
export function score(matches, level) {
  const own = matches.filter((m) => m.mine && m.against === level);
  return { won: own.filter((m) => m.winner === '7').length, lost: own.filter((m) => m.winner === '9').length };
}
