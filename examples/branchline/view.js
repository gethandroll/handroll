// The scene: the model on its table, seen from above at a slant, and everything on it that moves. It reads the game and
// never changes it.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { INK, LINE_COLOURS, signSheet } from './glyphs.js';
import { COLS, D, MOUNTAIN, ROWS, STEP, W, groundAt, heightAt } from './land.js';
import * as model from './model.js';
import { makeFalling, makeSigns, makeWater, paper, sky } from './paint.js';
import { HZ, SEASON, SEATS, roomAt, seasonOf, townSize } from './rules.js';

const PITCH = 0.98; // how far the view leans over, in radians above the horizon
const HOUSES = [2, 4, 7, 10, 13, 16, 19, 22];
const CROWD = ['#ff2f6e', '#2546ff', '#ffd400', '#12c2b0', '#ff7a1a', '#ffffff', '#9a22ff'];
const SHARP = [2, 1.6, 1.25, 1]; // screen pixels drawn for each CSS pixel, from the finest
const WHITE = '#ffffff';
const HOT = '#ff1f3d';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const chance = (n) => {
  const h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Many of one thing, each with its own place and colour. */
function crowdOf(geometry, most, { fall = false, shadow = false, moving = false } = {}) {
  const g = geometry;
  const mesh = new THREE.InstancedMesh(g, paper({ tint: true, fall, snow: moving ? 0 : 0.95, lamps: moving ? 0.5 : 0 }), most);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
  g.setAttribute('tint', tint);
  const autumn = fall && new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
  if (autumn) g.setAttribute('fall', autumn);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.receiveShadow = !moving;
  if (moving) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color();
  return {
    mesh,
    clear: () => (mesh.count = 0),
    add(matrix, hex, fallHex) {
      if (mesh.count >= most) return -1;
      const n = mesh.count++;
      mesh.setMatrixAt(n, matrix);
      c.set(hex);
      tint.setXYZ(n, c.r, c.g, c.b);
      if (autumn) {
        c.set(fallHex);
        autumn.setXYZ(n, c.r, c.g, c.b);
      }
      return n;
    },
    done() {
      mesh.instanceMatrix.needsUpdate = true;
      tint.needsUpdate = true;
      if (autumn) autumn.needsUpdate = true;
      if (moving)
        for (const [a, size] of [
          [mesh.instanceMatrix, 16],
          [tint, 3],
        ]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, mesh.count * size);
        }
    },
  };
}

