import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import {
  cellRow,
  cellCol,
  PEERS,
  computeValidCandidates,
  findNextLogicalStep,
  generatePuzzle,
  generateDailyPuzzle,
  getTodayDateStr,
} from './sudoku.js';

const LOCAL_SAVE_KEY = 'nines.activeGame.v1';
const LOCAL_PREFS_KEY = 'nines.prefs.v1';

const state = {
  level: 'gentle',
  isDaily: false,
  dailyDate: '',
  given: Array.from({ length: 81 }, () => 0),
  solution: Array.from({ length: 81 }, () => 0),
  board: Array.from({ length: 81 }, () => 0),
  notes: Array.from({ length: 81 }, () => []),
  elapsedMs: 0,
  hintsUsed: 0,

  // UI state
  selectedCell: -1,
  lockedDigit: 0, // Digit-first mode when > 0 and selectedCell === -1
  pencilMode: false,
  autoMistakes: false,
  checkedCells: new Set(),
  paused: false,
  won: false,
  undoStack: [],
  activeHint: null,

  // Persistence
  saveRecordId: null,
  saveRecordVersion: null,
  syncTimer: null,
  isSaving: false,
  pendingSave: false,
  completedGames: [],
};

// DOM Elements
const boardEl = document.getElementById('board');
const numpadEl = document.getElementById('numpad');
const levelBadgeEl = document.getElementById('level-badge');
const timerBtn = document.getElementById('timer-btn');
const timerIconEl = document.getElementById('timer-icon');
const timerTextEl = document.getElementById('timer-text');
const pauseOverlayEl = document.getElementById('pause-overlay');
const resumeBtn = document.getElementById('resume-btn');
const emptyEl = document.getElementById('empty');
const toolsEl = document.getElementById('tools');
const saveStatusEl = document.getElementById('save-status');

const undoBtn = document.getElementById('undo-btn');
const eraseBtn = document.getElementById('erase-btn');
const pencilBtn = document.getElementById('pencil-btn');
const pencilPillEl = document.getElementById('pencil-pill');
const checkBtn = document.getElementById('check-btn');
const hintBtn = document.getElementById('hint-btn');

const hintBoxEl = document.getElementById('hint-box');
const hintTitleEl = document.getElementById('hint-title');
const hintTextEl = document.getElementById('hint-text');
const hintApplyBtn = document.getElementById('hint-apply-btn');
const hintCloseBtn = document.getElementById('hint-close-btn');

const generatingOverlay = document.getElementById('generating-overlay');
const generatingMsg = document.getElementById('generating-msg');

// Build static 81 cells & 9 numpad buttons
const cellEls = [];
for (let i = 0; i < 81; i++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cell';
  btn.dataset.idx = String(i);
  btn.dataset.row = String(cellRow(i));
  btn.dataset.col = String(cellCol(i));
  btn.addEventListener('click', () => onCellTap(i));
  boardEl.appendChild(btn);
  cellEls.push(btn);
}

const numBtnEls = [];
for (let d = 1; d <= 9; d++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'num-btn';
  btn.dataset.digit = String(d);
  const mainSpan = document.createElement('span');
  mainSpan.textContent = String(d);
  const remSpan = document.createElement('span');
  remSpan.className = 'num-rem';
  btn.append(mainSpan, remSpan);
  btn.addEventListener('click', () => onDigitTap(d));
  numpadEl.appendChild(btn);
  numBtnEls.push({ btn, remSpan });
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (raw) {
      const prefs = JSON.parse(raw);
      state.autoMistakes = Boolean(prefs.autoMistakes);
    }
  } catch {}
  updateAutoMistakeToggleUI();
}

function savePrefs() {
  try {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify({ autoMistakes: state.autoMistakes }));
  } catch {}
}

function updateAutoMistakeToggleUI() {
  const btn = document.getElementById('auto-mistake-toggle');
  btn.setAttribute('aria-pressed', String(state.autoMistakes));
  btn.textContent = state.autoMistakes ? 'ON' : 'OFF';
}

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Timer loop
let lastTick = performance.now();
setInterval(() => {
  const now = performance.now();
  const delta = now - lastTick;
  lastTick = now;
  if (!state.paused && !state.won && !document.hidden && generatingOverlay.hidden) {
    state.elapsedMs += delta;
    timerTextEl.textContent = formatTime(state.elapsedMs);
  }
}, 250);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    persistLocalSave();
    flushRemoteSave();
  } else {
    lastTick = performance.now();
  }
});

