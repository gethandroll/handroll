// Which puzzle comes next. A player's strength at puzzles goes up and down with each one, as a chess rating does, and the
// next is near it. One that was missed comes back: soon, then after a day, four days and two weeks, until it is known.
// Everything is worked out from the `puzzle` records, so it is the same on every device.
const FILES = 5;
const EDGES = [950, 1250, 1550, 1900, Infinity];
const files = [];

export const THEMES = {
  a: 'Mate in one',
  m: 'Mate in a few',
  b: 'Back-row mate',
  s: 'Smothered mate',
  h: 'Loose pieces',
  f: 'Forks',
  i: 'Pins',
  k: 'Skewers',
  d: 'Discovered attacks',
  t: 'Trapped pieces',
  w: 'Lure and remove',
  v: 'Defending',
  q: 'Quiet moves',
  u: 'Pawns that run',
  e: 'Endgames',
};

/**
 * Puzzles whose answer stops while pieces still hang in a way that counting captures gets wrong. What they win is not said.
 * scripts/longgame/settled.mjs finds them, with Stockfish.
 */
const UNTOLD = new Set(
  `DGe4B 0kQoW 8icVT 5Lx0P 7Nf01 91B2o H5Cf8 CYdTm Gks0o K3uRK 0bOYd Em2vk 8qgKo BJvii DEPLz KCWQg CzLIP 8nCBo 1qkqs
9RTGF KHhPv 0Jrpo BAWAw F2hRK 5BkLw 6Jwmx DUSja 0yoTp Hzgx1 CNiyS 7VE4t 7zsAE B2ONV AawND 41YUP 5Aqji 80urJ CcowP
9E9ob 1UVLL 4u9qK 6arYq 76tYR 05GU4 K8eOS HX8Xk I9LPG 8qWgs 35z2w 3wb7r E1gt2 E7uCI KW6id EuLOU 4G6jO 7Vtts 4kdWc
7gAFg H5ufn 7elQJ Aya7b KNA8V 0T1h6 KbbCx Ijupx I0a7u KVtIL DGpYq 54AYU IhmEg 2sXCU 8jcfq Ilsuc EIdK4 GJzZS 3pOFn
5bA3P 8ZzcP 7yXGh GZz2r 5dPuR JkitD 3oqBn DmyNo Ht5Yd JoNb1 CUWXr 0zho9 DLhku 6kFHj Du9VN IU5Kr 5PhrU Ahf0r KW8zK
11Ean JnIkf AwVyy HUrwZ AOHMD 81bUA FMSne 0nBCT Cun5T IM1fX EkX8t 2ae2j E85MS ICWcR 4mnSh 6SpEG 9desn 5ehuT 2mKmO
KLaNT Aq6UX 0E2B9 1QU7J HbPbl AGz75 IujCl 6fuYS 0j3Kf 0zhNi 7MZLk 9jm0Q KIeDD 2ENnQ 4mMDw 5EDgD 5mwSz JQsCL FKX1U
0ajeb Asvaa 0P4bX Cm7gW K56mS 43THr 9N7T2 GOiqg EHORe 9N2OF 18gtZ BnCWn CfPw3 DlDny EFo5q 09CfA 7Y7gD ACIb4 KfFkd
CP1yC BJgvJ CRfBw K3Uys 9iFE6 79d95 JQJNR B5WT5 FRHu3 9Suho 5xwZj 6Dapg 6n1rv KUBPa CuglK EAtHh 5a0dL FMRi4 Ftokn
2Wcv9 5ZR1U 6goO2 7BM5F 7eMpH 9dZvB 0MS0Q 0wZkD Glpj9 H9k42 6bbHP 7pKPx 0h0q6 0gCGY KJqbM EejEo FcL0v 45OU6 JPUdy
7UJQU 9I8Ja GPMJz B6ZDC 3uwmq 0jYd0 KV83V JG9CI AFgBF JKlcK K3iD4 0Epz7 8YgRy 8u0i1 14KbH FAFOX 3BDDf 82nz9 Ddjqk
8NU8L EdvlZ 2y5eq AfjaL GaZFi KZwlw JVXir CcqRz Gyla6 GOEYv GzMvW 23Fr2 74God 07oPk 1Q1vN Cr9Aq 5JPNj KU8TI HQnZR
9HIIh DXj82 JLwSX AbV3t FYPnZ E0glz 09wQw IhGOm HRhoq E5zk0 8glWn 8XX8P 4kLnm FTiAc B22Or BED4W FL71C GuNHB AIOUC
Ed2LR DwpXq I9Z6v 4ZqOX 2AzQ1 ADlvf BBO9k 4CqkU Ds1Px Crgap 6yNDJ ATJmQ Ip5E8 3fOp3 1F4Sm 4u8UF EtyJa 2dIMv AyvAk
2VnRt 4wuB4 DdC1B AeBDX Ke57V 94UST 0NWPO 9ns2F B9uKA 8z41l Cz8h4 BFSxQ Fuqhs CpIRw 16UP5 7jKCO HfGMX 3bCZI I3PHD
3qfOX 47Bog JI477 1dl1m 0B7j6 6XADY 7mz5M HR8VM IOU0b 6N8vd AdwhV E74Dz KFPZi HXD9L 3F1CH E9sQW FVWtn IL4kh 5DuM2
6rVUV 4seob 0eCtk 5Oo3D EfhDx KVkLi A7AQV ESa1q 6lifY BOcR5 56xjc 3vTDi BzteJ ADnyt 3r0rf EZAMb EQldq 2kJlc DomfN
4ZaiW 0tSYz HMIXx 0lX1Q Eq32M 69meH 9Cixl EBsVX BlNA5 0uSWK EulRW Jfez1 9OBBY CZKRN 0tL5Z 9aTOh CgFRT Cufpy 5usGl
3EHZm JfHRg 5NiYB 51qrm 14Yvl 7iKCa 91OzP CLMYV KKl8Y CcwMM Em2mX FrGUF JlcgM IWPtX 0FgDv HrVky 9obf2 GTShy FX3Ql
B0N3X GJHPL Je2Xj 2yz2O D2znG 3Ji3S 7uvyN 0eKQd Jqlbb ElrE1 3Apwh AQwY2 A5lug JJltp Ifwf8 IbqaV A9gw8 BR4Sz GfzOE
JO7Ik 03zfX 16NrD K74TB HbJBP 4SwKv 5SQiI 1yx34 7ewib 6eRgu 6bMd7 1Tstr 4uUjV FiyBV 7VCx7 9VeAK 0BfnJ Eo7Rx 119Uc
Bw9An 8VaOL 2DP66 EIj4I HQhNA 3ZI7A IV7e2 IV3zw KF9ys 54R7V Fa4qn 2frXU DPihX 9gFgZ IJ8oH 3kv7m 8cxEn 5yZ7o GoTEO
JMacu 5MU5E H7wbO 04xJJ 1Lzs8 DwFRS 6f6fg BWuLv FIagS FLs4e FvyRd 4JBqi CqWtm K9iyf 8puH5 3T3Fa 3TkwK 3RTTD 04iZY
67gEj KDohu IW6XS 8Q1ZW DXsj6 GcXFu 85YYK 9rnnE 0roTA 9Sw9r 8nvUh BQiSq 2pujU 2ZgAj 5jOjU 71fzr C1xIB GjJ0x JfMKX
HLI5e JOeoL 609iK CwCJ1 BPOz8 FFdAr AKmgm 5Szo0 4tJsc Bi4sC 9znOH KNdlC 1duX4 KSezH FRy5O 2OGwE`.split(/\s/),
);

