// Quicklime's simulation, in AssemblyScript: TypeScript's syntax, compiled to the WebAssembly in sim.wasm.js. The app runs that
// file and never this one, so after a change here, build it again. In an empty folder outside the app:
//
//   npm install typescript assemblyscript@=0.28.21
//   npx asc sim.ts -O3 --noAssert --runtime stub --enable simd --initialMemory 24 --maximumMemory 24 --zeroFilledMemory -o sim.wasm
//
// Then put `sha256sum sim.ts`, eight letters at a time, and `base64 -w0 sim.wasm` where sim.wasm.js has them. A test of Handroll's
// fails when the two files are not of the same source.
//
// The world is 208 by 288 cells in a grid of 256 by 320, so that a cell's column and row are bits of its number and a ring of
// wall all round makes every look at a neighbour safe. Everything is whole numbers, and chance comes from one generator that
// is part of the world: the same start and the same pours give the same world on every device. What a substance is and what two
// of them do is not here but in substances.js, which engine.js writes into the tables below.
//
// A tick looks only at chunks of 16 by 16 that are awake. A chunk falls asleep when nothing in it has changed for a moment, and
// a change in it or at its edge wakes it. When all are asleep, `step` gives 0 and the app stops its loop.

// ---- memory: where each table and field is, in bytes ----

export const PROPS: i32 = 0x1000; // i32[32][64]: a property of a substance, prop(HEAVY + k)
export const MATRIX: i32 = 0x3000; // u8[64][64]: the meeting of two substances, 0 for none, 128 more when they are the other way round
export const RULES: i32 = 0x4000; // i32[128][8]: a meeting
export const CARRY: i32 = 0x5000; // u8[64]: how well heat passes, 128 more for air
export const COLORS: i32 = 0x5100; // u32[64][16]: shades, as the bytes R, G, B and light
export const SEEN: i32 = 0x6100; // u8[256]: what has happened, for the book
export const NOISE: i32 = 0x6200; // i32[16]: how often each sound was made
const FLUX: i32 = 0x6400; // i16[256]
export const PIXELS: i32 = 0x7000; // u32[288][208]: the picture
export const MASK: i32 = 0x43000; // u8[320][256]: 1 where nothing may be poured
const MOVED: i32 = 0x57000; // u8[320][256]: 1 for a cell that has had its turn this tick
const HEAT: i32 = 0x6b000; // u8[320][256]: CARRY of what is there
const SHUT: i32 = 0x7f000; // i16[80][64]: -1 where the wind cannot go
const NEXT: i32 = 0x81800; // i16[80][64]
const STALE: i32 = 0x84000; // u8[320]: chunks to paint again
export const SHADES: i32 = 0x84200; // u8[256]: which of a substance's 16 shades a grain has
export const HERD: i32 = 0x84400; // i32[256][2]
// The state: all that the next tick depends on, in one piece, which engine.js copies for an undo.
export const STATE: i32 = 0x90000;
export const CELL: i32 = 0x90000; // u32[320][256]: substance, data, shade, speed: a byte each
export const TEMP: i32 = 0xe0000; // i16[320][256]: eighths of a degree from 20 °C
const PRESS: i32 = 0x108000; // i16[80][64]: pressure, one for every 4 by 4 cells
const WINDX: i32 = 0x10a800;
const WINDY: i32 = 0x10d000;
const AWAKE: i32 = 0x10f800; // u8[320]: ticks each chunk stays awake
const VARS: i32 = 0x110000; // i32[4]: chance, ticks, whether there is wind, how many cuts
const CUTS: i32 = 0x110010; // i32[1024]: where a solid cell went since the last look for loose pieces
export const STATE_END: i32 = 0x111010;
const PIECE: i32 = 0x112000; // i32[64]
const KNOWN: i32 = 0x113000; // u8[320][256]

// ---- the only ways to memory ----
// A test has these over typed arrays, and with them runs the rest of this file as JavaScript, to compare the two.

function cell(i: i32): i32 { return load<i32>(CELL + (i << 2)); }
function setCell(i: i32, v: i32): void { store<i32>(CELL + (i << 2), v); }
function temp(i: i32): i32 { return load<i16>(TEMP + (i << 1)); }
function setTemp(i: i32, v: i32): void { store<i16>(TEMP + (i << 1), v); }
function prop(n: i32): i32 { return load<i32>(PROPS + (n << 2)); }
function rule(n: i32): i32 { return load<i32>(RULES + (n << 2)); }
function matrix(n: i32): i32 { return load<u8>(MATRIX + n); }
function moved(i: i32): i32 { return load<u8>(MOVED + i); }
function setMoved(i: i32): void { store<u8>(MOVED + i, 1); }
function awake(c: i32): i32 { return load<u8>(AWAKE + c); }
function setAwake(c: i32, v: i32): void { store<u8>(AWAKE + c, v); store<u8>(STALE + c, 1); }
function press(a: i32): i32 { return load<i16>(PRESS + (a << 1)); }
function setPress(a: i32, v: i32): void { store<i16>(PRESS + (a << 1), v); }
function windX(a: i32): i32 { return load<i16>(WINDX + (a << 1)); }
function windY(a: i32): i32 { return load<i16>(WINDY + (a << 1)); }
function setShut(a: i32, v: i32): void { store<i16>(SHUT + (a << 1), v); }
function mark(n: i32): void { store<u8>(SEEN + n, 1); }
function noise(n: i32): void { store<i32>(NOISE + (n << 2), load<i32>(NOISE + (n << 2)) + 1); }
function mask(i: i32): i32 { return load<u8>(MASK + i); }
function stale(c: i32): i32 { return load<u8>(STALE + c); }
function setStale(c: i32, v: i32): void { store<u8>(STALE + c, v); }
function color(n: i32): i32 { return load<i32>(COLORS + (n << 2)); }
function setPixel(n: i32, v: i32): void { store<i32>(PIXELS + (n << 2), v); }
function setHerd(n: i32, v: i32, y: i32): void { store<i32>(HERD + (n << 3), v); store<i32>(HERD + (n << 3) + 4, y); }
function shades(n: i32): i32 { return load<u8>(SHADES + n); }
function carryAgain(i: i32): void { store<u8>(HEAT + i, load<u8>(CARRY + (cell(i) & 255))); }
function readVar(n: i32): i32 { return load<i32>(VARS + (n << 2)); }
function writeVar(n: i32, v: i32): void { store<i32>(VARS + (n << 2), v); }
function cutAt(n: i32): i32 { return load<i32>(CUTS + (n << 2)); }
function setCut(n: i32, v: i32): void { store<i32>(CUTS + (n << 2), v); }
function piece(n: i32): i32 { return load<i32>(PIECE + (n << 2)); }
function setPiece(n: i32, v: i32): void { store<i32>(PIECE + (n << 2), v); }
function known(i: i32): i32 { return load<u8>(KNOWN + i); }
function setKnown(i: i32): void { store<u8>(KNOWN + i, 1); }
function clearKnown(): void { memory.fill(KNOWN, 0, 0x14000); }
function clearMoved(): void { memory.fill(MOVED, 0, 0x14000); }
function clearAll(): void { memory.fill(STATE, 0, STATE_END - STATE); }

// ---- the substances by number, as in substances.js ----

const AIR: i32 = 0, WALL: i32 = 1, STONE: i32 = 2, LIMESTONE: i32 = 3, WOOD: i32 = 4, ICE: i32 = 7, GOLD: i32 = 8;
const FUSE: i32 = 9, BATTERY: i32 = 10, ECHO: i32 = 11, DRAIN: i32 = 12, SOIL: i32 = 14, SALT: i32 = 15, COAL: i32 = 16;
const ASH: i32 = 17, GUNPOWDER: i32 = 19, THERMITE: i32 = 20, SEED: i32 = 23, WATER: i32 = 24, BRINE: i32 = 25;
const OIL: i32 = 26, MORTAR: i32 = 28, MOLTEN_METAL: i32 = 31, MERCURY: i32 = 32, NITRO: i32 = 33, CRYO: i32 = 34;
const STEAM: i32 = 35, SMOKE: i32 = 36, HYDROGEN: i32 = 37, CARBON: i32 = 38, FIRE: i32 = 39, SPARK: i32 = 40;
const PLANT: i32 = 41, BLOOM: i32 = 42, SLIME: i32 = 43, ANT: i32 = 44, BEE: i32 = 45, FISH: i32 = 46;

// Forms.
const SOLID: i32 = 1, GRAIN: i32 = 2, LIQUID: i32 = 3, GAS: i32 = 4, CREATURE: i32 = 5;

