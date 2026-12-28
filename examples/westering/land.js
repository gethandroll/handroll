// The islands as they are drawn: the very triangles the glider meets, in colours of their own kind, and what stands on them.
import { CELL, grow, stream } from './islands.js';
import { shallows, solid } from './look.js';

const SAND = [1, 0.9, 0.6];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const list = (...all) => all.map(hex);
const C = {
  grass: list(0x4fe07a, 0x24c274, 0x0fa574),
  jungle: list(0x1fc98a, 0x0fa878, 0x0b8a72),
  coral: list(0xff7d5e, 0xffa862, 0xf0567c, 0xffc36e),
  strata: list(0xff6b45, 0xff9250, 0xe8435e, 0xffb45e, 0xd13a72),
  flowers: list(0xff3f86, 0xffd52e, 0x9450ff, 0xff7f2e, 0x35d884, 0xff5f6b, 0xfff0a8),
  violet: list(0x7a55e8, 0x9b78ff, 0x5b41c4),
  snow: list(0xffffff, 0xffe6f4),
  dune: list(0xffc94f, 0xffb03d, 0xff9636),
  terrace: list(0xffd76e, 0x66d873, 0xffa65c, 0x3fc77c),
  magma: list(0xb5367a, 0x8e2c74, 0xd9486a),
};