window.addEventListener('pagehide', () => {
  persistLocalSave();
  flushRemoteSave();
});

// The icon says what a tap on the timer does, so its name changes with it; with the time beside it, it names the button.
function showTimerIcon(paused) {
  timerIconEl.textContent = paused ? '▶' : '❚❚';
  timerIconEl.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
}

function setPaused(paused) {
  if (state.won) return;
  state.paused = paused;
  pauseOverlayEl.hidden = !paused;
  showTimerIcon(paused);
  if (!paused) lastTick = performance.now();
}

timerBtn.addEventListener('click', () => setPaused(!state.paused));
resumeBtn.addEventListener('click', () => setPaused(false));

// Undo snapshot
function pushUndo() {
  state.undoStack.push({
    board: state.board.slice(),
    notes: state.notes.map((arr) => arr.slice()),
  });
  undoBtn.disabled = false;
}

function performUndo() {
  if (!state.undoStack.length || state.won || state.paused) return;
  const prev = state.undoStack.pop();
  state.board = prev.board;
  state.notes = prev.notes;
  state.checkedCells.clear();
  clearHint();
  undoBtn.disabled = state.undoStack.length === 0;
  render();
  scheduleSave();
}

undoBtn.addEventListener('click', performUndo);

// Selection & Input Model:
// 1. Tap a cell -> selects cell (clears lockedDigit). Tapping a digit places/notes in that cell.
// 2. Tap a digit when no cell is selected (or tap the already-selected digit) -> locks that digit, then tapping cells applies it.
function onCellTap(idx) {
  if (state.paused || state.won) return;
  clearHint();

  if (state.lockedDigit > 0) {
    state.selectedCell = idx;
    applyDigitToCell(idx, state.lockedDigit);
    render();
    return;
  }

  if (state.selectedCell === idx) {
    state.selectedCell = -1;
  } else {
    state.selectedCell = idx;
  }
  render();
}

function onDigitTap(digit) {
  if (state.paused || state.won) return;
  clearHint();

  if (state.selectedCell >= 0) {
    // If tapping a digit while a given/filled cell is selected, switch to highlighting that digit
    if (state.given[state.selectedCell] !== 0) {
      state.selectedCell = -1;
      state.lockedDigit = state.lockedDigit === digit ? 0 : digit;
      render();
      return;
    }
    applyDigitToCell(state.selectedCell, digit);
    render();
  } else {
    // Number-first mode
    state.lockedDigit = state.lockedDigit === digit ? 0 : digit;
    render();
  }
}

function applyDigitToCell(idx, digit) {
  if (state.given[idx] !== 0) return;

  if (state.pencilMode) {
    if (state.board[idx] !== 0) return;
    pushUndo();
    const cur = state.notes[idx];
    const pos = cur.indexOf(digit);
    if (pos >= 0) {
      cur.splice(pos, 1);
    } else {
      cur.push(digit);
      cur.sort((a, b) => a - b);
    }
    scheduleSave();
    return;
  }

  // Normal placement (toggles off if same digit tapped)
  pushUndo();
  state.checkedCells.delete(idx);

  if (state.board[idx] === digit) {
    state.board[idx] = 0;
  } else {
    state.board[idx] = digit;
    state.notes[idx] = [];
    // Clear placed digit from pencil candidates in its row, column, and box
    for (const p of PEERS[idx]) {
      const nIdx = state.notes[p].indexOf(digit);
      if (nIdx >= 0) {
        state.notes[p].splice(nIdx, 1);
      }
    }
  }

  scheduleSave();
  checkVictory();
}

eraseBtn.addEventListener('click', () => {
  if (state.paused || state.won) return;
  const idx = state.selectedCell;
  if (idx < 0 || state.given[idx] !== 0) return;
  if (state.board[idx] === 0 && state.notes[idx].length === 0) return;
  pushUndo();
  state.board[idx] = 0;
  state.notes[idx] = [];
  state.checkedCells.delete(idx);
  clearHint();
  render();
  scheduleSave();
});