// The properties, each 64 long.
const FORM: i32 = 0, HEAVY: i32 = 64, FLOW: i32 = 128, HOT: i32 = 192, HOT_TO: i32 = 256, HOT_MARK: i32 = 320, COLD: i32 = 384;
const COLD_TO: i32 = 448, COLD_MARK: i32 = 512, IGNITE: i32 = 576, FLAME: i32 = 640, LASTS: i32 = 704, ASHES: i32 = 768;
const BURN_MARK: i32 = 832, BREAK: i32 = 896, BREAK_TO: i32 = 960, BREAK_MARK: i32 = 1024, START: i32 = 1088, FILL: i32 = 1152;
const WIRE: i32 = 1216, SOCIAL: i32 = 1280;

// The sounds.
const HISS: i32 = 0, CRACK: i32 = 2, BANG: i32 = 4, BURN: i32 = 5, SPLASH: i32 = 6, ZAP: i32 = 7, GROW: i32 = 8;

const DOWN: i32 = 256;
/** Ticks a chunk stays awake after the last change in it. */
const HOLD: i32 = 24;
/** Eighths of a degree. */
const DEG: i32 = 8;

let chance: i32 = 1;
let ticks: i32 = 0;
let wind: i32 = 0;

/** The next number of the generator (xorshift, 32 bits). */
function rand(): i32 {
  chance ^= chance << 13;
  chance ^= chance >>> 17;
  chance ^= chance << 5;
  return chance;
}

/** Wakes the chunk of a cell, and the ones beside it when the cell is at its edge. */
function wake(i: i32): void {
  const c = ((i >> 12) << 4) | ((i >> 4) & 15);
  setAwake(c, HOLD);
  const x = i & 15;
  const y = (i >> 8) & 15;
  const dx = x == 0 ? -1 : x == 15 ? 1 : 0;
  const dy = y == 0 ? -16 : y == 15 ? 16 : 0;
  if (dx != 0) setAwake(c + dx, HOLD);
  if (dy != 0) {
    setAwake(c + dy, HOLD);
    if (dx != 0) setAwake(c + dx + dy, HOLD);
  }
}

function form(k: i32): i32 { return prop(FORM + k); }
/** Whether anything falls straight through: air or a gas. */
function thin(k: i32): boolean { return k == AIR || form(k) == GAS; }
/** The place of the pressure over a cell. */
function over(i: i32): i32 { return ((i >> 10) << 6) | ((i >> 2) & 63); }

function push(i: i32, by: i32): void {
  if (by == 0) return;
  const a = over(i);
  let p = press(a) + by;
  if (p > 24000) p = 24000;
  if (p < -12000) p = -12000;
  setPress(a, p);
  wind = 1;
}

/** Trades two cells, their heat with them. `speed` is what `i`'s has at its new place. */
function swap(i: i32, j: i32, speed: i32): void {
  const a = cell(i);
  const b = cell(j);
  setCell(i, b);
  setCell(j, (a & 0xffffff) | (speed << 24));
  const t = temp(i);
  setTemp(i, temp(j));
  setTemp(j, t);
  setMoved(j);
  if ((b & 255) != AIR) setMoved(i);
  wake(i);
  wake(j);
}

/** The data a new cell starts with: how long a gas lasts, how far a plant grows. */
function born(k: i32): i32 {
  if (k == FIRE) return 18 + (rand() & 31);
  if (k == SMOKE) return 90 + (rand() & 127);
  if (k == HYDROGEN || k == CARBON) return 255;
  if (k == SPARK) return 5;
  if (k == BEE) return 1 << 4;
  if (k == ANT || k == FISH) return (rand() & 1) << 3;
  return 0;
}

/** Makes a cell something else, at a temperature it can have. */
function become(i: i32, k: i32, t: i32): void {
  if (piecemeal(cell(i) & 255) && prop(FORM + k) != SOLID) {
    const n = readVar(3);
    if (n < 1024) {
      setCut(n, i);
      writeVar(3, n + 1);
    }
  }
  setCell(i, k | (born(k) << 8) | ((rand() & 255) << 16));
  if (t > prop(HOT + k)) t = prop(HOT + k) - DEG;
  if (t < prop(COLD + k)) t = prop(COLD + k) + DEG;
  setTemp(i, t);
  setMoved(i);
  wake(i);
}

/** What comes down when the last thing that held it is gone. */
function piecemeal(k: i32): boolean { return k == WOOD || k == ICE || k == LIMESTONE || k == STONE; }

/** The most cells a loose piece has. A larger one hangs where it is, and so does all that was drawn and never cut. */
const SCRAP: i32 = 60;

/**
 * Looks round every place where a solid cell went for a small piece that nothing holds any more, and lets it fall: a cell of
 * a solid that has a speed is on its way down.
 */
function loosen(): void {
  const cuts = readVar(3);
  if (cuts == 0) return;
  writeVar(3, 0);
  clearKnown();
  for (let n = 0; n < cuts; n++) for (let s = 0; s < 4; s++) follow(cutAt(n) + side(s));
}

function follow(from: i32): void {
  if (known(from) != 0 || !piecemeal(cell(from) & 255)) return;
  let count = 1;
  let held = false;
  setPiece(0, from);
  setKnown(from);
  for (let n = 0; n < count; n++) {
    const i = piece(n);
    for (let s = 0; s < 4; s++) {
      const j = i + side(s);
      const k = cell(j) & 255;
      if (piecemeal(k)) {
        if (known(j) != 0) {
          // Its own, or of a larger piece that was given up on.
          if (!own(j, count)) held = true;
          continue;
        }
        if (count == SCRAP) {
          held = true;
          continue;
        }
        setKnown(j);
        setPiece(count++, j);
      } else if (form(k) == SOLID || (s == 2 && !thin(k))) held = true;
    }
  }
  if (held) return;
  for (let n = 0; n < count; n++) {
    setCell(piece(n), (cell(piece(n)) & 0xffffff) | (4 << 24));
    wake(piece(n));
  }
}

function own(j: i32, count: i32): boolean {
  for (let n = 0; n < count; n++) if (piece(n) == j) return true;
  return false;
}

function setData(i: i32, data: i32): void { setCell(i, (cell(i) & ~0xff00) | (data << 8)); }

/** One of the four sides, by 0 to 3. */
function side(n: i32): i32 { return n == 0 ? -1 : n == 1 ? 1 : n == 2 ? DOWN : -DOWN; }

/** A side of a cell that is air or fire, or 0: where a burning thing breathes. */
function breath(i: i32): i32 {
  const from = rand() & 3;
  for (let n = 0; n < 4; n++) {
    const j = i + side((from + n) & 3);
    const k = cell(j) & 255;
    if (k == AIR || k == FIRE || k == SMOKE || k == HYDROGEN) return j;
  }
  return 0;
}

// ---- heat, flames and blasts ----

function warm(i: i32, k: i32, t: i32): void {
  wake(i);
  const m = prop(HOT_MARK + k);
  if (k == WATER || k == BRINE) {
    // Boiling takes heat: from the cell, and from what is under it.
    if ((rand() & 7) != 0) return;
    const under = i + DOWN;
    if (temp(under) > 110 * DEG) setTemp(under, temp(under) - 50 * DEG);
    push(i, 300);
    if (k == BRINE && (rand() & 3) == 0) {
      mark(144);
      become(i, SALT, 0);
    } else become(i, STEAM, t);
    noise(HISS);
  } else if (k == MERCURY && ((cell(i) >> 8) & 15) == 1) {
    mark(143);
    become(i, GOLD, t);
  } else if (k == LIMESTONE) {
    if ((rand() & 31) != 0) return;
    const j = breath(i);
    become(i, prop(HOT_TO + k), t);
    if (j != 0) become(j, CARBON, t >> 1);
  } else if (k == CRYO) {
    // It takes heat from what it lies on for a while before it is gone.
    if ((rand() & 7) != 0) return setTemp(i, -190 * DEG);
    push(i, 40);
    become(i, AIR, -120 * DEG);
  } else {
    become(i, prop(HOT_TO + k), t);
  }
  if (m != 0) mark(m);
}

function chill(i: i32, k: i32, t: i32): void {
  // What is falling does not set in the air.
  if (form(k) == LIQUID && k != WATER && ((cell(i) >>> 24) != 0 || thin(cell(i + DOWN) & 255))) return liquid(i, k, cell(i));
  const m = prop(COLD_MARK + k);
  if (m != 0) mark(m);
  if (k == STEAM) {
    if ((rand() & 15) != 0) return wake(i);
    push(i, -120);
  }
  become(i, prop(COLD_TO + k), t);
}

