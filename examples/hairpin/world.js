// The mountain a road lies on, made of triangles from the road itself: the ground rises and falls to meet it, and trees,
// rails, houses and people stand beside it. Everything that keeps still is lit here, once, and drawn as it is.
import { SHOULDER, START, bendsOf } from './road.js';
import { chance, clamp, hash, lerp, smooth } from './exact.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** A slow wave of chance over the ground: a number from -1 to 1. */
function noiseOf(seed) {
  const at = (x, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    const u = smooth(x - i), v = smooth(z - j);
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}

/** Triangles gathered into squares of the map, so that what is behind the camera is not drawn. */
class Pile {
  constructor(THREE, light, shade, size = 130) {
    Object.assign(this, { THREE, light, shade, size, piles: new Map() });
  }
  /** A flat triangle, counter-clockwise as seen from its front, in one ink; `glow` leaves the light out. */
  tri(a, b, c, ink, glow = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const long = Math.hypot(nx, ny, nz) || 1;
    const sun = (nx * this.light[0] + ny * this.light[1] + nz * this.light[2]) / long;
    // Three steps of light, as three printings of one ink.
    const q = glow ? 1 : sun > 0.55 ? 1 : sun > 0.18 ? 0.72 : sun > -0.15 ? 0.4 : 0.14;
    const key = `${Math.floor(a[0] / this.size)},${Math.floor(a[2] / this.size)}`;
    let pile = this.piles.get(key);
    if (!pile) this.piles.set(key, (pile = { at: [], ink: [] }));
    pile.at.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const r = ink[0] * lerp(this.shade[0], 1, q) * 255, g = ink[1] * lerp(this.shade[1], 1, q) * 255, bl = ink[2] * lerp(this.shade[2], 1, q) * 255;
    pile.ink.push(r, g, bl, r, g, bl, r, g, bl);
  }
  quad(a, b, c, d, ink, glow) {
    this.tri(a, b, c, ink, glow);
    this.tri(a, c, d, ink, glow);
  }
  /** A ring of `n` sides from one height and width to another: a trunk, a cone, a tower. */
  tube(x, y, z, r0, r1, high, n, ink, turn = 0) {
    const at = (i, r, h) => [x + Math.cos((i / n) * Math.PI * 2 + turn) * r, y + h, z + Math.sin((i / n) * Math.PI * 2 + turn) * r];
    for (let i = 0; i < n; i++) {
      if (r1 > 0) this.quad(at(i + 1, r0, 0), at(i, r0, 0), at(i, r1, high), at(i + 1, r1, high), ink);
      else this.tri(at(i + 1, r0, 0), at(i, r0, 0), at(i, 0, high), ink);
      if (r1 > 0) this.tri(at(i + 1, r1, high), at(i, r1, high), [x, y + high, z], ink);
    }
  }
  /** A box on the ground turned by `a`, `w` across, `d` deep. */
  box(x, y, z, w, h, d, a, ink, glow) {
    const c = Math.cos(a), s = Math.sin(a);
    const p = (i, j, k) => [x + (i * w * c - k * d * s) / 2, y + j * h, z + (i * w * s + k * d * c) / 2];
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), ink, glow);
    this.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), ink, glow);
    this.quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1), ink, glow);
    this.quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1), ink, glow);
    this.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), ink, glow);
    return p;
  }
  /** Every square as a mesh of `material`, in a group. */
  build(material) {
    const { THREE } = this;
    const group = new THREE.Group();
    for (const { at, ink } of this.piles.values()) {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
      const colours = new Uint8Array(ink.length);
      // The screen's own curve, undone, since three.js puts it back.
      for (let i = 0; i < ink.length; i++) colours[i] = 255 * ((ink[i] / 255) ** 2.2);
      shape.setAttribute('color', new THREE.BufferAttribute(colours, 3, true));
      shape.computeBoundingSphere();
      const mesh = new THREE.Mesh(shape, material);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    this.piles.clear();
    return group;
  }
}