pencilBtn.addEventListener('click', () => {
  state.pencilMode = !state.pencilMode;
  pencilBtn.classList.toggle('active', state.pencilMode);
  pencilBtn.setAttribute('aria-pressed', String(state.pencilMode));
  pencilPillEl.textContent = state.pencilMode ? 'ON' : 'OFF';
});

checkBtn.addEventListener('click', () => {
  if (state.paused || state.won) return;
  state.checkedCells.clear();
  let mistakes = 0;
  for (let i = 0; i < 81; i++) {
    if (state.given[i] === 0 && state.board[i] !== 0 && state.board[i] !== state.solution[i]) {
      state.checkedCells.add(i);
      mistakes++;
    }
  }
  render();
  if (mistakes === 0) {
    showTransientBanner('No mistakes on the board.');
  }
});

function showTransientBanner(msg) {
  hintTitleEl.textContent = 'Board Check';
  hintTextEl.textContent = msg;
  hintApplyBtn.hidden = true;
  hintBoxEl.hidden = false;
  state.activeHint = null;
}

function clearHint() {
  state.activeHint = null;
  hintBoxEl.hidden = true;
  hintApplyBtn.hidden = false;
}

hintBtn.addEventListener('click', () => {
  if (state.paused || state.won) return;

  // First check if there is an incorrect entry blocking logic
  for (let i = 0; i < 81; i++) {
    if (state.given[i] === 0 && state.board[i] !== 0 && state.board[i] !== state.solution[i]) {
      state.selectedCell = i;
      state.checkedCells.add(i);
      state.activeHint = { type: 'fix_error', cell: i };
      hintTitleEl.textContent = 'Conflict Detected';
      hintTextEl.textContent = `Row ${cellRow(i) + 1} Column ${cellCol(i) + 1} holds ${state.board[i]}, which conflicts with the puzzle's unique solution.`;
      hintApplyBtn.textContent = 'Clear Cell';
      hintApplyBtn.hidden = false;
      hintBoxEl.hidden = false;
      state.hintsUsed++;
      scheduleSave();
      render();
      return;
    }
  }

  // Convert current notes arrays to bitmasks
  const notesMask = new Uint16Array(81);
  for (let i = 0; i < 81; i++) {
    let m = 0;
    for (const d of state.notes[i]) m |= 1 << (d - 1);
    notesMask[i] = m;
  }

  let step = findNextLogicalStep(state.board, notesMask);
  if (!step) {
    // Retry using pure valid candidates in case user notes over-pruned
    step = findNextLogicalStep(state.board, null);
  }

  if (step) {
    state.selectedCell = step.cell;
    state.lockedDigit = 0;
    state.activeHint = step;
    hintTitleEl.textContent = step.technique;
    hintTextEl.textContent = step.explanation;
    hintApplyBtn.textContent = step.type === 'place' ? `Place ${step.digit}` : 'Eliminate';
    hintApplyBtn.hidden = false;
    hintBoxEl.hidden = false;
    state.hintsUsed++;
    scheduleSave();
    render();
  }
});

hintApplyBtn.addEventListener('click', () => {
  const hint = state.activeHint;
  if (!hint) return;
  pushUndo();

  if (hint.type === 'fix_error') {
    state.board[hint.cell] = 0;
    state.checkedCells.delete(hint.cell);
  } else if (hint.type === 'place') {
    state.board[hint.cell] = hint.digit;
    state.notes[hint.cell] = [];
    for (const p of PEERS[hint.cell]) {
      const idx = state.notes[p].indexOf(hint.digit);
      if (idx >= 0) state.notes[p].splice(idx, 1);
    }
  } else if (hint.type === 'eliminate') {
    // Ensure cells have valid candidates populated if they had no notes yet
    const valid = computeValidCandidates(state.board);
    for (const { cell, digit } of hint.elims) {
      if (state.notes[cell].length === 0) {
        const list = [];
        for (let d = 1; d <= 9; d++) {
          if (valid[cell] & (1 << (d - 1))) list.push(d);
        }
        state.notes[cell] = list;
      }
      const pos = state.notes[cell].indexOf(digit);
      if (pos >= 0) state.notes[cell].splice(pos, 1);
    }
  }

  clearHint();
  render();
  scheduleSave();
  checkVictory();
});

