// Pure game rules: no DOM. A run is plain JSON so it can be saved and resumed.

export const N = 6;
export const ROUNDS = 8;
export const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0, W: 12 };
export const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟', W: '✶' };
export const NAME = { K: 'Commander', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn', W: 'Warden' };
export const PRICE = { P: 2, N: 4, B: 4, R: 6, Q: 10 };
export const ARMY_MAX = 9;

export const TACTICS = {
  bounty: { name: 'Bounty Hunter', cost: 5, desc: '+1 gold for every capture.' },
  sidestep: { name: 'Sidestep Drill', cost: 4, desc: 'Your pawns may also step one square sideways.' },
  promote: { name: 'Early Promotion', cost: 5, desc: 'Your pawns become queens one row sooner.' },
  cavalry: { name: 'Cavalry Charge', cost: 5, desc: 'Your knights may also move one square in a straight line.' },
  stride: { name: 'Long Stride', cost: 6, desc: 'Your Commander moves up to two squares in a line.' },
  momentum: { name: 'Momentum', cost: 7, desc: 'Once per round, a capture grants an immediate extra move.' },
  quick: { name: 'Quick Deploy', cost: 5, desc: 'Once per round, deploying from reserve does not use your move.' },
  conscript: { name: 'Conscription', cost: 6, desc: 'Every third capture adds a pawn to your reserve.' },
  chest: { name: 'War Chest', cost: 5, desc: 'After each round, earn 1 gold per 4 gold held (max 5).' },
  ironclad: { name: 'Ironclad Rooks', cost: 4, desc: 'Enemy pawns cannot capture your rooks.' },
  forward: { name: 'Forward Base', cost: 5, desc: 'Deploy reserves one row further up the board.' },
  overtime: { name: 'Overtime', cost: 4, desc: '+8 turns on every round clock.' },
};

export const BOSSES = {
  4: { id: 'sink', name: 'The Sinking Floor', desc: 'Two tiles crack. Every 3 enemy moves they collapse, taking any piece on them, and two more crack.' },
  8: { id: 'hex', name: 'The Hex Warden', desc: 'A Warden (moves like a queen, up to 2 squares) leads the enemy. Cursed tiles shift every 2 enemy moves; your pieces cannot enter them.' },
};

const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const rc = (i) => [Math.floor(i / N), i % N];
export const has = (run, id) => run.tactics.includes(id);

export function newRun() {
  const run = { round: 1, gold: 4, army: ['P', 'P', 'N'], tactics: [], captures: 0, earned: 0, phase: 'battle', bt: null, shop: null, result: null };
  startRound(run);
  return run;
}

export function startRound(run) {
  const boss = BOSSES[run.round]?.id ?? null;
  const board = Array(N * N).fill(null);
  board[5 * N + 3] = { t: 'K', s: 'p' };
  const sorted = [...run.army].sort((a, b) => VAL[b] - VAL[a]);
  [5 * N + 2, 5 * N + 4, 5 * N + 1].forEach((i, k) => { if (sorted[k]) board[i] = { t: sorted[k], s: 'p' }; });

  const slots = shuffle([...Array(2 * N).keys()]);
  if (boss === 'hex') board[slots.pop()] = { t: 'W', s: 'e' };
  let budget = 2 + run.round * 2 + (boss === 'hex' ? 3 : 0);
  while (budget > 0 && slots.length) {
    const opts = ['P', 'P', 'P', 'N', 'B', 'R', 'Q'].filter((t) =>
      VAL[t] <= budget && (t !== 'R' || run.round >= 3) && (t !== 'Q' || run.round >= 5));
    if (!opts.length) break;
    const t = pick(opts);
    budget -= VAL[t];
    board[slots.pop()] = { t, s: 'e' };
  }

  run.bt = {
    board, reserve: sorted.slice(3), turn: 1,
    limit: 24 + (boss ? 4 : 0) + (has(run, 'overtime') ? 8 : 0),
    fallen: [], cracked: [], cursed: [], enemyMoves: 0,
    momentumUsed: false, quickUsed: false, boss, last: null,
  };
  if (boss === 'sink') crack(run.bt);
  if (boss === 'hex') hexShift(run.bt);
  run.phase = 'battle';
}

// Legal destinations for the piece on square i.
export function moves(run, bt, i) {
  const p = bt.board[i];
  if (!p) return [];
  const [r, c] = rc(i);
  const mine = p.s === 'p';
  const T = (id) => mine && has(run, id);
  const out = [];
  // mode: 'both' | 'move' (no capture) | 'cap' (capture only). Returns whether a slide may continue.
  const tryAdd = (rr, cc, mode = 'both') => {
    if (rr < 0 || rr >= N || cc < 0 || cc >= N) return false;
    const j = rr * N + cc;
    if (bt.fallen.includes(j)) return false;
    const q = bt.board[j];
    if (mine && bt.cursed.includes(j)) return !q;
    if (!q) { if (mode !== 'cap') out.push(j); return true; }
    const ironclad = !mine && p.t === 'P' && q.t === 'R' && has(run, 'ironclad');
    if (q.s !== p.s && mode !== 'move' && !ironclad) out.push(j);
    return false;
  };
  const slide = (dirs, max = N) => {
    for (const [dr, dc] of dirs) for (let k = 1; k <= max; k++) if (!tryAdd(r + dr * k, c + dc * k)) break;
  };
  switch (p.t) {
    case 'R': slide(ORTH); break;
    case 'B': slide(DIAG); break;
    case 'Q': slide([...ORTH, ...DIAG]); break;
    case 'W': slide([...ORTH, ...DIAG], 2); break;
    case 'K': slide([...ORTH, ...DIAG], T('stride') ? 2 : 1); break;
    case 'N':
      for (const [dr, dc] of JUMPS) tryAdd(r + dr, c + dc);
      if (T('cavalry')) slide(ORTH, 1);
      break;
    case 'P': {
      const d = mine ? -1 : 1;
      tryAdd(r + d, c, 'move');
      tryAdd(r + d, c - 1, 'cap');
      tryAdd(r + d, c + 1, 'cap');
      if (T('sidestep')) { tryAdd(r, c - 1, 'move'); tryAdd(r, c + 1, 'move'); }
    }
  }
  return out;
}

export function allMoves(run, bt, side) {
  const out = [];
  bt.board.forEach((p, i) => { if (p && p.s === side) for (const to of moves(run, bt, i)) out.push({ from: i, to }); });
  return out;
}

export const clone = (bt) => ({ ...bt, board: bt.board.slice() });

// Moves a piece; returns the captured piece or null.
export function applyMove(run, bt, from, to) {
  const p = bt.board[from];
  const cap = bt.board[to];
  bt.board[to] = p;
  bt.board[from] = null;
  const [r] = rc(to);
  if (p.t === 'P') {
    const promoteRow = p.s === 'p' ? (has(run, 'promote') ? 1 : 0) : N - 1;
    if (p.s === 'p' ? r <= promoteRow : r >= promoteRow) bt.board[to] = { t: 'Q', s: p.s };
  }
  return cap;
}

export const threatened = (run, bt, square, bySide) => allMoves(run, bt, bySide).some((m) => m.to === square);

export function deploySquares(run, bt) {
  const top = has(run, 'forward') ? 3 : 4;
  const out = [];
  for (let i = top * N; i < N * N; i++) if (!bt.board[i] && !bt.fallen.includes(i) && !bt.cursed.includes(i)) out.push(i);
  return out;
}

export const enemiesLeft = (bt) => bt.board.some((p) => p && p.s === 'e');

// One-ply greedy enemy with a safety check.
export function enemyChoose(run, bt) {
  let best = null;
  let bestScore = -Infinity;
  for (const m of allMoves(run, bt, 'e')) {
    const p = bt.board[m.from];
    const cap = bt.board[m.to];
    let s = Math.random() * 0.8;
    if (cap) s += cap.t === 'K' ? 1000 : VAL[cap.t] * 10 + 2;
    const sim = clone(bt);
    applyMove(run, sim, m.from, m.to);
    const worth = VAL[sim.board[m.to].t] || 1;
    if (threatened(run, sim, m.to, 'p')) s -= worth * 9;
    if (threatened(run, bt, m.from, 'p')) s += VAL[p.t] * 6;
    if (bt.cracked.includes(m.to)) s -= worth * 8 + 1;
    const k = sim.board.findIndex((q) => q && q.t === 'K' && q.s === 'p');
    if (k >= 0) {
      const [kr, kc] = rc(k);
      const [tr, tc] = rc(m.to);
      s -= Math.max(Math.abs(kr - tr), Math.abs(kc - tc)) * 0.4;
      if (threatened(run, sim, k, 'e')) s += 4;
    }
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

export function crack(bt) {
  const ring = (i) => { const [r, c] = rc(i); return Math.max(Math.abs(r - 2.5), Math.abs(c - 2.5)); };
  const open = shuffle([...Array(N * N).keys()].filter((i) => !bt.fallen.includes(i)))
    .sort((a, b) => ring(b) - ring(a));
  bt.cracked = open.slice(0, 2);
}

export function hexShift(bt) {
  const empty = shuffle([...Array(N * N).keys()].filter((i) => !bt.board[i] && !bt.fallen.includes(i)));
  bt.cursed = empty.slice(0, 4);
}

// After an enemy move: advance the boss's board effect. Returns pieces lost to it.
export function bossTick(bt) {
  const lost = [];
  if (bt.boss === 'sink' && bt.enemyMoves % 3 === 0) {
    for (const j of bt.cracked) {
      if (bt.board[j]) lost.push(bt.board[j]);
      bt.board[j] = null;
      bt.fallen.push(j);
    }
    crack(bt);
  }
  if (bt.boss === 'hex' && bt.enemyMoves % 2 === 0) hexShift(bt);
  return lost;
}

export function captureReward(run, piece) {
  run.captures++;
  const gain = VAL[piece.t] + (has(run, 'bounty') ? 1 : 0);
  run.gold += gain;
  run.earned += gain;
  const conscripted = has(run, 'conscript') && run.captures % 3 === 0;
  if (conscripted) run.bt.reserve.push('P');
  return { gain, conscripted };
}

// Closes a round. Cleared: pays the bonus. Not cleared (the clock ran out): no bonus,
// and the enemy takes one of your pieces for each of theirs still standing.
export function finishRound(run, cleared) {
  const bt = run.bt;
  let bonus = 0;
  let lost = [];
  let army = [
    ...bt.board.filter((p) => p && p.s === 'p' && p.t !== 'K').map((p) => p.t),
    ...bt.reserve,
  ];
  if (cleared) bonus = 3 + Math.floor(Math.max(0, bt.limit - bt.turn) / 4);
  else {
    shuffle(army);
    lost = army.splice(0, bt.board.filter((p) => p && p.s === 'e').length);
  }
  if (has(run, 'chest')) bonus += Math.min(5, Math.floor(run.gold / 4));
  run.gold += bonus;
  run.earned += bonus;
  run.army = army;
  run.bt = null;
  return { bonus, lost };
}

export function makeShop(run) {
  const pool = ['P', 'P', 'N', 'N', 'B', 'B', 'R', 'R', 'Q'];
  const free = shuffle(Object.keys(TACTICS).filter((id) => !run.tactics.includes(id)));
  run.shop = { pieces: [pick(pool), pick(pool), pick(pool)], tactics: free.slice(0, 2), reroll: 1 };
}
