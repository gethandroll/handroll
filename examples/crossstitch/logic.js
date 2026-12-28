// The rules of the puzzle, with no page and no clock: clues, the solver that reads one row or column at a time, the
// reason behind each step, and how hard a picture is. A square is OPEN, STITCHED or BARE.
export const OPEN = 0;
export const STITCHED = 1;
export const BARE = 2;

/** The clue of a line: the lengths of its runs of stitches, in order. An empty line has none. */
export function clueOf(line) {
  const runs = [];
  let run = 0;
  for (const square of line) {
    if (square === STITCHED) run++;
    else if (run) {
      runs.push(run);
      run = 0;
    }
  }
  if (run) runs.push(run);
  return runs;
}

/** The squares of a line: rows are lines 0 to h - 1, columns follow. */
export const lineSquares = (w, h, line) =>
  line < h ? Array.from({ length: w }, (_, x) => line * w + x) : Array.from({ length: h }, (_, y) => y * w + line - h);

/** Every line's clue for a whole picture of squares. */
export const cluesOf = (w, h, squares) => Array.from({ length: h + w }, (_, line) => clueOf(lineSquares(w, h, line).map((i) => squares[i])));

/**
 * What a line's clue settles: the line again, with each open square that comes out the same in every way the runs can lie
 * filled in. `null` when the runs cannot lie in it at all. This is the only step the solver knows, so what it solves
 * needs no guess.
 */
export function settle(clue, line) {
  const n = line.length;
  const k = clue.length;
  // before[j][i]: the first j runs can lie in the first i squares. after[j][i]: the runs from j on can lie from square i.
  const before = Array.from({ length: k + 1 }, () => new Uint8Array(n + 2));
  const after = Array.from({ length: k + 1 }, () => new Uint8Array(n + 2));
  const clear = (from, length) => {
    for (let i = from; i < from + length; i++) if (line[i] === BARE) return false;
    return true;
  };
  before[0][0] = 1;
  for (let i = 1; i <= n; i++)
    for (let j = 0; j <= k; j++) {
      if (line[i - 1] !== STITCHED && before[j][i - 1]) before[j][i] = 1;
      else if (j) {
        const from = i - clue[j - 1];
        if (from < 0 || !clear(from, clue[j - 1])) continue;
        before[j][i] = from === 0 ? Number(j === 1) : Number(line[from - 1] !== STITCHED && before[j - 1][from - 1]);
      }
    }
  after[k][n] = 1;
  for (let i = n - 1; i >= 0; i--)
    for (let j = k; j >= 0; j--) {
      if (line[i] !== STITCHED && after[j][i + 1]) after[j][i] = 1;
      else if (j < k) {
        const end = i + clue[j];
        if (end > n || !clear(i, clue[j])) continue;
        after[j][i] = end === n ? Number(j === k - 1) : Number(line[end] !== STITCHED && after[j + 1][end + 1]);
      }
    }
  if (!before[k][n]) return null;
  const stitched = new Uint8Array(n);
  const bare = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (line[i] !== STITCHED) for (let j = 0; j <= k && !bare[i]; j++) if (before[j][i] && after[j][i + 1]) bare[i] = 1;
  for (let j = 0; j < k; j++)
    for (let from = 0; from + clue[j] <= n; from++) {
      const end = from + clue[j];
      const left = from === 0 ? j === 0 : line[from - 1] !== STITCHED && before[j][from - 1];
      const right = end === n ? j === k - 1 : line[end] !== STITCHED && after[j + 1][end + 1];
      if (left && right && clear(from, clue[j])) stitched.fill(1, from, end);
    }
  return line.map((square, i) => (stitched[i] && bare[i] ? square : stitched[i] ? STITCHED : BARE));
}

/**
 * Solves from the clues alone, one line at a time, and gives the squares: any left OPEN need a guess. `null` when the
 * clues contradict each other. A picture solved to the end has no other answer, as every step was forced.
 */
export function solve(w, h, clues) {
  const squares = Array.from({ length: w * h }, () => OPEN);
  const waiting = new Set(clues.keys());
  for (const line of waiting) {
    waiting.delete(line);
    const at = lineSquares(w, h, line);
    const next = settle(
      clues[line],
      at.map((i) => squares[i]),
    );
    if (!next) return null;
    next.forEach((square, n) => {
      if (square === squares[at[n]]) return;
      squares[at[n]] = square;
      waiting.add(line < h ? h + n : n);
    });
  }
  return squares;
}

// ---------- Why a square is settled, in words a person can follow ----------

const listed = (clue) => (clue.length < 2 ? String(clue[0] ?? 0) : `${clue.slice(0, -1).join(', ')} and ${clue.at(-1)}`);
const squaresIn = (n) => (n === 1 ? '1 square' : `${n} squares`);

/** How many ways the runs can lie in a line as it is marked. */
function waysOf(clue, line) {
  const seen = new Map();
  const from = (i, k) => {
    if (i >= line.length) return k === clue.length ? 1 : 0;
    const key = i * 32 + k;
    if (!seen.has(key)) {
      const end = i + clue[k];
      const lies = k < clue.length && end <= line.length && !line.slice(i, end).includes(BARE) && line[end] !== STITCHED;
      seen.set(key, (line[i] === STITCHED ? 0 : from(i + 1, k)) + (lies ? from(end + 1, k + 1) : 0));
    }
    return seen.get(key);
  };
  return from(0, 0);
}

