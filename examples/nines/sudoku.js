// Pure client-side Sudoku generator, uniqueness checker, and human-logic grader/hint engine.

const ALL_MASK = 0x1ff; // bits 0..8 for digits 1..9

export function cellRow(i) { return (i / 9) | 0; }
export function cellCol(i) { return i % 9; }
export function cellBox(i) { return (((i / 27) | 0) * 3) + (((i % 9) / 3) | 0); }

const ROW_UNITS = Array.from({ length: 9 }, (_, r) =>
  Array.from({ length: 9 }, (__, c) => r * 9 + c)
);
const COL_UNITS = Array.from({ length: 9 }, (_, c) =>
  Array.from({ length: 9 }, (__, r) => r * 9 + c)
);
const BOX_UNITS = Array.from({ length: 9 }, (_, b) => {
  const br = ((b / 3) | 0) * 3;
  const bc = (b % 3) * 3;
  const cells = [];
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      cells.push((br + dr) * 9 + (bc + dc));
    }
  }
  return cells;
});

const ALL_UNITS = [
  ...ROW_UNITS.map((cells, idx) => ({ type: 'row', idx, name: `Row ${idx + 1}`, cells })),
  ...COL_UNITS.map((cells, idx) => ({ type: 'col', idx, name: `Column ${idx + 1}`, cells })),
  ...BOX_UNITS.map((cells, idx) => ({ type: 'box', idx, name: `Box ${idx + 1}`, cells })),
];

export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const r = cellRow(i);
  const c = cellCol(i);
  const b = cellBox(i);
  const set = new Set([...ROW_UNITS[r], ...COL_UNITS[c], ...BOX_UNITS[b]]);
  set.delete(i);
  return [...set];
});

function bitCount(m) {
  let c = 0;
  while (m) { m &= m - 1; c++; }
  return c;
}

function maskToDigits(m) {
  const out = [];
  for (let d = 1; d <= 9; d++) {
    if (m & (1 << (d - 1))) out.push(d);
  }
  return out;
}

function cellLabel(i) {
  return `R${cellRow(i) + 1}C${cellCol(i) + 1}`;
}

// Seeded PRNG (Mulberry32)
export function createRng(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = (h >>> 0) || 0x9e3779b9;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// Fast bitmask solver to count solutions up to `limit` (default 2)
export function countSolutions(grid, limit = 2) {
  const board = grid.slice();
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);

  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v !== 0) {
      const bit = 1 << (v - 1);
      const r = cellRow(i), c = cellCol(i), b = cellBox(i);
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) return 0;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }
  }

  let solutions = 0;
  function dfs() {
    if (solutions >= limit) return;
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) {
        const used = rowMask[cellRow(i)] | colMask[cellCol(i)] | boxMask[cellBox(i)];
        const avail = ALL_MASK & ~used;
        const cnt = bitCount(avail);
        if (cnt === 0) return;
        if (cnt < bestCount) {
          bestCount = cnt;
          bestIdx = i;
          bestMask = avail;
          if (cnt === 1) break;
        }
      }
    }

    if (bestIdx === -1) {
      solutions++;
      return;
    }

    const r = cellRow(bestIdx), c = cellCol(bestIdx), b = cellBox(bestIdx);
    let m = bestMask;
    while (m) {
      const bit = m & -m;
      m -= bit;
      const d = Math.clz32(bit) ^ 31;
      board[bestIdx] = d + 1;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      dfs();
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      if (solutions >= limit) return;
    }
  }

  dfs();
  return solutions;
}

function generateSolvedGrid(rng) {
  const board = Array.from({ length: 81 }, () => 0);
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);

  function fill(idx) {
    if (idx === 81) return true;
    const r = cellRow(idx), c = cellCol(idx), b = cellBox(idx);
    const used = rowMask[r] | colMask[c] | boxMask[b];
    const avail = maskToDigits(ALL_MASK & ~used);
    shuffle(avail, rng);

    for (const d of avail) {
      const bit = 1 << (d - 1);
      board[idx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (fill(idx + 1)) return true;
      board[idx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  }

  fill(0);
  return board;
}

export function computeValidCandidates(board) {
  const cands = new Uint16Array(81);
  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) continue;
    let used = 0;
    for (const p of PEERS[i]) {
      if (board[p] !== 0) used |= 1 << (board[p] - 1);
    }
    cands[i] = ALL_MASK & ~used;
  }
  return cands;
}