function parse(line) {
  const [id, board, turn, castle, ep, rating, themes, ...moves] = line.split(' ');
  return { id, told: !UNTOLD.has(id), fen: `${board} ${turn} ${castle} ${ep} 0 1`, rating: Number(rating), themes: [...themes], first: moves[0], answer: moves.slice(1) };
}
const load = [() => import('./puzzles-1.js'), () => import('./puzzles-2.js'), () => import('./puzzles-3.js'), () => import('./puzzles-4.js'), () => import('./puzzles-5.js')];
/** The puzzles of one file, 0 the easiest. */
export const shelf = (n) => (files[n] ??= load[n]().then((m) => m.default.split('\n').map(parse), (error) => ((files[n] = undefined), Promise.reject(error))));
const shelfOf = (rating) => EDGES.findIndex((edge) => rating < edge);

const HOUR = 3_600_000;
/** How long after each right answer in a row a missed puzzle comes back. After the last it is known. */
const AGAIN = [HOUR / 6, 24 * HOUR, 4 * 24 * HOUR, 14 * 24 * HOUR];
export const FIRST_RATING = 800;

/** What the records say: { rating, best, done, streak, due, seen, themes }. Newest or oldest first makes no difference. */
export function standing(tries, start = FIRST_RATING) {
  const sorted = [...tries].sort((a, b) => a.at - b.at);
  const missed = new Map();
  const seen = new Set();
  const themes = {};
  let rating = start;
  let best = start;
  let streak = 0;
  for (const { puzzle, difficulty, solved, at, themes: about = [] } of sorted) {
    if (!seen.has(puzzle)) {
      rating = change(rating, difficulty, solved, seen.size);
      best = seen.size < 10 ? rating : Math.max(best, rating);
      for (const t of about) {
        themes[t] ??= { right: 0, all: 0 };
        themes[t].all++;
        if (solved) themes[t].right++;
      }
    }
    seen.add(puzzle);
    streak = solved ? streak + 1 : 0;
    if (!solved) missed.set(puzzle, { step: 0, at, difficulty });
    else if (missed.has(puzzle)) {
      const m = missed.get(puzzle);
      if (m.step + 1 >= AGAIN.length) missed.delete(puzzle);
      // Seen again before its time, as when a puzzle is tried twice in a row, it does not move on.
      else if (at >= m.at + AGAIN[m.step] * 0.5) missed.set(puzzle, { ...m, step: m.step + 1, at });
    }
  }
  const due = [...missed].map(([puzzle, m]) => ({ puzzle, difficulty: m.difficulty, when: m.at + AGAIN[m.step] })).sort((a, b) => a.when - b.when);
  return { rating, best, done: seen.size, streak, due, seen, themes };
}