/** The height of the ground anywhere: on the road where the road is, and a mountain where it is not. */
export function groundOf(road, seed) {
  const noise = noiseOf(seed);
  const EVERY = 6;
  const posts = [];
  for (let i = 0; i < road.n - 1; i += EVERY) {
    const lean = noise(i / 90, 3.5);
    const l = road.left[i], r = road.right[i];
    posts.push({
      x: road.x[i], y: road.y[i], z: road.z[i], tx: road.tx[i], tz: road.tz[i], edge: road.half[i] + SHOULDER, slope: road.y[i + 1] - road.y[i],
      // How steeply the mountain leaves the road on each side: a drop where there is no rail.
      up: [l ? (r ? lean * 0.62 : 0.75) : -1.05, r ? (l ? -lean * 0.62 : 0.75) : -1.05],
    });
  }
  /** @returns {[number, number]} the height, and how far off the nearest road is. */
  return (x, z) => {
    let sum = 0, all = 0, least = Infinity, near = 0;
    for (const p of posts) {
      const dx = x - p.x, dz = z - p.z;
      const away = dx * dx + dz * dz;
      const far = Math.sqrt(away);
      const e = Math.max(0, far - p.edge);
      const along = clamp(dx * p.tx + dz * p.tz, -4, 4);
      const flat = p.y + p.slope * along;
      if (far - p.edge < least) {
        least = far - p.edge;
        near = flat;
      }
      const w = 1 / ((e * e + 3) * (e * e + 3));
      const d = -dx * p.tz + dz * p.tx;
      const off = Math.min(46, e) * Math.min(1, Math.abs(d) / (far + 0.01));
      sum += w * (flat + off * p.up[d > 0 ? 1 : 0]);
      all += w;
    }
    let y = sum / all;
    if (least <= 0.4) return [near - 0.35, least];
    const wild = smooth((least - 8) / 80);
    y += noise(x / 11, z / 11) * Math.min(1.1, least * 0.14) + wild * (noise(x / 46, z / 46) * 15 + noise(x / 120 + 9, z / 120) * 30);
    return [y, least];
  };
}