hintCloseBtn.addEventListener('click', () => {
  clearHint();
  render();
});

// Keyboard support
window.addEventListener('keydown', (e) => {
  if (state.paused || state.won) return;
  if (e.key >= '1' && e.key <= '9') {
    onDigitTap(Number(e.key));
  } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
    eraseBtn.click();
  } else if (e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'p') {
    pencilBtn.click();
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    performUndo();
  } else if (state.selectedCell >= 0 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    let r = cellRow(state.selectedCell);
    let c = cellCol(state.selectedCell);
    if (e.key === 'ArrowUp') r = (r + 8) % 9;
    if (e.key === 'ArrowDown') r = (r + 1) % 9;
    if (e.key === 'ArrowLeft') c = (c + 8) % 9;
    if (e.key === 'ArrowRight') c = (c + 1) % 9;
    state.selectedCell = r * 9 + c;
    state.lockedDigit = 0;
    render();
  }
});

// Rendering
function render() {
  levelBadgeEl.textContent = state.isDaily
    ? `Daily · ${capitalize(state.level)}`
    : capitalize(state.level);

  const selectedVal = state.selectedCell >= 0 ? state.board[state.selectedCell] : 0;
  const activeDigit = selectedVal > 0 ? selectedVal : state.lockedDigit;
  const selectedPeers = state.selectedCell >= 0 ? new Set(PEERS[state.selectedCell]) : null;
  const hintCell = state.activeHint ? state.activeHint.cell : -1;

  // Count placed digits
  const counts = Array.from({ length: 10 }, () => 0);
  for (let i = 0; i < 81; i++) {
    if (state.board[i] > 0) counts[state.board[i]]++;
  }

  for (let i = 0; i < 81; i++) {
    const el = cellEls[i];
    const val = state.board[i];
    const isGiven = state.given[i] !== 0;

    el.className = 'cell';
    if (isGiven) el.classList.add('given');
    else if (val !== 0) el.classList.add('user-val');

    if (i === state.selectedCell) el.classList.add('selected');
    else if (selectedPeers && selectedPeers.has(i)) el.classList.add('peer');

    if (activeDigit > 0 && val === activeDigit) el.classList.add('same-num');
    if (i === hintCell) el.classList.add('hint-target');

    const isMistake =
      !isGiven &&
      val !== 0 &&
      val !== state.solution[i] &&
      (state.autoMistakes || state.checkedCells.has(i));
    if (isMistake) el.classList.add('mistake');

    // A cell's name begins with what it shows (its digit, or Empty), then its row and column: a screen reader says the
    // digit first, and voice control finds the cell by the digit on it. Notes are spelled out at the end of the name, so
    // their small digits are hidden from screen readers, and a space after each keeps them apart as words, as in the name.
    const place = `row ${cellRow(i) + 1}, column ${cellCol(i) + 1}`;
    if (val !== 0) {
      el.textContent = String(val);
      el.setAttribute('aria-label', `${val}, ${place}`);
    } else if (state.notes[i].length > 0) {
      el.textContent = '';
      const grid = document.createElement('div');
      grid.className = 'notes-grid';
      grid.setAttribute('aria-hidden', 'true');
      const noteSet = new Set(state.notes[i]);
      const noted = [];
      for (let d = 1; d <= 9; d++) {
        const span = document.createElement('span');
        span.className = 'note-digit';
        if (noteSet.has(d)) {
          span.textContent = String(d);
          noted.push(d);
          if (activeDigit === d) span.classList.add('highlight-note');
        }
        grid.append(span, ' ');
      }
      el.appendChild(grid);
      el.setAttribute('aria-label', `Empty, ${place}, notes ${noted.join(' ')}`);
    } else {
      el.textContent = '';
      el.setAttribute('aria-label', `Empty, ${place}`);
    }
  }

  for (let d = 1; d <= 9; d++) {
    const { btn, remSpan } = numBtnEls[d - 1];
    const rem = Math.max(0, 9 - counts[d]);
    btn.classList.toggle('completed', rem === 0);
    btn.classList.toggle('active-digit', state.lockedDigit === d && state.selectedCell < 0);
    remSpan.textContent = rem > 0 ? String(rem) : '✓';
  }

  undoBtn.disabled = state.undoStack.length === 0;
  timerTextEl.textContent = formatTime(state.elapsedMs);
}