// Human-logic single-step finder.
// Tiers:
// 1 (gentle): Naked Single, Hidden Single
// 2 (steady): Pointing Pair/Triple, Box-Line Reduction
// 3 (hard): Naked Pair/Triple, Hidden Pair/Triple
// 4 (fiendish): X-Wing, XY-Wing, Swordfish
export function findNextLogicalStep(board, userNotesMask = null) {
  const validCands = computeValidCandidates(board);
  const cands = new Uint16Array(81);

  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) {
      cands[i] = 0;
    } else if (userNotesMask && userNotesMask[i] !== 0) {
      // Intersect user notes with valid candidates if user placed notes, fallback to valid if empty
      const inter = userNotesMask[i] & validCands[i];
      cands[i] = inter !== 0 ? inter : validCands[i];
    } else {
      cands[i] = validCands[i];
    }
    if (board[i] === 0 && cands[i] === 0) return null; // Contradiction
  }

  // 1. Naked Single (Tier 1)
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0 && bitCount(cands[i]) === 1) {
      const digit = maskToDigits(cands[i])[0];
      return {
        tier: 1,
        technique: 'Naked Single',
        type: 'place',
        cell: i,
        digit,
        explanation: `${cellLabel(i)} only has one valid candidate left: ${digit}.`,
      };
    }
  }

  // 2. Hidden Single (Tier 1)
  for (const unit of ALL_UNITS) {
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << (d - 1);
      const spots = unit.cells.filter((i) => board[i] === 0 && (cands[i] & bit));
      if (spots.length === 1) {
        const i = spots[0];
        return {
          tier: 1,
          technique: 'Hidden Single',
          type: 'place',
          cell: i,
          digit: d,
          explanation: `In ${unit.name}, ${cellLabel(i)} is the only cell that can hold ${d}.`,
        };
      }
    }
  }

  // 3. Pointing Pair / Triple (Tier 2)
  for (let b = 0; b < 9; b++) {
    const boxCells = BOX_UNITS[b];
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << (d - 1);
      const spots = boxCells.filter((i) => board[i] === 0 && (cands[i] & bit));
      if (spots.length >= 2 && spots.length <= 3) {
        const r0 = cellRow(spots[0]);
        if (spots.every((i) => cellRow(i) === r0)) {
          const elims = ROW_UNITS[r0].filter((i) => cellBox(i) !== b && board[i] === 0 && (cands[i] & bit));
          if (elims.length > 0) {
            return {
              tier: 2,
              technique: 'Pointing Pair',
              type: 'eliminate',
              cell: spots[0],
              elims: elims.map((cell) => ({ cell, digit: d })),
              explanation: `In Box ${b + 1}, candidate ${d} is locked to Row ${r0 + 1} (${spots.map(cellLabel).join(', ')}), eliminating ${d} from ${elims.map(cellLabel).join(', ')}.`,
            };
          }
        }
        const c0 = cellCol(spots[0]);
        if (spots.every((i) => cellCol(i) === c0)) {
          const elims = COL_UNITS[c0].filter((i) => cellBox(i) !== b && board[i] === 0 && (cands[i] & bit));
          if (elims.length > 0) {
            return {
              tier: 2,
              technique: 'Pointing Pair',
              type: 'eliminate',
              cell: spots[0],
              elims: elims.map((cell) => ({ cell, digit: d })),
              explanation: `In Box ${b + 1}, candidate ${d} is locked to Column ${c0 + 1} (${spots.map(cellLabel).join(', ')}), eliminating ${d} from ${elims.map(cellLabel).join(', ')}.`,
            };
          }
        }
      }
    }
  }

  // 4. Box-Line Reduction / Claiming (Tier 2)
  for (let lineType = 0; lineType < 2; lineType++) {
    const units = lineType === 0 ? ROW_UNITS : COL_UNITS;
    const labelPrefix = lineType === 0 ? 'Row' : 'Column';
    for (let uIdx = 0; uIdx < 9; uIdx++) {
      const unitCells = units[uIdx];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        const spots = unitCells.filter((i) => board[i] === 0 && (cands[i] & bit));
        if (spots.length >= 2 && spots.length <= 3) {
          const b0 = cellBox(spots[0]);
          if (spots.every((i) => cellBox(i) === b0)) {
            const elims = BOX_UNITS[b0].filter((i) => !spots.includes(i) && board[i] === 0 && (cands[i] & bit));
            if (elims.length > 0) {
              return {
                tier: 2,
                technique: 'Box-Line Reduction',
                type: 'eliminate',
                cell: spots[0],
                elims: elims.map((cell) => ({ cell, digit: d })),
                explanation: `In ${labelPrefix} ${uIdx + 1}, ${d} only appears inside Box ${b0 + 1}, so ${d} can be removed from ${elims.map(cellLabel).join(', ')}.`,
              };
            }
          }
        }
      }
    }
  }

  // 5. Naked Pairs & Triples (Tier 3)
  for (const unit of ALL_UNITS) {
    const empty = unit.cells.filter((i) => board[i] === 0);
    // Naked Pair
    const pairCands = empty.filter((i) => bitCount(cands[i]) === 2);
    for (let a = 0; a < pairCands.length; a++) {
      for (let b = a + 1; b < pairCands.length; b++) {
        if (cands[pairCands[a]] === cands[pairCands[b]]) {
          const pairMask = cands[pairCands[a]];
          const elims = [];
          for (const cell of empty) {
            if (cell !== pairCands[a] && cell !== pairCands[b] && (cands[cell] & pairMask)) {
              for (const d of maskToDigits(cands[cell] & pairMask)) {
                elims.push({ cell, digit: d });
              }
            }
          }
          if (elims.length > 0) {
            const digits = maskToDigits(pairMask).join(' and ');
            return {
              tier: 3,
              technique: 'Naked Pair',
              type: 'eliminate',
              cell: pairCands[a],
              elims,
              explanation: `${cellLabel(pairCands[a])} and ${cellLabel(pairCands[b])} form a Naked Pair {${digits}} in ${unit.name}, clearing those candidates from peer cells.`,
            };
          }
        }
      }
    }

    // Naked Triple
    const tripleCands = empty.filter((i) => bitCount(cands[i]) >= 2 && bitCount(cands[i]) <= 3);
    for (let a = 0; a < tripleCands.length; a++) {
      for (let b = a + 1; b < tripleCands.length; b++) {
        for (let c = b + 1; c < tripleCands.length; c++) {
          const union = cands[tripleCands[a]] | cands[tripleCands[b]] | cands[tripleCands[c]];
          if (bitCount(union) === 3) {
            const elims = [];
            for (const cell of empty) {
              if (cell !== tripleCands[a] && cell !== tripleCands[b] && cell !== tripleCands[c] && (cands[cell] & union)) {
                for (const d of maskToDigits(cands[cell] & union)) {
                  elims.push({ cell, digit: d });
                }
              }
            }
            if (elims.length > 0) {
              const digits = maskToDigits(union).join(', ');
              return {
                tier: 3,
                technique: 'Naked Triple',
                type: 'eliminate',
                cell: tripleCands[a],
                elims,
                explanation: `${cellLabel(tripleCands[a])}, ${cellLabel(tripleCands[b])}, and ${cellLabel(tripleCands[c])} form a Naked Triple {${digits}} in ${unit.name}.`,
              };
            }
          }
        }
      }
    }
  }

  // 6. Hidden Pairs (Tier 3)
  for (const unit of ALL_UNITS) {
    const empty = unit.cells.filter((i) => board[i] === 0);
    const digitSpots = Array.from({ length: 10 }, () => []);
    for (const cell of empty) {
      for (const d of maskToDigits(cands[cell])) digitSpots[d].push(cell);
    }
    for (let d1 = 1; d1 <= 9; d1++) {
      if (digitSpots[d1].length !== 2) continue;
      for (let d2 = d1 + 1; d2 <= 9; d2++) {
        if (digitSpots[d2].length !== 2) continue;
        if (digitSpots[d1][0] === digitSpots[d2][0] && digitSpots[d1][1] === digitSpots[d2][1]) {
          const [c1, c2] = digitSpots[d1];
          const keepMask = (1 << (d1 - 1)) | (1 << (d2 - 1));
          const elims = [];
          for (const cell of [c1, c2]) {
            const extra = cands[cell] & ~keepMask;
            for (const d of maskToDigits(extra)) elims.push({ cell, digit: d });
          }
          if (elims.length > 0) {
            return {
              tier: 3,
              technique: 'Hidden Pair',
              type: 'eliminate',
              cell: c1,
              elims,
              explanation: `In ${unit.name}, digits ${d1} and ${d2} only appear in ${cellLabel(c1)} and ${cellLabel(c2)}, removing other candidates from those two cells.`,
            };
          }
        }
      }
    }
  }

  // 7. X-Wing (Tier 4)
  for (let d = 1; d <= 9; d++) {
    const bit = 1 << (d - 1);
    // Row-based X-Wing
    const rowCols = [];
    for (let r = 0; r < 9; r++) {
      const cols = [];
      for (let c = 0; c < 9; c++) {
        const idx = r * 9 + c;
        if (board[idx] === 0 && (cands[idx] & bit)) cols.push(c);
      }
      if (cols.length === 2) rowCols.push({ r, cols });
    }
    for (let i = 0; i < rowCols.length; i++) {
      for (let j = i + 1; j < rowCols.length; j++) {
        if (rowCols[i].cols[0] === rowCols[j].cols[0] && rowCols[i].cols[1] === rowCols[j].cols[1]) {
          const [c1, c2] = rowCols[i].cols;
          const r1 = rowCols[i].r, r2 = rowCols[j].r;
          const elims = [];
          for (let r = 0; r < 9; r++) {
            if (r === r1 || r === r2) continue;
            for (const c of [c1, c2]) {
              const idx = r * 9 + c;
              if (board[idx] === 0 && (cands[idx] & bit)) elims.push({ cell: idx, digit: d });
            }
          }
          if (elims.length > 0) {
            return {
              tier: 4,
              technique: 'X-Wing',
              type: 'eliminate',
              cell: r1 * 9 + c1,
              elims,
              explanation: `Candidate ${d} forms an X-Wing on Rows ${r1 + 1} & ${r2 + 1} and Columns ${c1 + 1} & ${c2 + 1}, eliminating ${d} from other rows in those columns.`,
            };
          }
        }
      }
    }

    // Col-based X-Wing
    const colRows = [];
    for (let c = 0; c < 9; c++) {
      const rows = [];
      for (let r = 0; r < 9; r++) {
        const idx = r * 9 + c;
        if (board[idx] === 0 && (cands[idx] & bit)) rows.push(r);
      }
      if (rows.length === 2) colRows.push({ c, rows });
    }
    for (let i = 0; i < colRows.length; i++) {
      for (let j = i + 1; j < colRows.length; j++) {
        if (colRows[i].rows[0] === colRows[j].rows[0] && colRows[i].rows[1] === colRows[j].rows[1]) {
          const [r1, r2] = colRows[i].rows;
          const c1 = colRows[i].c, c2 = colRows[j].c;
          const elims = [];
          for (let c = 0; c < 9; c++) {
            if (c === c1 || c === c2) continue;
            for (const r of [r1, r2]) {
              const idx = r * 9 + c;
              if (board[idx] === 0 && (cands[idx] & bit)) elims.push({ cell: idx, digit: d });
            }
          }
          if (elims.length > 0) {
            return {
              tier: 4,
              technique: 'X-Wing',
              type: 'eliminate',
              cell: r1 * 9 + c1,
              elims,
              explanation: `Candidate ${d} forms an X-Wing on Columns ${c1 + 1} & ${c2 + 1} and Rows ${r1 + 1} & ${r2 + 1}, eliminating ${d} from other columns in those rows.`,
            };
          }
        }
      }
    }
  }

  // 8. XY-Wing (Tier 4)
  const bivalue = [];
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0 && bitCount(cands[i]) === 2) bivalue.push(i);
  }
  for (const pivot of bivalue) {
    const [x, y] = maskToDigits(cands[pivot]);
    const xBit = 1 << (x - 1);
    const yBit = 1 << (y - 1);
    const peerBivalues = bivalue.filter((p) => p !== pivot && PEERS[pivot].includes(p));

    for (let a = 0; a < peerBivalues.length; a++) {
      const p1 = peerBivalues[a];
      const m1 = cands[p1];
      if (!(m1 & xBit) || (m1 & yBit)) continue;
      const zBit = m1 & ~xBit;
      const z = maskToDigits(zBit)[0];

      for (let b = 0; b < peerBivalues.length; b++) {
        if (a === b) continue;
        const p2 = peerBivalues[b];
        if (cands[p2] !== (yBit | zBit)) continue;

        // Find common peers of p1 and p2 that contain z
        const elims = [];
        for (const target of PEERS[p1]) {
          if (target !== pivot && target !== p2 && PEERS[p2].includes(target) && board[target] === 0 && (cands[target] & zBit)) {
            elims.push({ cell: target, digit: z });
          }
        }
        if (elims.length > 0) {
          return {
            tier: 4,
            technique: 'XY-Wing',
            type: 'eliminate',
            cell: pivot,
            elims,
            explanation: `Pivot ${cellLabel(pivot)} {${x},${y}} with pincers ${cellLabel(p1)} {${x},${z}} and ${cellLabel(p2)} {${y},${z}} forms an XY-Wing, eliminating ${z} from ${elims.map((e) => cellLabel(e.cell)).join(', ')}.`,
          };
        }
      }
    }
  }

  // 9. Swordfish (Tier 4)
  for (let d = 1; d <= 9; d++) {
    const bit = 1 << (d - 1);
    const rowLines = [];
    for (let r = 0; r < 9; r++) {
      let mask = 0;
      for (let c = 0; c < 9; c++) {
        if (board[r * 9 + c] === 0 && (cands[r * 9 + c] & bit)) mask |= (1 << c);
      }
      const cnt = bitCount(mask);
      if (cnt >= 2 && cnt <= 3) rowLines.push({ r, mask });
    }
    for (let i = 0; i < rowLines.length; i++) {
      for (let j = i + 1; j < rowLines.length; j++) {
        for (let k = j + 1; k < rowLines.length; k++) {
          const union = rowLines[i].mask | rowLines[j].mask | rowLines[k].mask;
          if (bitCount(union) === 3) {
            const cols = maskToDigits(union).map((x) => x - 1);
            const rows = [rowLines[i].r, rowLines[j].r, rowLines[k].r];
            const elims = [];
            for (let r = 0; r < 9; r++) {
              if (rows.includes(r)) continue;
              for (const c of cols) {
                const idx = r * 9 + c;
                if (board[idx] === 0 && (cands[idx] & bit)) elims.push({ cell: idx, digit: d });
              }
            }
            if (elims.length > 0) {
              return {
                tier: 4,
                technique: 'Swordfish',
                type: 'eliminate',
                cell: rows[0] * 9 + cols[0],
                elims,
                explanation: `Candidate ${d} forms a Swordfish across Rows ${rows.map((r) => r + 1).join(', ')} and Columns ${cols.map((c) => c + 1).join(', ')}, eliminating ${d} from other rows in those columns.`,
              };
            }
          }
        }
      }
    }
  }

  return null;
}