/** Builds everything still on a road. `detail` from 0 to 1 is how much of the scenery is made. */
export function buildWorld(THREE, road, sky, seed, detail = 1) {
  // The light comes from the sun's side but over the driver's shoulder: from ahead, everything would show its dark face.
  const light = [sky.sunAt[0] > 0 ? 0.55 : -0.55, 0.7, 0.45];
  const ground = groundOf(road, seed);
  const noise = noiseOf(seed + 7);
  const next = chance(seed);
  const land = new Pile(THREE, light, sky.shade);
  const things = new Pile(THREE, light, sky.shade, 90);
  const inks = sky.ground.map(rgb);
  const rock = rgb(sky.rock);
  const { n } = road;

  const inkOf = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    const steep = Math.abs(ny) / (Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1);
    if (steep < 0.66) return rock;
    const g = noise(a[0] / 26, a[2] / 26) + noise(b[0] / 7, c[2] / 7) * 0.45;
    return inks[g < -0.22 ? 0 : g < 0.42 ? 1 : 2];
  };

  // ---------- the ground ----------
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, road.x[i]);
    x1 = Math.max(x1, road.x[i]);
    z0 = Math.min(z0, road.z[i]);
    z1 = Math.max(z1, road.z[i]);
  }
  const CELL = 8, OUT = 150;
  const cols = Math.ceil((x1 - x0 + OUT * 2) / CELL), rows = Math.ceil((z1 - z0 + OUT * 2) / CELL);
  const net = [];
  const apart = new Float32Array((cols + 1) * (rows + 1));
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const at = r * (cols + 1) + c;
      const x = x0 - OUT + c * CELL + noise(c * 3.1, r * 2.3) * 2, z = z0 - OUT + r * CELL + noise(c * 1.7, r * 3.9) * 2;
      const [y, least] = ground(x, z);
      apart[at] = least;
      // Under the road's own strip the net sinks out of sight.
      net[at] = [x, least < 11 ? y - 1.6 * (1 - smooth((least - 7) / 4)) - (least < 3 ? 1.2 : 0) : y, z];
    }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * (cols + 1) + c;
      const near = Math.min(apart[i], apart[i + 1], apart[i + cols + 1], apart[i + cols + 2]);
      if (near > 135 || Math.max(apart[i], apart[i + 1], apart[i + cols + 1], apart[i + cols + 2]) < 2) continue;
      const a = net[i], b = net[i + 1], d = net[i + cols + 1], e = net[i + cols + 2];
      if ((r + c) % 2) {
        land.tri(a, d, b, inkOf(a, d, b));
        land.tri(b, d, e, inkOf(b, d, e));
      } else {
        land.tri(a, d, e, inkOf(a, d, e));
        land.tri(a, e, b, inkOf(a, e, b));
      }
    }

  // ---------- the road ----------
  const point = (i, d, up = 0) => [road.x[i] - road.tz[i] * d, road.y[i] + up, road.z[i] + road.tx[i] * d];
  const roads = ['tar', 'dirt', 'snow'].map((s) => rgb(sky.road[s]));
  const wears = ['tar', 'dirt', 'snow'].map((s) => rgb(sky.wear[s]));
  const line = rgb(sky.line), edge = rgb(sky.edge), kerb = sky.kerb.map(rgb), rail = sky.rail.map(rgb);
  const STEP = 2;
  const banks = [2.5, 6, 11];
  /** Points of the bank beside the road, from its edge outwards, never past the middle of a tight bend. */
  const bank = (i, side) => {
    const limit = road.k[i] * side > 0.004 ? 1 / Math.abs(road.k[i]) - 0.4 : Infinity;
    const start = road.half[i] + SHOULDER;
    return [point(i, side * Math.min(start, limit), -0.02), ...banks.map((b) => {
      const p = point(i, side * Math.min(start + b, limit));
      p[1] = ground(p[0], p[2])[0] + (start + b >= limit ? -0.3 : 0);
      return p;
    })];
  };
  let was = null;
  for (let i = 0; i < n - STEP; i += STEP) {
    const j = i + STEP;
    const h = road.half[i], hj = road.half[j];
    const on = road.on[i];
    const strip = (a, b, ink, up = 0) => land.quad(point(i, a * h, up), point(i, b * h, up), point(j, b * hj, up), point(j, a * hj, up), ink, 1);
    const beat = Math.floor(i / 6) % 2;
    // The body, in bands: what wheels have worn is darker.
    const body = roads[on], worn = wears[on];
    strip(-0.95, -0.68, body);
    strip(-0.68, -0.32, worn);
    if (on === 0 && beat) {
      strip(-0.32, -0.02, body);
      strip(-0.02, 0.02, line);
      strip(0.02, 0.32, body);
    } else strip(-0.32, 0.32, body);
    strip(0.32, 0.68, worn);
    strip(0.68, 0.95, body);
    for (const side of [-1, 1]) {
      const flip = (a, b, c, d, ink) => (side > 0 ? land.quad(a, b, c, d, ink, 1) : land.quad(b, a, d, c, ink, 1));
      const free = !(side > 0 ? road.right[i] : road.left[i]);
      flip(point(i, side * h * 0.95), point(i, side * h), point(j, side * hj), point(j, side * hj * 0.95), on === 0 ? line : body);
      // Kerbs on the inside of a sharp bend, then the shoulder: loud where nothing stands beyond it.
      const sharp = road.k[i] * side > 0.024 && on === 0;
      const k = sharp ? kerb[Math.floor(i / 2) % 2] : free ? edge : null;
      const lift = sharp ? 0.05 : 0;
      const at = (p, m) => (side * (road.half[p] + m));
      if (k) flip(point(i, at(i, 0), lift), point(i, at(i, 0.55), lift), point(j, at(j, 0.55), lift), point(j, at(j, 0), lift), k);
      const s = k ? 0.55 : 0;
      flip(point(i, at(i, s)), point(i, at(i, SHOULDER)), point(j, at(j, SHOULDER)), point(j, at(j, s)), on === 2 ? inks[1] : on ? inks[2] : inks[0]);
    }
    const here = was ?? [bank(i, -1), bank(i, 1)];
    const there = [bank(j, -1), bank(j, 1)];
    for (const s of [0, 1])
      for (let b = 0; b < banks.length; b++) {
        const [p, q] = [here[s][b], here[s][b + 1]], [u, v] = [there[s][b], there[s][b + 1]];
        const [a, c, d, e] = s ? [p, q, v, u] : [q, p, u, v];
        land.tri(a, c, d, inkOf(a, c, d));
        land.tri(a, d, e, inkOf(a, d, e));
      }
    was = there;
  }

  // ---------- rails, posts and boards ----------
  const dark = rgb('#1a0b3d'), white = rgb('#ffffff');
  const POST = 4;
  for (let i = 0; i < n - POST; i += POST)
    for (const side of [-1, 1]) {
      const stands = side > 0 ? road.right : road.left;
      const at = (p, up) => point(p, side * (road.half[p] + SHOULDER + 0.12), up);
      if (stands[i] && stands[i + POST]) {
        const ink = rail[(i / POST) % 2];
        const [a, b] = [i, i + POST];
        const face = side > 0 ? [at(a, 0.34), at(b, 0.34), at(b, 0.86), at(a, 0.86)] : [at(b, 0.34), at(a, 0.34), at(a, 0.86), at(b, 0.86)];
        const back = [...face].reverse();
        things.quad(...face, ink, 1);
        things.quad(...back, ink);
        const p = at(a, -0.3);
        things.box(p[0], p[1], p[2], 0.16, 1, 0.16, road.a[a], dark);
      } else if (i % 12 === 0) {
        const p = at(i, -0.2);
        things.box(p[0], p[1], p[2], 0.2, 1.25, 0.2, road.a[i], white, 1);
        things.box(p[0], p[1] + 0.85, p[2], 0.24, 0.25, 0.24, road.a[i], edge, 1);
      }
      if (road.on[i] === 2 && i % 12 === 0) {
        const p = at(i, 0);
        things.box(p[0], p[1], p[2], 0.14, 2.6, 0.14, road.a[i], edge, 1);
      }
    }
  const bends = bendsOf(road);
  const people = [];
  for (const b of bends) {
    if (b.grade > 2) continue;
    // Boards round the outside of a sharp bend, their arrows pointing round it.
    const count = b.hairpin ? 6 : 3;
    for (let q = 0; q < count; q++) {
      const i = Math.round(lerp(b.at + 3, b.to - (b.to - b.at) * 0.28, q / (count - 1)));
      const out = -b.side;
      const c = point(i, out * (road.half[i] + SHOULDER + 0.75), 1.05);
      // It faces the car that comes at it: back along the road, turned a little inwards.
      const a = road.a[i] - out * 0.5;
      const rx = Math.cos(a), rz = Math.sin(a), fx = -Math.sin(a), fz = Math.cos(a);
      const board = (u, v, f) => [c[0] + rx * u + fx * f, c[1] + v, c[2] + rz * u + fz * f];
      things.quad(board(-0.85, 0, 0), board(0.85, 0, 0), board(0.85, 1.5, 0), board(-0.85, 1.5, 0), edge, 1);
      things.quad(board(0.85, 0, -0.02), board(-0.85, 0, -0.02), board(-0.85, 1.5, -0.02), board(0.85, 1.5, -0.02), dark);
      const s = b.side;
      const arrow = [board(-0.4 * s, 0.15, 0.03), board(0.05 * s, 0.15, 0.03), board(0.55 * s, 0.75, 0.03), board(0.05 * s, 1.35, 0.03), board(-0.4 * s, 1.35, 0.03), board(0.1 * s, 0.75, 0.03)];
      const put = (p, q2, r) => (s > 0 ? things.tri(p, q2, r, dark, 1) : things.tri(p, r, q2, dark, 1));
      for (let p = 0; p < 4; p++) put(arrow[p], arrow[p + 1], arrow[5]);
      things.box(c[0] - fx * 0.1, c[1] - 1.6, c[2] - fz * 0.1, 0.14, 1.7, 0.14, a, dark);
    }
    if (b.hairpin) people.push(b);
  }

  /** A gate over the road, with a strip of squares across it, high enough for the eye behind the car to pass under. */
  const gate = (i, high, inkA, inkB, rowsOf) => {
    const wide = road.half[i] + SHOULDER + 0.6;
    for (const side of [-1, 1]) {
      const p = point(i, side * wide, -0.4);
      things.box(p[0], p[1], p[2], 0.55, high + 0.4, 0.55, road.a[i], inkA, 1);
    }
    const m = 12;
    const e = [road.tx[i] * 0.2, road.tz[i] * 0.2];
    const on = (u, v, f) => {
      const p = point(i, u * wide, high + v);
      return [p[0] + e[0] * f, p[1], p[2] + e[1] * f];
    };
    for (let r = 0; r < rowsOf; r++)
      for (let q = 0; q < m; q++) {
        const a = -1 + (q / m) * 2, b = a + 2 / m, lo = -1.5 + (r / rowsOf) * 1.5, hi = lo + 1.5 / rowsOf;
        const ink = (q + r) % 2 ? inkA : inkB;
        things.quad(on(a, lo, -1), on(b, lo, -1), on(b, hi, -1), on(a, hi, -1), ink, 1);
        things.quad(on(b, lo, 1), on(a, lo, 1), on(a, hi, 1), on(b, hi, 1), ink, 1);
      }
  };
  gate(START, 11, rgb('#d7ff1f'), dark, 1);
  gate(road.finish, 11.2, white, dark, 3);
  for (const i of road.splits) gate(i, 11, edge, rgb(sky.line), 1);
  for (let q = 0; q < 14; q++)
    for (let r = 0; r < 2; r++) {
      const i = road.finish + r, h = road.half[i];
      const a = -h + (q / 14) * 2 * h, b = a + (2 * h) / 14;
      land.quad(point(i, a, 0.015), point(i, b, 0.015), point(i + 1, b, 0.015), point(i + 1, a, 0.015), (q + r) % 2 ? white : dark, 1);
    }

  // ---------- what grows and stands ----------
  const leaf = sky.leaf.map(rgb), trunk = rgb(sky.trunk), walls = sky.wall.map(rgb), roof = rgb(sky.roof);
  const grow = {
    cypress(x, y, z, s, ink) {
      things.tube(x, y - 0.6, z, 0.75 * s, 1.15 * s, 2 * s, 5, ink, s);
      things.tube(x, y + 1.4 * s - 0.6, z, 1.15 * s, 0, 7.4 * s, 5, ink, s);
    },
    umbrella(x, y, z, s, ink) {
      things.tube(x, y - 0.6, z, 0.3 * s, 0.22 * s, 4.6 * s, 4, trunk, s);
      things.tube(x, y + 3.6 * s, z, 1.5 * s, 3 * s, 0.9 * s, 7, ink, s);
      things.tube(x, y + 4.5 * s, z, 3 * s, 1.3 * s, 0.9 * s, 7, ink, s);
    },
    pine(x, y, z, s, ink) {
      things.tube(x, y - 0.5, z, 0.3 * s, 0.3 * s, 1.4 * s, 4, trunk);
      for (const [r, h, up] of [[2.1, 2.6, 0.7], [1.6, 2.3, 2.3], [1.05, 2.3, 3.8]]) things.tube(x, y + up * s, z, r * s, 0, h * s, 6, ink, up + s);
      if (sky.ground[2] === '#ffffff') things.tube(x, y + 4.75 * s, z, 0.62 * s, 0, 1.42 * s, 6, white, 3.8 + s);
    },
    bush(x, y, z, s, ink) {
      things.tube(x, y - 0.4, z, 0.7 * s, 1 * s, 0.9 * s, 5, ink, s);
      things.tube(x, y + 0.5 * s, z, 1 * s, 0.2 * s, 0.7 * s, 5, ink, s);
    },
    agave(x, y, z, s, ink) {
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * Math.PI * 2 + s, c = Math.cos(a), d = Math.sin(a);
        const tip = [x + c * 1.7 * s, y + 1.7 * s, z + d * 1.7 * s], l = [x - d * 0.3 * s, y - 0.2, z + c * 0.3 * s], r = [x + d * 0.3 * s, y - 0.2, z - c * 0.3 * s];
        things.tri(l, r, tip, ink);
        things.tri(r, l, tip, ink);
      }
    },
    stone(x, y, z, s) {
      things.tube(x, y - 0.8, z, 1.3 * s, 0.7 * s, 1.9 * s, 5, rock, s * 3);
    },
  };
  const area = (x1 - x0 + 200) * (z1 - z0 + 200);
  const count = Math.round(Math.min(1500, area / 210) * detail);
  for (let q = 0; q < count; q++) {
    const x = x0 - 100 + next() * (x1 - x0 + 200), z = z0 - 100 + next() * (z1 - z0 + 200);
    const kind = sky.trees[Math.floor(next() * sky.trees.length)], size = 0.75 + next() * 0.7, ink = leaf[Math.floor(next() * leaf.length)], odd = next();
    // Trees stand in woods, not evenly.
    if (noise(x / 40, z / 40) < -0.25 + odd * 0.3) continue;
    const [y, least] = ground(x, z);
    if (least < 3.4 || least > 100) continue;
    const [y2] = ground(x + 1.5, z + 1.5);
    if (Math.abs(y2 - y) > 2.4) grow.stone(x, y, z, size * 1.3);
    else if (least < 7 && kind !== 'cypress') grow[odd < 0.5 ? 'stone' : 'bush'](x, y, z, size * 0.8, ink);
    else grow[odd > 0.94 ? 'stone' : kind](x, y, z, size, ink);
  }

  const house = (x, z, a, big) => {
    const [y, least] = ground(x, z);
    if (least < 6) return;
    const ink = walls[Math.floor(next() * walls.length)];
    const w = 5 + big * 2, d = 6 + big * 3, h = 3.6 + big * 2;
    const p = things.box(x, y - 2, z, w, h + 2, d, a, ink);
    const top = 1 + 2 / (h + 2);
    const ridge = (k) => {
      const u = p(-1, top, k), v = p(1, top, k);
      return [(u[0] + v[0]) / 2, u[1], (u[2] + v[2]) / 2];
    };
    things.quad(p(1.15, 1, 1.1), p(1.15, 1, -1.1), ridge(-1.1), ridge(1.1), roof);
    things.quad(p(-1.15, 1, -1.1), p(-1.15, 1, 1.1), ridge(1.1), ridge(-1.1), roof);
    things.tri(p(-1.1, 1, 1), p(1.1, 1, 1), ridge(1), ink);
    things.tri(p(1.1, 1, -1), p(-1.1, 1, -1), ridge(-1), ink);
  };
  const tower = (x, z, a) => {
    const [y, least] = ground(x, z);
    if (least < 5) return;
    things.box(x, y - 2, z, 3.2, 17, 3.2, a, walls[1]);
    things.box(x, y + 11.6, z, 3.7, 0.5, 3.7, a, white);
    things.box(x, y + 15, z, 3.8, 0.5, 3.8, a, white);
    things.tube(x, y + 15.5, z, 2.5, 0, 4.6, 4, roof, a + Math.PI / 4);
  };
  // A village by the finish and another half way, each with its bell tower.
  for (const [at, side] of [[road.finish + 46, 1], [Math.round(road.n * 0.46), -1]])
    for (let q = 0; q < 7; q++) {
      const i = clamp(at + Math.round((next() - 0.5) * 60), 0, n - 1), d = side * (road.half[i] + 14 + next() * 26);
      const p = point(i, d);
      if (q) house(p[0], p[2], road.a[i] + Math.round(next() * 2) * 1.57 + 0.2, next());
      else tower(p[0], p[2], road.a[i]);
    }

  // People at the hairpins and the finish, with flags.
  const stand = (i, side, off) => {
    const p = point(i, side * (road.half[i] + SHOULDER + 1.1 + off));
    const [y] = ground(p[0], p[2]);
    const s = 0.9 + next() * 0.2, a = road.a[i];
    things.box(p[0], y - 0.2, p[2], 0.42 * s, 0.95 * s, 0.32, a, dark);
    things.box(p[0], y + 0.7 * s, p[2], 0.56 * s, 0.62 * s, 0.36, a, walls[Math.floor(next() * walls.length)]);
    things.tube(p[0], y + 1.36 * s, p[2], 0.17, 0.17, 0.32, 5, rgb('#ff9a6a'));
    if (next() < 0.35) {
      const f = [p[0] + 0.4, y, p[2]];
      things.box(f[0], y, f[2], 0.06, 2.9, 0.06, 0, white, 1);
      const ink = [rgb('#d7ff1f'), edge, rgb('#ff2456')][Math.floor(next() * 3)];
      const c = Math.cos(a), t = Math.sin(a);
      const flag = [[f[0], y + 2, f[2]], [f[0] + c * 1.2, y + 2.1, f[2] + t * 1.2], [f[0] + c * 1.2, y + 2.9, f[2] + t * 1.2], [f[0], y + 2.9, f[2]]];
      things.quad(...flag, ink, 1);
      things.quad(...flag.reverse(), ink, 1);
    }
  };
  for (const b of people) {
    const mid = Math.round((b.at + b.to) / 2);
    const out = b.side > 0 ? -1 : 1;
    if (!(out > 0 ? road.right : road.left)[mid]) continue;
    for (let q = 0; q < 9 * detail; q++) stand(clamp(mid - 6 + Math.round(next() * 26), 0, n - 1), out, next() * 1.6);
  }
  for (let q = 0; q < 26 * detail; q++) stand(clamp(road.finish - 14 + Math.round(next() * 34), 0, n - 1), next() < 0.5 ? -1 : 1, next() * 1.8);

  const paint = new THREE.MeshBasicMaterial({ vertexColors: true });
  const near = land.build(paint), extra = things.build(paint);
  return { near, extra, ground, bends, paint };
}