function bang(i: i32, k: i32): void {
  noise(BANG);
  if (k == GUNPOWDER) {
    mark(139);
    push(i, 1500);
    become(i, FIRE, 1300 * DEG);
  } else {
    mark(140);
    push(i, 5200);
    become(i, FIRE, 1800 * DEG);
  }
  for (let n = 0; n < 4; n++) {
    const j = i + side(n);
    if ((cell(j) & 255) == k) {
      setData(j, 1);
      wake(j);
    }
  }
}

/** Whether a cell is fuel that has caught: it keeps how much is left in its data. */
function lit(k: i32, data: i32): boolean { return data != 0 && (k == WOOD || k == COAL || k == OIL || k == FUSE || k == THERMITE); }

/** A thing that burns and is hot enough, or is alight. True when the cell is gone or has had its turn. */
function burn(i: i32, k: i32, c: i32, t: i32): boolean {
  wake(i);
  let data = (c >> 8) & 255;
  const flame = prop(FLAME + k);
  const m = prop(BURN_MARK + k);
  if (!lit(k, 1)) {
    // Something small or alive goes at once, and what it lies on or hangs from next.
    kindle(i + side(rand() & 3));
    kindle(i + side(rand() & 3));
    mark(m);
    noise(BURN);
    if ((rand() & 7) == 0 && prop(ASHES + k) != AIR) become(i, ASH, flame);
    else {
      become(i, FIRE, flame);
      setData(i, prop(LASTS + k));
    }
    return true;
  }
  const air = breath(i);
  // These two bring their own, and nothing puts them out.
  const oxygen = k == THERMITE || k == FUSE;
  if (data == 0) {
    if (air == 0 && !oxygen) {
      if (k == WOOD && t > 300 * DEG && (rand() & 255) == 0) {
        mark(142);
        become(i, COAL, 260 * DEG);
        return true;
      }
      return false;
    }
    data = prop(LASTS + k);
    mark(m);
  }
  // What it lies beside can put it out.
  const j = i + side(rand() & 3);
  const n = cell(j) & 255;
  if (!oxygen && (n == WATER || n == BRINE || n == CARBON)) {
    if (n != CARBON) {
      become(j, STEAM, 110 * DEG);
      noise(HISS);
    }
    // It soaks in a little, or the heat inside would light it again.
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++) {
        const near = i + y * DOWN + x;
        if ((cell(near) & 255) != k) continue;
        setData(near, 0);
        setTemp(near, 60 * DEG);
      }
    return true;
  }
  if (air == 0 && !oxygen) {
    if ((rand() & 15) == 0) {
      mark(147);
      setData(i, 0);
      setTemp(i, prop(IGNITE + k) - 30 * DEG);
      return false;
    }
  } else if ((rand() & 3) == 0 && (cell(air) & 255) == AIR && air != 0) become(air, FIRE, flame);
  setTemp(i, t + ((flame - t) >> 3));
  // It passes the flame on to what it touches: a fuse to the next of its line at once.
  if (k == FUSE) for (let s = 0; s < 4; s++) kindle(i + side(s));
  else if ((rand() & 15) == 0) kindle(j);
  if ((rand() & 3) == 0) {
    noise(BURN);
    if (--data == 0) {
      const ash = prop(ASHES + k);
      if (ash == MOLTEN_METAL) become(i, (rand() & 3) != 0 ? ash : SMOKE, flame);
      else if (ash != AIR && (rand() & 1) != 0) become(i, ash, flame >> 1);
      else become(i, SMOKE, flame >> 1);
      return true;
    }
  }
  setData(i, data);
  return false;
}

/** Heats a cell enough to catch, when it is something that does. */
function kindle(j: i32): void {
  const k = cell(j) & 255;
  let at = prop(IGNITE + k);
  if (k == GUNPOWDER || k == NITRO) at = 220 * DEG;
  if (k == HYDROGEN) at = 420 * DEG;
  if (k == THERMITE || at == 0 || at > 5000 * DEG) return;
  if (temp(j) < at + 20 * DEG) setTemp(j, at + 20 * DEG);
  wake(j);
}

function fire(i: i32, c: i32, t: i32): boolean {
  wake(i);
  const data = (c >> 8) & 255;
  const j = i + side(rand() & 3);
  if ((rand() & 3) != 0) kindle(j);
  if (data <= 1) {
    if ((rand() & 3) == 0) become(i, SMOKE, t >> 2);
    else become(i, AIR, t >> 1);
    return true;
  }
  setData(i, data - 1);
  setTemp(i, t - (t >> 6));
  return false;
}

// ---- sparks ----

const LIVE: i32 = 8;

/** Gives a cell a charge, when it carries one and has none. */
function charge(j: i32): boolean {
  const c = cell(j);
  if (prop(WIRE + (c & 255)) == 0 || (c >> 12 & 15) != 0) return false;
  setCell(j, (c & ~0xf000) | (LIVE << 12));
  setMoved(j);
  wake(j);
  return true;
}

function current(i: i32, k: i32, c: i32): void {
  const left = (c >> 12) & 15;
  wake(i);
  if (left == LIVE) {
    mark(137);
    if ((rand() & 7) == 0) noise(ZAP);
    for (let n = 0; n < 4; n++) {
      const j = i + side(n);
      if (!charge(j)) kindle(j);
    }
    setTemp(i, temp(i) + 3 * DEG);
    if (k == BRINE && (rand() & 31) == 0) {
      mark(138);
      become(i, HYDROGEN, 0);
      return;
    }
  }
  setCell(i, (cell(i) & ~0xf000) | ((left - 1) << 12));
}

function spark(i: i32, c: i32): void {
  wake(i);
  for (let n = 0; n < 4; n++) {
    const j = i + side(n);
    if (charge(j)) {
      become(i, AIR, 40 * DEG);
      return;
    }
    kindle(j);
  }
  const data = (c >> 8) & 255;
  if (data <= 1) become(i, AIR, 40 * DEG);
  else setData(i, data - 1);
}

// ---- moving ----

/** Whether something this heavy may take the place of `k` by sinking or spreading. */
function gives(k: i32, heavy: i32): boolean {
  const f = form(k);
  return (f == 0 || f == LIQUID || f == GAS) && prop(HEAVY + k) < heavy;
}

/** Falls, faster the longer it falls. True when it moved. */
function fall(i: i32, k: i32, c: i32, most: i32): boolean {
  const under = cell(i + DOWN) & 255;
  if (!thin(under) || prop(HEAVY + under) >= prop(HEAVY + k)) return false;
  let speed = (c >>> 24) + 1;
  if (speed > most) speed = most;
  let j = i + DOWN;
  for (let n = speed >> 2; n > 0; n--) {
    if (!thin(cell(j + DOWN) & 255)) break;
    j += DOWN;
  }
  // A stream widens as it falls, and lands as a heap and not as a pole.
  if (speed > 13) {
    const r = rand();
    const d = (r & 7) == 0 ? 1 : (r & 7) == 1 ? -1 : 0;
    if (d != 0 && (cell(j + d) & 255) == AIR && (cell(j + d - DOWN) & 255) == AIR) j += d;
  }
  swap(i, j, speed);
  return true;
}

/** Lands: gives back how hard, and forgets it. */
function land(i: i32, c: i32): i32 {
  const speed = c >>> 24;
  if (speed != 0) {
    setCell(i, c & 0xffffff);
    wake(i);
  }
  return speed;
}

/** Carried by a strong wind, the lighter the sooner. True when it moved. */
function blown(i: i32, k: i32): boolean {
  const a = over(i);
  const x = windX(a);
  const y = windY(a);
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  const most = ax > ay ? ax : ay;
  const heavy = prop(HEAVY + k);
  if (most <= heavy * 3) return false;
  wake(i);
  if ((rand() & 1023) > most) return false;
  const j = i + ((rand() & 1023) * most < ax << 10 ? (x < 0 ? -1 : 1) : 0) + ((rand() & 1023) * most < ay << 10 ? (y < 0 ? -DOWN : DOWN) : 0);
  if (j == i) return false;
  const n = cell(j) & 255;
  if (!thin(n) && !(form(n) == LIQUID && prop(HEAVY + n) <= heavy)) return false;
  let to = j;
  const step = j - i;
  for (let s = most >> 9; s > 0; s--) {
    if (!thin(cell(to + step) & 255)) break;
    to += step;
  }
  swap(i, to, 0);
  return true;
}

/** Down to one side, and on down the slope from there, so that a steep heap slumps at once and not a grain at a time. */
function slide(i: i32, d: i32): void {
  let j = i + d + DOWN;
  if (thin(cell(j) & 255))
    for (let n = 0; n < 14; n++) {
      if (thin(cell(j + DOWN) & 255)) j += DOWN;
      else if (thin(cell(j + d) & 255) && thin(cell(j + d + DOWN) & 255)) j += d + DOWN;
      else break;
    }
  swap(i, j, 8);
}

