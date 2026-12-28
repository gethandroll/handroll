// Marmalanche's street in 3D: draws a game (sim.js) and changes nothing in it. A step of the rules is one across: a column is x,
// a row is z towards the player, and each row lies a riser lower than the one behind it. Everything there are many of (fruit,
// stalls, splashes, drops) is drawn as copies of one shape, so four hundred fruit cost a phone about what forty do.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { COLS, FRUIT, ORDER, ROWS } from './data.js';
import { JUICE, PAINT, accordion, ball, box, crown, flowers, fountain, fruitShapes, house, lorry, part, pennant, shop, stallShapes, tree, tube, weld } from './models.js';
import { BUCKET, reachOf, routes, streetOf } from './sim.js';

const RISER = 0.3;
const MID = (COLS - 1) / 2;
const PITCH = [0.96, 0.66]; // of the camera above the level, in radians: from the steepest
const SHARP = [2, 1.6, 1.25, 1, 0.8]; // pixels drawn for each of the page's, from the sharpest
const MANY = { cherry: 620, orange: 420, lemon: 420, lime: 420, grape: 420 };
const SMALL = 1.22; // fruit is drawn a little larger than it rolls

const at = { x: (cell) => (cell % COLS) - MID, z: (cell) => Math.floor(cell / COLS) };
const ground = (z) => -RISER * Math.round(Math.max(-1, Math.min(ROWS - 1, z)));

const m4 = new THREE.Matrix4();
const m5 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const q4 = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const axis = new THREE.Vector3();
const paint = new THREE.Color();
const angle = new THREE.Euler();

/** Many copies of one shape. `put` places the next one; `done` shows those placed since `start`. */
function copies(scene, geometry, material, most, { tint = false, coloured = false, order = 0 } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, most);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let tints;
  if (tint) {
    tints = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('tint', tints);
  }
  if (coloured) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  scene.add(mesh);
  let n = 0;
  const send = (a, size) => {
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * size);
    a.needsUpdate = true;
  };
  return {
    mesh,
    start: () => void (n = 0),
    put(matrix) {
      if (n >= most) return -1;
      matrix.toArray(mesh.instanceMatrix.array, n * 16);
      return n++;
    },
    /** Placed flat, turned about the upright and scaled, with no matrix to make. */
    flat(x, y, z, sx, sy, sz, turn = 0) {
      if (n >= most) return -1;
      const a = mesh.instanceMatrix.array;
      const i = n * 16;
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      a[i] = c * sx; a[i + 1] = 0; a[i + 2] = -s * sx; a[i + 3] = 0;
      a[i + 4] = 0; a[i + 5] = sy; a[i + 6] = 0; a[i + 7] = 0;
      a[i + 8] = s * sz; a[i + 9] = 0; a[i + 10] = c * sz; a[i + 11] = 0;
      a[i + 12] = x; a[i + 13] = y; a[i + 14] = z; a[i + 15] = 1;
      return n++;
    },
    tint(i, hex, much) {
      if (i < 0) return;
      paint.set(hex);
      tints.array[i * 4] = paint.r; tints.array[i * 4 + 1] = paint.g; tints.array[i * 4 + 2] = paint.b; tints.array[i * 4 + 3] = much;
    },
    colour(i, hex, k = 1) {
      if (i < 0) return;
      paint.set(hex);
      mesh.instanceColor.array.set([paint.r * k, paint.g * k, paint.b * k], i * 3);
    },
    done() {
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) return;
      send(mesh.instanceMatrix, 16);
      if (tints) send(tints, 4);
      if (coloured) send(mesh.instanceColor, 3);
    },
  };
}

/** Paint by vertex, with a colour of its own laid over each copy: white with sugar, blue with frost. */
function tinted() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint;\nvarying vec4 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb, vTint.a);');
  };
  return material;
}

/** A splash of juice, flat on the ground: a blob with drops round it. */
function blot() {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = 0.36 + 0.1 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7);
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(r, 0);
  }
  const parts = [part(new THREE.ShapeGeometry(shape), 0xffffff, [0, 0, 0], [-Math.PI / 2, 0, 0])];
  for (const [a, d, r] of [[0.6, 0.6, 0.08], [2.3, 0.56, 0.06], [3.9, 0.64, 0.09], [5.2, 0.58, 0.05]]) parts.push(part(new THREE.CircleGeometry(r, 9), 0xffffff, [Math.cos(a) * d, 0, Math.sin(a) * d], [-Math.PI / 2, 0, 0]));
  return weld(parts);
}