/** The ways of seeing it, simplest first. Each has the work it takes, 1 to 3, which is what a level is made of. */
const WAYS = [
  function none({ clue, line }) {
    if (clue.length) return null;
    return { work: 1, line: line.map(() => BARE), why: (it) => `No number here, so ${it} stays bare from end to end.` };
  },
  function done({ clue, line, whole }) {
    if (!line.includes(OPEN) || String(clueOf(line)) !== String(clue)) return null;
    return { work: 1, line: line.map((s) => s || BARE), why: (it) => `The ${listed(whole)} of ${it} ${whole.length > 1 ? 'are' : 'is'} all stitched. The rest is bare.` };
  },
  function full({ clue, line, part }) {
    const needs = clue.reduce((a, b) => a + b, clue.length - 1);
    if (needs !== line.length) return null;
    const out = clue.flatMap((run, i) => [...(i ? [BARE] : []), ...Array.from({ length: run }, () => STITCHED)]);
    const room = squaresIn(line.length);
    const how = clue.length > 1 ? `With one bare square between, ${listed(clue)}` : `The ${clue[0]}`;
    return { work: part ? 2 : 1, line: out, why: (it) => `${how} exactly ${clue.length > 1 ? 'fill' : 'fills'} the ${room} ${part ? `left in ${it}` : `of ${it}`}.` };
  },
  function overlap({ clue, line, part }) {
    const slack = line.length - clue.reduce((a, b) => a + b, clue.length - 1);
    const out = line.slice();
    let from = 0;
    let most = 0;
    for (const run of clue) {
      for (let i = from + slack; i < from + run; i++) out[i] = STITCHED;
      if (run > slack) most = Math.max(most, run);
      from += run + 1;
    }
    if (!most) return null;
    const room = part ? `the ${squaresIn(line.length)} left in ${part}` : `${squaresIn(line.length)}`;
    return {
      work: part ? 2 : 1,
      line: out,
      why: () => (clue.length > 1 ? `${listed(clue)} have only ${squaresIn(slack)} to spare in ${room}. Push them to one end, then the other: these are stitched both times.` : `Slide the ${most} from end to end of ${room}: these squares are always under it.`),
    };
  },
  function anchored({ clue, line, part }) {
    // The first run and the last, once one of their stitches is near an end.
    const out = line.slice();
    let said = 0;
    let whole = false;
    for (const flip of [false, true]) {
      const at = (i) => (flip ? line.length - 1 - i : i);
      const run = flip ? clue.at(-1) : clue[0];
      const seen = line.findIndex((_, i) => line[at(i)] === STITCHED);
      if (seen < 0 || seen >= run) continue;
      const fresh = [];
      for (let i = seen; i < run; i++) if (line[at(i)] === OPEN) fresh.push([at(i), STITCHED]);
      if (seen === 0 && run < line.length && line[at(run)] === OPEN) fresh.push([at(run), BARE]);
      if (!fresh.length) continue;
      if (said && said !== run) break;
      for (const [i, to] of fresh) out[i] = to;
      said = run;
      whole ||= seen === 0;
    }
    if (!said) return null;
    return { work: 2, line: out, why: () => (whole ? `The stitch at the end ${part ? 'of the squares left ' : ''}belongs to the ${said}, so the ${said} runs on from there${out.includes(BARE) ? ', with a bare square after it' : ''}.` : `The stitch near the end ${part ? 'of the squares left ' : ''}belongs to the ${said}, and the ${said} is long enough to reach this far.`) };
  },
  function longest({ clue, line, part }) {
    const run = Math.max(...clue);
    const out = line.slice();
    for (let i = 0, from = 0; i <= line.length; i++) {
      if (line[i] === STITCHED) continue;
      if (i - from === run) {
        if (from) out[from - 1] = BARE;
        if (i < line.length) out[i] = BARE;
      }
      from = i + 1;
    }
    return { work: 1, line: out, why: (it) => `The ${run} is the longest run ${part ? 'left ' : ''}in ${it} and it is finished, so the squares next to it are bare.` };
  },
  function reach({ clue, line }) {
    if (clue.length !== 1) return null;
    const first = line.indexOf(STITCHED);
    if (first < 0) return null;
    const last = line.lastIndexOf(STITCHED);
    const out = line.map((s, i) => (i > first && i < last ? STITCHED : i <= last - clue[0] || i >= first + clue[0] ? BARE : s));
    const joins = out.some((s, i) => s === STITCHED && line[i] === OPEN);
    return {
      work: 2,
      line: out,
      why: () => (joins ? `Both of these stitches belong to the ${clue[0]}, so the squares between them do too.` : `From the stitches there are, the ${clue[0]} cannot reach these squares.`),
    };
  },
  function gap({ clue, line }) {
    const least = Math.min(...clue);
    const out = line.slice();
    for (let i = 0, from = 0; i <= line.length; i++) {
      if (i < line.length && line[i] !== BARE) continue;
      if (i - from < least && !line.slice(from, i).includes(STITCHED)) out.fill(BARE, from, i);
      from = i + 1;
    }
    return { work: 2, line: out, why: (it) => `The shortest run left in ${it} is ${least}, too long for a gap this small.` };
  },
  function ways({ clue, line, part }) {
    const n = waysOf(clue, line);
    if (n === 1) return { work: 3, line: settle(clue, line), why: (it) => `${listed(clue)} can lie in only one way in ${part ? 'what is left of ' : ''}${it}.` };
    const how = n > 40 ? `There are many ways ${listed(clue)} can lie in the ${line.length} squares ${part ? 'left in' : 'of'}` : `${listed(clue)} can lie in only ${n} ways in ${part ? 'what is left of' : ''}`.trimEnd();
    return { work: 3, line: settle(clue, line), why: (it) => `${how} ${it}, and these squares are the same in every one.` };
  },
];