/** Leaves the edge of a column that sinks by a cell. True when it did. */
function shed(i: i32): boolean {
  if (!thin(cell(i + DOWN) & 255) || thin(cell(i + DOWN * 2) & 255)) return false;
  const d = (rand() & 1) != 0 ? 1 : -1;
  if (!thin(cell(i + d) & 255) || !thin(cell(i + d + DOWN) & 255) || thin(cell(i - d) & 255)) return false;
  slide(i, d);
  return true;
}

function grain(i: i32, k: i32, c: i32): void {
  // In a column that only sinks a cell because one below it left, a grain at the edge still slides off.
  if (shed(i)) return;
  if (fall(i, k, c, 28)) return;
  const heavy = prop(HEAVY + k);
  const under = cell(i + DOWN) & 255;
  if (gives(under, heavy)) {
    if ((rand() & 3) != 0) {
      if ((c >>> 24) > 10) noise(SPLASH);
      swap(i, i + DOWN, 0);
    } else wake(i);
    return;
  }
  const hard = land(i, c);
  if (hard == 0 && (rand() & 15) >= prop(FLOW + k)) {
    // It could slide, and may at its next turn.
    if (gives(cell(i + DOWN - 1) & 255, heavy) || gives(cell(i + DOWN + 1) & 255, heavy)) wake(i);
    return;
  }
  const d = (rand() & 1) != 0 ? 1 : -1;
  // What slides off a steep heap is already falling, and what lands hard is thrown a little aside.
  if (gives(cell(i + d) & 255, heavy) && gives(cell(i + d + DOWN) & 255, heavy)) slide(i, d);
  else if (gives(cell(i - d) & 255, heavy) && gives(cell(i - d + DOWN) & 255, heavy)) slide(i, -d);
  else if (hard > 9 && thin(cell(i + d) & 255)) {
    let to = i + d;
    for (let n = hard >> 3; n > 0 && thin(cell(to + d) & 255); n--) to += d;
    swap(i, to, 0);
  }
}

/** Looks along the surface for a place to fall into, and gives how far to flow towards it: 0 when it is level. */
function level(i: i32, d: i32, heavy: i32, flow: i32): i32 {
  const reach = flow > 1 ? 208 : 40;
  let j = i;
  for (let n = 1; n <= reach; n++) {
    j += d;
    if (!gives(cell(j) & 255, heavy)) return 0;
    if (gives(cell(j + DOWN) & 255, heavy)) return n < flow ? n : flow;
    // Over the edge, where what went before is still falling: that is no floor.
    if (thin(cell(j + DOWN * 2) & 255)) return 0;
  }
  return 0;
}

function liquid(i: i32, k: i32, c: i32): void {
  const flow = prop(FLOW + k);
  if (k == NITRO && (c >>> 24) > 17 && !thin(cell(i + DOWN) & 255)) return bang(i, k);
  if (flow > 1 && shed(i)) return;
  if (fall(i, k, c, flow == 1 ? 18 : 28)) return;
  // A thick one spreads every other tick.
  if (flow == 1 && (ticks & 1) != 0) return wake(i);
  const heavy = prop(HEAVY + k);
  const under = cell(i + DOWN) & 255;
  if (gives(under, heavy)) {
    if ((rand() & 1) != 0) swap(i, i + DOWN, 0);
    else wake(i);
    return;
  }
  if (land(i, c) > 12 && (rand() & 7) == 0) noise(SPLASH);
  // Most of a pool ends here: something as heavy on both sides.
  const l = gives(cell(i - 1) & 255, heavy);
  const r = gives(cell(i + 1) & 255, heavy);
  if (!l && !r) return;
  let d = ((c >> 16) & 1) != 0 ? 1 : -1;
  if (l && r && (rand() & 63) == 0) setCell(i, cell(i) ^ 0x10000);
  if (d > 0 ? !r : !l) d = -d;
  let far = level(i, d, heavy, flow);
  if (far == 0) {
    d = -d;
    if (d > 0 ? r : l) far = level(i, d, heavy, flow);
    if (far == 0) return;
  }
  let j = i + d * far;
  if (gives(cell(j + DOWN) & 255, heavy)) j += DOWN;
  swap(i, j, 0);
}

function gas(i: i32, k: i32): void {
  wake(i);
  const heavy = prop(HEAVY + k);
  const r = rand();
  const n = r & 7;
  const to = heavy > 30 ? DOWN : -DOWN;
  const d = (r & 8) != 0 ? 1 : -1;
  const j = n < 3 ? i + to : n < 5 ? i + to + d : n == 5 ? i - to : i + d;
  const there = cell(j) & 255;
  if (there == k) return;
  const h = prop(HEAVY + there);
  const f = form(there);
  if (f != 0 && f != LIQUID && f != GAS) return;
  // Up past what is heavier, down past what is lighter, sideways or against its weight only through air.
  if (n < 5 ? (to < 0 ? h > heavy : h < heavy) : there == AIR) swap(i, j, 0);
}

// ---- things with a mind of their own ----

function soil(i: i32, c: i32): void {
  const wet = (c >> 8) & 255;
  const j = i + side(rand() & 3);
  const b = cell(j);
  const n = b & 255;
  if (n == WATER && wet < 3) {
    wake(i);
    if ((rand() & 3) != 0) return;
    mark(146);
    setData(i, wet + 1);
    become(j, AIR, temp(j));
  } else if (n == SOIL && ((b >> 8) & 255) < (j == i + DOWN ? (wet > 1 ? 3 : 0) : wet - 1)) {
    setData(i, wet - 1);
    setData(j, ((b >> 8) & 255) + 1);
    wake(i);
  } else if (wet > 0 && temp(i) > 60 * DEG && (rand() & 63) == 0) setData(i, wet - 1);
}

function seed(i: i32): void {
  const j = i + (((rand() & 3) - 1) | 0) + DOWN;
  const b = cell(j);
  if ((b & 255) != SOIL || ((b >> 8) & 255) == 0 || !thin(cell(i - DOWN) & 255)) return;
  wake(i);
  if ((rand() & 31) != 0) return;
  mark(128);
  noise(GROW);
  setData(j, ((b >> 8) & 255) - 1);
  become(i, PLANT, temp(i));
  setData(i, 22 + (rand() & 31));
}

function plant(i: i32, c: i32): void {
  const left = (c >> 8) & 255;
  if (left == 0) return;
  wake(i);
  if ((rand() & 7) != 0) return;
  const r = rand();
  const j = i - DOWN + ((r & 3) == 0 ? -1 : (r & 3) == 1 ? 1 : 0);
  const n = cell(j) & 255;
  if (!thin(n) && n != WATER) {
    if ((rand() & 7) == 0) setData(i, 0);
    return;
  }
  setData(i, 0);
  if (left == 1) {
    mark(129);
    noise(GROW);
    become(j, BLOOM, temp(i));
    // A flower and not a dot: a petal on every side there is room.
    for (let n = 0; n < 4; n++) if ((cell(j + side(n)) & 255) == AIR) become(j + side(n), BLOOM, temp(i));
    return;
  }
  become(j, PLANT, temp(i));
  setData(j, left - 1);
  if (left > 6 && (r & 0x500) == 0) {
    const b = i + ((r & 16) != 0 ? 1 : -1);
    if ((cell(b) & 255) == AIR) {
      become(b, PLANT, temp(i));
      setData(b, 2 + (left >> 2));
    }
  }
}

function mortar(i: i32): boolean {
  wake(i);
  const stony = cell(i + side(rand() & 3)) & 255;
  const by = stony == LIMESTONE || stony == STONE ? 255 : 1023;
  if ((rand() & by) != 0) return false;
  mark(145);
  become(i, LIMESTONE, temp(i));
  return true;
}

function echo(i: i32, c: i32): void {
  const kept = (c >> 8) & 255;
  const j = i + side(rand() & 3);
  const b = cell(j);
  const n = b & 255;
  if (kept == 0) {
    if (n == ECHO) {
      const theirs = (b >> 8) & 255;
      if (theirs != 0) {
        setData(i, theirs);
        wake(i);
      } else wakeIfNear(i);
    } else if (n > WALL && n != DRAIN) {
      setData(i, n);
      wake(i);
    }
    return;
  }
  wake(i);
  if (n == AIR && (rand() & 7) == 0) become(j, kept, prop(START + kept));
}

/** An echo with nothing to repeat sleeps unless the one beside it has woken. */
function wakeIfNear(i: i32): void {
  for (let n = 0; n < 4; n++) {
    const b = cell(i + side(n));
    if ((b & 255) == ECHO && ((b >> 8) & 255) != 0) wake(i);
  }
}

function drain(i: i32): void {
  for (let n = 0; n < 4; n++) {
    const j = i + side(n);
    const k = cell(j) & 255;
    if (k != AIR && form(k) != SOLID) become(j, AIR, 0);
  }
}