// Victory detection & stat recording
async function checkVictory() {
  for (let i = 0; i < 81; i++) {
    if (state.board[i] !== state.solution[i]) return;
  }

  state.won = true;
  clearHint();
  render();

  const finalMs = Math.round(state.elapsedMs);
  const completedRecord = {
    level: state.level,
    is_daily: state.isDaily,
    daily_date: state.dailyDate || '',
    elapsed_ms: finalMs,
    hints_used: state.hintsUsed,
    completed_at: new Date().toISOString(),
  };

  state.completedGames.unshift({ data: completedRecord });

  // Clear local active save
  try { localStorage.removeItem(LOCAL_SAVE_KEY); } catch {}

  // Save completed game record & remove active save record in Handroll
  try {
    await handroll.records.create('completed_game', completedRecord);
    if (state.saveRecordId && state.saveRecordVersion != null) {
      await handroll.records.remove(state.saveRecordId, state.saveRecordVersion);
      state.saveRecordId = null;
      state.saveRecordVersion = null;
    }
    noteSave();
  } catch (err) {
    console.error('Failed to record victory:', err);
    noteSave(err);
  }

  document.getElementById('win-title').textContent = state.isDaily ? 'Daily Solved!' : 'Puzzle Solved!';
  document.getElementById('win-level').textContent = capitalize(state.level);
  document.getElementById('win-time').textContent = formatTime(finalMs);
  document.getElementById('win-hints').textContent = String(state.hintsUsed);
  // A tap or an Enter meant for the board presses none of the result's buttons: they wait until the tapping stops.
  settle(document.getElementById('win-dialog'));
  document.getElementById('win-dialog').showModal();
}

// Persistence (Local + Handroll Records)
function buildSavePayload() {
  return {
    level: state.level,
    is_daily: state.isDaily,
    daily_date: state.dailyDate || '',
    given: state.given.slice(),
    solution: state.solution.slice(),
    board: state.board.slice(),
    notes: state.notes.map((a) => a.slice()),
    elapsed_ms: Math.round(state.elapsedMs),
    hints_used: state.hintsUsed,
  };
}

function persistLocalSave() {
  if (state.won || !state.given.some((v) => v > 0)) return;
  try {
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify({
      ...buildSavePayload(),
      saveRecordId: state.saveRecordId,
      saveRecordVersion: state.saveRecordVersion,
    }));
  } catch {}
}

// A line above the header tells what has not reached the server, as the guide's "Honest" rule asks: a save it refused,
// until a later save goes through, or saves still waiting on this device for a connection.
let saveError = '';
let unsentSaves = 0;
function showSaveStatus() {
  saveStatusEl.textContent = saveError ? `Not saved: ${saveError}` : unsentSaves > 0 ? 'Not synced yet' : '';
  saveStatusEl.hidden = !saveStatusEl.textContent;
}

// Called with no error when a save goes through or waits in the queue. A 409 means another device saved this game
// since; the server's words for it name record ids, so the line says it plainly.
function noteSave(err) {
  saveError = !err ? '' : err.status === 409 ? 'changed on another device' : err.message;
  showSaveStatus();
}

function scheduleSave() {
  persistLocalSave();
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(flushRemoteSave, 1200);
}

async function flushRemoteSave() {
  if (state.won || !state.given.some((v) => v > 0)) return;
  if (state.isSaving) {
    state.pendingSave = true;
    return;
  }
  state.isSaving = true;
  state.pendingSave = false;
  const payload = buildSavePayload();

  try {
    if (state.saveRecordId && state.saveRecordVersion != null) {
      const res = await handroll.records.update(state.saveRecordId, payload, state.saveRecordVersion);
      state.saveRecordVersion = res.record.version;
    } else {
      const res = await handroll.records.create('game_save', payload);
      state.saveRecordId = res.record.id;
      state.saveRecordVersion = res.record.version;
    }
    persistLocalSave();
    noteSave();
  } catch (err) {
    if (err.status === 409 && err.current) {
      state.saveRecordId = err.current.id;
      state.saveRecordVersion = err.current.version;
    }
    noteSave(err);
  } finally {
    state.isSaving = false;
    if (state.pendingSave) flushRemoteSave();
  }
}