/** Takes the finished runs and the bare squares off both ends of a line: what is left of it, with what is left of its clue. */
function trimmed(clue, line) {
  let [a, b, j, k] = [0, line.length, 0, clue.length];
  for (;;) {
    while (a < b && line[a] === BARE) a++;
    let i = a;
    while (i < b && line[i] === STITCHED) i++;
    if (j >= k || i === a || i - a !== clue[j] || (i < b && line[i] !== BARE)) break;
    a = i;
    j++;
  }
  for (;;) {
    while (b > a && line[b - 1] === BARE) b--;
    let i = b;
    while (i > a && line[i - 1] === STITCHED) i--;
    if (j >= k || i === b || b - i !== clue[k - 1] || (i > a && line[i - 1] !== BARE)) break;
    b = i;
    k--;
  }
  return { a, b, clue: clue.slice(j, k) };
}

/** The simplest thing that settles a square of a line: `{ work, why, set: [[place in the line, to], ...] }`, or null. */
export function reason(clue, line, it) {
  // Nothing follows from a line with a mistake in it.
  if (!line.includes(OPEN) || !settle(clue, line)) return null;
  const { a, b, clue: left } = trimmed(clue, line);
  const part = b - a < line.length ? it : '';
  // A clue that is all done leaves the whole line to look at, not the part between its runs.
  const whole = left.length ? { clue: left, line: line.slice(a, b), part, whole: clue } : { clue, line, part: '', whole: clue };
  const offset = left.length ? a : 0;
  for (const way of WAYS) {
    const found = way(whole);
    const set = found ? found.line.flatMap((to, i) => (whole.line[i] === OPEN && to !== OPEN ? [[i + offset, to]] : [])) : [];
    if (set.length) return { way: way.name, work: found.work, why: found.why(it), set };
  }
  return null;
}

export const lineName = (h, line) => (line < h ? `row ${line + 1}` : `column ${line - h + 1}`);

/** The next step for a person: the line where the least work settles something, and of those the one that settles most. */
export function nextStep(w, h, clues, squares) {
  let best = null;
  let offers = 0;
  for (const [line, clue] of clues.entries()) {
    const at = lineSquares(w, h, line);
    const found = reason(
      clue,
      at.map((i) => squares[i]),
      lineName(h, line),
    );
    if (!found) continue;
    offers++;
    if (!best || found.work < best.work || (found.work === best.work && found.set.length > best.set.length))
      best = { ...found, line, set: found.set.map(([i, to]) => [at[i], to]) };
  }
  return best && { ...best, offers };
}

/**
 * How much thinking a picture takes, measured by solving it as a person would, a step at a time and the simplest first.
 * A step counts for more when it is hard to see and when few lines offer one. `effort` is the sum shared out over the
 * lines, so that a large cloth is not called hard for its size. `left` counts the squares only a guess would settle.
 */
export function measure(w, h, clues) {
  const squares = Array.from({ length: w * h }, () => OPEN);
  let [steps, tries, sum] = [0, 0, 0];
  for (;;) {
    const step = nextStep(w, h, clues, squares);
    if (!step) break;
    for (const [i, to] of step.set) squares[i] = to;
    steps++;
    if (step.work === 3) tries++;
    sum += step.work ** 2 * Math.max(1, Math.sqrt((w + h) / step.offers / 2));
  }
  return { steps, tries, effort: Math.round((sum / (w + h)) * 10), left: squares.filter((s) => s === OPEN).length, squares };
}

/** The levels, by the effort `measure` finds. The first is for small cloths alone. */
export const LEVELS = [
  { id: 'first', name: 'First', most: 25 },
  { id: 'easy', name: 'Easy', most: 40 },
  { id: 'steady', name: 'Steady', most: 65 },
  { id: 'tricky', name: 'Tricky', most: 95 },
  { id: 'expert', name: 'Expert', most: Infinity },
];
const SMALL = 10;
export const levelOf = (effort, w, h) => LEVELS.findIndex((level, i) => effort <= level.most && (i > 0 || Math.max(w, h) <= SMALL));