function battery(i: i32): void {
  for (let n = 0; n < 4; n++) {
    const j = i + side(n);
    if (prop(WIRE + (cell(j) & 255)) == 0) continue;
    wake(i);
    if ((ticks & 31) == 0) charge(j);
  }
}

/** Another of the same in the place of what was eaten, when this one has eaten enough. */
function eat(i: i32, j: i32, k: i32, c: i32, sign: i32): void {
  mark(sign);
  let fed = ((c >> 8) & 7) + 1;
  become(j, k == FISH ? WATER : AIR, temp(i));
  if (fed == 3) {
    fed = 0;
    mark(sign + 1);
    become(j, k, temp(i));
  }
  setCell(i, (cell(i) & ~0x700) | (fed << 8));
  noise(GROW);
}

/** Ants and fish count the time they cannot breathe in the upper half of their data. True when that was the end. */
function choke(i: i32, c: i32, k: i32): boolean {
  const long = ((c >> 12) & 15) + 1;
  if (long < 15) {
    setCell(i, (c & ~0xf000) | (long << 12));
    return false;
  }
  mark(k == FISH ? 136 : 148);
  become(i, k == FISH ? SOIL : AIR, temp(i));
  return true;
}

function ant(i: i32, c: i32): void {
  wake(i);
  const r = rand();
  if ((r & 1) != 0) return;
  const d = ((c >> 11) & 1) != 0 ? 1 : -1;
  const under = cell(i + DOWN) & 255;
  const ahead = cell(i + d) & 255;
  const above = cell(i - DOWN) & 255;
  if (form(under) == LIQUID || form(above) == LIQUID) {
    if ((r & 0xf0) == 0 && choke(i, c, ANT)) return;
    c = cell(i);
  } else if ((c & 0xf000) != 0) setCell(i, (c = c & ~0xf000));
  // What it can reach to eat.
  const j = i + ((r >> 8) % 3) - 1 + (((r >> 12) & 3) - 1 < 2 ? (((r >> 12) & 3) - 1) * DOWN : 0);
  const food = cell(j) & 255;
  if (food == SEED || food == BLOOM || (food == PLANT && (r & 0x70000) == 0)) return eat(i, j, ANT, c, 132);
  const holds = form(ahead) == SOLID || form(cell(i - d) & 255) == SOLID;
  if (gives(under, 130) && !holds) return swap(i, i + DOWN, 0);
  if ((r & 0x3f00000) == 0) return setCell(i, c ^ 0x800);
  if (gives(ahead, 130)) {
    // Over an edge it goes down the side.
    swap(i, i + d, 0);
  } else if (form(ahead) == GRAIN) {
    if ((r & 0x700) == 0) swap(i, i + d, 0);
  } else if (form(under) == GRAIN && (r & 0xf00) == 0) swap(i, i + DOWN, 0);
  else if (thin(above) && thin(cell(i - DOWN + d) & 255)) swap(i, i - DOWN + d, 0);
  else if (form(ahead) == SOLID && gives(above, 130)) swap(i, i - DOWN, 0);
  else setCell(i, c ^ 0x800);
}

function bee(i: i32, c: i32): void {
  wake(i);
  const r = rand();
  const near = i + side(r & 3);
  const n = cell(near) & 255;
  if ((c & 0x800) != 0) {
    // Asleep: it drops, and wakes in its own time.
    if (thin(cell(i + DOWN) & 255)) swap(i, i + DOWN, 0);
    else if ((r & 0x3ff0) == 0) setCell(i, c & ~0x800);
    return;
  }
  if (n == SMOKE || temp(i) < 2 * DEG - 20 * DEG) {
    mark(131);
    return setCell(i, c | 0x800);
  }
  if (form(n) == LIQUID && (r & 0x70) == 0) return become(i, AIR, temp(i));
  if (n == BLOOM && (r & 0xf0) == 0) {
    mark(130);
    noise(GROW);
    if ((r & 0x300) == 0) become(near, PLANT, temp(near));
    const at = i + DOWN;
    if ((cell(at) & 255) == AIR) become(at, SEED, temp(at));
    return;
  }
  if ((r & 1) != 0) return;
  // It keeps off the ground.
  if ((r & 0x3000000) == 0 && !thin(cell(i + 14 * DOWN) & 255)) setCell(i, (c = (c & ~0xf000) | (((r >> 4) & 1) << 13)));
  // Now and then it looks about, and turns to a bloom it sees.
  let to = (c >> 12) & 15;
  if ((r & 0xe) == 0) {
    const dx = ((r >> 8) & 63) - 32;
    const dy = ((r >> 14) & 63) - 32;
    const x = (i & 255) + dx;
    const y = (i >> 8) + dy;
    if (x > 15 && x < 224 && y > 15 && y < 304 && (cell((y << 8) | x) & 255) == BLOOM) to = (dx < -1 ? 0 : dx > 1 ? 2 : 1) + (dy < -1 ? 0 : dy > 1 ? 6 : 3);
    else if ((r & 0x700000) == 0) to = ((r >> 23) & 7) + ((r >> 26) & 1);
    setCell(i, (c & ~0xf000) | (to << 12));
  }
  const wobble = (r >> 27) & 7;
  const dx = wobble == 0 ? -1 : wobble == 1 ? 1 : (to % 3) - 1;
  const dy = wobble == 2 ? -1 : wobble == 3 ? 1 : ((to / 3) | 0) - 1;
  const j = i + dx + dy * DOWN;
  if (thin(cell(j) & 255)) {
    if (j != i) swap(i, j, 0);
  } else setCell(i, (cell(i) & ~0xf000) | ((((r >> 20) & 7) + ((r >> 23) & 1)) << 12));
}

function wet(k: i32): boolean { return k == WATER || k == BRINE; }

function fish(i: i32, c: i32): void {
  wake(i);
  const r = rand();
  let round = 0;
  for (let n = 0; n < 4; n++) if (wet(cell(i + side(n)) & 255)) round++;
  if (round == 0) {
    // Out of water: it falls, flaps and does not last.
    if ((cell(i - 1) & 255) != FISH && (cell(i + 1) & 255) != FISH && (r & 0xf) == 0 && choke(i, c, FISH)) return;
    if (thin(cell(i + DOWN) & 255)) return swap(i, i + DOWN, 0);
    if ((r & 0x3f0) != 0) return;
    const hop = i - DOWN * 2 + ((r & 0x400) != 0 ? 1 : -1);
    if (thin(cell(hop) & 255) && thin(cell(i - DOWN) & 255)) swap(i, hop, 0);
    return;
  }
  if ((c & 0xf000) != 0) setCell(i, (c = c & ~0xf000));
  const near = i + side(r & 3);
  const food = cell(near) & 255;
  if (food == ANT || food == SEED || (food == PLANT && (r & 0x3f0) == 0)) return eat(i, near, FISH, c, 134);
  if ((r & 4) != 0) return;
  // It smells food a way off, and goes there.
  for (let n = 0; n < 8; n++) {
    const s = rand();
    const dx = ((s >> 8) & 63) - 32;
    const dy = ((s >> 14) & 63) - 32;
    const x = (i & 255) + dx;
    const y = (i >> 8) + dy;
    if (x < 16 || x > 223 || y < 16 || y > 303) continue;
    const there = cell((y << 8) | x) & 255;
    const to = i + (dx < 0 ? -1 : 1) + (dy < 0 ? -DOWN : DOWN);
    if ((there == SLIME || there == ANT || there == SEED) && wet(cell(to) & 255)) return swap(i, to, 0);
  }
  const d = (c & 0x800) != 0 ? 1 : -1;
  const j = i + ((r & 0x700) != 0 ? d : 0) + ((r & 0x3000) == 0 ? -DOWN : (r & 0x3000) == 0x1000 ? DOWN : 0);
  if (j != i && wet(cell(j) & 255)) swap(i, j, 0);
  else if ((r & 0x30000) == 0) setCell(i, cell(i) ^ 0x800);
}

// ---- a tick ----