// With no puzzle in progress (the first open, or an open after the last one was solved) the board, its tools, the timer
// and the level have nothing to show, so the empty state takes their place until a puzzle starts.
function showEmpty(empty) {
  emptyEl.hidden = !empty;
  for (const el of [boardEl, toolsEl, numpadEl, timerBtn, levelBadgeEl]) el.hidden = empty;
}

function hydrateGame(data, recordMeta = null) {
  showEmpty(false);
  state.level = data.level;
  state.isDaily = Boolean(data.is_daily);
  state.dailyDate = data.daily_date || '';
  state.given = data.given.slice();
  state.solution = data.solution.slice();
  state.board = data.board.slice();
  state.notes = data.notes.map((a) => a.slice());
  state.elapsedMs = data.elapsed_ms || 0;
  state.hintsUsed = data.hints_used || 0;
  state.selectedCell = -1;
  state.lockedDigit = 0;
  state.checkedCells.clear();
  state.undoStack = [];
  state.paused = false;
  state.won = false;
  clearHint();
  pauseOverlayEl.hidden = true;
  showTimerIcon(false);
  lastTick = performance.now();

  if (recordMeta) {
    state.saveRecordId = recordMeta.id;
    state.saveRecordVersion = recordMeta.version;
  }
  render();
}

async function startNewGame(level, isDaily = false) {
  generatingMsg.textContent = isDaily
    ? 'Preparing today’s daily puzzle…'
    : `Crafting ${level} logic puzzle…`;
  generatingOverlay.hidden = false;

  // Yield so spinner paints immediately
  await new Promise((r) => setTimeout(r, 40));

  const puzzle = isDaily ? generateDailyPuzzle(getTodayDateStr()) : generatePuzzle(level);
  hydrateGame({
    level: puzzle.level,
    is_daily: Boolean(puzzle.isDaily),
    daily_date: puzzle.dailyDate || '',
    given: puzzle.given,
    solution: puzzle.solution,
    board: puzzle.given.slice(),
    notes: Array.from({ length: 81 }, () => []),
    elapsed_ms: 0,
    hints_used: 0,
  });

  generatingOverlay.hidden = true;
  scheduleSave();
}

// Statistics computation
function computeStats() {
  const levels = ['gentle', 'steady', 'hard', 'fiendish'];
  const summary = {};
  for (const lvl of levels) {
    summary[lvl] = { count: 0, best: null, totalMs: 0 };
  }

  const dailyDates = new Set();
  for (const rec of state.completedGames) {
    const d = rec.data;
    if (summary[d.level]) {
      summary[d.level].count++;
      summary[d.level].totalMs += d.elapsed_ms;
      if (summary[d.level].best === null || d.elapsed_ms < summary[d.level].best) {
        summary[d.level].best = d.elapsed_ms;
      }
    }
    if (d.is_daily && d.daily_date) {
      dailyDates.add(d.daily_date);
    }
  }

  // Calculate current daily streak (ending today or yesterday)
  let streak = 0;
  const cursor = new Date();
  const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  if (!dailyDates.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dailyDates.has(fmt(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { summary, streak, totalDaily: dailyDates.size };
}

function openStatsDialog() {
  const { summary, streak, totalDaily } = computeStats();
  document.getElementById('daily-streak-val').textContent = String(streak);
  document.getElementById('daily-sub').textContent = `${streak === 1 ? '1 day' : `${streak} days`} run · ${totalDaily} total solved`;

  const tbody = document.getElementById('stats-tbody');
  tbody.replaceChildren();
  for (const lvl of ['gentle', 'steady', 'hard', 'fiendish']) {
    const row = summary[lvl];
    const tr = document.createElement('tr');
    const tdLvl = document.createElement('td');
    tdLvl.textContent = capitalize(lvl);
    const tdCount = document.createElement('td');
    tdCount.textContent = String(row.count);
    const tdBest = document.createElement('td');
    tdBest.textContent = row.best !== null ? formatTime(row.best) : '—';
    const tdAvg = document.createElement('td');
    tdAvg.textContent = row.count > 0 ? formatTime(row.totalMs / row.count) : '—';
    tr.append(tdLvl, tdCount, tdBest, tdAvg);
    tbody.appendChild(tr);
  }

  document.getElementById('stats-dialog').showModal();
}

// Dialog wiring
document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.close).close();
  });
});