export function createView(canvas, { still = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // nothing that casts a shadow moves, so it is drawn only when the model changes
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  const camera = new THREE.PerspectiveCamera(24, 1, 5, 400);
  const sun = new THREE.DirectionalLight('#fff4dc', 2.5);
  sun.position.set(-22, 34, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 100 });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0006;
  const light = new THREE.HemisphereLight('#dfeaff', '#ffd9b8', 1.75);
  scene.add(sun, light);

  const water = makeWater();
  const signs = makeSigns(signSheet());
  const falling = makeFalling();
  scene.add(water.mesh, signs.mesh, falling.mesh);

  const shadowOf = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const ground = shadowOf(new THREE.Mesh(new THREE.BufferGeometry(), paper({ lamps: 0.16 })));
  const tracks = LINE_COLOURS.map(() => shadowOf(new THREE.Mesh(new THREE.BufferGeometry(), paper({ snow: 0, lamps: 0.55 }))));
  // The line being drawn: the stretches that stand, and the one that still follows the thumb.
  const ghosts = [0, 1].map(() => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), paper({ snow: 0, lamps: 0.55 }));
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    mesh.position.y = 0.06;
    return mesh;
  });
  const drawn = [[], []];
  // The block stands on a table without an edge, so its shadow there is one flat sheet, drawn as such.
  const table = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
  table.position.set(1.5, -1.7, -1.2);
  scene.add(ground, ...tracks, ...ghosts, table);
  for (const t of tracks) t.frustumCulled = false;

  const houses = crowdOf(model.houseGeometry(), 420, { shadow: true });
  const towers = crowdOf(model.towerGeometry(), 110, { shadow: true });
  const pines = crowdOf(model.pineGeometry(), 620, { fall: true, shadow: true });
  const bushes = crowdOf(model.bushGeometry(), 620, { fall: true, shadow: true });
  const fields = crowdOf(model.fieldGeometry(), 130, { fall: true });
  const plazas = crowdOf(new model.Sheet().paint('#ffffff', { own: 1 }).tube(0, 0, -1.1, 0.27, 1.1, 1.06, 20).paint(WHITE).tube(0, 0, 0.27, 0.28, 0.86, 0.86, 20).geometry(), 24);
  const marks = [0, 1, 2, 3, 4, 5].map((k) => crowdOf(model.landmark(k), 14, { shadow: true }));
  const sails = crowdOf(model.sailsGeometry(), 10, { moving: true });
  const wheels = crowdOf(model.wheelGeometry(), 4, { moving: true });
  sails.mesh.material.side = wheels.mesh.material.side = THREE.DoubleSide;
  const engines = crowdOf(model.engineGeometry(), 40, { moving: true });
  const cars = crowdOf(model.carGeometry(), 120, { moving: true });
  const pegs = crowdOf(model.pegGeometry(), 900, { moving: true });
  const drifts = crowdOf(new model.Sheet().paint('#ffffff', { own: 1 }).tube(0, 0, 0, 0.16, 0.3, 0.12, 6).geometry(), 700);
  const puffs = crowdOf(model.puffGeometry(), 90, { moving: true });
  const boats = crowdOf(model.boatGeometry(), 6, { moving: true });
  const clouds = crowdOf(model.cloudGeometry(), 8, { moving: true });
  const balloon = new THREE.Mesh(model.balloonGeometry(), paper({ snow: 0 }));
  const bird = new model.Sheet().paint('#ffffff').tri([0, 0, 0.1], [0.05, 0, -0.12], [0.42, 0.14, 0]).tri([0, 0, 0.1], [-0.42, 0.14, 0], [-0.05, 0, -0.12]).geometry();
  const birds = crowdOf(bird, 9, { moving: true });
  birds.mesh.material.side = THREE.DoubleSide;
  const plates = crowdOf(new model.Sheet().paint('#ffffff', { own: 1 }).box(-0.5, 0, -0.5, 0.5, 0.05, 0.5).geometry(), 90, { moving: true });
  const trunk = new THREE.Mesh(new model.Sheet().paint('#ffb35c').barrel(-0.75, 0.5, 0.16, 0, 0.12, 7).paint('#1faa4d').barrel(0.35, 1.1, 0.24, 0, 0.36, 7).geometry(), paper({ snow: 0 }));
  trunk.visible = false;
  const all = [houses, towers, pines, bushes, fields, plazas, ...marks, sails, wheels, drifts, engines, cars, pegs, puffs, boats, clouds, birds, plates];
  scene.add(...all.map((c) => c.mesh), balloon, trunk);
  const beams = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 3.6, 0.1, -0.62, 3.6, 0.1, 0.62, 0, 0, 0, -3.6, 0.1, 0.62, -3.6, 0.1, -0.62], 3)),
    new THREE.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
  );
  scene.add(beams);

  let game = null;
  let papers = null;
  let width = 1;
  let height = 1;
  let inset = { top: 0, bottom: 0 };
  let sharp = 0;
  let clock = 0;
  let stale = 0; // 1: the towns and woods must be set again; 2: the lines too
  const built = LINE_COLOURS.map(() => '');
  let spots = []; // of each town: where its landmark, houses and people stand
  let smoke = [];
  let pops = [];
  let bits = [];
  const puffed = new Map(); // by train, how close its next puff of steam is
  let knobs = []; // the round handles at the ends of lines
  let held = -1; // the line being drawn, whose own track gives way to the sketch
  let lit = -1; // the line being looked at
  let bad = null; // what the season does to the tracks, as they were last set
  const fresh = new Map(); // houses that have just been built, by town: they spring up
  const eye = { x: 0, z: 0, d: 60, yaw: 0, pitch: PITCH };
  const want = { x: 0, z: 0, d: 60 };
  let hands = null; // where the player has moved the view, or null while it frames the country by itself
  let ride = null; // the train being followed
  let orbit = 0;
  let lake = [];

  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const set = (x, y, z, turn = 0, size = 1, tall = size) => m4.compose(v1.set(x, y, z), q4.setFromAxisAngle(UP, turn), v2.set(size, tall, size));
  /** A thing lying from one point to another, as a carriage on a slope. */
  const bx = new THREE.Vector3();
  const by = new THREE.Vector3();
  const bz = new THREE.Vector3();
  const along = (a, b, size = 1) => {
    bx.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]).normalize();
    bz.crossVectors(bx, UP).normalize();
    by.crossVectors(bz, bx);
    m4.makeBasis(bx, by, bz).scale(v2.set(size, size, size));
    return m4.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  };

  // ---------- what stands still ----------

  function setTracks() {
    for (let i = 0; i < tracks.length; i++) {
      const line = game.net.lines[i];
      const key = line ? `${line.legs.map((l) => `${l.way.n}:${l.way.x[9 % l.way.n]}:${l.way.z[l.way.n >> 1]}:${l.way.y.reduce((a, b) => a + b, 0)}`)}` : '';
      if (key === built[i]) continue;
      built[i] = key;
      tracks[i].geometry.dispose();
      const s = new model.Sheet();
      for (const leg of line?.legs ?? []) model.trackGeometry(s, leg.way, LINE_COLOURS[i], papers, game.land, i * 0.03);
      tracks[i].geometry = s.geometry();
      tracks[i].visible = Boolean(line);
    }
  }

  function setTowns() {
    const { land, state, net } = game;
    // What is taken: a fine grid of how close each place is to a track or a building.
    const N = 4;
    const cols = W * N;
    const rows = D * N;
    const near = new Uint8Array(cols * rows); // 1 too close for a tree, 2 for a house, 4 for a landmark
    const mark = (x, z, r, as) => {
      for (let j = Math.floor((z - r + D / 2) * N); j <= (z + r + D / 2) * N; j++)
        for (let i = Math.floor((x - r + W / 2) * N); i <= (x + r + W / 2) * N; i++)
          if (i >= 0 && j >= 0 && i < cols && j < rows && (i / N - W / 2 - x) ** 2 + (j / N - D / 2 - z) ** 2 <= r * r) near[j * cols + i] |= as;
    };
    const taken = (x, z, as) => near[clamp(Math.round((z + D / 2) * N), 0, rows - 1) * cols + clamp(Math.round((x + W / 2) * N), 0, cols - 1)] & as;
    for (const line of net.lines)
      for (const { way } of line?.legs ?? [])
        for (let k = 0; k < way.n; k += 2)
          if (way.ground[k] !== 16) {
            mark(way.x[k], way.z[k], 0.85, 2);
            mark(way.x[k], way.z[k], 0.75, 4);
            mark(way.x[k], way.z[k], 1.08, 1);
          }
    for (const c of [houses, towers, fields, plazas, ...marks]) c.clear();
    const turning = [];
    spots = state.towns.map((town, t) => {
      const at = game.place(t);
      // The platform is as high as the highest track that comes to it, on a plinth where the ground falls away.
      let y = heightAt(land, at.x, at.z);
      for (const line of net.lines) for (const { way, ends } of line?.legs ?? []) for (const e of [0, 1]) if (ends[e] === t) y = Math.max(y, way.y[e ? way.n - 1 : 0]);
      const size = townSize(town.served);
      const lines = state.lines.flatMap((l, i) => (l?.towns.includes(t) ? [i] : []));
      const level = (x, z) => {
        const f = groundAt(land, x, z);
        return f >= 1.02 && f < MOUNTAIN && Math.abs(x) < W / 2 - 0.4 && Math.abs(z) < D / 2 - 0.4;
      };
      plazas.add(set(at.x, y, at.z), lines.length ? INK : '#ffffff');
      mark(at.x, at.z, 1.25, 2);
      mark(at.x, at.z, 1.6, 1);
      // The landmark stands behind the station if it can, or as near to that as the tracks leave room.
      let best = null;
      for (let k = 0; k < 24; k++) {
        const a = -Math.PI / 2 + (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI) / 12;
        for (const r of [1.55, 1.95, 2.4]) {
          const [x, z] = [at.x + Math.cos(a) * r, at.z + Math.sin(a) * r];
          const score = k * 0.2 + r + (level(x, z) ? 0 : 20);
          if (best && score >= best.score) continue;
          if (![0, 1, 2, 3].some((q) => taken(x + Math.cos(q * 1.57) * 0.3, z + Math.sin(q * 1.57) * 0.3, 4))) best = { x, z, score };
        }
      }
      const mark1 = best ?? { x: at.x, z: at.z - 1.55 };
      const my = heightAt(land, mark1.x, mark1.z);
      marks[at.kind].add(set(mark1.x, Math.max(my, 0.14), mark1.z, 0, 1.08), WHITE);
      mark(mark1.x, mark1.z, 0.85, 3);
      if (at.kind === 2) turning.push({ x: mark1.x, y: my + 1.2, z: mark1.z + 0.44, kind: 2 });
      if (at.kind === 5) turning.push({ x: mark1.x, y: my + 1.05, z: mark1.z, kind: 5 });
      const lamp = at.kind === 3 ? { x: mark1.x, y: my + 1.48, z: mark1.z } : null;
      // Houses gather round it as it grows, close ones first, wherever no track runs.
      const homes = [];
      const roofs = papers.roofs;
      for (let k = 0; homes.length < HOUSES[size - 1] && k < 90; k++) {
        const a = k * 2.399963 + at.turn;
        const r = 1.45 + 0.235 * Math.sqrt(k) * 1.25;
        const [x, z] = [at.x + Math.cos(a) * r * 1.05, at.z + Math.sin(a) * r];
        if (!level(x, z) || taken(x, z, 2)) continue;
        mark(x, z, 0.56, 2);
        mark(x, z, 0.5, 1);
        const tall = size >= 4 && homes.length < (size - 3) * 2;
        const turn = (Math.floor(chance(at.turn + k) * 4) * Math.PI) / 2 + (chance(at.turn + k * 7) - 0.5) * 0.5;
        const hy = heightAt(land, x, z);
        const list = tall ? towers : houses;
        const n = list.add(set(x, hy, z, turn, 0.94), roofs[Math.floor(chance(at.turn + k * 3) * roofs.length)]);
        homes.push({ list, n, x, y: hy, z, turn });
      }
      // Fields come with the second size.
      for (let k = 0, laid = 0; laid < Math.min(6, (size - 1) * 2) && k < 40; k++) {
        const a = k * 2.1 + at.turn * 0.7;
        const r = 3 + (k % 7) * 0.32;
        const [x, z] = [at.x + Math.cos(a) * r, at.z + Math.sin(a) * r];
        const flat = [-0.9, 0.9].every((dx) => [-0.65, 0.65].every((dz) => Math.floor(groundAt(land, x + dx, z + dz)) === 1 && Math.abs(x + dx) < W / 2 && Math.abs(z + dz) < D / 2 && !taken(x + dx, z + dz, 3)));
        if (!flat || Math.floor(groundAt(land, x, z)) !== 1 || taken(x, z, 3)) continue;
        mark(x, z, 1.15, 3);
        fields.add(set(x, 0.42, z, 0), papers.fields[k % papers.fields.length], '#ffb71f');
        laid++;
      }
      return { x: at.x, y, z: at.z, homes, kind: at.kind, lamp };
    });
    spots.turning = turning;
    pines.clear();
    bushes.clear();
    for (let j = 1; j < ROWS - 1; j++)
      for (let i = 1; i < COLS - 1; i++) {
        const n = j * COLS + i;
        const deep = land.woods[n];
        if (chance(n * 31 + land.number) > (deep ? 0.5 : 0.012)) continue;
        const x = i * STEP - W / 2 + (chance(n * 7) - 0.5) * 0.42;
        const z = j * STEP - D / 2 + (chance(n * 13) - 0.5) * 0.42;
        const f = groundAt(land, x, z);
        if (f < 1.08 || f > 5.5 || taken(x, z, 1)) continue;
        const high = f >= 2 ? 0.75 : 0.35;
        const list = chance(n * 17) < high ? pines : bushes;
        const k = Math.floor(chance(n * 23) * 3);
        const size = 0.8 + 0.5 * chance(n * 29);
        list.add(set(x, heightAt(land, x, z) - 0.02, z, chance(n) * 6, size), papers.trees[k], list === pines && chance(n * 37) < 0.65 ? papers.trees[k] : papers.fall[k]);
      }
    for (const c of [houses, towers, fields, plazas, pines, bushes, ...marks]) c.done();
    renderer.shadowMap.needsUpdate = true;
  }
  /** Heaps of snow, wet leaves or pools on the track that the season slows, so that the slow stretches can be seen. */
  function setDrifts() {
    drifts.clear();
    const now = game.trouble();
    bad = now;
    if (now)
      for (const line of game.net.lines)
        for (const { way } of line?.legs ?? [])
          for (let k = 2; k < way.n - 2; k += 2) {
            if (game.pace(way.ground[k], now) >= 0.6) continue;
            for (const s of [-1, 1]) {
              const n = k * 3 + s;
              const [x, z] = [way.x[k] + (chance(n + 5) - 0.5) * 0.9, way.z[k] + (chance(n + 9) - 0.5) * 0.9];
              const hex = now === 'snow' ? '#ffffff' : now === 'flood' ? papers.shoal : papers.fall[(k >> 1) % 3];
              drifts.add(set(x, way.y[k] + 0.06, z, n, 0.7 + chance(n) * 0.7), hex);
            }
          }
    drifts.done();
  }

  // ---------- the view ----------

  const aim = new THREE.Vector3();
  function placeCamera() {
    const { x, z, d, yaw, pitch } = eye;
    camera.position.set(x + Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(aim.set(x, 0, z));
    camera.updateMatrixWorld();
  }
  const p3 = new THREE.Vector3();
  const project = (x, y, z) => {
    p3.set(x, y, z).project(camera);
    return { x: ((p3.x + 1) / 2) * width, y: ((1 - p3.y) / 2) * height };
  };
  /** Finds the view that holds a stretch of country between the bars, as close as it can be. */
  function frameOn(box, pitch = PITCH) {
    const keep = { ...eye };
    Object.assign(eye, { x: (box.l + box.r) / 2, z: (box.t + box.b) / 2, d: 60, pitch });
    const top = inset.top;
    const tall = Math.max(120, height - inset.top - inset.bottom);
    for (let round = 0; round < 9; round++) {
      placeCamera();
      let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const x of [box.l, box.r])
        for (const z of [box.t, box.b]) {
          const p = project(x, 0.5, z);
          [l, r, t, b] = [Math.min(l, p.x), Math.max(r, p.x), Math.min(t, p.y), Math.max(b, p.y)];
        }
      const unit = perUnit();
      const [mx, my] = [((l + r) / 2 - width / 2) / unit, ((t + b) / 2 - (top + tall / 2)) / unit / Math.sin(pitch)];
      eye.x += mx * Math.cos(eye.yaw) + my * Math.sin(eye.yaw);
      eye.z += my * Math.cos(eye.yaw) - mx * Math.sin(eye.yaw);
      eye.d *= Math.max((r - l) / width, (b - t) / tall);
    }
    const got = { x: eye.x, z: eye.z, d: eye.d };
    Object.assign(eye, keep);
    placeCamera();
    return got;
  }
  const perUnit = () => height / (2 * Math.tan((camera.fov * Math.PI) / 360) * eye.d);

  function whole() {
    let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const s of game.state.towns.keys()) {
      const { x, z } = game.place(s);
      [l, r, t, b] = [Math.min(l, x), Math.max(r, x), Math.min(t, z), Math.max(b, z)];
    }
    // Room round the outermost towns for their signs and for the thumb, and never closer than a small country's worth.
    const wide = Math.max(0, 11 - (r - l)) / 2;
    const deep = Math.max(0, 13 - (b - t)) / 2;
    return { l: Math.max(-W / 2 - 0.4, l - 2.5 - wide), r: Math.min(W / 2 + 0.4, r + 2.8 + wide), t: Math.max(-D / 2 - 0.6, t - 3.6 - deep), b: Math.min(D / 2 + 0.8, b + 2.6 + deep) };
  }
  function reframe(now = false, pitch = PITCH) {
    if (!game) return;
    eye.yaw = width > height * 1.15 ? -Math.PI / 2 : 0;
    Object.assign(want, frameOn(whole(), pitch));
    if (now) Object.assign(eye, want, { pitch: PITCH });
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  /** The place in the country under a point of the screen. */
  function pick(px, py) {
    ndc.set((px / width) * 2 - 1, 1 - (py / height) * 2);
    ray.setFromCamera(ndc, camera);
    const { origin: o, direction: d } = ray.ray;
    let y = 0.42;
    let at = null;
    for (let k = 0; k < 4; k++) {
      const t = (y - o.y) / d.y;
      at = { x: o.x + d.x * t, z: o.z + d.z * t };
      y = Math.max(0, heightAt(game.land, clamp(at.x, -W / 2, W / 2), clamp(at.z, -D / 2, D / 2)));
    }
    return at;
  }

  // ---------- what moves ----------

  const a3 = [0, 0, 0, 0];
  const b3 = [0, 0, 0, 0];
  function drawTrains(alpha, dt, running) {
    engines.clear();
    cars.clear();
    pegs.clear();
    for (const train of game.state.trains) {
      const hex = LINE_COLOURS[train.line];
      const lead = running ? -((1 - alpha) * train.v) / HZ : 0;
      game.pose(train, 0.12, lead, a3);
      game.pose(train, 0.88, lead, b3);
      a3[1] += 0.12 + train.line * 0.03;
      b3[1] += 0.12 + train.line * 0.03;
      const under = a3[3] === 16 && b3[3] === 16;
      if (!under) engines.add(along(a3, b3), hex);
      if (ride && ride.id === train.id) Object.assign(ride, { x: b3[0], z: b3[2] });
      const steam = (puffed.get(train.id) ?? 0) + dt * (train.sick > game.state.t ? 5 : running ? train.v * 0.7 : 0);
      puffed.set(train.id, steam > 1 ? 0 : steam);
      if (steam > 1 && !under && !still) {
        smoke.push({ x: a3[0], y: a3[1] + 0.75, z: a3[2], t: 0, dark: train.sick > game.state.t });
      }
      for (let c = 0; c < train.cars; c++) {
        const mid = 1.0 + (c + 0.5) * 1.05;
        game.pose(train, mid - 0.34, lead, a3);
        game.pose(train, mid + 0.34, lead, b3);
        if (a3[3] === 16 && b3[3] === 16) continue;
        a3[1] += 0.12 + train.line * 0.03;
        b3[1] += 0.12 + train.line * 0.03;
        cars.add(along(a3, b3), hex);
        const many = clamp(train.load.length - c * SEATS, 0, SEATS);
        for (let k = 0; k < many; k++) {
          const u = (k % 3) * 0.29 - 0.29;
          const w = k < 3 ? 0.09 : -0.09;
          const [mx, my, mz] = [(a3[0] + b3[0]) / 2, (a3[1] + b3[1]) / 2, (a3[2] + b3[2]) / 2];
          pegs.add(set(mx + bx.x * u + bz.x * w, my + 0.3 + bx.y * u, mz + bx.z * u + bz.z * w, 0, 1.15), CROWD[(train.load[k] * 3 + k + train.id) % CROWD.length]);
        }
      }
    }
    // People on the platforms.
    for (const [t, town] of game.state.towns.entries()) {
      const s = spots[t];
      if (!s) continue;
      for (let k = 0; k < Math.min(20, town.people.length); k++) {
        const a = k * 1.13 + 0.5;
        const r = 0.62 + (k % 3) * 0.14;
        const hop = still ? 0 : Math.max(0, Math.sin(clock * 5 + k * 1.7 + t)) * (town.fill > 0 ? 0.12 : 0.02);
        pegs.add(set(s.x + Math.cos(a) * r, s.y + 0.28 + hop, s.z + Math.sin(a) * r, 0, 1.15), CROWD[(town.people[k] * 3 + k + t) % CROWD.length]);
      }
    }
    engines.done();
    cars.done();
    pegs.done();
  }

  function drawAir(dt) {
    puffs.clear();
    smoke = smoke.filter((p) => (p.t += dt) < 1.3);
    if (smoke.length > 60) smoke.splice(0, smoke.length - 60);
    for (const p of smoke) {
      const k = p.t / 1.3;
      puffs.add(set(p.x + k * 0.5, p.y + k * 0.9, p.z, p.t, 0.16 + 0.42 * Math.sin(k * Math.PI)), p.dark ? '#3a2a66' : WHITE);
    }
    bits = bits.filter((p) => (p.t += dt) < 1.4);
    for (const p of bits) puffs.add(set(p.x + p.vx * p.t, p.y + p.vy * p.t - 3.2 * p.t * p.t, p.z + p.vz * p.t, p.t * 6, 0.2 * (1 - p.t / 1.4)), p.hex);
    puffs.done();
    sails.clear();
    wheels.clear();
    for (const s of spots.turning ?? []) {
      const list = s.kind === 2 ? sails : wheels;
      m4.makeRotationZ(still ? 0.4 : clock * (s.kind === 2 ? 0.9 : 0.35)).setPosition(s.x, s.y, s.z);
      list.add(m4, WHITE);
    }
    sails.done();
    wheels.done();
    boats.clear();
    for (const [k, b] of lake.entries()) {
      const a = clock * 0.09 * (k % 2 ? 1 : -1) + k * 2;
      const [x, z] = [b.x + Math.cos(a) * b.r, b.z + Math.sin(a) * b.r];
      boats.add(set(x, -0.04 + Math.sin(clock * 1.4 + k) * 0.03 + sky.uFlood.value * 0.27, z, -a - (k % 2 ? Math.PI / 2 : -Math.PI / 2), 0.95), WHITE);
    }
    boats.done();
    clouds.clear();
    const grey = sky.uNight.value > 0.5 ? '#8d8ff0' : WHITE;
    for (let k = 0; k < 4; k++) {
      const x = ((k * 17.3 + clock * 0.32) % (W + 26)) - W / 2 - 13;
      const z = (k * 23.7 + 9) % D - D / 2;
      const edge = smooth((Math.abs(x) - W / 2 + 3) / 5); // they thin out over the country, so that they hide nothing
      if (edge > 0.02) clouds.add(set(x, 4.6 + k * 0.4, z, k, 1.5 * edge), grey);
    }
    clouds.done();
    birds.clear();
    const bt = clock * 0.5;
    if (sky.uNight.value < 0.5 && sky.uSnow.value < 0.5)
      for (let k = 0; k < 7; k++) {
        const x = ((bt * 3.2 + Math.abs(k - 3) * -0.55 + 400) % 70) - 35;
        const z = Math.sin(bt * 0.23) * 14 + (k - 3) * 0.6;
        birds.add(set(x, 4 + Math.sin(bt) * 0.5, z, Math.PI / 2, 0.8, 0.4 + 1.6 * Math.abs(Math.sin(clock * 5 + k))), WHITE);
      }
    birds.done();
    const u = clock * 0.021;
    balloon.position.set(Math.cos(u * 1.3 + 1) * (W / 2 - 2), 4.2 + Math.sin(clock * 0.4) * 0.3, Math.sin(u) * (D / 2 - 8));
    const lamp = spots.find((s) => s.lamp)?.lamp;
    beams.visible = Boolean(lamp) && sky.uNight.value > 0.05;
    if (beams.visible) {
      beams.position.set(lamp.x, lamp.y, lamp.z);
      beams.rotation.y = still ? 0.6 : clock * 0.7;
      beams.material.opacity = 0.5 * sky.uNight.value;
    }
    for (const [t, born] of fresh) {
      const age = clock - born.at;
      const s = spots[t];
      for (let k = born.from; k < (s?.homes.length ?? 0); k++) {
        const h = s.homes[k];
        const g = clamp(age / 0.55 - (k - born.from) * 0.18, 0, 1);
        const spring = still ? 1 : g >= 1 ? 1 : g <= 0 ? 0.01 : 1 + 0.55 * Math.sin(g * 9) * (1 - g) * (1 - g) - (1 - g) ** 3;
        h.list.mesh.setMatrixAt(h.n, set(h.x, h.y, h.z, h.turn, 0.94, 0.94 * Math.max(0.01, spring)));
        h.list.mesh.instanceMatrix.needsUpdate = true;
      }
      if (age > 2.2) {
        fresh.delete(t);
        renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  /** The handles stand past the last town of a line, the way it runs, and move aside for each other. */
  function setKnobs() {
    knobs = [];
    const unit = perUnit();
    const out = Math.max(1.75, 31 / unit);
    for (const [i, line] of game.net.lines.entries()) {
      if (!line || game.state.lines[i].loop || i === held) continue;
      for (const end of [0, 1]) {
        const { way, ends } = end ? line.legs.at(-1) : line.legs[0];
        const town = end ? ends[1] : ends[0];
        const at = game.place(town);
        const k = Math.min(way.n - 1, 8);
        const j = end ? way.n - 1 - k : k;
        const away = Math.atan2(at.z - way.z[j], at.x - way.x[j]);
        // Not over another line's track, nor over another knob.
        const lines = game.net.lines.flatMap((l) => l?.legs ?? []).filter((l) => l.ends.includes(town));
        const used = lines.map((l) => {
          const q = l.ends[0] === town ? Math.min(l.way.n - 1, 8) : Math.max(0, l.way.n - 9);
          return Math.atan2(l.way.z[q] - at.z, l.way.x[q] - at.x);
        });
        for (const o of knobs) if (o.town === town) used.push(o.a);
        const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
        let best = away;
        let score = -Infinity;
        for (let q = 0; q < 16; q++) {
          const a = away + (q * Math.PI) / 8;
          // The people who wait are shown to the right of the pin, so a knob keeps out of there.
          const m = Math.min(1.1, ...used.map((u) => apart(u, a))) * 2 - apart(a, away) * 0.6 - (apart(a + eye.yaw, -0.25) < 0.6 ? 0.9 : 0);
          if (m > score) [best, score] = [a, m];
        }
        const [x, z] = [at.x + Math.cos(best) * out, at.z + Math.sin(best) * out];
        knobs.push({ line: i, end, town, a: best, x, z, y: Math.max(0.2, heightAt(game.land, at.x, at.z)) });
      }
    }
  }

  function drawSigns(focus, point) {
    const { state, net } = game;
    const unit = perUnit();
    const pin = clamp(unit * 1.8, 29, 46);
    const small = clamp(unit * 0.86, 13, 21);
    signs.begin();
    // Signals: a plate on each crossing says which way is open.
    plates.clear();
    for (const c of net.signals) {
      if (c.up) continue;
      const waits = state.trains.some((t) => t.why === 'signal' && t.still > HZ && Math.hypot(...((p) => [p[0] - c.x, p[2] - c.z])(game.pose(t, 0, 0, a3))) < 3);
      const y = net.lines[c.arms[0].line].legs[c.arms[0].leg].way.y[Math.round(c.ka)] ?? 0.4;
      plates.add(set(c.x, y + 0.09, c.z, 0.78, waits ? 1 : 0.6, 1), waits ? HOT : INK);
      if (waits) signs.put(c.x, y + 0.3, c.z, 0, 0, small * 1.7, 6, 1, 0, HOT, WHITE);
    }
    plates.done();
    const order = [...spots.keys()].sort((a, b) => spots[a].z - spots[b].z);
    // The strips of people first, so that no sign is ever under one.
    for (const t of order) {
      const s = spots[t];
      const town = state.towns[t];
      const y = s.y + 0.2;
      const room = roomAt(town);
      // A large crowd stands closer together, so that its board stays small.
      const many = town.people.length > 10;
      const rows = many ? 7 : 5;
      const tile = many ? small * 0.76 : small;
      // They stand to the right of the sign, or to the left where the screen ends.
      const side = project(s.x, y, s.z).x + pin * 0.45 + small * 5.5 > width ? -1 : 1;
      for (let k = 0; k < Math.min(30, town.people.length); k++) {
        const cx = side * (pin * 0.42 + tile * 0.55 + (k % rows) * tile * 0.98);
        const cy = tile * 0.5 - Math.floor(k / rows) * tile * 0.98;
        signs.put(s.x, y, s.z, cx, cy, tile, town.people[k], 2, 0, WHITE, k >= room ? HOT : INK);
      }
    }
    for (const t of order) {
      const s = spots[t];
      const town = state.towns[t];
      const y = s.y + 0.2;
      const age = (state.t - town.born) / HZ;
      const grow = still || age > 0.7 || !town.born ? 1 : Math.max(0.05, smooth(age / 0.7) * (1 + 0.5 * Math.sin((age / 0.7) * Math.PI)));
      const over = town.fill > 0;
      const beat = over && !still ? 1 + 0.07 * Math.sin(clock * (5 + 6 * town.fill)) : 1;
      const lit = focus?.has(t) ? 1.28 : 1;
      // The town that the strip at the top speaks of calls for attention itself.
      if (t === point) {
        const k = still ? 0.4 : (clock * 0.9) % 1;
        signs.put(s.x, y, s.z, 0, 0, pin * (1.1 + k * 1.1), 7, 0, 0, over ? HOT : '#ff1f7d', over ? HOT : '#ff1f7d');
      }
      signs.put(s.x, y, s.z, 0, 0, pin * grow * beat * lit, s.kind, 1, town.fill > 0 ? Math.max(0.03, town.fill) : 0, town.sulk > 0 ? '#ff9fb0' : WHITE, INK);
      // A town that has given up once keeps its mark.
      if (state.strikes.some((k) => k.town === t)) signs.put(s.x, y, s.z, -pin * 0.42, pin * 0.42, small * (town.sulk > 0 ? 1.7 : 1.25), 6, 1, 0, HOT, WHITE);
    }
    setKnobs();
    for (const k of knobs) {
      const at = game.place(k.town);
      for (const t of [0.62, 0.8]) signs.put(at.x + (k.x - at.x) * t, k.y + 0.2, at.z + (k.z - at.z) * t, 0, 0, 7, 7, 0, 0, LINE_COLOURS[k.line], INK);
      signs.put(k.x, k.y + 0.2, k.z, 0, 0, clamp(unit * 1.15, 19, 27) * (k.line === lit ? 1.3 : 1), 7, 1, 0, LINE_COLOURS[k.line], INK);
    }
    trunk.visible = false;
    for (const tree of state.trees) {
      const { way } = net.lines[tree.line].legs[tree.leg];
      const k = Math.min(tree.k, way.n - 1);
      trunk.visible = true;
      trunk.position.set(way.x[k], way.y[k] + 0.05, way.z[k]);
      trunk.rotation.y = 0.6;
      const bob = still ? 0 : Math.abs(Math.sin(clock * 4)) * 7;
      signs.put(way.x[k], way.y[k], way.z[k], 0, 24 + bob, 34, 6, 1, 0, '#ffd400', INK);
    }
    for (const t of state.trains) {
      if (!(t.sick > state.t)) continue;
      game.pose(t, 0.5, 0, a3);
      const bob = still ? 0 : Math.abs(Math.sin(clock * 4)) * 7;
      signs.put(a3[0], a3[1] + 0.6, a3[2], 0, 24 + bob, 34, 6, 1, 0, '#ffd400', INK);
    }
    pops = pops.filter((p) => clock - p.at < 1);
    for (const p of pops) {
      const k = clock - p.at;
      const s = spots[p.town];
      if (s) signs.put(s.x, y0(s), s.z, p.dx, pin * 0.6 + k * 34, small * 1.25 * Math.min(1, (1 - k) * 3), p.kind, 0, 0, p.hex, INK);
    }
    signs.end();
  }
  const y0 = (s) => s.y + 0.2;

  // The colour of the light through a day, which lasts a season.
  const DAY = { sun: new THREE.Color('#fff4dc'), sky: new THREE.Color('#dfeaff'), low: new THREE.Color('#ffd9b8') };
  const DUSK = new THREE.Color('#ff8a4a');
  const NIGHT = { sun: new THREE.Color('#7d8dff'), sky: new THREE.Color('#5a5cf0'), low: new THREE.Color('#4a2c9c') };
  const tableDay = new THREE.Color();
  const tableNight = new THREE.Color();
  const tableShade = new THREE.Color();
  const tableDark = new THREE.Color('#1a0a66');
  function light1(dt) {
    const { state } = game;
    const day = (state.t % SEASON) / SEASON;
    const night = day > 0.74 && state.t ? smooth((day - 0.74) / 0.08) * (1 - smooth((day - 0.93) / 0.07)) : 0;
    const dusk = Math.max(0, 1 - Math.abs(day - 0.73) / 0.09) * 0.55;
    const season = seasonOf(state);
    const now = game.trouble();
    const into = day * SEASON;
    const ease = 1 - Math.exp(-dt * 1.6);
    const go = (u, to) => (u.value = lerp(u.value, to, ease));
    go(sky.uNight, night);
    go(sky.uSnow, season === 3 && into > 2 * HZ ? 1 : 0);
    go(sky.uFall, season > 1 ? 1 : 0);
    go(sky.uFlood, now === 'flood' ? 1 : 0);
    const n = sky.uNight.value;
    sun.color.copy(DAY.sun).lerp(DUSK, dusk).lerp(NIGHT.sun, n);
    sun.intensity = lerp(2.5, 1.9, n);
    light.color.copy(DAY.sky).lerp(NIGHT.sky, n);
    light.groundColor.copy(DAY.low).lerp(NIGHT.low, n);
    light.intensity = lerp(1.75, 2, n);
    scene.background.copy(tableDay).lerp(tableNight, n);
    table.material.color.copy(tableShade).lerp(tableDark, n);
    // Showers in spring and autumn, snow all winter.
    const shower = (season === 2 && Math.floor(state.t / (17 * HZ)) % 2 === 1) || (now === 'flood' && into < 40 * HZ);
    fallNow = lerp(fallNow, season === 3 ? 0.55 : shower ? 0.6 : 0, ease);
    falling.set(still ? 0 : fallNow, season !== 3);
  }
  let fallNow = 0;

  return {
    renderer,
    camera,
    project,
    pick,
    perUnit,
    eye,

    /** Puts a game on the table. */
    show(next) {
      game = next;
      papers = model.PAPERS[game.land.theme];
      ground.geometry.dispose();
      ground.geometry = model.countryGeometry(game.land, papers);
      water.set(game.land, papers);
      tableDay.set(papers.back);
      tableShade.set(papers.shade);
      tableNight.set('#2c149c');
      built.fill('?');
      smoke = [];
      pops = [];
      bits = [];
      fresh.clear();
      hands = null;
      ride = null;
      // Boats keep to water wide enough to turn in.
      lake = [];
      for (let j = 4; j < ROWS - 4 && lake.length < 5; j += 3)
        for (let i = 4; i < COLS - 4 && lake.length < 5; i += 3) {
          const [x, z] = [i * STEP - W / 2, j * STEP - D / 2];
          if (Array.from({ length: 10 }, (_, k) => k * 0.63).every((a) => groundAt(game.land, x + Math.cos(a) * 1.7, z + Math.sin(a) * 1.7) < -0.55 && Math.abs(x) < W / 2 - 2 && Math.abs(z) < D / 2 - 2) && lake.every((b) => Math.hypot(b.x - x, b.z - z) > 9)) lake.push({ x, z, r: 1.1 });
        }
      for (const [u, v] of [
        [sky.uSnow, seasonOf(game.state) === 3 ? 1 : 0],
        [sky.uFall, seasonOf(game.state) > 1 ? 1 : 0],
        [sky.uFlood, 0],
        [sky.uNight, 0],
      ])
        u.value = v;
      setTracks();
      setTowns();
      setDrifts();
      stale = 0;
      reframe(true);
    },

    resize(w, h, bars = inset) {
      width = w;
      height = h;
      inset = bars;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SHARP[sharp]));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      sky.uView.value.set(w, h);
      reframe(!hands && !ride);
    },
    /** Draws fewer pixels, for a phone that falls behind. False when it is at the least. */
    soften() {
      if (sharp >= SHARP.length - 1) return false;
      sharp++;
      this.resize(width, height);
      return true;
    },
    get sharpness() {
      return SHARP[sharp];
    },

    /** Something on the model changed. */
    change(lines = true) {
      stale = Math.max(stale, lines ? 2 : 1);
    },
    reframe,
    /** What the rules said happened, as something to see. */
    hear(event) {
      if (event.type === 'home') pops.push({ town: event.town, at: clock, kind: game.kindOf(event.town), hex: LINE_COLOURS[event.line], dx: (Math.random() - 0.5) * 22 });
      else if (event.type === 'grown') {
        fresh.set(event.town, { at: clock, from: HOUSES[event.size - 2] ?? 0 });
        stale = Math.max(stale, 1);
        const s = spots[event.town];
        if (s && !still) for (let k = 0; k < 14; k++) bits.push({ x: s.x, y: s.y + 0.6, z: s.z, vx: Math.cos(k * 0.45) * 1.7, vz: Math.sin(k * 0.45) * 1.7, vy: 2.6 + (k % 4) * 0.5, t: 0, hex: CROWD[k % CROWD.length] });
      } else if (event.type === 'town' || event.type === 'gaveup' || event.type === 'back') {
        stale = Math.max(stale, 1);
        if (!hands && !ride) reframe();
      }
    },

    /** The round handles as they were last drawn. */
    get knobs() {
      return knobs;
    },
    /** Lights up a line that is being looked at, or none (-1). */
    light(i) {
      lit = i;
    },

    /** Shows track that is not laid yet in place of line `line`: `[{ way, hex, live }]`, or nothing. */
    sketch(ways, line = -1) {
      if (held >= 0) tracks[held].visible = Boolean(game.net.lines[held]);
      held = ways ? line : -1;
      if (held >= 0) tracks[held].visible = false;
      for (const [i, mesh] of ghosts.entries()) {
        const list = (ways ?? []).filter((w) => Boolean(w.live) === Boolean(i));
        if (list.length === drawn[i].length && list.every((w, k) => w.way === drawn[i][k].way && w.hex === drawn[i][k].hex)) continue;
        drawn[i] = list;
        mesh.geometry.dispose();
        const s = new model.Sheet();
        for (const { way, hex } of list) model.trackGeometry(s, way, hex, papers, game.land);
        mesh.geometry = s.geometry();
        mesh.visible = list.length > 0;
      }
    },

    /** Moves the view by hand: by pixels, and closer or farther by a ratio round a point. */
    move(dx, dy, ratio = 1, px = width / 2, py = height / 2) {
      ride = null;
      const at = pick(px, py);
      hands ??= { ...want };
      const unit = perUnit();
      const least = 13;
      const most = Math.max(want.d, frameOn({ l: -W / 2, r: W / 2, t: -D / 2, b: D / 2 }).d);
      const d = clamp(hands.d / ratio, least, most);
      const k = d / hands.d;
      const mx = -dx / unit;
      const mz = -dy / unit / Math.sin(PITCH);
      hands.x = clamp(at.x + (hands.x - at.x) * k + mx * Math.cos(eye.yaw) + mz * Math.sin(eye.yaw), -W / 2, W / 2);
      hands.z = clamp(at.z + (hands.z - at.z) * k + mz * Math.cos(eye.yaw) - mx * Math.sin(eye.yaw), -D / 2, D / 2);
      hands.d = d;
      eye.x = hands.x;
      eye.z = hands.z;
      eye.d = d;
      placeCamera();
    },
    letGo() {
      hands = null;
      ride = null;
      orbit = 0;
      reframe();
    },
    /** Leans the view low over the whole country, to look at it. */
    lean() {
      hands = ride = null;
      eye.pitch = 0.62;
      reframe(false, 0.62);
    },
    get moved() {
      return Boolean(hands || ride);
    },
    /** Rides along with a train. */
    follow(train) {
      ride = { id: train.id, line: train.line, x: eye.x, z: eye.z };
      hands = null;
    },
    get riding() {
      return ride;
    },
    /** Looks at one place, close, as for the end of a game. */
    visit(x, z, d = 24) {
      hands = { x, z, d };
      ride = null;
    },
    /** Turns the model for the title and for a postcard. */
    turn(by, tilt = 0) {
      eye.yaw += by;
      eye.pitch = clamp(eye.pitch + tilt, 0.42, 1.35);
    },
    set spin(v) {
      orbit = v;
    },

    draw({ alpha = 0, dt = 0.016, running = false, focus = null, point = -1, bare = false } = {}) {
      if (!game) return;
      clock += dt;
      sky.uTime.value = still ? 0 : clock;
      if (stale) {
        if (stale > 1) {
          setTracks();
          setDrifts();
        } else setTowns();
        // The lines first and the towns on the next frame, so that no one frame does both.
        stale--;
      }
      if (game.trouble() !== bad) setDrifts();
      if (ride && !game.state.trains.some((t) => t.id === ride.id)) this.letGo();
      const to = ride ? { x: ride.x, z: ride.z, d: 17 } : (hands ?? want);
      const ease = 1 - Math.exp(-dt * (ride ? 4 : 3.2));
      eye.x = lerp(eye.x, to.x, ease);
      eye.z = lerp(eye.z, to.z, ease);
      eye.d = lerp(eye.d, to.d, ease);
      if (orbit) eye.yaw += orbit * dt;
      else if (!bare) {
        const home = width > height * 1.15 ? -Math.PI / 2 : 0;
        eye.yaw = lerp(eye.yaw, home + Math.round((eye.yaw - home) / (2 * Math.PI)) * 2 * Math.PI, ease);
        eye.pitch = lerp(eye.pitch, ride ? 0.72 : PITCH, ease);
      }
      placeCamera();
      for (const [i, t] of tracks.entries()) t.material.emissive.set(LINE_COLOURS[i]).multiplyScalar(i === lit ? 0.35 + 0.25 * Math.sin(clock * 6) : 0);
      light1(dt);
      drawTrains(alpha, dt, running);
      drawAir(dt);
      if (bare) {
        signs.mesh.visible = false;
        plates.mesh.visible = false;
      } else {
        signs.mesh.visible = plates.mesh.visible = true;
        drawSigns(focus, point);
      }
      renderer.render(scene, camera);
    },
  };
}
