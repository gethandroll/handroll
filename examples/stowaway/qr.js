// A QR code of a short text, as rows of dark (true) and light modules, without the quiet border it needs around it.
// Bytes at error correction M: a label still reads with a seventh of it torn or taped over.

// For versions 1 to 10: error correction codewords in a block, then blocks and data codewords of each size.
const BLOCKS = [
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
];
const PLACES = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// Arithmetic in the field of 256 the correction codes are made in.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data, size) {
  let by = [1];
  for (let i = 0; i < size; i++) by = [...by, 0].map((c, j) => c ^ (j ? times(by[j - 1], EXP[i]) : 0));
  const rest = [...data, ...Array(size).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    for (let j = 0; j <= size; j++) rest[i + j] ^= times(by[j], lead);
  }
  return rest.slice(data.length);
}

/** The codewords of a text, data and correction woven together as the standard asks. */
function codewords(bytes, version) {
  const [size, ...groups] = BLOCKS[version - 1];
  const room = groups.reduce((n, [count, length]) => n + count * length, 0);
  const bits = [];
  const put = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  const blocks = [];
  for (const [count, length] of groups) for (let i = 0; i < count; i++) blocks.push(data.splice(0, length));
  const woven = (all) => Array.from({ length: Math.max(...all.map((b) => b.length)) }, (_, i) => all.flatMap((b) => (i < b.length ? [b[i]] : []))).flat();
  return [...woven(blocks), ...woven(blocks.map((b) => correction(b, size)))];
}

/** Bits followed by the remainder of a division, for the format and the version. */
function checked(value, by, length) {
  let rest = value << length;
  while (32 - Math.clz32(rest) > length) rest ^= by << (32 - Math.clz32(rest) - length - 1);
  return (value << length) | rest;
}

const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

/** How hard a pattern is to read, by the standard's four rules; the easiest mask wins. */
function trouble(rows) {
  const size = rows.length;
  let sum = 0;
  for (const lines of [rows, rows.map((_, i) => rows.map((row) => row[i]))])
    for (const line of lines) {
      const text = line.map((d) => (d ? '1' : '0')).join('');
      for (const run of text.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
      sum += 40 * (text.match(/(?=10111010000|00001011101)/g) ?? []).length;
    }
  let dark = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (rows[y][x]) dark++;
      if (x && y && rows[y][x] === rows[y - 1][x] && rows[y][x] === rows[y][x - 1] && rows[y][x] === rows[y - 1][x - 1]) sum += 3;
    }
  return sum + 10 * Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5);
}

export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  const version = BLOCKS.findIndex(([, ...groups], i) => groups.reduce((n, [count, length]) => n + count * length, 0) >= bytes.length + (i < 9 ? 2 : 3)) + 1;
  if (!version) throw new RangeError('Too long for a QR code');
  const size = 17 + 4 * version;
  const fixed = Array.from({ length: size }, () => Array(size).fill(null)); // null where data goes
  const square = (cx, cy, reach, dark) => {
    for (let y = -reach; y <= reach; y++)
      for (let x = -reach; x <= reach; x++) if (fixed[cy + y]?.[cx + x] !== undefined) fixed[cy + y][cx + x] = dark(Math.max(Math.abs(x), Math.abs(y)));
  };
  for (let i = 0; i < size; i++) fixed[6][i] = fixed[i][6] = i % 2 === 0;
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) square(x, y, 4, (d) => d !== 2 && d !== 4);
  const places = PLACES[version - 1];
  const end = places.at(-1);
  for (const x of places) for (const y of places) if (!((x === 6 && y === 6) || (x === 6 && y === end) || (x === end && y === 6))) square(x, y, 2, (d) => d !== 1);
  if (version > 6) {
    const bits = checked(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [Math.floor(i / 3), size - 11 + (i % 3)];
      fixed[a][b] = fixed[b][a] = Boolean((bits >> i) & 1);
    }
  }
  const format = (rows, mask) => {
    const bits = checked(mask, 0x537, 10) ^ 0x5412; // level M is 00
    for (let i = 0; i < 15; i++) {
      const dark = Boolean((bits >> i) & 1);
      rows[i < 6 ? i : i < 8 ? i + 1 : size - 15 + i][8] = dark;
      rows[8][i < 8 ? size - 1 - i : i < 9 ? 7 : 14 - i] = dark;
    }
    rows[size - 8][8] = true;
  };
  format(fixed, 0); // keeps its place free of data

  const bits = codewords(bytes, version).flatMap((c) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (c >> i) & 1));
  let best = null;
  MASKS.forEach((mask, n) => {
    const rows = fixed.map((row) => [...row]);
    let i = 0;
    for (let right = size - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let step = 0; step < size; step++) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        for (const x of [right, right - 1]) if (fixed[y][x] === null) rows[y][x] = Boolean((bits[i++] ?? 0) ^ (mask(x, y) === 0 ? 1 : 0));
      }
    }
    format(rows, n);
    const score = trouble(rows);
    if (!best || score < best.score) best = { rows, score };
  });
  return best.rows;
}