/** The tiles on the risers: a row of eight patterns, painted in cobalt, white, sun and fuchsia. */
function tiles() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const [blue, white, sun, pink, aqua] = [PAINT.cobalt, PAINT.white, PAINT.sun, PAINT.fuchsia, PAINT.turquoise].map(hex);
  const disc = (x, y, r, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const petals = (n, r, w, fill, off = 0) => {
    g.fillStyle = fill;
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate((i / n) * Math.PI * 2 + off);
      g.beginPath();
      g.ellipse(r, 0, r * 0.8, w, 0, 0, 7);
      g.fill();
      g.restore();
    }
  };
  for (let i = 0; i < 8; i++) {
    g.save();
    g.beginPath();
    g.rect(i * 128, 0, 128, 128);
    g.clip();
    g.fillStyle = i % 2 ? blue : white;
    g.fillRect(i * 128, 0, 128, 128);
    g.translate(i * 128 + 64, 64);
    const ink = i % 2 ? white : blue;
    for (const [x, y] of [[-64, -64], [64, -64], [-64, 64], [64, 64]]) disc(x, y, 26, i % 4 < 2 ? sun : aqua);
    if (i % 4 === 0) petals(8, 26, 9, ink);
    else if (i % 4 === 1) petals(4, 30, 15, ink, Math.PI / 4);
    else if (i % 4 === 2) {
      petals(4, 32, 13, ink);
      petals(4, 20, 7, pink, Math.PI / 4);
    } else {
      disc(0, 0, 44, ink);
      petals(6, 18, 8, blue);
    }
    disc(0, 0, 10, i % 2 ? pink : sun);
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The risers, as one shape whose corners say which tile they show. */
function risers(left, right) {
  const [position, normal, uv, index] = [[], [], [], []];
  for (let r = 0; r <= ROWS; r++)
    for (let x = left; x < right; x++) {
      const k = position.length / 3;
      const [top, z] = [-RISER * (r - 1), r - 0.5];
      const tile = (r * 3) % 8;
      position.push(x, top, z, x + 1, top, z, x, top - RISER, z, x + 1, top - RISER, z);
      for (let i = 0; i < 4; i++) normal.push(0, 0, 1);
      // Three tiles across a step, each as wide as the riser is high.
      uv.push(tile / 8, 1, (tile + 1) / 8, 1, tile / 8, 0, (tile + 1) / 8, 0);
      index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const dice = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
// Nothing of the town is orange, red or yellow: those are the fruit's.
const WALLS = [PAINT.fuchsia, PAINT.white, PAINT.turquoise, PAINT.white, PAINT.rose, 0x4a6bff, PAINT.violet];
const TRIMS = [PAINT.white, PAINT.cobalt, PAINT.white, PAINT.fuchsia, PAINT.white, PAINT.white, PAINT.white];
const ROOFS = [PAINT.cobalt, PAINT.turquoise, PAINT.fuchsia, PAINT.cobalt, PAINT.navy, PAINT.rose, PAINT.turquoise];

export function createScene(canvas, { onLost, onBack }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAINT.sun);
  const camera = new THREE.PerspectiveCamera(17, 1, 1, 120);

  const sky = new THREE.HemisphereLight(0xffffff, 0xa9b8ff, 1.75);
  const sun = new THREE.DirectionalLight(0xfff0cf, 1.9);
  sun.position.set(-7, 13, 9);
  sun.target.position.set(0, -1.5, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 9, bottom: -9, near: 1, far: 34 });
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.03;
  scene.add(sky, sun, sun.target);

  const matte = new THREE.MeshLambertMaterial({ vertexColors: true });
  const clear = (opacity) => new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false });
  const tileMaterial = new THREE.MeshLambertMaterial({ map: tiles() });

  // ---- what there are many of ----
  const shapes = fruitShapes();
  const fruitPaint = tinted();
  const fruit = Object.fromEntries(Object.entries(shapes).map(([type, geometry]) => [type, copies(scene, geometry, fruitPaint, MANY[type] ?? 160, { tint: true })]));
  const models = stallShapes();
  const lit = (kind) => {
    kind.mesh.castShadow = kind.mesh.receiveShadow = true;
    return kind;
  };
  const feet = Object.fromEntries(ORDER.map((type) => [type, lit(copies(scene, models[type].foot, matte, COLS * ROWS))]));
  const heads = Object.fromEntries(ORDER.map((type) => [type, copies(scene, models[type].head, matte, COLS * ROWS)]));
  const flags = copies(scene, pennant(), new THREE.MeshLambertMaterial({ vertexColors: true }), 400, { coloured: true });
  const crowns = copies(scene, crown(), matte, COLS * ROWS);
  const bands = copies(scene, accordion(), matte, COLS * ROWS);
  const shops = copies(scene, shop(), matte, COLS * ROWS);
  const disc = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const shade = copies(scene, disc, new THREE.MeshBasicMaterial({ color: PAINT.navy, transparent: true, opacity: 0.26, depthWrite: false }), 1400, { order: 2 });
  const stainPaint = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.74, depthWrite: false });
  const blots = copies(scene, blot(), stainPaint, 340, { coloured: true, order: 1 });
  const stains = copies(scene, blot(), stainPaint, 90, { coloured: true, order: 1 });
  const jams = copies(scene, blot(), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false }), 120, { coloured: true, order: 1 });
  const drops = copies(scene, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 420, { coloured: true });
  const blades = copies(scene, box(0.34, 0.03, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 60);
  const stoppers = copies(scene, tube(0.07, 0.05, 0.16, 8), new THREE.MeshBasicMaterial({ color: PAINT.ochre }), 60);
  const band = new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2);
  const waves = copies(scene, band, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }), 40, { coloured: true, order: 3 });
  const barBack = copies(scene, new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: PAINT.navy, depthTest: false }), 160, { order: 8 });
  const barFront = copies(scene, new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthTest: false }), 160, { coloured: true, order: 9 });
  const arrow = new THREE.Shape([[-0.2, -0.17], [0, 0.03], [0.2, -0.17], [0.2, 0.0], [0, 0.2], [-0.2, 0.0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const arrows = copies(scene, new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }), 260, { coloured: true, order: 2 });

  // ---- what is being chosen ----
  const reach = new THREE.Group();
  const reachFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), clear(0.22));
  const reachRim = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64).rotateX(-Math.PI / 2), clear(0.95));
  reachFill.renderOrder = 4;
  reachRim.renderOrder = 5;
  for (const m of [reachFill, reachRim]) m.material.depthTest = false;
  reach.add(reachFill, reachRim);
  reach.matrixAutoUpdate = false;
  const pick = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2), clear(0.7));
  pick.renderOrder = 4;
  const ghostPaint = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8 });
  const ghost = [new THREE.Mesh(undefined, ghostPaint), new THREE.Mesh(undefined, ghostPaint)];
  const open = copies(scene, new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAINT.lime, transparent: true, opacity: 0.5, depthWrite: false }), COLS * ROWS, { order: 2 });
  scene.add(reach, pick, ...ghost);
  reach.visible = pick.visible = ghost[0].visible = ghost[1].visible = false;

  // ---- the street ----
  let town = new THREE.Group();
  scene.add(town);
  let shown = null; // the street that stands
  function setStreet(game) {
    const street = streetOf(game);
    if (shown === street.id) return;
    shown = street.id;
    for (const m of town.children) m.geometry.dispose();
    scene.remove(town);
    town = new THREE.Group();
    const parts = [];
    // The steps, and the town's own beside them.
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) parts.push(part(box(1, 0.1, 1), (r + c) % 2 ? 0xffffff : 0xa9dcff, [c - MID, -RISER * r - 0.05, r]));
    for (let r = -1; r < ROWS; r++)
      for (const side of [-1, 1]) parts.push(part(box(9, 0.1, 1), r % 2 ? 0xff9ad8 : 0xffb3e2, [side * (MID + 5), -RISER * r - 0.05, r]));
    parts.push(part(box(COLS, 0.1, 1), 0xffffff, [0, RISER - 0.05, -1]));
    parts.push(part(box(60, 0.1, 16), PAINT.fuchsia, [0, -RISER * ROWS - 0.05, ROWS + 7.5]));
    parts.push(part(box(60, 0.1, 12), PAINT.sun, [0, 2 * RISER - 0.05, -7.5]));
    const add = (list, x, y, z) => parts.push(...list.map((p) => ({ ...p, at: [p.at[0] + x, p.at[1] + y, p.at[2] + z] })));
    const seed = street.id.length + street.id.charCodeAt(1);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const what = street.map[r][c];
        if (what === '.') continue;
        if (what === '#') {
          const k = Math.floor(dice(r * 7 + c + seed) * WALLS.length);
          add(house(WALLS[k], ROOFS[k], TRIMS[k], 0.5 + 0.12 * Math.floor(dice(r * 3 + c * 5 + seed) * 3)), c - MID, -RISER * r, r);
          if (dice(r * 11 + c) > 0.45) add(flowers(r + c, 0.8), c - MID + 0.2, -RISER * r, r + 0.42);
        }
      }
    // The town on both sides, tallest away from the street so that it hides none of it.
    for (let r = -2; r < ROWS + 1; r++)
      for (const side of [-1, 1])
        for (let k = 0; k < 6; k++) {
          const n = r * 17 + k * 5 + side * 3 + seed;
          const x = side * (MID + 1.15 + k * 1.12);
          const y = -RISER * Math.min(ROWS, r);
          if (dice(n) > 0.86) add(tree(1.1), x, y, r);
          else {
            const w = Math.floor(dice(n + 1) * WALLS.length);
            add(house(WALLS[w], ROOFS[w], TRIMS[w], 0.6 + 0.35 * k + dice(n + 2) * 0.5, 1.02, 0.96), x, y, r);
            if (k === 0 && dice(n + 3) > 0.4) add(flowers(n, 0.9), x - side * 0.5, y, r + 0.3);
          }
        }
    for (let k = -8; k <= 8; k++) {
      const w = Math.floor(dice(k + seed) * WALLS.length);
      add(house(WALLS[w], ROOFS[w], TRIMS[w], 0.9 + dice(k * 3) * 1.4, 1.1, 1), k * 1.15, 2 * RISER, -4.4 - (k % 2) * 0.4);
    }
    // The table at the foot: its squares are those left on the counter.
    const y = -RISER * ROWS;
    parts.push(part(box(7.3, 0.5, 1.9), 0xf4f7ff, [0, y + 0.2, ROWS + 0.75]), part(box(7.34, 0.1, 1.94), 0xffffff, [0, y + 0.45, ROWS + 0.75]));
    town.add(new THREE.Mesh(weld(parts), matte));
    const stone = parts.length && new THREE.Mesh(risers(-MID - 0.5, MID + 0.5), tileMaterial);
    town.add(stone);
    const cake = [part(tube(0.62, 0.62, 0.36, 24), PAINT.white, [0, 0.18, 0]), part(tube(0.44, 0.44, 0.34, 24), PAINT.white, [0, 0.52, 0]), part(tube(0.27, 0.27, 0.32, 24), PAINT.white, [0, 0.84, 0]), part(tube(0.63, 0.63, 0.06, 24), PAINT.fuchsia, [0, 0.05, 0]), part(tube(0.45, 0.45, 0.06, 24), PAINT.fuchsia, [0, 0.39, 0]), part(tube(0.28, 0.28, 0.06, 24), PAINT.fuchsia, [0, 0.72, 0]), part(ball(0.12, 10), PAINT.red, [-0.08, 1.08, 0]), part(ball(0.12, 10), PAINT.orange, [0.1, 1.08, 0])];
    const extra = [];
    const put = (list, x, py, z) => extra.push(...list.map((p) => ({ ...p, at: [p.at[0] + x, p.at[1] + py, p.at[2] + z] })));
    put(cake, 0, y + 0.3, ROWS + 2.5);
    for (const x of [-2.8, -1.7, 1.7, 2.8]) put([part(box(0.5, 0.5, 0.5), PAINT.cobalt, [0, 0.25, 0]), part(box(0.5, 0.6, 0.08), PAINT.cobalt, [0, 0.7, 0.24])], x, y, ROWS + 2.3);
    town.add(new THREE.Mesh(weld(extra), matte));
    const truck = lorry();
    const well = fountain();
    for (const c of street.gates) {
      const m = new THREE.Mesh(truck, matte);
      m.position.set(c - MID, RISER, -1.1);
      m.scale.setScalar(street.gates.length > 2 ? 0.95 : 1.1);
      town.add(m);
    }
    street.map.forEach((line, r) => [...line].forEach((what, c) => {
      if (what !== 'o') return;
      const m = new THREE.Mesh(well, matte);
      m.position.set(c - MID, -RISER * r, r);
      town.add(m);
    }));
    for (const m of town.children) {
      m.castShadow = m !== stone;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    }
    scene.add(town);
    seen.clear();
    renderer.shadowMap.needsUpdate = true;
    look();
  }

  // ---- the camera ----
  const view = { w: 1, h: 1, top: 0, bottom: 0 };
  /** Points that must be in sight: the board's corners, the lorry and the table. */
  const corners = [[-MID - 0.5, 0, -0.5], [MID + 0.5, 0, -0.5], [-MID + 0.5, RISER + 0.5, -1.0], [MID - 0.5, RISER + 0.5, -1.0], [-MID - 0.5, -RISER * ROWS + 0.3, ROWS + 1.1], [MID + 0.5, -RISER * ROWS + 0.3, ROWS + 1.1], [-MID - 0.5, -RISER * 5, 5], [MID + 0.5, -RISER * 5, 5]].map((p) => new THREE.Vector3(...p));
  function look() {
    const h = Math.max(80, view.h - view.top - view.bottom);
    camera.aspect = view.w / h;
    camera.setViewOffset(view.w, h, 0, -view.top, view.w, view.h);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    // As steep as the screen's height allows with the street as wide as the screen: a low screen gets wider steps, not only smaller.
    for (let pitch = PITCH[0]; ; pitch -= 0.03) {
      const aim = new THREE.Vector3(0, -RISER * 5, 5);
      const back = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
      const upright = new THREE.Vector3(0, Math.cos(pitch), -Math.sin(pitch));
      // Straight on, as near as all of it allows: the way back and the middle are found by turns.
      let far = 40;
      let [tall, wide] = [0, 0];
      for (let i = 0; i < 24; i++) {
        let [low, high] = [Infinity, -Infinity];
        wide = 0;
        for (const p of corners) {
          const d = v3.copy(p).sub(aim);
          const depth = far - d.dot(back);
          const y = d.dot(upright) / (depth * tan);
          [low, high, wide] = [Math.min(low, y), Math.max(high, y), Math.max(wide, Math.abs(d.x) / (depth * tan * camera.aspect))];
        }
        tall = (high - low) / 2;
        aim.addScaledVector(upright, ((low + high) / 2) * far * tan);
        far *= 1 + (Math.max(tall, wide) * 1.015 - 1) * 0.8;
      }
      if (tall > wide && pitch > PITCH[1]) continue;
      camera.position.copy(aim).addScaledVector(back, far);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      camera.near = far * 0.4;
      camera.far = far * 3;
      break;
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  let sharp = 0;
  function resize(w, h, top, bottom) {
    Object.assign(view, { w, h, top, bottom });
    renderer.setPixelRatio(Math.min(devicePixelRatio, SHARP[sharp]));
    renderer.setSize(w, h, false);
    look();
  }

  // ---- from the screen to the street ----
  const caster = new THREE.Raycaster();
  const spot = new THREE.Vector3();
  /** The step under a point of the canvas. With `stalls`, one whose stall is under it comes before the step behind that. */
  function cellUnder(x, y, stalls) {
    caster.setFromCamera({ x: (x / view.w) * 2 - 1, y: 1 - (y / view.h) * 2 }, camera);
    const { origin, direction } = caster.ray;
    const on = (height) => {
      for (let r = 0; r < ROWS; r++) {
        const t = (-RISER * r + height - origin.y) / direction.y;
        const z = origin.z + direction.z * t;
        if (z > r + 0.5) continue;
        const c = Math.round(origin.x + direction.x * t + MID);
        // A thumb at the edge means the step at the edge, and one on the tiles of a riser the step they hold up.
        if (z < -1 || c < -1 || c > COLS) return -1;
        return Math.max(0, z < r - 0.5 ? r - 1 : r) * COLS + Math.max(0, Math.min(COLS - 1, c));
      }
      return -1;
    };
    if (stalls) for (const height of [0.55, 0.3]) if (stalls.has(on(height))) return on(height);
    return on(0);
  }
  /** Where a step lies on the canvas. */
  function placeOf(cell, height = 0) {
    spot.set(at.x(cell), -RISER * at.z(cell) + height, at.z(cell)).project(camera);
    return { x: ((spot.x + 1) / 2) * view.w, y: ((1 - spot.y) / 2) * view.h };
  }

  // ---- what is alive ----
  const seen = new Map(); // fruit by id: where it was a tick ago, where it is, and how it has turned
  const works = new Map(); // stalls by id: when they last worked and which way
  let splashes = []; // juice on the steps, oldest first: [x, z, colour, size, turn]
  const bits = []; // drops in the air
  const flying = []; // knives and corks
  const rings = [];
  let clock = 0;
  let calm = false;

  /** Takes over where the fruit is after a tick. */
  function step(game) {
    for (const f of game.fruit) {
      const s = seen.get(f.id);
      if (s) {
        s.px = s.x; s.pz = s.z; s.x = f.x; s.z = f.z; s.tick = game.tick;
      } else seen.set(f.id, { px: f.x, pz: f.z, x: f.x, z: f.z, lx: f.x, lz: f.z, tick: game.tick, q: new THREE.Quaternion().setFromEuler(angle.set(f.id % 6, f.id % 5, 0)) });
    }
    if (seen.size > game.fruit.length + 60) for (const [id, s] of seen) if (s.tick !== game.tick) seen.delete(id);
  }

  function splash(x, z, colour, size) {
    splashes.push([x, z, colour, size, (x * 7 + z * 3) % 6.28]);
    if (splashes.length > 330) splashes = splashes.slice(-300);
  }
  function spray(x, y, z, colour, n, fast = 1) {
    if (calm) n = Math.ceil(n / 4);
    for (let i = 0; i < n && bits.length < 400; i++) {
      const a = Math.random() * 6.28;
      const v = (0.6 + Math.random() * 1.5) * fast;
      bits.push({ x, y, z, vx: Math.cos(a) * v, vy: 1.4 + Math.random() * 2.2 * fast, vz: Math.sin(a) * v, colour, life: 0.5 + Math.random() * 0.25, size: 0.035 + Math.random() * 0.05 });
    }
  }
  const HUE = { gelato: 0x8fe4ff, pan: PAINT.tangerine, sugar: 0xffffff, fan: 0xbfe6ff, mallet: PAINT.sun };

  function happen(events, game) {
    for (const e of events) {
      if (e.e === 'pop') {
        const { size } = FRUIT[e.type];
        splash(e.x, e.z, JUICE[e.type], 0.42 + size * 1.7);
        spray(e.x - MID, ground(e.z) + size, e.z, JUICE[e.type], Math.min(14, 3 + Math.round(size * 22)), 0.7 + size);
      } else if (e.e === 'work') {
        const stall = game.stalls.find((s) => s.id === e.id);
        const [x, z] = [stall.cell % COLS, at.z(stall.cell)];
        works.set(e.id, { at: clock, turn: Math.atan2(e.tx - x, e.tz - z) });
        if (HUE[e.type] && rings.length < 38) rings.push({ x: x - MID, y: -RISER * z, z, r: reachOf(game, stall.type, stall.ups), life: 0.34, colour: HUE[e.type] });
      } else if (e.e === 'knife') flying.push({ kind: 'knife', x: e.x - MID, z: e.z, tx: e.tx - MID, tz: e.tz, life: 0.16 });
      else if (e.e === 'cork') flying.push({ kind: 'cork', x: e.x - MID, z: e.z, tx: e.tx - MID, tz: e.tz, life: 0.12 });
      else if (e.e === 'bucket') {
        rings.push({ x: e.x - MID, y: -RISER * e.z, z: e.z, r: BUCKET, life: 0.6, colour: 0x8fe4ff });
        spray(e.x - MID, -RISER * e.z + 0.5, e.z, 0xdff6ff, 40, 1.6);
      } else if (e.e === 'recipe') spray(e.x - MID, ground(e.z) + 0.3, e.z, { granita: 0xaef0ff, jam: PAINT.wine, caramel: PAINT.gold, sorbet: 0xffffff, brittle: PAINT.sun, salad: PAINT.lime, flambe: PAINT.tangerine, candy: PAINT.rose }[e.name], 5, 0.9);
      else if (e.e === 'stain') spray(e.x - MID, -RISER * ROWS + 0.6, ROWS + 0.4, JUICE[e.type], 16, 1.2);
    }
  }

  const head = new THREE.Matrix4();
  function drawStalls(game) {
    for (const type of ORDER) {
      feet[type].start();
      heads[type].start();
    }
    flags.start();
    crowns.start();
    bands.start();
    shops.start();
    for (const s of game.stalls) {
      const [x, z] = [at.x(s.cell), at.z(s.cell)];
      const y = -RISER * z;
      const grown = 1 + 0.06 * (s.ups[0] + s.ups[1]);
      feet[s.type].flat(x, y, z, grown, grown, grown);
      const w = works.get(s.id);
      const since = w ? clock - w.at : 9;
      const [px, py, pz] = models[s.type].pivot;
      let turnY = 0, turnX = 0, turnZ = 0, lift = 1;
      if (s.type === 'mallet') {
        // Up and back, then down on whatever it hits.
        turnY = w?.turn ?? 0;
        turnX = since < 0.07 ? 1.45 : since < 0.42 ? 1.45 - ((since - 0.07) / 0.35) * 1.85 : -0.4;
      } else if (s.type === 'slicer') turnY = clock * 1.2 + (since < 0.3 ? since * 21 : 6.3);
      else if (s.type === 'gelato' || s.type === 'pan') lift = since < 0.25 ? 1 + 0.28 * Math.sin((since / 0.25) * Math.PI) : 1;
      else if (s.type === 'corks') {
        turnY = (w?.turn ?? 0) - Math.PI / 2;
        turnZ = since < 0.25 ? 0.4 * (1 - since / 0.25) : 0;
      } else if (s.type === 'sugar') turnZ = clock * 1.4 + (since < 0.6 ? since * 6 : 3.6);
      else if (s.type === 'fan') turnZ = clock * 9 + (since < 0.6 ? since * 30 : 18);
      m4.makeRotationFromEuler(angle.set(turnX, turnY, turnZ, 'YXZ'));
      head.makeTranslation(x + px * grown, y + py * grown, z + pz * grown).multiply(m4).scale(v3.set(grown, grown * lift, grown));
      if (!(s.type === 'crate' && (s.ups[0] || s.ups[1]))) heads[s.type].put(head);
      if (s.type === 'crate' && s.ups[0]) bands.flat(x, y + 0.5, z, 1, 1 + (since < 0.2 ? 0.2 : 0.06 * Math.sin(clock * 9)), 1);
      if (s.type === 'crate' && s.ups[1]) shops.flat(x, y + (s.ups[0] ? 0.8 : 0.45), z, 1, 1, 1);
      if (Math.max(...s.ups) > 2) crowns.flat(x, y + 1.32 + 0.04 * Math.sin(clock * 3 + s.id), z, 1.1, 1.1, 1.1, clock * 1.6);
      s.ups.forEach((n, side) => {
        for (let i = 0; i < n; i++) flags.colour(flags.flat(x + (side ? 0.4 : -0.4), y, z + 0.36 - i * 0.22, side ? 1 : -1, 1, 1), side ? PAINT.sun : PAINT.fuchsia);
      });
    }
    for (const type of ORDER) {
      feet[type].done();
      heads[type].done();
    }
    flags.done();
    crowns.done();
    bands.done();
    shops.done();
  }

  function drawFruit(game, alpha) {
    for (const kind of Object.values(fruit)) kind.start();
    shade.start();
    barBack.start();
    barFront.start();
    const now = game.tick;
    for (const f of game.fruit) {
      const s = seen.get(f.id);
      if (!s) continue;
      const kind = FRUIT[f.type];
      const x = s.px + (s.x - s.px) * alpha;
      const z = s.pz + (s.z - s.pz) * alpha;
      const size = kind.size * SMALL;
      // Down a riser as it goes over the edge, and a small bounce where it lands.
      const past = z + 0.5 - Math.floor(z + 0.5);
      const r = Math.max(-1, Math.min(ROWS, Math.floor(z + 0.5)));
      const fall = past < 0.2 && z > -0.5 ? RISER * (1 - (past / 0.2) ** 2) : past < 0.45 ? 0.09 * Math.sin(((past - 0.2) / 0.25) * Math.PI) : 0;
      let y = -RISER * r + fall;
      if (kind.hops) y = -RISER * (z + 0.5) + RISER * 0.5 + 0.95 * Math.abs(Math.sin(z * Math.PI));
      shade.flat(x - MID, -RISER * Math.min(ROWS, r) + 0.012, z + 0.04, size * (kind.hops ? 0.8 : 1.05), 1, size * 0.8);
      const [dx, dz] = [x - s.lx, z - s.lz];
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > 1e-5) s.q.premultiply(spin.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), Math.min(1.2, d / size)));
      s.lx = x;
      s.lz = z;
      // The prize ones stand up, so that they are seen for what they are.
      q4.copy(s.q);
      if (kind.prize) q4.setFromAxisAngle(axis.set(1, 0, 0), 0.25 * Math.sin(z * 5));
      const bump = kind.prize ? 1 : 1 - Math.min(0.12, d);
      m5.compose(v3.set(x - MID, y + size * 0.96, z), q4, one).scale(v3.set(size, size * bump, size));
      const i = fruit[f.type].put(m5);
      if (f.froze > now) fruit[f.type].tint(i, 0x9fe8ff, 0.82);
      else if (f.glazed > now) fruit[f.type].tint(i, 0xffa200, 0.72);
      else if (f.brittle > now) fruit[f.type].tint(i, 0xfff3a0, 0.7);
      else if (f.hot > now) fruit[f.type].tint(i, 0xff2a00, 0.45 + 0.2 * Math.sin(clock * 14 + f.id));
      else if (f.sugar > now) fruit[f.type].tint(i, 0xffffff, 0.66);
      else if (f.chilled > now) fruit[f.type].tint(i, 0x7fd8ff, 0.4);
      else if (f.cut > now) fruit[f.type].tint(i, JUICE[f.type], 0.35);
      else fruit[f.type].tint(i, 0, 0);
      if ((kind.hp >= 60 || (kind.hp > 20 && game.fruit.length < 40)) && f.hp < f.full - 0.5) bar(x - MID, y + size * 2 + 0.16, z, kind.prize ? 1.1 : 0.5, f.hp / f.full);
    }
    for (const kind of Object.values(fruit)) kind.done();
    shade.done();
    barBack.done();
    barFront.done();
  }
  function bar(x, y, z, wide, left) {
    m4.compose(v3.set(x, y, z), camera.quaternion, one);
    barBack.put(m5.copy(m4).scale(v3.set(wide + 0.06, 0.13, 1)));
    spot.set(-(1 - left) * wide * 0.5, 0, 0.01).applyQuaternion(camera.quaternion);
    m5.copy(m4).setPosition(x + spot.x, y + spot.y, z + spot.z);
    barFront.colour(barFront.put(m5.scale(v3.set(Math.max(0.01, wide * left), 0.075, 1))), left > 0.5 ? PAINT.lime : left > 0.25 ? PAINT.sun : PAINT.red);
  }

  function drawGround(game) {
    blots.start();
    for (const [x, z, colour, size, turn] of splashes) if (z > -0.5) blots.colour(blots.flat(x - MID, ground(z) + 0.006 + (turn % 1) * 0.003, z, size, 1, size * 0.9, turn), colour);
    blots.done();
    jams.start();
    for (const [cell, j] of Object.entries(game.jam)) {
      const left = (j.until - game.tick) / 30;
      if (left <= 0) continue;
      const k = Math.min(1, left / 1.5) * 1.15;
      jams.colour(jams.flat(at.x(cell), -RISER * at.z(cell) + 0.012, at.z(cell), k, 1, k, cell * 1.7), j.slow < 0.5 ? 0x8d0a34 : 0xc31447);
    }
    jams.done();
    // One stain for each square of the cloth that is gone.
    stains.start();
    const all = game.gentle ? 40 : 20;
    const lines = all / 10;
    const kinds = Object.entries(game.through).flatMap(([type, n]) => Array(Math.min(all, n * FRUIT[type].cloth)).fill(type));
    for (let i = 0; i < all - game.cloth; i++) {
      const cell = (i * 7) % all;
      const type = kinds[i % (kinds.length || 1)] ?? 'orange';
      stains.colour(stains.flat(((cell % 10) - 4.5) * 0.7, -RISER * ROWS + 0.51, ROWS - 0.05 + ((Math.floor(cell / 10) + 0.5) * 1.6) / lines, 0.72, 1, 1.3 / lines, i * 1.3), JUICE[type]);
    }
    stains.done();
  }

  function drawAir(dt) {
    drops.start();
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.life -= dt;
      b.vy -= 9 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.life <= 0) {
        bits[i] = bits[bits.length - 1];
        bits.pop();
      } else drops.colour(drops.flat(b.x, b.y, b.z, b.size, b.size, b.size), b.colour);
    }
    drops.done();
    blades.start();
    stoppers.start();
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.age = (f.age ?? 0) + dt;
      const k = f.age / f.life;
      if (k >= 1) {
        flying.splice(i, 1);
        continue;
      }
      const [x, z] = [f.x + (f.tx - f.x) * k, f.z + (f.tz - f.z) * k];
      const y = -RISER * z + 0.32 + (f.kind === 'cork' ? 0.35 * (1 - k) : 0);
      if (f.kind === 'knife') blades.flat(x, y, z, 1.2, 1, 1, clock * 40);
      else stoppers.flat(x, y, z, 1.3, 1.3, 1.3);
    }
    blades.done();
    stoppers.done();
    waves.start();
    for (let i = rings.length - 1; i >= 0; i--) {
      const w = rings[i];
      w.age = (w.age ?? 0) + dt;
      const k = w.age / w.life;
      if (k >= 1) rings.splice(i, 1);
      else {
        const r = w.r * (0.35 + 0.65 * k);
        // Laid along the slope: what it goes round is what the stall reaches.
        m4.set(r, 0, 0, w.x, 0, 1, -RISER * r, w.y + 0.2, 0, 0, r, w.z, 0, 0, 0, 1);
        waves.colour(waves.put(m4), w.colour);
      }
    }
    waves.done();
  }

  let ways = null; // the arrows on the ground: {steps, colour}
  function drawWays() {
    arrows.start();
    if (ways)
      for (const steps of ways.steps)
        steps.forEach((cell, i) => {
          const to = steps[i + 1] ?? cell + COLS;
          const turn = to === cell + COLS ? Math.PI : to < cell ? Math.PI / 2 : -Math.PI / 2;
          const k = calm ? 0.5 : (clock * 1.3) % 1;
          const [dx, dz] = to === cell + COLS ? [0, 1] : [to < cell ? -1 : 1, 0];
          const s = 0.85 + 0.5 * Math.sin(k * Math.PI);
          arrows.colour(arrows.flat(at.x(cell) + dx * (k - 0.5) * 0.3, -RISER * at.z(cell) + 0.03, at.z(cell) + dz * (k - 0.5) * 0.3, s, 1, s, turn), ways.colour);
        });
    arrows.done();
  }

  /**
   * What is being chosen: `cell` the step, `type` and `ups` the stall there or to be, `ghost` when it is not built yet, `bad` when it
   * cannot be, `free` the steps to light up. The way the fruit takes is drawn as it would be with it.
   */
  function choose({ game, cell = -1, type = null, ups = [0, 0], isNew = false, bad = false, free = null, way = false }) {
    pick.visible = cell >= 0;
    reach.visible = cell >= 0 && !!type;
    ghost[0].visible = ghost[1].visible = cell >= 0 && isNew && !!type && type !== 'bucket';
    if (cell >= 0) {
      const [x, z] = [at.x(cell), at.z(cell)];
      const y = -RISER * z;
      pick.position.set(x, y + 0.02, z);
      pick.material.color.set(bad ? PAINT.red : PAINT.fuchsia);
      if (type) {
        const r = type === 'bucket' ? BUCKET : type === 'crate' ? 0.5 + Math.floor(reachOf(game, type, ups)) : reachOf(game, type, ups);
        reach.visible = !(type === 'crate' && !ups[0]);
        reach.matrix.set(r, 0, 0, x, 0, 1, -RISER * r, y + 0.16, 0, 0, r, z, 0, 0, 0, 1);
        reach.matrixWorldNeedsUpdate = true;
        reachFill.material.color.set(bad ? PAINT.red : PAINT.cobalt);
        reachRim.material.color.set(bad ? PAINT.red : PAINT.cobalt);
        if (isNew && type !== 'bucket') {
          ghost[0].geometry = models[type].foot;
          ghost[1].geometry = models[type].head;
          ghost[0].position.set(x, y, z);
          const [px, py, pz] = models[type].pivot;
          ghost[1].position.set(x + px, y + py, z + pz);
        }
      }
    }
    open.start();
    for (const c of free ?? []) if (c !== cell) open.flat(at.x(c), -RISER * at.z(c) + 0.015, at.z(c), 1, 1, 1);
    open.done();
    ways = way ? { steps: routes(game, isNew && !bad && type !== 'bucket' ? cell : -1), colour: isNew && !bad && cell >= 0 ? PAINT.fuchsia : PAINT.cobalt } : null;
  }

  // ---- a frame ----
  let slow = 0;
  let fine = 0;
  let last = 0;
  const lately = [];
  function render(game, alpha, still = false) {
    const now = performance.now();
    const gap = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += still ? 0 : gap;
    drawStalls(game);
    drawFruit(game, still ? 1 : alpha);
    drawGround(game);
    drawAir(still ? 0 : gap);
    if (still) clock += gap; // the arrows go on while the street waits
    drawWays();
    if (still) clock -= gap * 0.999;
    renderer.render(scene, camera);
    lately.push(gap);
    if (lately.length > 120) lately.shift();
    // A phone that cannot keep up draws fewer pixels, not fewer fruit.
    if (gap > 0.024) slow++;
    else fine++;
    if (slow + fine >= 90) {
      if (slow > 45 && sharp < SHARP.length - 1) {
        sharp++;
        resize(view.w, view.h, view.top, view.bottom);
      }
      slow = fine = 0;
    }
  }

  // ---- pictures of the fruit and the stalls, for the buttons ----
  function portraits(size = 132) {
    const target = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const stage = new THREE.Scene();
    stage.add(new THREE.HemisphereLight(0xffffff, 0xc9d4ff, 2.3));
    const key = new THREE.DirectionalLight(0xfff3d8, 2.2);
    key.position.set(-3, 6, 5);
    stage.add(key);
    const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
    const pixels = new Uint8Array(size * size * 4);
    const shoot = (meshes, r, y, pitch = 0.5, yaw = 0) => {
      Object.assign(eye, { left: -r, right: r, top: r, bottom: -r });
      eye.position.set(Math.sin(yaw) * Math.cos(pitch) * 8, y + Math.sin(pitch) * 8, Math.cos(yaw) * Math.cos(pitch) * 8);
      eye.lookAt(0, y, 0);
      eye.updateProjectionMatrix();
      stage.add(...meshes);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(stage, eye);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      renderer.setRenderTarget(null);
      stage.remove(...meshes);
      const out = document.createElement('canvas');
      out.width = out.height = size;
      const g = out.getContext('2d');
      const image = g.createImageData(size, size);
      for (let row = 0; row < size; row++) image.data.set(pixels.subarray((size - 1 - row) * size * 4, (size - row) * size * 4), row * size * 4);
      g.putImageData(image, 0, 0);
      return out.toDataURL();
    };
    const pictures = {};
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    const tall = { pineapple: 1.62, cherry: 1.7, grape: 1.35, pomegranate: 1.35, jackfruit: 1.35, lemon: 1.4, melon: 1.35, banana: 1.35 };
    for (const type of Object.keys(shapes)) {
      const mesh = new THREE.Mesh(shapes[type], plain);
      if (type === 'banana') mesh.rotation.z = 0.5;
      pictures[type] = shoot([mesh], tall[type] ?? 1.2, { pineapple: 0.42, cherry: 0.5, grape: 0.15, pomegranate: 0.2, jackfruit: 0.1, pumpkin: 0.1, banana: -0.05 }[type] ?? 0.04, 0.3, 0.35);
    }
    for (const type of ORDER) {
      const foot = new THREE.Mesh(models[type].foot, plain);
      const top = new THREE.Mesh(models[type].head, plain);
      top.position.set(...models[type].pivot);
      if (type === 'mallet') top.rotation.set(-0.35, 0.9, 0, 'YXZ');
      pictures[type] = shoot([foot, top], { gelato: 0.72, mallet: 0.68, sugar: 0.7, fan: 0.6, corks: 0.62, slicer: 0.56 }[type] ?? 0.52, { gelato: 0.66, mallet: 0.55, sugar: 0.56, fan: 0.48, corks: 0.48, pan: 0.36, crate: 0.34, slicer: 0.32 }[type], 0.45, type === 'corks' ? -0.5 : 0.35);
    }
    target.dispose();
    return pictures;
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onLost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer.shadowMap.needsUpdate = true;
    onBack();
  });

  return {
    setStreet,
    resize,
    cellUnder,
    placeOf,
    step,
    happen,
    choose,
    render,
    portraits,
    /** Called when a stall came or went: only then do the shadows change. */
    built: () => void (renderer.shadowMap.needsUpdate = true),
    calm: (on) => void (calm = on),
    /** The juice on the steps, which is kept with the game. */
    get splashes() {
      return splashes.map(([x, z, colour, size]) => [Number(x.toFixed(2)), Number(z.toFixed(2)), colour, Number(size.toFixed(2))]);
    },
    /** Petals over the whole street, for a wedding that goes on. */
    petals() {
      const hues = [PAINT.fuchsia, PAINT.sun, 0xffffff, PAINT.rose, PAINT.turquoise];
      for (let i = 0; i < (calm ? 24 : 9) && bits.length < 400; i++)
        bits.push({ x: (Math.random() - 0.5) * 8, y: calm ? -2 * Math.random() : 2.5, z: Math.random() * 11, vx: Math.random() - 0.5, vy: calm ? 1 : 0, vz: 0.3, colour: hues[i % 5], life: 1.1, size: 0.07 });
    },
    wash(kept = []) {
      splashes = kept.map(([x, z, colour, size]) => [x, z, colour, size, (x * 7 + z * 3) % 6.28]);
      bits.length = flying.length = rings.length = 0;
      seen.clear();
      works.clear();
    },
    /** For the test of how smooth it is: what is drawn, and in how many goes. */
    get cost() {
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles, sharp: SHARP[sharp] };
    },
  };
}