/** The rating after one more puzzle. The first twenty count for more, so a new player soon has the right ones. */
export function change(rating, difficulty, solved, before) {
  const hoped = 1 / (1 + 10 ** ((difficulty - rating) / 400));
  const size = before < 20 ? 72 - before * 2 : 24;
  return Math.max(400, Math.min(2800, Math.round(rating + size * ((solved ? 1 : 0) - hoped))));
}

const find = async (id, difficulty) => {
  const near = shelfOf(difficulty);
  return (await shelf(near)).find((p) => p.id === id);
};

/**
 * The next puzzle: one missed before whose time has come, else a new one near the rating. `theme` keeps to one theme.
 * `last` is the puzzle just done, which never comes twice in a row. Null when a theme has none left.
 */
export async function next(state, { theme, last, now, roll = Math.random() }) {
  for (const { puzzle, difficulty, when } of state.due) {
    if (when > now || puzzle === last) continue;
    const back = await find(puzzle, difficulty);
    if (back && (!theme || back.themes.includes(theme))) return { ...back, again: true };
  }
  const at = shelfOf(state.rating);
  // The nearest shelves first; a shelf's edge must not hide the puzzles just past it.
  let pool = [];
  for (const reach of [0, 1, 2, 3, 4]) {
    for (const n of new Set([at - reach, at + reach])) if (n >= 0 && n < FILES) pool.push(...(await shelf(n)));
    pool = pool.filter((p) => !state.seen.has(p.id) && p.id !== last && (!theme || p.themes.includes(theme)));
    if (reach && pool.length >= (theme ? 6 : 24)) break;
  }
  if (!pool.length) return null;
  // Two in three should be solved, so they are looked for a little below the rating.
  const aim = state.rating - 80;
  pool.sort((a, b) => Math.abs(a.rating - aim) - Math.abs(b.rating - aim));
  return pool[Math.floor(roll * Math.min(pool.length, theme ? 6 : 24))];
}