/** Looks at one neighbour, and does what the two of them do. True when this cell changed. */
function meet(i: i32, k: i32, t: i32): boolean {
  const j = i + side((ticks + i + (i >> 8)) & 3);
  const n = cell(j) & 255;
  const found = matrix((k << 6) | n);
  if (found == 0) return false;
  const r = (found & 127) << 3;
  const above = rule(r + 5);
  const there = temp(j);
  if (t < above && there < above) return false;
  wake(i);
  if ((rand() & 0xffff) >= rule(r)) return false;
  const turned = found > 127;
  const mine = rule(turned ? r + 2 : r + 1);
  const theirs = rule(turned ? r + 1 : r + 2);
  const heat = rule(r + 3);
  mark(found & 127);
  if (rule(r + 6) >= 0) noise(rule(r + 6));
  push(i, rule(r + 4));
  if (mine != k) become(i, mine, t + heat);
  else setTemp(i, t + heat);
  if (theirs != n) become(j, theirs, there + heat);
  else setTemp(j, there + heat);
  // Mercury that has swallowed gold keeps that in mind.
  if (n == GOLD && k == MERCURY) setData(j, 1);
  if (k == GOLD && n == MERCURY) setData(i, 1);
  // A plant that has fed grows on from there.
  if (theirs == PLANT && n != PLANT && (rand() & 3) == 0) setData(j, 3 + (rand() & 7));
  if (mine == PLANT && k != PLANT && (rand() & 3) == 0) setData(i, 3 + (rand() & 7));
  return mine != k;
}

/** Whether the pressure on any side is more than this can take. */
function crushed(i: i32, most: i32): boolean {
  const a = over(i);
  return press(a) > most || press(a - 1) > most || press(a + 1) > most || press(a - 64) > most || press(a + 64) > most;
}

function act(i: i32): void {
  let c = cell(i);
  const k = c & 255;
  if (k <= WALL || moved(i) != 0) return;
  const t = temp(i);
  if (t > prop(HOT + k)) return warm(i, k, t);
  if (t < prop(COLD + k)) return chill(i, k, t);
  if (prop(IGNITE + k) != 0 && (t > prop(IGNITE + k) || lit(k, (c >> 8) & 255))) {
    if (burn(i, k, c, t)) return;
    c = cell(i);
  }
  if (prop(SOCIAL + k) != 0 && meet(i, k, t)) return;
  if (wind != 0) {
    if (prop(BREAK + k) != 0 && (rand() & 3) == 0 && crushed(i, prop(BREAK + k))) {
      if (prop(BREAK_MARK + k) != 0) mark(prop(BREAK_MARK + k));
      noise(CRACK);
      return become(i, prop(BREAK_TO + k), t);
    }
    if (k == NITRO && crushed(i, 900)) return bang(i, k);
    if (prop(FORM + k) != SOLID && blown(i, k)) return;
  }
  if (prop(WIRE + k) != 0 && ((c >> 12) & 15) != 0) {
    current(i, k, c);
    c = cell(i);
    if ((c & 255) != k) return;
  }
  const f = prop(FORM + k);
  if (f == GRAIN) {
    if (k == GUNPOWDER && (t > 170 * DEG || (c & 0x100) != 0)) return bang(i, k);
    if (k == SOIL) soil(i, c);
    else if (k == SEED) seed(i);
    if (moved(i) == 0) grain(i, k, cell(i));
  } else if (f == LIQUID) {
    if (k == NITRO && (t > 110 * DEG || (c & 0x100) != 0)) return bang(i, k);
    if (k == MORTAR && mortar(i)) return;
    liquid(i, k, cell(i));
  } else if (f == GAS) {
    if (k == FIRE) {
      if (fire(i, c, t)) return;
    } else if (k == SPARK) return spark(i, c);
    else if (k == HYDROGEN && t > 400 * DEG) {
      mark(141);
      noise(BURN);
      push(i, 420);
      become(i, (rand() & 1) != 0 ? FIRE : STEAM, 1500 * DEG);
      return;
    } else if (k == STEAM) {
      // Shut in, it pushes the more there is of it.
      if ((rand() & 15) == 0) push(i, 50);
    } else if ((rand() & (k == SMOKE ? 1 : 15)) == 0) {
      const left = (c >> 8) & 255;
      if (left <= 1) return become(i, AIR, t);
      setData(i, left - 1);
    }
    gas(i, k);
  } else if (f == CREATURE) {
    if (k == ANT) ant(i, c);
    else if (k == BEE) bee(i, c);
    else fish(i, c);
  } else if ((c >>> 24) != 0) {
    if (!fall(i, k, c, 20)) land(i, c);
  } else if (k == PLANT) plant(i, c);
  else if (k == ECHO) echo(i, c);
  else if (k == DRAIN) drain(i);
  else if (k == BATTERY) battery(i);
}

/** Runs one tick, a sixtieth of a second, and gives how many chunks are awake after it: 0 when the world is still. */
export function step(): i32 {
  chance = readVar(0);
  ticks = readVar(1) + 1;
  wind = readVar(2);
  if (wind != 0) {
    shut();
    wind = blow();
  }
  if ((ticks & 1) != 0) warmth((ticks & 2) != 0);
  if ((ticks & 7) == 0) loosen();
  clearMoved();
  for (let y = 303; y >= 16; y--) {
    const row = y << 8;
    const chunks = (y >> 4) << 4;
    const right = ((ticks + y) & 1) != 0;
    for (let n = 1; n < 14; n++) {
      const cx = right ? n : 14 - n;
      if (awake(chunks + cx) == 0) continue;
      const from = row + (cx << 4);
      if (right) for (let x = 0; x < 16; x++) act(from + x);
      else for (let x = 15; x >= 0; x--) act(from + x);
    }
  }
  let count = 0;
  for (let c = 16; c < 304; c++) {
    const left = awake(c);
    if (left == 0) continue;
    setAwake(c, left - 1);
    if (left > 1 && (c & 15) > 0 && (c & 15) < 14) count++;
  }
  if (wind != 0) count++;
  writeVar(0, chance);
  writeVar(1, ticks);
  writeVar(2, wind);
  return count;
}

/** Where the wind cannot go: a solid in any row and column of the four by four cells, which its diagonal always meets. */
function shut(): void {
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 64; x++) {
      const i = (y << 10) | (x << 2);
      const closed = x < 4 || x > 55 || y < 4 || y > 75 || form(cell(i) & 255) == SOLID || form(cell(i + 257) & 255) == SOLID || form(cell(i + 514) & 255) == SOLID || form(cell(i + 771) & 255) == SOLID;
      setShut((y << 6) | x, closed ? -1 : 0);
    }
}

// ---- what the app asks for ----

function at(x: i32, y: i32): i32 { return ((y + 16) << 8) | (x + 16); }

/** An empty world inside its ring of wall. */
export function clear(seedling: i32): void {
  clearAll();
  for (let i = 0; i < 0x14000; i++) {
    const x = i & 255;
    const y = i >> 8;
    if (x < 16 || x > 223 || y < 16 || y > 303) setCell(i, WALL);
  }
  writeVar(0, seedling == 0 ? 1 : seedling);
  wakeAll();
}

function wakeAll(): void {
  for (let c = 0; c < 320; c++) setAwake(c, HOLD);
}

/** For a state that was put back: works out again what is kept beside it, how each cell carries heat and what is painted. */
export function resume(): void {
  for (let c = 0; c < 320; c++) setStale(c, 1);
  for (let i = 0; i < 0x14000; i++) carryAgain(i);
}

/** Puts one cell of a world that is being built or opened. */
export function put(x: i32, y: i32, k: i32, data: i32, t: i32): void {
  if (x < 0 || x > 207 || y < 0 || y > 287) return;
  const i = at(x, y);
  setCell(i, k | (data << 8) | (shades(((x * 193) ^ (y * 389) ^ ((x * y * 7) >> 2)) & 255) << 16));
  setTemp(i, t);
}

export function kindAt(x: i32, y: i32): i32 { return cell(at(x, y)) & 255; }
export function dataAt(x: i32, y: i32): i32 { return (cell(at(x, y)) >> 8) & 255; }
export function tempAt(x: i32, y: i32): i32 { return temp(at(x, y)); }
export function startOf(k: i32): i32 { return prop(START + k); }
/** The data a poured or built cell starts with. */
export function dataOf(k: i32): i32 {
  chance = readVar(0);
  const data = born(k);
  writeVar(0, chance);
  return data;
}

/**
 * Pours `k` (or takes away, for air) with a round brush, along a line from one place to another, and gives how many cells it
 * filled: at most `most`. It fills only air and gas, and nothing where the mask is set.
 */