// Grade puzzle by simulating a pure logical solver from scratch.
// Returns { solvable: boolean, maxTier: 1..4 }
export function gradePuzzleLogic(given) {
  const sim = given.slice();
  const cands = computeValidCandidates(sim);
  let maxTier = 1;

  while (sim.includes(0)) {
    const step = findNextLogicalStep(sim, cands);
    if (!step) return { solvable: false, maxTier };
    if (step.tier > maxTier) maxTier = step.tier;

    if (step.type === 'place') {
      sim[step.cell] = step.digit;
      cands[step.cell] = 0;
      const bit = 1 << (step.digit - 1);
      for (const p of PEERS[step.cell]) {
        cands[p] &= ~bit;
      }
    } else if (step.type === 'eliminate') {
      let changed = false;
      for (const { cell, digit } of step.elims) {
        const bit = 1 << (digit - 1);
        if (cands[cell] & bit) {
          cands[cell] &= ~bit;
          changed = true;
        }
      }
      if (!changed) return { solvable: false, maxTier };
    }
  }

  return { solvable: true, maxTier };
}

const LEVEL_TO_TIER = {
  gentle: 1,
  steady: 2,
  hard: 3,
  fiendish: 4,
};

// Generate a puzzle matching exact logical tier and unique solution
export function generatePuzzle(level, seedStr = null) {
  const targetTier = LEVEL_TO_TIER[level] || 1;
  const rng = createRng(seedStr || `${Date.now()}-${Math.random()}`);

  // Min clues floor to keep generation fast and well-balanced
  const minClues = targetTier === 1 ? 36 : targetTier === 2 ? 30 : 24;

  let bestFallback = null;

  for (let attempt = 0; attempt < 45; attempt++) {
    const solution = generateSolvedGrid(rng);
    const puzzle = solution.slice();
    const order = shuffle(Array.from({ length: 81 }, (_, i) => i), rng);
    let clues = 81;

    for (const idx of order) {
      if (clues <= minClues) break;
      const backup = puzzle[idx];
      puzzle[idx] = 0;

      if (countSolutions(puzzle, 2) !== 1) {
        puzzle[idx] = backup;
        continue;
      }

      const grade = gradePuzzleLogic(puzzle);
      if (!grade.solvable || grade.maxTier > targetTier) {
        puzzle[idx] = backup;
        continue;
      }

      clues--;
      if (grade.maxTier === targetTier) {
        bestFallback = { given: puzzle.slice(), solution, actualTier: grade.maxTier };
        // For tier 1 & 2, keep removing a few more clues for pleasant density
        if (targetTier >= 3 && clues <= 31) break;
      }
    }

    const finalGrade = gradePuzzleLogic(puzzle);
    if (finalGrade.solvable && finalGrade.maxTier === targetTier) {
      return { given: puzzle, solution, level };
    }
    if (bestFallback && attempt >= 18) {
      return { given: bestFallback.given, solution: bestFallback.solution, level };
    }
  }

  // Guaranteed fallback: build a verified Tier 1+ puzzle
  const solution = generateSolvedGrid(rng);
  const puzzle = solution.slice();
  const order = shuffle(Array.from({ length: 81 }, (_, i) => i), rng);
  for (const idx of order) {
    const backup = puzzle[idx];
    puzzle[idx] = 0;
    if (countSolutions(puzzle, 2) !== 1 || !gradePuzzleLogic(puzzle).solvable) {
      puzzle[idx] = backup;
    }
  }
  return { given: puzzle, solution, level };
}

export function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDailyPuzzle(dateStr = getTodayDateStr()) {
  // Deterministic daily difficulty rotation based on date string
  const rng = createRng(`nines-daily-${dateStr}`);
  const roll = rng();
  const level = roll < 0.2 ? 'gentle' : roll < 0.55 ? 'steady' : roll < 0.85 ? 'hard' : 'fiendish';
  const generated = generatePuzzle(level, `nines-daily-board-${dateStr}`);
  return {
    ...generated,
    isDaily: true,
    dailyDate: dateStr,
  };
}