/** What lies too far to reach: the sky, the sun, and three ranges, one behind the other. They go where the camera goes. */
export function buildSky(THREE, sky, seed) {
  const group = new THREE.Group();
  const next = chance(hash(`sky ${seed}`));
  const flat = (options) => new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, ...options });
  const colour = (hex) => new THREE.Color(hex);
  const dome = new THREE.SphereGeometry(1400, 24, 16);
  const [top, mid, low] = sky.sky.map(colour);
  const at = dome.attributes.position;
  const inks = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const h = at.getY(i) / 1400;
    const c = h < 0.2 ? low.clone().lerp(mid, smooth((h - 0.02) / 0.2)) : mid.clone().lerp(top, smooth((h - 0.2) / 0.45));
    c.toArray(inks, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(inks, 3));
  const put = (mesh, order) => {
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  put(new THREE.Mesh(dome, flat({ vertexColors: true, side: THREE.BackSide })), -10);
  const way = new THREE.Vector3(...sky.sunAt).normalize().multiplyScalar(1250);
  for (const [r, ink, opacity, order] of [[235, sky.halo, 0.35, -9], [165, sky.halo, 0.6, -8], [110, sky.sun, 1, -7]]) {
    const disc = put(new THREE.Mesh(new THREE.CircleGeometry(r, 40), flat({ color: ink, transparent: opacity < 1, opacity })), order);
    disc.position.copy(way);
    disc.lookAt(0, 0, 0);
  }
  for (let q = 0; q < 9; q++) {
    const a = next() * Math.PI * 2, wide = 120 + next() * 200;
    const cloud = put(new THREE.Mesh(new THREE.CircleGeometry(1, 14), flat({ color: sky.cloud, transparent: true, opacity: 0.75 })), -6);
    cloud.scale.set(wide, wide * 0.1, 1);
    cloud.position.set(Math.cos(a) * 1150, 330 + next() * 330, Math.sin(a) * 1150);
    cloud.lookAt(0, cloud.position.y, 0);
  }
  const far = [[1050, 270, 2], [860, 175, 1], [680, 95, 0]];
  far.forEach(([r, high, ink], layer) => {
    const N = 90;
    const points = [], order = [];
    const tops = Array.from({ length: N }, (_, i) => {
      const jag = i % 2 ? 0.55 + next() * 0.5 : 0.35 + next() * 0.35;
      return high * jag * (0.75 + 0.4 * Math.sin(i * 0.31 + layer * 2 + (seed % 7)));
    });
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      points.push(Math.cos(a) * r, -520, Math.sin(a) * r, Math.cos(a) * r, tops[i], Math.sin(a) * r);
      const j = (i + 1) % N;
      order.push(i * 2, i * 2 + 1, j * 2, j * 2, i * 2 + 1, j * 2 + 1);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    shape.setIndex(order);
    put(new THREE.Mesh(shape, flat({ color: sky.ridges[ink], side: THREE.DoubleSide })), -5 + layer);
  });
  return group;
}