document.getElementById('new-game-btn').addEventListener('click', () => {
  document.getElementById('new-dialog').showModal();
});

document.getElementById('start-btn').addEventListener('click', () => startNewGame('gentle', false));

document.querySelectorAll('[data-level]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById('new-dialog').close();
    startNewGame(btn.dataset.level, false);
  });
});

document.getElementById('daily-btn').addEventListener('click', () => {
  const today = getTodayDateStr();
  if (state.isDaily && state.dailyDate === today && !state.won) {
    showTransientBanner('You are already playing today’s daily puzzle.');
    return;
  }
  startNewGame('steady', true);
});

document.getElementById('stats-btn').addEventListener('click', openStatsDialog);
document.getElementById('settings-btn').addEventListener('click', () => {
  document.getElementById('settings-dialog').showModal();
});

document.getElementById('win-new-btn').addEventListener('click', () => {
  document.getElementById('win-dialog').close();
  document.getElementById('new-dialog').showModal();
});

document.getElementById('auto-mistake-toggle').addEventListener('click', () => {
  state.autoMistakes = !state.autoMistakes;
  updateAutoMistakeToggleUI();
  savePrefs();
  render();
});

document.getElementById('auto-notes-btn').addEventListener('click', () => {
  if (state.paused || state.won) return;
  pushUndo();
  const valid = computeValidCandidates(state.board);
  for (let i = 0; i < 81; i++) {
    if (state.board[i] === 0) {
      const list = [];
      for (let d = 1; d <= 9; d++) {
        if (valid[i] & (1 << (d - 1))) list.push(d);
      }
      state.notes[i] = list;
    }
  }
  document.getElementById('settings-dialog').close();
  render();
  scheduleSave();
});

// Handroll lifecycle events
handroll.on('auth-required', () => {
  document.getElementById('auth-banner').hidden = false;
});
document.getElementById('signin-btn').addEventListener('click', () => location.assign('/install'));

// A save that waited in the queue and was then refused, and how many saves this device still holds to send.
handroll.on('write-failed', noteSave);
handroll.on('queue', ({ count }) => {
  unsentSaves = count;
  showSaveStatus();
});
handroll.queue.count().then((count) => {
  unsentSaves = count;
  showSaveStatus();
});

// Initial boot
async function init() {
  loadPrefs();

  // 1. Check local storage first for instant offline resume
  let restoredLocal = false;
  try {
    const raw = localStorage.getItem(LOCAL_SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.given) && parsed.given.length === 81) {
        hydrateGame(parsed, {
          id: parsed.saveRecordId || null,
          version: parsed.saveRecordVersion ?? null,
        });
        restoredLocal = true;
      }
    }
  } catch {}

  // 2. Sync with Handroll records
  try {
    const [savesRes, completedRes] = await Promise.all([
      handroll.records.list({ kind: 'game_save', limit: 5 }),
      handroll.records.list({ kind: 'completed_game', limit: 200 }),
    ]);

    state.completedGames = completedRes.records || [];

    if (savesRes.records && savesRes.records.length > 0) {
      const latest = savesRes.records[0];
      if (!restoredLocal || latest.id !== state.saveRecordId || latest.version > (state.saveRecordVersion ?? -1)) {
        hydrateGame(latest.data, { id: latest.id, version: latest.version });
        persistLocalSave();
        restoredLocal = true;
      }
    }
  } catch {
    // Offline on first load: fall through cleanly
  }

  if (!restoredLocal) {
    showEmpty(true);
  }
}

init();