/** The colour of the ground: `h` its height, `steep` its slope, `u` and `v` the place on the island, `r` a number of the place's own. */
function paint(o, h, steep, u, v, r, out) {
  let c;
  const pick = (from, k) => from[Math.abs(Math.floor(k)) % from.length];
  if (h < 3.2 && o.kind !== 'stacks') c = SAND;
  else
    switch (o.kind) {
      case 'volcano': {
        const d = Math.hypot(u, v);
        if (d < 0.2 && h < o.high * 0.6 && h > o.high * 0.3) c = d < 0.13 ? [1.6, 1.05, 0.25] : [1.5, 0.5, 0.2];
        else if (h > o.high * 0.42 + r * 16) c = pick(C.magma, h / 13);
        else c = pick(C.jungle, r * 3);
        break;
      }
      case 'stacks':
        c = steep < 0.55 && h > 20 ? pick(C.grass, r * 2) : pick(C.coral, (h + 60) / 13);
        break;
      case 'mesa':
        c = h < 14 ? hex(0x2fd6c6) : steep < 0.35 && h > o.high * 0.5 ? pick([C.dune[1], C.coral[1]], r * 2) : pick(C.strata, h / 11);
        break;
      case 'town':
        c = steep > 0.7 ? hex(0xfff0cf) : pick(C.terrace, h / 11);
        break;
      case 'fields':
        c = pick(C.flowers, (u * Math.cos(o.a) + v * Math.sin(o.a)) * 9 + 40);
        break;
      case 'peaks':
        c = h > o.high * 0.56 + r * 26 && steep < 1.5 ? pick(C.snow, r * 2) : h > 46 + r * 22 ? pick(C.violet, h / 17 + r) : pick(C.jungle, r * 3);
        break;
      case 'dunes':
        c = pick(C.dune, steep * 3 + r);
        break;
      case 'start':
        c = steep > 0.9 ? pick([C.coral[1], C.coral[3], hex(0xff8f76)], h / 12) : pick(C.grass, r * 2.4);
        break;
      default:
        c = steep > 1.05 ? pick(C.coral, h / 12) : pick(o.kind === 'woods' ? C.jungle : C.grass, h / 40 + r);
    }
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

// ---- what stands on them: small things made of a few boxes and cones, each one geometry with its colours in it ----

function parts(THREE, pieces) {
  const at = [];
  const colour = [];
  for (const [shape, tint, x, y, z, turn = 0] of pieces) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (turn) g.rotateY(turn);
    g.translate(x, y, z);
    at.push(...g.attributes.position.array);
    for (let i = 0; i < g.attributes.position.count; i++) colour.push(...tint);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return out;
}
const OWN = [1, 1, 1]; // takes the colour of each one

function things(THREE) {
  const cone = (r, h, n = 5) => new THREE.ConeGeometry(r, h, n);
  const box = (a, b, c) => new THREE.BoxGeometry(a, b, c);
  const rod = (a, b, h, n = 5) => new THREE.CylinderGeometry(a, b, h, n);
  const leaf = [];
  for (let k = 0; k < 6; k++) {
    const g = new THREE.ConeGeometry(1.1, 6.4, 3);
    g.scale(1, 1, 0.35);
    g.rotateZ(Math.PI / 2 + 0.35);
    g.translate(-3, 8.4, 0);
    g.rotateY((k * Math.PI) / 3);
    leaf.push([g, k % 2 ? hex(0x1fcf7a) : hex(0x12a86c), 0, 0, 0]);
  }
  return {
    pine: parts(THREE, [
      [cone(3.4, 6, 5), OWN, 0, 4.2, 0],
      [cone(2.5, 5, 5), OWN, 0, 7.6, 0, 0.6],
    ]),
    round: parts(THREE, [
      [rod(0.4, 0.6, 3, 4), hex(0x9a4a5e), 0, 1.4, 0],
      [new THREE.IcosahedronGeometry(3.5, 0), OWN, 0, 5.2, 0],
    ]),
    palm: parts(THREE, [[rod(0.35, 0.6, 8.6, 4), hex(0xd98a55), 0, 4.2, 0], ...leaf]),
    house: parts(THREE, [
      [box(7, 5.6, 6), hex(0xfffbf0), 0, 2.2, 0],
      [cone(5.6, 3.8, 4), OWN, 0, 6.8, 0, Math.PI / 4],
      [box(1.2, 1.7, 0.3), [1.5, 1.2, 0.45], -1.7, 2.8, 3.05],
      [box(1.2, 1.7, 0.3), [1.5, 1.2, 0.45], 1.6, 2.8, 3.05],
    ]),
    tower: parts(THREE, [
      [rod(3.6, 4.8, 9, 8), hex(0xfffbf0), 0, 4.5, 0],
      [rod(3, 3.6, 8, 8), hex(0xe6197f), 0, 13, 0],
      [rod(2.4, 3, 7, 8), hex(0xfffbf0), 0, 20.5, 0],
      [rod(2.2, 2.2, 3.4, 8), [1.9, 1.6, 0.7], 0, 25.6, 0],
      [cone(3.2, 3, 8), hex(0xe6197f), 0, 28.8, 0],
    ]),
    mill: parts(THREE, [
      [rod(2, 3.2, 11, 6), hex(0xfffbf0), 0, 5.5, 0],
      [cone(2.8, 3.4, 6), hex(0x2340c8), 0, 12.6, 0],
      ...[0, 1, 2, 3].map((k) => {
        const g = box(1.5, 8, 0.25);
        g.translate(0, 4.6, 0);
        g.rotateZ((k * Math.PI) / 2 + 0.4);
        return [g, hex(0xffe07a), 0, 10.6, 3.2];
      }),
    ]),
    rock: parts(THREE, [[new THREE.DodecahedronGeometry(3, 0), OWN, 0, 1, 0]]),
  };
}

// Which things stand on which island: how many at most, where the ground suits them, and their colours.
const ROOFS = list(0xff4f5e, 0xff7f3a, 0x2b6bff, 0xffc52e, 0xe6197f);
const STANDS = {
  start: [['round', 26, 4, 150, 0.8, C.jungle], ['house', 5, 40, 150, 0.4, ROOFS]],
  ridge: [['round', 80, 5, 120, 0.8, list(0x18b878, 0x0f9d74, 0xffb52e)]],
  volcano: [['palm', 34, 3, 40, 0.7, C.grass], ['rock', 26, 60, 150, 1.5, list(0x6a2468, 0xff5a3c)]],
  atoll: [['palm', 64, 2.6, 60, 0.9, C.grass], ['house', 4, 4, 30, 0.6, ROOFS]],
  stacks: [['round', 24, 30, 200, 0.6, C.grass]],
  town: [['house', 74, 7, 200, 0.5, ROOFS], ['tower', 1, 10, 200, 0.6, ROOFS], ['round', 34, 5, 200, 0.6, C.jungle]],
  mesa: [['rock', 22, 60, 200, 0.5, C.strata], ['palm', 26, 4, 16, 0.6, C.grass]],
  fields: [['mill', 5, 14, 200, 0.4, ROOFS], ['house', 10, 6, 200, 0.4, ROOFS], ['round', 20, 5, 200, 0.6, list(0xffffff, 0xffb8dc, 0x2bc77c)]],
  peaks: [['pine', 90, 5, 70, 0.9, list(0x0f9d74, 0x0b7f70, 0x18b878)]],
  dunes: [['palm', 28, 3, 14, 0.5, C.grass], ['house', 6, 6, 40, 0.4, list(0xffffff, 0x25c7c7)]],
  woods: [['pine', 130, 5, 200, 0.95, list(0x0f9d74, 0x0b7f70, 0xffb52e, 0xff6d3d, 0x18b878)]],
};

export function createLand(THREE, scene, look, chain) {
  const ground = solid(THREE, look);
  const water = shallows(THREE, look);
  const kinds = things(THREE);
  /** @type {Map<number, any>} The islands being made or drawn, by their place in the chain. */
  const drawn = new Map();
  let few = 1; // the part of the things that stand, less on a slow phone

  /** Makes one island a little at a time: each `next()` is a small piece of work. */
  function* build(o, put) {
    while (!grow(o, 6)) yield;
    const { n, grid, size } = o;
    const at = new Float32Array(n * n * 3);
    const colour = new Float32Array(n * n * 3);
    const depth = new Float32Array(n * n);
    const r = stream(o.seed);
    const c = [0, 0, 0];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const h = grid[k];
        at[k * 3] = i * CELL - size;
        at[k * 3 + 1] = h;
        at[k * 3 + 2] = size - j * CELL;
        depth[k] = -h;
        const steep = Math.hypot(grid[Math.min(k + 1, n * n - 1)] - grid[Math.max(0, k - 1)], grid[Math.min(k + n, n * n - 1)] - grid[Math.max(0, k - n)]) / (2 * CELL);
        paint(o, h, steep, (i * CELL) / size - 1, (j * CELL) / size - 1, r(), c);
        colour.set(c, k * 3);
      }
      if (j % 8 === 7) yield;
    }
    const land = [];
    const wet = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        for (const [p, q, s] of [[a, a + 1, a + n], [a + n + 1, a + n, a + 1]]) {
          const top = Math.max(grid[p], grid[q], grid[s]);
          if (top > 0) land.push(p, q, s);
          if (top > -17 && Math.min(grid[p], grid[q], grid[s]) < 0.5) wet.push(p, q, s);
        }
      }
      if (j % 16 === 15) yield;
    }
    const place = new THREE.BufferAttribute(at, 3);
    const solidShape = new THREE.BufferGeometry();
    solidShape.setAttribute('position', place);
    solidShape.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    solidShape.setIndex(land);
    const wetShape = new THREE.BufferGeometry();
    wetShape.setAttribute('position', place);
    wetShape.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
    wetShape.setIndex(wet);
    // Its bounds are known: they are not worked out from every corner.
    for (const g of [solidShape, wetShape]) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 40, 0), size * 1.5 + 60);
    const group = new THREE.Group();
    group.position.set(o.x, 0, -o.s);
    const shore = new THREE.Mesh(wetShape, water);
    shore.renderOrder = -5;
    group.add(new THREE.Mesh(solidShape, ground), shore);
    put(group);
    yield;

    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const where = new THREE.Vector3();
    const big = new THREE.Vector3();
    const tint = new THREE.Color();
    for (const [name, most, from, to, steepest, tints] of STANDS[o.kind]) {
      const mesh = new THREE.InstancedMesh(kinds[name], ground, most);
      let count = 0;
      const want = most === 1 ? 1 : Math.ceil(most * few);
      for (let tries = 0; count < want && tries < want * 9; tries++) {
        const i = 2 + Math.floor(r() * (n - 4));
        const j = 2 + Math.floor(r() * (n - 4));
        const k = j * n + i;
        const h = grid[k];
        const steep = Math.hypot(grid[k + 1] - grid[k - 1], grid[k + n] - grid[k - n]) / (2 * CELL);
        if (h < from || h > to || steep > steepest) continue;
        where.set(i * CELL - size, h - 0.6, size - j * CELL);
        const s = (name === 'tower' ? 1.25 : name === 'mill' ? 1.4 : 1) * r.in(0.8, 1.35);
        m.compose(where, turn.setFromAxisAngle(up, name === 'house' || name === 'mill' ? r.in(-0.4, 0.4) : r() * 6.3), big.set(s, s * r.in(0.85, 1.2), s));
        mesh.setMatrixAt(count, m);
        mesh.setColorAt(count, tint.setRGB(...r.pick(tints)));
        count++;
      }
      mesh.count = count;
      if (!count) continue;
      mesh.boundingSphere = solidShape.boundingSphere;
      group.add(mesh);
      yield;
    }
  }

  function drop(i) {
    const one = drawn.get(i);
    drawn.delete(i);
    if (!one.group) return;
    scene.remove(one.group);
    one.group.traverse((mesh) => {
      if (mesh.isInstancedMesh) mesh.dispose();
      else mesh.geometry?.dispose();
    });
  }

  return {
    /**
     * Has the islands from the one at `s` to `reach` metres on ready, working for at most `ms` milliseconds. An island nearer
     * than `now` metres is finished whatever it takes.
     */
    ready(s, reach, ms, now = 0) {
      const end = performance.now() + ms;
      const here = chain.near(s).i;
      for (const i of drawn.keys()) if (i < here - 1 || chain.at(i).s - chain.at(i).size > s + reach + 900) drop(i);
      for (let i = Math.max(0, here - 1); ; i++) {
        const o = chain.at(i);
        const away = o.s - o.size - s;
        if (away > reach) return true;
        let one = drawn.get(i);
        if (!one) {
          one = { group: null, work: null };
          one.work = build(o, (group) => {
            one.group = group;
            scene.add(group);
          });
          drawn.set(i, one);
        }
        while (one.work && (away < now || performance.now() < end)) if (one.work.next().done) one.work = null;
        if (one.work) return false;
      }
    },
    set few(part) {
      few = part;
    },
    dispose() {
      for (const i of drawn.keys()) drop(i);
      ground.dispose();
      water.dispose();
      for (const g of Object.values(kinds)) g.dispose();
    },
  };
}