export function pour(k: i32, x0: i32, y0: i32, x1: i32, y1: i32, r: i32, most: i32): i32 {
  chance = readVar(0);
  wind = readVar(2);
  let filled = 0;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lx = dx < 0 ? -dx : dx;
  const ly = dy < 0 ? -dy : dy;
  const steps = lx > ly ? lx : ly;
  const fill = prop(FILL + k);
  const solid = fill == 255;
  const loose = form(k) == GRAIN || form(k) == LIQUID;
  for (let s = 0; s <= steps; s++) {
    const cx = steps == 0 ? x1 : x0 + ((dx * s + (dx < 0 ? -(steps >> 1) : steps >> 1)) / steps | 0);
    const cy = steps == 0 ? y1 : y0 + ((dy * s + (dy < 0 ? -(steps >> 1) : steps >> 1)) / steps | 0);
    // A loose thing is thinned along a fast stroke, so that a stroke pours about as much as a finger held still.
    if (!solid && s != steps && (s & 3) != 0) continue;
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y > r * r + r) continue;
        const px = cx + x;
        const py = cy + y;
        if (px < 0 || px > 207 || py < 0 || py > 287) continue;
        let i = at(px, py);
        // Fire rises, so every other flame is put to what lies under the finger.
        if (k == FIRE && (x & 1) != 0) for (let d = 0; d < 36 && thin(cell(i + DOWN) & 255) && mask(i + DOWN) == 0; d++) i += DOWN;
        const n = cell(i) & 255;
        if (mask(i) != 0 || filled >= most) continue;
        if (k == AIR) {
          if (n == AIR) continue;
          become(i, AIR, 0);
          filled++;
          continue;
        }
        if (k == FIRE) {
          kindle(i);
          kindle(i + DOWN);
        }
        if (k == SPARK && charge(i)) {
          filled++;
          continue;
        }
        if (n == k || (!thin(n) && !(k == FISH && wet(n))) || (!solid && (rand() & 255) >= fill)) continue;
        become(i, k, prop(START + k));
        // It leaves the finger already falling, so that a stream runs instead of dripping.
        if (loose) setCell(i, cell(i) | (12 << 24));
        filled++;
      }
  }
  writeVar(0, chance);
  writeVar(2, wind);
  return filled;
}

/** How many cells of a rectangle are `k`. */
export function count(k: i32, x: i32, y: i32, w: i32, h: i32): i32 {
  let n = 0;
  for (let row = y; row < y + h; row++) for (let i = at(x, row), end = i + w; i < end; i++) if ((cell(i) & 255) == k) n++;
  return n;
}

/** The mean temperature of a rectangle, in eighths of a degree from 20 °C, or of what is `k` in it when `k` is not 0. */
export function mean(k: i32, x: i32, y: i32, w: i32, h: i32): i32 {
  let n = 0;
  let sum = 0;
  for (let row = y; row < y + h; row++)
    for (let i = at(x, row), end = i + w; i < end; i++) {
      if (k != AIR && (cell(i) & 255) != k) continue;
      n++;
      sum += temp(i);
    }
  return n == 0 ? 0 : (sum / n) | 0;
}

/** Writes where each ant, bee and fish is, up to 256 of them, as two numbers: x, the substance from bit 16 and its data from bit 24; and y. Gives how many. */
export function herd(): i32 {
  let n = 0;
  for (let c = 16; c < 304; c++) {
    const cx = c & 15;
    // One that is alive keeps its chunk awake.
    if (awake(c) == 0 || cx == 0 || cx > 13) continue;
    for (let y = 0; y < 16; y++) {
      const row = (c >> 4 << 12) | (y << 8) | (cx << 4);
      for (let i = row; i < row + 16; i++) {
        const v = cell(i);
        if ((v & 255) < ANT || n == 256) continue;
        setHerd(n++, ((i & 255) - 16) | ((v & 255) << 16) | ((v & 0xff00) << 16), (i >> 8) - 16);
      }
    }
  }
  return n;
}

/** A number that differs when two worlds do, in any cell or its heat. */
export function hash(): i32 {
  let h = 0x811c9dc5 | 0;
  for (let y = 16; y < 304; y++)
    for (let x = 16; x < 224; x++) {
      const i = (y << 8) | x;
      h = (h ^ cell(i)) + (h << 5);
      h |= 0;
      h = (h ^ temp(i)) + (h << 7) + (h >>> 9);
      h |= 0;
    }
  return h;
}

/** Draws every chunk that has changed since the last time, and gives how many. In a pixel's fourth byte is its light, and 128 for a liquid. */
export function paint(): i32 {
  let drawn = 0;
  const now = readVar(1);
  for (let c = 16; c < 304; c++) {
    const cx = c & 15;
    if (stale(c) == 0 || cx == 0 || cx > 13) continue;
    setStale(c, 0);
    drawn++;
    const from = (c >> 4 << 12) | (cx << 4);
    for (let y = 0; y < 16; y++) {
      const row = from + (y << 8);
      let to = ((row >> 8) - 16) * 208 + (cx << 4) - 16;
      for (let i = row; i < row + 16; i++, to++) {
        const v = cell(i);
        const k = v & 255;
        const data = (v >> 8) & 255;
        let p = color((k << 4) | ((v >> 16) & 15));
        const t = temp(i);
        if (k != AIR) {
          if (k == SOIL && data != 0) p = (p >> 1 & 0x7f7f7f) + (p >> 2 & 0x3f3f3f) - (data * 0x040404);
          else if (k == MERCURY && (data & 15) == 1) p = (p & 0xff000000) | 0x8fd8ff;
          else if (k == ECHO && data != 0) p = ((((now >> 5) + i) & 3) == 0 ? color((data << 4) | 8) & 0xffffff : p & 0xffffff) | 0x30000000;
          else if (prop(WIRE + k) != 0 && (data >> 4) > 5) p = charged(p);
          else if (lit(k, data)) p = glow(p, 900 * DEG + ((((v >> 16) + now * 3) & 15) << 6));
          if (t > 380 * DEG && form(k) != GAS) p = glow(p, t);
          else if (k == FIRE) p = blaze(data, t);
          else if (t < -45 * DEG && k != CRYO) p = (p & 0xff000000) | ((p >> 1 & 0x7f7f7f) + 0x7f6040);
        }
        setPixel(to, p);
      }
    }
  }
  return drawn;
}

/** Paints the heat of everything instead: blue below 20 °C, then violet, red, yellow and white. Air is darker than what is in it. */
export function paintHeat(): void {
  for (let y = 0; y < 288; y++)
    for (let x = 0; x < 208; x++) {
      const i = at(x, y);
      const t = temp(i) / DEG | 0;
      let r = 58, g = 40, b = 104;
      if (t < 0) {
        const c = t < -200 ? 200 : -t;
        r = 58 - (c * 48 / 200 | 0);
        g = 40 + (c * 174 / 200 | 0);
        b = 104 + (c * 151 / 200 | 0);
      } else if (t < 300) {
        r = 58 + (t * 162 / 300 | 0);
        g = 40 - (t * 16 / 300 | 0);
        b = 104 + (t * 10 / 300 | 0);
      } else if (t < 1200) {
        r = 220 + ((t - 300) * 35 / 900 | 0);
        g = 24 + ((t - 300) * 190 / 900 | 0);
        b = 114 - ((t - 300) * 104 / 900 | 0);
      } else {
        const c = t > 2200 ? 1000 : t - 1200;
        r = 255;
        g = 214 + (c * 41 / 1000 | 0);
        b = 10 + (c * 245 / 1000 | 0);
      }
      if ((cell(i) & 255) == AIR) {
        r = r * 5 >> 3;
        g = g * 5 >> 3;
        b = b * 5 >> 3;
      }
      setPixel(y * 208 + x, r | (g << 8) | (b << 16));
    }
}

/** The pressure over a cell. */
export function pressAt(x: i32, y: i32): i32 { return press(over(at(x, y))); }

/** A colour with the red, orange and yellow of its heat over it. */
function glow(p: i32, t: i32): i32 {
  let h = ((t - 380 * DEG) >> 5) | 0;
  if (h < 0) h = 0;
  if (h > 255) h = 255;
  const red = p & 255;
  const green = (p >> 8) & 255;
  const blue = (p >> 16) & 255;
  const r = red + ((255 - red) * h >> 8);
  const to = h > 110 ? (h - 110) + 70 : 60;
  const g = green + ((to - green) * h >> 8);
  const b = blue + (((h > 200 ? 90 : 20) - blue) * h >> 8);
  let light = (p >>> 24) & 127;
  if (h >> 1 > light) light = h >> 1;
  return r | (g << 8) | (b << 16) | (light << 24) | (p & 0x80000000);
}

/**
 * A charge: the colour with its red and blue the other way round, and green to make up for it. It is as light as before, so
 * that a plate a battery fires at again and again, at any speed, changes its colour and does not flash.
 */
function charged(p: i32): i32 {
  const red = p & 255;
  const blue = (p >> 16) & 255;
  let green = ((p >> 8) & 255) + ((red - blue) >> 3);
  if (green > 255) green = 255;
  if (green < 0) green = 0;
  return blue | (green << 8) | (red << 16) | (p & 0xff000000);
}

/** A flame: white and yellow while young, then orange, then red. */
function blaze(left: i32, t: i32): i32 {
  let h = left * 9;
  if (h > 255) h = 255;
  const g = h > 60 ? h - 40 : 20;
  const b = t > 1200 * DEG ? h >> 1 : h > 220 ? 90 : 10;
  return 255 | (g << 8) | (b << 16) | ((60 + (h >> 2)) << 24);
}

// ---- eight at a time ----
// Heat and wind touch every cell whether anything moves or not, so these two use SIMD. The arithmetic of each lane is what
// the comment above it says.

/** a * b / 32768, to the nearest. */
function part(a: v128, b: i16): v128 { return i16x8.q15mulr_sat_s(a, i16x8.splat(b)); }

/**
 * Heat goes between neighbours: across, then down, or up on every other turn so that it has no favourite. What passes is the
 * difference times the less conducting one's CARRY / 256, taken from one and given to the other, so none is made or lost.
 * Air also goes back towards 20 °C. A chunk that much passes in stays awake.
 */
function warmth(up: boolean): void {
  const low = v128.load(CARRY);
  const middle = v128.load(CARRY + 16);
  const high = v128.load(CARRY + 32);
  const byte = i32x4.splat(255);
  for (let c = 16; c < 304; c++) {
    if (load<u8>(AWAKE + c) == 0) continue;
    for (let y = 0; y < 16; y++) {
      const i = (c >> 4 << 12) | (y << 8) | ((c & 15) << 4);
      const p = CELL + (i << 2);
      const ids = i8x16.narrow_i16x8_u(
        i16x8.narrow_i32x4_u(v128.and(v128.load(p), byte), v128.and(v128.load(p, 16), byte)),
        i16x8.narrow_i32x4_u(v128.and(v128.load(p, 32), byte), v128.and(v128.load(p, 48), byte)),
      );
      // A number past 15 gives 0, so of the three looks one gives the answer.
      const carry = v128.or(
        v128.or(i8x16.swizzle(low, ids), i8x16.swizzle(middle, i8x16.sub(ids, i8x16.splat(16)))),
        i8x16.swizzle(high, i8x16.sub(ids, i8x16.splat(32))),
      );
      v128.store(HEAT + i, carry);
    }
  }
  for (let n = 0; n < 288; n++) {
    const y = up ? 303 - n : 16 + n;
    const chunks = (y >> 4) << 4;
    if (v128.any_true(v128.load(AWAKE + chunks)) == false) continue;
    const row = y << 8;
    const other = up ? row - 256 : row + 256;
    for (let x = 16; x < 224; x += 16) {
      let passed = i16x8.splat(0);
      for (let half = 0; half < 16; half += 8) {
        const i = row + x + half;
        const t = v128.load(TEMP + (i << 1));
        const k = v128.and(v128.load8x8_u(HEAT + i), i16x8.splat(127));
        const kr = v128.and(v128.load8x8_u(HEAT + i + 1), i16x8.splat(127));
        const f = i16x8.q15mulr_sat_s(i16x8.sub(v128.load(TEMP + (i << 1), 2), t), i16x8.shl(i16x8.min_s(k, kr), 7));
        v128.store(FLUX + ((x + half) << 1), f);
        passed = v128.or(passed, i16x8.gt_s(i16x8.abs(f), i16x8.splat(2)));
      }
      if (v128.any_true(passed)) {
        wakeColumn(chunks + (x >> 4));
        const last = load<i16>(FLUX + ((x + 15) << 1));
        if (last > 2 || last < -2) wakeColumn(chunks + (x >> 4) + 1);
      }
    }
    for (let x = 16; x < 224; x += 16) {
      let passed = i16x8.splat(0);
      for (let half = 0; half < 16; half += 8) {
        const i = row + x + half;
        const j = other + x + half;
        const h = v128.load8x8_u(HEAT + i);
        const k = v128.and(h, i16x8.splat(127));
        const kd = v128.and(v128.load8x8_u(HEAT + j), i16x8.splat(127));
        let t = v128.load(TEMP + (i << 1));
        t = i16x8.add(t, i16x8.sub(v128.load(FLUX + ((x + half) << 1)), v128.load(FLUX + ((x + half) << 1) - 2)));
        const d = v128.load(TEMP + (j << 1));
        const f = i16x8.q15mulr_sat_s(i16x8.sub(d, t), i16x8.shl(i16x8.min_s(k, kd), 7));
        t = i16x8.add(t, f);
        const air = i16x8.gt_s(h, i16x8.splat(127));
        const back = i16x8.add(i16x8.shr_s(t, 6), i16x8.max_s(i16x8.min_s(t, i16x8.splat(1)), i16x8.splat(-1)));
        t = i16x8.sub(t, v128.and(back, air));
        v128.store(TEMP + (i << 1), t);
        v128.store(TEMP + (j << 1), i16x8.sub(d, f));
        passed = v128.or(passed, i16x8.gt_s(i16x8.abs(f), i16x8.splat(2)));
      }
      if (v128.any_true(passed)) {
        wakeColumn(chunks + (x >> 4));
        if ((row ^ other) & 0x1000) wakeColumn(((other >> 12) << 4) + (x >> 4));
      }
    }
  }
}

/** Keeps a chunk awake for a moment longer because heat passes through it. */
function wakeColumn(c: i32): void {
  if (awake(c) < 6) setAwake(c, 6);
}

/**
 * The wind: air moves from high pressure to low, and takes the pressure with it. A side that is shut counts as having the
 * pressure of the place itself. Gives 1 while there is any wind or pressure to speak of, and clears the last of it.
 */
function blow(): i32 {
  for (let y = 4; y < 76; y++)
    for (let x = 4; x < 60; x += 8) {
      const a = ((y << 6) | x) << 1;
      const s = v128.load(SHUT + a);
      const p = v128.load(PRESS + a);
      const l = v128.bitselect(p, v128.load(PRESS + a - 2), v128.load(SHUT + a - 2));
      const r = v128.bitselect(p, v128.load(PRESS + a + 2), v128.load(SHUT + a + 2));
      const u = v128.bitselect(p, v128.load(PRESS + a - 128), v128.load(SHUT + a - 128));
      const d = v128.bitselect(p, v128.load(PRESS + a + 128), v128.load(SHUT + a + 128));
      const vx = i16x8.add_sat_s(part(v128.load(WINDX + a), 31800), part(i16x8.sub_sat_s(l, r), 11000));
      const vy = i16x8.add_sat_s(part(v128.load(WINDY + a), 31800), part(i16x8.sub_sat_s(u, d), 11000));
      v128.store(WINDX + a, v128.andnot(vx, s));
      v128.store(WINDY + a, v128.andnot(vy, s));
    }
  let any = i16x8.splat(0);
  for (let y = 4; y < 76; y++)
    for (let x = 4; x < 60; x += 8) {
      const a = ((y << 6) | x) << 1;
      const s = v128.load(SHUT + a);
      const p = v128.load(PRESS + a);
      const l = v128.bitselect(p, v128.load(PRESS + a - 2), v128.load(SHUT + a - 2));
      const r = v128.bitselect(p, v128.load(PRESS + a + 2), v128.load(SHUT + a + 2));
      const u = v128.bitselect(p, v128.load(PRESS + a - 128), v128.load(SHUT + a - 128));
      const d = v128.bitselect(p, v128.load(PRESS + a + 128), v128.load(SHUT + a + 128));
      const round = i16x8.add(i16x8.add(part(l, 8192), part(r, 8192)), i16x8.add(part(u, 8192), part(d, 8192)));
      const in_ = i16x8.add_sat_s(part(i16x8.sub_sat_s(v128.load(WINDX + a - 2), v128.load(WINDX + a + 2)), 11000), part(i16x8.sub_sat_s(v128.load(WINDY + a - 128), v128.load(WINDY + a + 128)), 11000));
      let q = i16x8.add_sat_s(part(p, 28500), part(round, 4096));
      q = v128.andnot(i16x8.add_sat_s(q, in_), s);
      v128.store(NEXT + a, q);
      const strong = v128.or(i16x8.gt_s(i16x8.abs(q), i16x8.splat(24)), v128.or(i16x8.gt_s(i16x8.abs(v128.load(WINDX + a)), i16x8.splat(24)), i16x8.gt_s(i16x8.abs(v128.load(WINDY + a)), i16x8.splat(24))));
      any = v128.or(any, strong);
      if (v128.any_true(i16x8.gt_s(i16x8.abs(q), i16x8.splat(300)))) {
        const c = (y >> 2 << 4) | (x >> 2);
        setAwake(c, 6);
        setAwake(c + 1, 6);
      }
    }
  if (v128.any_true(any)) {
    memory.copy(PRESS + 512, NEXT + 512, 72 * 128);
    return 1;
  }
  memory.fill(PRESS, 0, AWAKE - PRESS);
  return 0;
}
