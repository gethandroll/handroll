// Daily Links' table: draws one hole, the ball and the moving parts with three.js. It reads the world only through
// `shapeOf(part)` and the `state()` of a round, so what is drawn is what the ball can hit. Space is the core's: the floor is
// the x-z plane in metres, y is up, and the camera looks along -z, so north is up the screen and east is to the right.
import { BALL_R, CUP, CUP_R, CUP_SIDES, WALL_HEIGHT, WALL_T, shapeOf } from './core.js';

// A wall is drawn as high and as thick as the core's: the painted rail, and its wooden cap on top.
const CAP_H = 0.07; // the wooden cap on a rail, and how far it stands out on each side
const CAP_OUT = 0.04;
const WALL_H = WALL_HEIGHT - CAP_H; // the painted rail under the cap
/** The outside of a drawn wall with its cap, for a line of sight: how high it stands and how thick it is. */
export const RAIL = { height: WALL_HEIGHT, thick: WALL_T + 2 * CAP_OUT };
const FOV = 30;
const SHARPNESS = [1, 0.75, 0.5]; // how much of the screen's pixel density the table is drawn at, from the sharpest
const FOLLOW_PITCH = 58; // degrees above the table
const OVERVIEW_PITCH = 64;
const CLEAR = 0.04; // of the screen's half-width and half-height, kept empty at the edge of the band the points are fitted to
const NEAR = 2.4; // metres kept in view on every side of the ball
const STEP = 1 / 60; // seconds between two states of a round

/** The colours of a scheme: the light of an evening, and the same table a few hours later. */
const SCHEMES = {
  light: {
    table: 0x6b4a30,
    sun: 0xffb877,
    sunPower: 3.1,
    sunAt: [-0.62, 0.5, 0.6],
    sky: 0xbcc9ea,
    ground: 0x7b5a40,
    skyPower: 1.25,
    lamp: 0,
    exposure: 1.05,
  },
  dark: {
    table: 0x3a2a22,
    sun: 0xffa57a,
    sunPower: 2.0,
    sunAt: [-0.8, 0.34, 0.5],
    sky: 0x8296dc,
    ground: 0x44332c,
    skyPower: 1.55,
    lamp: 1.6,
    exposure: 1.2,
  },
};

/** A small stream of numbers in [0, 1) so that every texture comes out the same each time. */
function stream(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  return canvas;
}

// The pin stands on the floor of the cup, in its middle, and its top is PIN_H above the felt. Nothing in the physics stands
// there for the ball to hit, so as a moving ball comes near, the pin is drawn lifted clear of it, as a player pulls the pin
// for a putt, and it goes back in as the ball slows or rolls on. It is fully out with a ball moving at 1 m/s or faster over
// the lip, and starts to come out PIN_NEAR metres from the middle. Once the ball drops, the pin stays out.
export const PIN_H = 1.9;
/** The floor of the cup, below the felt, where the foot of the pin stands. */
export const PIN_FOOT = CUP.at(-1)[1];
const PIN_LIFT = 2 * BALL_R + 0.3 - PIN_FOOT; // out of the cup, to a clear gap over the top of a ball seen from above
const PIN_NEAR = 2;

/** How far the pin is drawn lifted out of the cup, in metres, for a ball `away` metres from its middle at `speed` m/s. */
export function pinLift(away, speed, dropped) {
  if (dropped) return PIN_LIFT;
  const near = Math.min(1, Math.max(0, (PIN_NEAR - away) / (PIN_NEAR - CUP_R - BALL_R)));
  return PIN_LIFT * near * Math.min(1, speed);
}

const DOTS = 24;
// The putter in its own frame, in metres: x along the aim, y up, z across it. The head lies on the felt behind the ball, and
// the shaft rises from its heel to the player's side, short enough that the whole club stays by the ball on the screen.
const PUTTER = { head: [0, 0.07, 0], heel: [0, 0.14, 0.22], neck: [-0.1, 0.95, 0.46], top: [-0.13, 1.22, 0.54] };
const HEAD = [0.16, 0.14, 0.62];

/**
 * Where the aim is drawn for the ball at (`x`, `z`), `heading` in the core's angle and `power` from 0 to 1, in metres: the
 * dots from the edge of the ball along the heading, the tip of the arrow, and the putter, its origin `at` on the felt and its
 * points in the world, drawn back behind the ball by the power and `swing` of the way (0 to 1) back to touching it. The
 * screen draws every piece of the aim from this, so what is drawn always starts at the ball.
 */
export function aimShape(x, z, heading, power, swing = 0) {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const n = Math.min(DOTS, Math.floor((power * 12 + 0.6) / 0.62));
  const first = BALL_R + 0.15;
  const dots = Array.from({ length: n }, (_, i) => [x + cos * (first + i * 0.62), z + sin * (first + i * 0.62)]);
  const tip = first + n * 0.62 + 0.15;
  const back = BALL_R + HEAD[0] / 2 + (0.09 + power * 0.7) * (1 - swing);
  const at = [x - cos * back, z - sin * back];
  const world = ([lx, ly, lz]) => [at[0] + lx * cos - lz * sin, ly, at[1] + lx * sin + lz * cos];
  const putter = Object.fromEntries(Object.entries(PUTTER).map(([name, p]) => [name, world(p)]));
  return { dots, tip: [x + cos * tip, z + sin * tip], at, putter };
}


export function createScene(THREE, canvas, { dark = false, reduced = false, view } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  // What `view.frame` fits points to: a camera shaped like the free band of the screen, not the whole of it.
  const fitter = new THREE.PerspectiveCamera();
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const skyLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  // A warm lamp over the cup that comes on in the dark scheme. It casts no shadow: the sun is the one shadow light.
  const lamp = new THREE.PointLight(0xffb36b, 0, 16, 1.6);
  scene.add(sun, sun.target, skyLight, lamp);

  // ---- materials and textures that every hole shares -----------------------------------------------------------------
  const grain = (base, seed, lines) =>
    new THREE.CanvasTexture(
      paint(512, 512, (ctx, w, h) => {
        const r = stream(seed);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < lines; i++) {
          const y = r() * h;
          const dark = r() < 0.6;
          ctx.strokeStyle = dark ? `rgba(30,12,0,${0.04 + r() * 0.1})` : `rgba(255,225,180,${0.03 + r() * 0.07})`;
          ctx.lineWidth = 0.6 + r() * 2.4;
          ctx.beginPath();
          ctx.moveTo(0, y);
          for (let x = 0; x <= w; x += 64) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * (1 + r() * 3));
          ctx.stroke();
        }
        for (let k = 0; k < 3; k++) {
          const x = r() * w;
          const y = r() * h;
          for (let ring = 1; ring < 6; ring++) {
            ctx.strokeStyle = `rgba(30,12,0,${0.1 - ring * 0.012})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(x, y, ring * 9, ring * 3.2, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }),
    );
  const tableMap = grain('#7a5636', 11, 260);
  const boardMap = grain('#d9bc8a', 12, 150);
  for (const t of [tableMap, boardMap]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.anisotropy = 4;
  }
  boardMap.repeat.set(1 / 6, 1 / 6); // the board is drawn in metres: its grain repeats every 6

  const feltTile = new THREE.CanvasTexture(
    paint(256, 256, (ctx, w, h) => {
      const r = stream(5);
      ctx.fillStyle = '#5aa874';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        ctx.fillStyle = r() < 0.5 ? `rgba(20,60,36,${0.05 + r() * 0.12})` : `rgba(190,235,200,${0.04 + r() * 0.1})`;
        ctx.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
      }
    }),
  );

  // The felt of the cup's lip, turned round it: the tile is 2 m of felt, as the hole's own felt has it.
  const lipMap = feltTile.clone();
  lipMap.colorSpace = THREE.SRGBColorSpace;
  lipMap.wrapS = lipMap.wrapT = THREE.RepeatWrapping;
  lipMap.repeat.set((2 * Math.PI * CUP[0][0]) / 2, Math.hypot(CUP[0][0] - CUP[1][0], CUP[0][1] - CUP[1][1]) / 2);

  const ballMap = new THREE.CanvasTexture(
    paint(256, 128, (ctx, w, h) => {
      const r = stream(9);
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        const x = r() * w;
        const y = r() * h;
        ctx.fillStyle = 'rgba(120,100,80,0.18)';
        ctx.beginPath();
        ctx.arc(x, y, 1.5 + r() * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.arc(x - 0.8, y - 0.8, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // A coral band round the middle, so that the ball can be seen to roll.
      ctx.fillStyle = '#ff7a59';
      ctx.fillRect(0, h * 0.44, w, h * 0.12);
      ctx.beginPath();
      ctx.arc(w * 0.25, h * 0.5, h * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }),
  );
  ballMap.colorSpace = THREE.SRGBColorSpace;

  const stripes = (a, b, diagonal) => {
    const t = new THREE.CanvasTexture(
      paint(256, 64, (ctx, w, h) => {
        ctx.fillStyle = a;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = b;
        if (diagonal) {
          for (let x = -h; x < w + h; x += 32) {
            ctx.beginPath();
            ctx.moveTo(x, h);
            ctx.lineTo(x + 16, h);
            ctx.lineTo(x + 16 + h, 0);
            ctx.lineTo(x + h, 0);
            ctx.fill();
          }
        } else {
          for (const at of [0.12, 0.38, 0.62, 0.88]) ctx.fillRect(at * w - 7, 0, 14, h);
        }
      }),
    );
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const rampMap = stripes('#ff7a59', '#fbf3e2', false);
  const gateMap = stripes('#fbf3e2', '#ff7a59', true);
  gateMap.repeat.set(2, 1);

  const std = (color, rough = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
  const mats = {
    table: std(0xffffff, 0.8, { map: tableMap }),
    board: std(0xffffff, 0.7, { map: boardMap }),
    boardEdge: std(0xc9a06a, 0.6),
    wall: std(0xf6ead2, 0.55),
    cap: std(0xb06f3e, 0.5),
    ball: std(0xffffff, 0.28, { map: ballMap }),
    coral: std(0xff7a59, 0.45),
    cream: std(0xfbf3e2, 0.5),
    ramp: std(0xffffff, 0.5, { map: rampMap }),
    gate: std(0xffffff, 0.5, { map: gateMap }),
    hub: std(0x7a4a2a, 0.5),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.3, metalness: 0.8 }),
    lip: std(0xffffff, 1, { map: lipMap, side: THREE.DoubleSide }),
    liner: std(0x2c302d, 0.9, { side: THREE.DoubleSide }),
    pole: std(0xf2ece0, 0.4),
    flag: std(0xff7a59, 0.6, { side: THREE.DoubleSide }),
    slot: new THREE.MeshBasicMaterial({ color: 0x14231a, transparent: true, opacity: 0.35 }),
    aim: new THREE.MeshBasicMaterial({ color: 0xff7a59, transparent: true, depthTest: false }),
    putterHead: std(0xd9a441, 0.3, { metalness: 0.4 }),
    putterShaft: std(0xcfd3d8, 0.25, { metalness: 0.8 }),
    putterGrip: std(0x2b2f33, 0.8),
  };
  // `felt` is made again for each hole, with the shape of the hole painted on it.
  const shared = new Set([...Object.values(mats), tableMap, boardMap, feltTile, lipMap, ballMap, rampMap, gateMap]);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 28);
  const bits = [box, cylinder];

  // ---- the table and the ball, which stay for every hole ---------------------------------------------------------------
  const table = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mats.table);
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.62;
  table.receiveShadow = true;
  tableMap.repeat.set(36, 36);
  scene.add(table);
  bits.push(table.geometry);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 24), mats.ball);
  ball.castShadow = true;
  scene.add(ball);
  bits.push(ball.geometry);

  // The aim: dots on the felt from the ball along the heading, and a putter drawn back behind it, both as `aimShape` says.
  const dotGeometry = new THREE.CircleGeometry(0.085, 14);
  dotGeometry.rotateX(-Math.PI / 2);
  bits.push(dotGeometry);
  const aimDots = new THREE.InstancedMesh(dotGeometry, mats.aim, DOTS);
  aimDots.frustumCulled = false;
  aimDots.renderOrder = 5;
  aimDots.count = 0;
  scene.add(aimDots);
  const arrowGeometry = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.42), new THREE.Vector2(-0.3, -0.18), new THREE.Vector2(0.3, -0.18)]));
  arrowGeometry.rotateX(-Math.PI / 2);
  bits.push(arrowGeometry);
  const arrow = new THREE.Mesh(arrowGeometry, mats.aim);
  arrow.renderOrder = 5;
  arrow.visible = false;
  scene.add(arrow);

  const putter = new THREE.Group();
  {
    const head = new THREE.Mesh(box, mats.putterHead);
    head.scale.set(...HEAD);
    head.position.set(...PUTTER.head);
    // A rod of the unit cylinder from the point `a` to `b`, `r` thick.
    const rod = (material, a, b, r) => {
      const from = new THREE.Vector3(...a);
      const along = new THREE.Vector3(...b).sub(from);
      const mesh = new THREE.Mesh(cylinder, material);
      mesh.position.copy(from).addScaledVector(along, 0.5);
      mesh.scale.set(r, along.length(), r);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
      return mesh;
    };
    putter.add(head, rod(mats.putterShaft, PUTTER.heel, PUTTER.neck, 0.022), rod(mats.putterGrip, PUTTER.neck, PUTTER.top, 0.034));
    putter.traverse((o) => (o.castShadow = true));
  }
  putter.visible = false;
  scene.add(putter);

  // ---- one hole ----------------------------------------------------------------------------------------------------
  let hole = null;
  let group = null;
  let parts = [];
  let cupAt = [0, 0];
  let walls = []; // [ax, az, bx, bz] for the camera's line of sight
  let blockers = []; // what can stand between the camera and the ball and does not move: the walls and the fixed parts
  let bounds = { x0: -5, x1: 5, z0: -5, z1: 5 };
  let feltMaterial = null;
  let pin = null; // the pole and its flag, lifted out of the cup as a ball comes near
  const timed = []; // what moves by itself: the flag

  function boundsOf(h) {
    const xs = [h.tee[0], h.cup[0]];
    const zs = [h.tee[1], h.cup[1]];
    for (const wall of h.walls) {
      for (let k = 0; k < wall.length; k += 2) {
        xs.push(wall[k]);
        zs.push(wall[k + 1]);
      }
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  }

  function segmentsOf(h) {
    const out = [];
    for (const wall of h.walls) for (let k = 0; k + 3 < wall.length; k += 2) out.push([wall[k], wall[k + 1], wall[k + 2], wall[k + 3]]);
    return out;
  }

  /** The felt, as the cells of a grid that the tee can reach without crossing a wall: a hole made by an agent has no `floor`. */
  function reachable(h, b, cell) {
    const nx = Math.ceil((b.x1 - b.x0) / cell) + 2;
    const nz = Math.ceil((b.z1 - b.z0) / cell) + 2;
    const blocked = new Uint8Array(nx * nz);
    const ox = b.x0 - cell;
    const oz = b.z0 - cell;
    for (const [ax, az, bx, bz] of walls) {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - WALL_T / 2 - ox) / cell));
      const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + WALL_T / 2 - ox) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - WALL_T / 2 - oz) / cell));
      const j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + WALL_T / 2 - oz) / cell));
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = ox + (i + 0.5) * cell;
          const pz = oz + (j + 0.5) * cell;
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
          if (Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) < WALL_T / 2 + cell * 0.2) blocked[j * nx + i] = 1;
        }
      }
    }
    const seen = new Uint8Array(nx * nz);
    const queue = new Int32Array(nx * nz);
    let head = 0;
    let tail = 0;
    const start = Math.floor((h.tee[1] - oz) / cell) * nx + Math.floor((h.tee[0] - ox) / cell);
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const c = queue[head++];
      const i = c % nx;
      const j = (c - i) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const n = nj * nx + ni;
        if (!seen[n] && !blocked[n]) {
          seen[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    return { seen, nx, nz, ox, oz };
  }

  /** The hole's felt as one texture: the felt itself, the soft shade along the walls, the tee pad, and the cup and its lip cut out. */
  function feltTexture(h, b) {
    const pad = 0.6;
    const w = b.x1 - b.x0 + 2 * pad;
    const d = b.z1 - b.z0 + 2 * pad;
    const ppm = Math.min(64, 2048 / Math.max(w, d));
    const x0 = b.x0 - pad;
    const z0 = b.z0 - pad;
    const X = (x) => (x - x0) * ppm;
    const Z = (z) => (z - z0) * ppm;
    const c = paint(Math.ceil(w * ppm), Math.ceil(d * ppm), (ctx) => {
      ctx.fillStyle = '#fff';
      if (h.floor) {
        for (const [ax, az, bx, bz] of h.floor) ctx.fillRect(X(ax) - 1, Z(az) - 1, (bx - ax) * ppm + 2, (bz - az) * ppm + 2);
      } else {
        const cell = Math.max(0.05, Math.sqrt((w * d) / 1.2e6));
        const { seen, nx, nz, ox, oz } = reachable(h, b, cell);
        for (let j = 0; j < nz; j++) {
          for (let i = 0; i < nx; ) {
            if (!seen[j * nx + i]) {
              i++;
              continue;
            }
            let k = i;
            while (k + 1 < nx && seen[j * nx + k + 1]) k++;
            ctx.fillRect(X(ox + i * cell) - 0.5, Z(oz + j * cell) - 0.5, (k - i + 1) * cell * ppm + 1, cell * ppm + 1);
            i = k + 1;
          }
        }
      }
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = ctx.createPattern(feltTile.image, 'repeat');
      ctx.save();
      ctx.scale(ppm / 128, ppm / 128);
      ctx.fillRect(0, 0, c0(w, ppm), c0(d, ppm));
      ctx.restore();
      ctx.globalCompositeOperation = 'source-atop';
      // A soft shade where the felt meets a wall, as the corner of a room is a little dim.
      ctx.save();
      ctx.filter = `blur(${0.35 * ppm}px)`;
      ctx.strokeStyle = 'rgba(8,40,20,0.38)';
      ctx.lineWidth = 0.7 * ppm;
      ctx.lineCap = 'square';
      for (const [ax, az, bx, bz] of walls) {
        ctx.beginPath();
        ctx.moveTo(X(ax), Z(az));
        ctx.lineTo(X(bx), Z(bz));
        ctx.stroke();
      }
      ctx.restore();
      // The tee pad: a lighter disc with a ring.
      ctx.fillStyle = 'rgba(255,255,230,0.13)';
      ctx.beginPath();
      ctx.arc(X(h.tee[0]), Z(h.tee[1]), 0.62 * ppm, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251,243,226,0.55)';
      ctx.lineWidth = 0.05 * ppm;
      ctx.beginPath();
      ctx.arc(X(h.tee[0]), Z(h.tee[1]), 0.62 * ppm, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(X(h.cup[0]), Z(h.cup[1]), CUP[0][0] * ppm, 0, Math.PI * 2);
      ctx.fill();
    });
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { texture, x0, z0, w, d };
  }
  const c0 = (m, ppm) => Math.ceil(m * ppm * (128 / ppm)) + 128;

  function rampGeometry(s) {
    const L = s.length;
    const W = s.size;
    const H = s.rise;
    const T = s.top;
    const prof = [[-L / 2, 0], [-T / 2, H], [T / 2, H], [L / 2, 0]];
    const pos = [];
    const uv = [];
    const quad = (a, b, c, d) => {
      // a, b, c, d are [x, y, z] in order round the face; two triangles.
      for (const p of [a, b, c, a, c, d]) {
        pos.push(...p);
        uv.push((p[0] + L / 2) / L, p[2] / W + 0.5);
      }
    };
    for (let k = 0; k < 3; k++) {
      const [x0, y0] = prof[k];
      const [x1, y1] = prof[k + 1];
      quad([x0, y0, W / 2], [x1, y1, W / 2], [x1, y1, -W / 2], [x0, y0, -W / 2]);
    }
    for (const sz of [1, -1]) {
      const z = (sz * W) / 2;
      const p = prof.map(([x, y]) => [x, y, z]);
      const lo = (q) => [q[0], 0, q[2]];
      if (sz > 0) {
        quad(lo(p[0]), lo(p[3]), p[3], p[0]);
        quad(p[0], p[3], p[2], p[1]);
      } else {
        quad(lo(p[3]), lo(p[0]), p[0], p[3]);
        quad(p[3], p[0], p[1], p[2]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  function buildPart(part) {
    const s = shapeOf(part);
    const node = new THREE.Group();
    const add = (mesh, x = 0, y = 0, z = 0) => {
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      node.add(mesh);
      return mesh;
    };
    const solid = (geometry, material, sx, sy, sz) => {
      const m = new THREE.Mesh(geometry, material);
      m.scale.set(sx, sy, sz);
      return m;
    };
    if (s.type === 'ramp') {
      const g = rampGeometry(s);
      group.userData.own.push(g);
      add(new THREE.Mesh(g, mats.ramp));
    } else if (s.type === 'bumper') {
      add(solid(cylinder, mats.coral, s.radius, s.height, s.radius), 0, s.height / 2, 0);
      add(solid(cylinder, mats.cream, s.radius * 1.04, 0.07, s.radius * 1.04), 0, s.height * 0.62, 0);
      add(solid(cylinder, mats.cream, s.radius * 0.8, 0.05, s.radius * 0.8), 0, s.height + 0.02, 0);
    } else if (s.type === 'windmill') {
      add(solid(cylinder, mats.hub, s.hub, s.height, s.hub), 0, s.height / 2, 0);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(s.hub * 1.5, 0.4, 20), mats.coral);
      group.userData.own.push(cone.geometry);
      add(cone, 0, s.height + 0.2, 0);
      const arms = [mats.coral, mats.cream, mats.coral, mats.cream];
      arms.forEach((m, k) => {
        const a = (k * Math.PI) / 2;
        const len = s.radius;
        const arm = solid(box, m, k % 2 ? s.sail : len, s.height, k % 2 ? len : s.sail);
        add(arm, Math.cos(a) * (len / 2 + s.hub * 0.4), s.height / 2, Math.sin(a) * (len / 2 + s.hub * 0.4));
      });
    } else {
      add(solid(box, mats.gate, s.span, s.height, s.thick), 0, s.height / 2, 0);
      add(solid(box, mats.cap, s.span + 0.06, 0.07, s.thick + 0.06), 0, s.height + 0.035, 0);
    }
    return { node, shape: s };
  }

  function setHole(next, lit) {
    clearHole();
    hole = next;
    bounds = boundsOf(next);
    walls = segmentsOf(next);
    outline = outlineOf(next);
    path = pathOf(next);
    cupAt = next.cup;
    wholes.clear();
    followYaw = null;
    group = new THREE.Group();
    group.userData.own = [];
    scene.add(group);

    const { texture, x0, z0, w, d } = feltTexture(next, bounds);
    feltMaterial = std(0xffffff, 1, { map: texture, alphaTest: 0.5 });
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(w, d), feltMaterial);
    felt.rotation.x = -Math.PI / 2;
    felt.position.set(x0 + w / 2, 0, z0 + d / 2);
    felt.receiveShadow = true;
    group.add(felt);
    group.userData.own.push(felt.geometry, feltMaterial, texture);

    // The board the course stands on, thicker than the felt, with a hole through it where the cup goes in. It is drawn from
    // its outline seen from above, x across and -z up, and stood up from below the felt.
    const margin = 1;
    const bw = bounds.x1 - bounds.x0 + 2 * margin;
    const bd = bounds.z1 - bounds.z0 + 2 * margin;
    const outlineAbove = new THREE.Shape();
    outlineAbove.moveTo(bounds.x0 - margin, -(bounds.z1 + margin));
    outlineAbove.lineTo(bounds.x1 + margin, -(bounds.z1 + margin));
    outlineAbove.lineTo(bounds.x1 + margin, -(bounds.z0 - margin));
    outlineAbove.lineTo(bounds.x0 - margin, -(bounds.z0 - margin));
    outlineAbove.holes.push(new THREE.Path().absarc(next.cup[0], -next.cup[1], CUP[0][0], 0, Math.PI * 2, true));
    const boardShape = new THREE.ExtrudeGeometry(outlineAbove, { depth: 0.6, bevelEnabled: false, curveSegments: CUP_SIDES });
    boardShape.rotateX(-Math.PI / 2);
    const board = new THREE.Mesh(boardShape, [mats.board, mats.boardEdge]);
    board.position.y = -0.62;
    board.receiveShadow = true;
    board.castShadow = true;
    group.add(board);
    group.userData.own.push(boardShape);

    // Walls, as two instanced boxes: the painted rail and the wooden cap that sits on it.
    const rails = new THREE.InstancedMesh(box, mats.wall, Math.max(1, walls.length));
    const caps = new THREE.InstancedMesh(box, mats.cap, Math.max(1, walls.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    walls.forEach(([ax, az, bx, bz], k) => {
      const len = Math.hypot(bx - ax, bz - az) + WALL_T;
      q.setFromAxisAngle(up, -Math.atan2(bz - az, bx - ax));
      m.compose(new THREE.Vector3((ax + bx) / 2, WALL_H / 2, (az + bz) / 2), q, new THREE.Vector3(len, WALL_H, WALL_T));
      rails.setMatrixAt(k, m);
      m.compose(new THREE.Vector3((ax + bx) / 2, WALL_H + CAP_H / 2, (az + bz) / 2), q, new THREE.Vector3(len + 0.05, CAP_H, RAIL.thick));
      caps.setMatrixAt(k, m);
    });
    rails.count = caps.count = walls.length;
    for (const mesh of [rails, caps]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    group.userData.own.push(rails, caps);

    // The cup, as the core has it: the felt's lip falling to the opening, a steel edge, the liner inside, and the pin with its
    // flag standing on the floor.
    const cup = new THREE.Group();
    cup.position.set(next.cup[0], 0, next.cup[1]);
    const turned = (from, to) => new THREE.LatheGeometry(CUP.slice(from, to).map(([r, y]) => new THREE.Vector2(r, y)), CUP_SIDES);
    const lipShape = turned(0, 2);
    const linerShape = turned(1, CUP.length);
    const lip = new THREE.Mesh(lipShape, mats.lip);
    const liner = new THREE.Mesh(linerShape, mats.liner);
    lip.receiveShadow = liner.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(CUP_R, 0.02, 8, CUP_SIDES), mats.steel);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = CUP[1][1];
    const pole = new THREE.Mesh(cylinder, mats.pole);
    pole.scale.set(0.022, PIN_H - PIN_FOOT, 0.022);
    pole.position.set(0, (PIN_H + PIN_FOOT) / 2, 0);
    pole.castShadow = true;
    const flagShape = new THREE.PlaneGeometry(0.7, 0.42, 6, 1);
    const flag = new THREE.Mesh(flagShape, mats.flag);
    flag.position.set(0.37, PIN_H - 0.22, 0);
    flag.castShadow = true;
    const base = flagShape.attributes.position.array.slice();
    timed.push((t) => {
      const p = flagShape.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(base[i * 3] * 5 - t * 4) * 0.05 * (base[i * 3] + 0.35));
      p.needsUpdate = true;
    });
    pin = new THREE.Group();
    pin.add(pole, flag);
    cup.add(lip, liner, ring, pin);
    group.add(cup);
    group.userData.own.push(lipShape, linerShape, ring.geometry, flagShape);
    lamp.position.set(next.cup[0], 1.6, next.cup[1] + 0.8);

    // The moving and the fixed parts, placed from the state of the round.
    parts = next.parts.map((part) => {
      const p = buildPart(part);
      p.node.position.set(p.shape.x, 0, p.shape.z);
      p.node.rotation.y = -p.shape.turn;
      group.add(p.node);
      if (p.shape.type === 'gate') {
        // The groove the bar slides in.
        const slot = new THREE.Mesh(box, mats.slot);
        slot.scale.set(0.12, 0.004, p.shape.travel * 2 + p.shape.thick);
        slot.position.set(p.shape.x, 0.004, p.shape.z);
        slot.rotation.y = -p.shape.turn;
        slot.rotation.order = 'YXZ';
        group.add(slot);
      }
      return p;
    });
    blockers = [rails, caps, ...parts.filter((p) => p.shape.type === 'ramp' || p.shape.type === 'bumper').map((p) => p.node)];

    // The shadow and the light fit the hole.
    const radius = Math.hypot(bw, bd) / 2 + 2;
    const cx = (bounds.x0 + bounds.x1) / 2;
    const cz = (bounds.z0 + bounds.z1) / 2;
    sun.target.position.set(cx, 0, cz);
    sun.shadow.camera.left = -radius;
    sun.shadow.camera.right = radius;
    sun.shadow.camera.top = radius;
    sun.shadow.camera.bottom = -radius;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = radius * 6;
    sun.shadow.camera.updateProjectionMatrix();
    applyScheme(lit);
    placeSun(cx, cz, radius);
    ball.visible = true;
    ball.scale.setScalar(1);
    ball.position.set(next.tee[0], BALL_R, next.tee[1]);
    chooseYaw();
    ball.quaternion.identity();
    aimDots.count = 0;
    arrow.visible = false;
    putter.visible = false;
  }

  function clearHole() {
    if (!group) return;
    scene.remove(group);
    for (const item of group.userData.own) {
      if (item.isMesh || item.isInstancedMesh) item.dispose?.();
      else item.dispose?.();
    }
    group.traverse((o) => {
      if (o.geometry && !bits.includes(o.geometry)) o.geometry.dispose?.();
    });
    group = null;
    pin = null;
    parts = [];
    blockers = [];
    timed.length = 0;
    hole = null;
  }

  let scheme = dark ? SCHEMES.dark : SCHEMES.light;
  function applyScheme() {
    scene.background = new THREE.Color(scheme.table);
    sun.color.set(scheme.sun);
    sun.intensity = scheme.sunPower;
    skyLight.color.set(scheme.sky);
    skyLight.groundColor.set(scheme.ground);
    skyLight.intensity = scheme.skyPower;
    lamp.intensity = scheme.lamp * 14;
    renderer.toneMappingExposure = scheme.exposure;
  }
  /** `sunAt` is where the sun stands for a camera with north up the screen; it turns with the camera, so the light falls
   * the same way across the screen whichever way the hole runs. */
  function placeSun(cx, cz, radius) {
    const [ax, uy, az] = scheme.sunAt;
    const t = yaw + Math.PI / 2;
    const ux = ax * Math.cos(t) - az * Math.sin(t);
    const uz = ax * Math.sin(t) + az * Math.cos(t);
    const n = Math.hypot(ux, uy, uz);
    sun.position.set(cx + (ux / n) * radius * 3, (uy / n) * radius * 3, cz + (uz / n) * radius * 3);
  }
  function setScheme(isDark) {
    scheme = isDark ? SCHEMES.dark : SCHEMES.light;
    applyScheme();
    if (hole) {
      const radius = sun.shadow.camera.right;
      placeSun(sun.target.position.x, sun.target.position.z, radius);
    }
  }
  applyScheme();

  // ---- the camera ----------------------------------------------------------------------------------------------------
  // The camera looks down at the table from behind a point, along a yaw: the heading, in the core's angle, that points up
  // the screen. It turns by quarter turns only, so the walls of a hole stay square to the screen. The overview takes the yaw
  // that shows the whole hole largest on this screen, the cup toward the top where that is a tie, so a long hole runs up a
  // phone held upright and across one held sideways. Following, the yaw is chosen again each time the ball comes to rest,
  // so that the stretch of the hole the ball is on fills the screen. It holds while the ball rolls and while the player
  // aims, so the table never turns under a finger.
  let width = 1;
  let height = 1;
  let insets = { top: 0, bottom: 0 };
  let sharp = 0; // the step of SHARPNESS the table is drawn at
  const eye = { x: 0, z: 0, dist: 30, pitch: OVERVIEW_PITCH, yaw: -Math.PI / 2 };
  const goal = { ...eye };
  let mode = 'overview'; // 'overview' shows the whole hole; 'follow' keeps the ball and the way ahead in view
  let yaw = -Math.PI / 2; // the overview's
  let whole = { x: 0, z: 0, dist: 30 }; // the overview at `yaw`
  let followYaw = null; // the follow view's, chosen at the last rest
  const wholes = new Map(); // the view of the whole hole at each pitch and yaw, for this hole on this screen
  const TURNS = [0, 1, 2, 3].map((k) => -Math.PI / 2 + (k * Math.PI) / 2);
  const MAX_PITCH = 82;

  function place(v) {
    const p = (v.pitch * Math.PI) / 180;
    const back = Math.cos(p) * v.dist;
    camera.position.set(v.x - Math.cos(v.yaw) * back, Math.sin(p) * v.dist, v.z - Math.sin(v.yaw) * back);
    camera.lookAt(v.x, 0, v.z);
    camera.updateMatrixWorld();
  }

  function resize(w, h, top = 0, bottom = 0) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    insets = { top, bottom };
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * SHARPNESS[sharp];
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    // The shadow map has about as many points as the screen has: no more is seen.
    const side = Math.min(2048, Math.max(512, 2 ** Math.ceil(Math.log2(Math.max(width, height) * ratio))));
    if (sun.shadow.mapSize.x !== side) {
      sun.shadow.mapSize.set(side, side);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    if (camera.aspect !== width / height) followYaw = null;
    camera.aspect = width / height;
    // The view is moved so that what the camera aims at sits in the middle of the free band between the bars.
    camera.setViewOffset(width, height, 0, (bottom - top) / 2, width, height);
    camera.updateProjectionMatrix();
    wholes.clear();
    if (hole) chooseYaw();
    aim(ball.position.x, ball.position.z);
    place(eye);
  }

  /** The points that must be seen to see the whole hole: the felt's corners, the walls to their tops, and the flag. */
  function outlineOf(h) {
    const out = [];
    const near = (x, z, y, m) => {
      for (const dx of [-m, m]) for (const dz of [-m, m]) out.push([x + dx, y, z + dz]);
    };
    for (const [x0, z0, x1, z1] of h.floor ?? [])
      for (const [x, z] of [
        [x0, z0],
        [x1, z0],
        [x0, z1],
        [x1, z1],
      ])
        near(x, z, 0, 0.45);
    for (const wall of h.walls) {
      for (let k = 0; k < wall.length; k += 2) {
        near(wall[k], wall[k + 1], 0, 0.45);
        near(wall[k], wall[k + 1], WALL_HEIGHT, 0.2);
      }
    }
    out.push([h.cup[0], PIN_H, h.cup[1]], [h.tee[0], 0, h.tee[1]]);
    return out;
  }
  let outline = [];

  /** The way to the cup over the felt: for each cell of a grid, how many cells it is from the cup without crossing a wall. */
  function pathOf(h) {
    const cell = 0.5;
    let grid;
    if (h.floor) {
      const nx = Math.ceil((bounds.x1 - bounds.x0) / cell) + 2;
      const nz = Math.ceil((bounds.z1 - bounds.z0) / cell) + 2;
      const ox = bounds.x0 - cell;
      const oz = bounds.z0 - cell;
      const seen = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x = ox + (i + 0.5) * cell;
          const z = oz + (j + 0.5) * cell;
          if (h.floor.some(([a, b, c, d]) => x > a && x < c && z > b && z < d)) seen[j * nx + i] = 1;
        }
      }
      grid = { seen, nx, nz, ox, oz };
    } else grid = reachable(h, bounds, cell);
    const { seen, nx, nz, ox, oz } = grid;
    const at = (x, z) => {
      const i = Math.floor((x - ox) / cell);
      const j = Math.floor((z - oz) / cell);
      return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
    };
    const far = new Int32Array(nx * nz).fill(-1);
    const start = at(h.cup[0], h.cup[1]);
    const queue = [];
    if (start >= 0) {
      far[start] = 0;
      queue.push(start);
    }
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      const i = c % nx;
      for (const n of [i + 1 < nx ? c + 1 : -1, i > 0 ? c - 1 : -1, c + nx < nx * nz ? c + nx : -1, c - nx]) {
        if (n >= 0 && seen[n] && far[n] < 0) {
          far[n] = far[c] + 1;
          queue.push(n);
        }
      }
    }
    return { far, nx, ox, oz, cell, at };
  }
  let path = null;

  /** Whether the straight line from (`ax`, `az`) to (`bx`, `bz`) passes clear of every wall. */
  function clear(ax, az, bx, bz) {
    const room = WALL_T / 2 + 0.05;
    const toSegment = (px, pz, qx, qz, rx, rz) => {
      const dx = rx - qx;
      const dz = rz - qz;
      const t = Math.max(0, Math.min(1, ((px - qx) * dx + (pz - qz) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(px - (qx + t * dx), pz - (qz + t * dz));
    };
    const side = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
    for (const [cx, cz, dx, dz] of walls) {
      if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return false;
      const gap = Math.min(toSegment(ax, az, cx, cz, dx, dz), toSegment(bx, bz, cx, cz, dx, dz), toSegment(cx, cz, ax, az, bx, bz), toSegment(dx, dz, ax, az, bx, bz));
      if (gap < room) return false;
    }
    return true;
  }

  /**
   * What the player needs to see from the ball at (`x`, `z`): the cup when nothing stands between them, or else the furthest
   * point of the way to the cup that can be seen from the ball, which is the next stretch of felt round the bend.
   */
  function sight(x, z) {
    if (clear(x, z, cupAt[0], cupAt[1])) return cupAt;
    const { far, nx, ox, oz, cell, at } = path;
    let c = at(x, z);
    if (c < 0 || far[c] < 0) return cupAt;
    let seen = [x, z];
    while (far[c] > 0) {
      const i = c % nx;
      let best = c;
      for (const m of [i + 1 < nx ? c + 1 : -1, i > 0 ? c - 1 : -1, c + nx, c - nx]) {
        if (m >= 0 && m < far.length && far[m] >= 0 && far[m] < far[best]) best = m;
      }
      c = best;
      const p = [ox + ((c % nx) + 0.5) * cell, oz + (Math.floor(c / nx) + 0.5) * cell];
      if (!clear(x, z, p[0], p[1])) break;
      seen = p;
    }
    return seen;
  }

  const ndc = new THREE.Vector3();
  const caster = new THREE.Raycaster();
  const centreOf = () => (insets.bottom - insets.top) / height;
  const bandOf = () => (height - insets.top - insets.bottom) / height;

  /** Where on the screen the points fall from a view: the box round them, in the camera's -1 to 1 units. */
  function spread(points, v) {
    place(v);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y, z] of points) {
      ndc.set(x, y, z).project(camera);
      if (ndc.z > 1 || ndc.z < -1) return null;
      x0 = Math.min(x0, ndc.x);
      x1 = Math.max(x1, ndc.x);
      y0 = Math.min(y0, ndc.y);
      y1 = Math.max(y1, ndc.y);
    }
    return { x0, x1, y0, y1 };
  }

  /** The place on the table at ball height under a point of the screen, in the camera's units, from the view last placed. */
  function under(sx, sy) {
    caster.setFromCamera(pointer.set(sx, sy), camera);
    return caster.ray.intersectPlane(plane, hit) ? [hit.x, hit.z] : null;
  }

  /**
   * The nearest view at `pitch` and `yaw` that shows all the points inside the free band, with them in its middle. It
   * starts from the distance `view.frame` finds for a camera as wide as the screen and as tall as the band, with CLEAR of
   * the screen kept empty at each side.
   */
  function frameOf(points, pitch, yaw) {
    const box = new THREE.Box3().setFromPoints(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const centre = box.getCenter(new THREE.Vector3());
    const halfY = Math.max(0.05, bandOf() - CLEAR);
    fitter.fov = (360 / Math.PI) * Math.atan((Math.tan((FOV * Math.PI) / 360) * halfY) / (1 - CLEAR));
    fitter.aspect = (camera.aspect * (1 - CLEAR)) / halfY;
    const rad = (pitch * Math.PI) / 180;
    // `frame` turns about +y from a camera on the +z side, and measures from the middle of the box; the view looks at the
    // table under it, so the distance is measured from there.
    const away = view.frame(THREE, fitter, box, { margin: CLEAR, pitch: rad, yaw: -yaw - Math.PI / 2 }) + centre.y * Math.sin(rad);
    const v = { x: centre.x, z: centre.z, dist: Math.min(400, Math.max(2, away)), pitch, yaw };
    for (let round = 0; round < 3; round++) {
      // `frame` fits the box about the camera's axis, which leaves the far side of it short of the edge; the points are
      // measured as they fall and the view comes in until they fill the band.
      const fit = spread(points, v);
      if (!fit) break;
      const tight = Math.max((fit.x1 - fit.x0) / (2 * (1 - CLEAR)), (fit.y1 - fit.y0) / (2 * halfY));
      v.dist = Math.min(400, Math.max(2, v.dist * tight));
      // Perspective makes the near side of the box larger than the far: move the view so that the box's middle on the
      // screen is the band's middle.
      const s = spread(points, v);
      const have = s && under((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2);
      const want = under(0, centreOf());
      if (!have || !want) break;
      v.x += have[0] - want[0];
      v.z += have[1] - want[1];
    }
    return v;
  }

  /** The view of the whole hole at `pitch` and `turn`. */
  function wholeAt(pitch, turn) {
    const key = `${pitch} ${turn}`;
    if (!wholes.has(key)) wholes.set(key, frameOf(outline, pitch, turn));
    return wholes.get(key);
  }

  /**
   * How well a view at `turn` suits a way from (`ax`, `az`) to (`bx`, `bz`) shown with it: its distance, the nearer the
   * better, a little better with the way up the screen than down it, and right than left, so that a tie goes one way.
   */
  function score(v, turn, ax, az, bx, bz) {
    const up = (bx - ax) * Math.cos(turn) + (bz - az) * Math.sin(turn);
    const right = (bx - ax) * Math.cos(turn + Math.PI / 2) + (bz - az) * Math.sin(turn + Math.PI / 2);
    return v.dist * (1 - 0.04 * Math.sign(up) - 0.01 * Math.sign(right));
  }

  /** Picks the overview's yaw: the one that shows the hole largest, from the tee toward the cup where two nearly tie. */
  function chooseYaw() {
    const [tx, tz] = hole.tee;
    const [cx, cz] = hole.cup;
    let best = null;
    for (const turn of TURNS) {
      const v = wholeAt(OVERVIEW_PITCH, turn);
      const s = score(v, turn, tx, tz, cx, cz);
      if (!best || s < best.s) best = { s, v, turn };
    }
    yaw = best.turn;
    whole = best.v;
    placeSun(sun.target.position.x, sun.target.position.z, sun.shadow.camera.right);
    place(eye);
  }

  /**
   * Whether the ball at (`x`, `z`) is hidden from a view: a line from the camera to its middle, or to a point a ball's radius
   * to any side of it, meets a wall or a fixed part. The ball is drawn up to a step behind where it is, and a rail is tall:
   * keeping the room round the ball in sight keeps the whole ball in sight while it rolls on.
   */
  function hidden(v, x, z) {
    place(v);
    group.updateMatrixWorld();
    return [
      [0, 0],
      [BALL_R, 0],
      [-BALL_R, 0],
      [0, BALL_R],
      [0, -BALL_R],
    ].some(([dx, dz]) => view.hidden(THREE, camera, new THREE.Vector3(x + dx, BALL_R, z + dz), blockers));
  }

  /**
   * Slides a view up or down the screen, within the room its points leave there, so that less of the band shows the table
   * past an end of the hole: a view fitted to the width of a tall screen then shows more of the hole behind the ball, not the
   * board beyond the far wall.
   */
  function fill(v, points) {
    const s = spread(points, v);
    if (!s) return v;
    const c = centreOf();
    const top = c + bandOf() - 0.04;
    const bottom = c - bandOf() + 0.04;
    // The far and the near end of the hole on the screen, each a level line, as the camera turns by quarter turns.
    const ux = Math.round(Math.cos(v.yaw));
    const uz = Math.round(Math.sin(v.yaw));
    const end = (k) => {
      const [x, z] = ux ? [(k * ux > 0 ? bounds.x1 : bounds.x0) + k * ux * 0.5, v.z] : [v.x, (k * uz > 0 ? bounds.z1 : bounds.z0) + k * uz * 0.5];
      return ndc.set(x, 0, z).project(camera).y;
    };
    const far = end(1);
    const near = end(-1);
    let up = 0; // how far, in the camera's units, to move what is drawn up the screen
    if (far < top && near < bottom) up = Math.min(top - s.y1, top - far, bottom - near);
    else if (far > top && near > bottom) up = -Math.min(s.y0 - bottom, near - bottom, far - top);
    if (Math.abs(up) < 0.01) return v;
    const from = under(0, c);
    const to = under(0, c - up * 0.9);
    return from && to ? { ...v, x: v.x + to[0] - from[0], z: v.z + to[1] - from[1] } : v;
  }

  /**
   * The view at `turn` that keeps the ball at (`x`, `z`) with room round it, what it can see of the way to the cup, and the cup
   * with the top of its pin, from the lowest pitch at which the ball is not hidden: the player always sees where the ball is
   * going. It is never further than the whole hole: then the whole hole is shown.
   */
  function followView(x, z, turn) {
    const ahead = sight(x, z);
    const box = bounds;
    const clamp = (px, pz) => [Math.max(box.x0 - 0.5, Math.min(box.x1 + 0.5, px)), Math.max(box.z0 - 0.5, Math.min(box.z1 + 0.5, pz))];
    const points = [[cupAt[0], PIN_H, cupAt[1]]];
    for (const [px, pz, m] of [
      [x, z, NEAR],
      [ahead[0], ahead[1], 1],
      [cupAt[0], cupAt[1], 1],
    ]) {
      for (const dx of [-m, m]) {
        for (const dz of [-m, m]) {
          const [qx, qz] = clamp(px + dx, pz + dz);
          points.push([qx, 0, qz]);
        }
      }
    }
    for (let pitch = FOLLOW_PITCH; ; pitch += 6) {
      let v = frameOf(points, pitch, turn);
      const all = wholeAt(pitch, turn);
      v = v.dist >= all.dist ? { ...all } : fill(v, points);
      if (pitch >= MAX_PITCH || !hidden(v, x, z)) return { v, ahead };
    }
  }

  /** The share of the band between the bars that shows felt from a view: a grid of points of the screen cast to the table. */
  function feltShown(v) {
    place(v);
    const c = centreOf();
    const b = bandOf();
    let n = 0;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 14; j++) {
        const p = under(-1 + ((i + 0.5) / 8) * 2, c - b + ((j + 0.5) / 14) * 2 * b);
        const k = p ? path.at(p[0], p[1]) : -1;
        if (k >= 0 && path.far[k] >= 0) n++;
      }
    }
    return n / (8 * 14);
  }

  /**
   * The follow view's yaw for the ball at rest at (`x`, `z`): the one whose view, which always holds the ball and the way
   * ahead, shows the most felt, so the stretch of the hole the ball is on fills the screen. Between two that nearly tie, the
   * one with the way ahead up the screen. The last yaw stays unless another shows clearly more, so the camera does not swing
   * round between two views that are about as good; from the overview it does not turn right round between two such either.
   */
  function chooseFollowYaw(x, z) {
    let best = null;
    const scores = new Map();
    for (const turn of TURNS) {
      const { v, ahead } = followView(x, z, turn);
      const up = (ahead[0] - x) * Math.cos(turn) + (ahead[1] - z) * Math.sin(turn);
      const s = feltShown(v) + 0.03 * Math.sign(up);
      if (!best || s > best.s) best = { s, turn };
      scores.set(turn, s);
    }
    const last = followYaw ?? (Math.cos(best.turn - yaw) < -0.5 ? yaw : best.turn);
    followYaw = best.s > scores.get(last) + 0.08 ? best.turn : last;
  }

  /** Sets the goal of the camera for the ball at `x`, `z`. */
  function aim(x, z) {
    if (!hole) return;
    if (mode === 'overview') {
      Object.assign(goal, whole, { pitch: OVERVIEW_PITCH, yaw });
    } else {
      if (followYaw === null) chooseFollowYaw(x, z);
      const { v } = followView(x, z, followYaw);
      Object.assign(goal, { x: v.x, z: v.z, dist: v.dist, pitch: v.pitch, yaw: v.yaw });
    }
    place(eye);
  }

  /**
   * `how` is 'overview' or 'follow'; the camera flies to it, or cuts when asked to or when motion is reduced. Following, the
   * screen calls it again each time the ball comes to rest, and the yaw is chosen for where it lies.
   */
  function look(how, cut = false) {
    mode = how;
    if (how === 'follow') chooseFollowYaw(ball.position.x, ball.position.z);
    aim(ball.position.x, ball.position.z);
    if (cut || reduced) Object.assign(eye, goal);
    place(eye);
  }

  let last = 0;
  /** Moves the camera toward its goal, and answers whether it still moves. */
  function fly(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (mode === 'follow') aim(ball.position.x, ball.position.z);
    if (reduced) {
      Object.assign(eye, goal);
      place(eye);
      return false;
    }
    const rate = mode === 'follow' ? 5 : 3.2;
    const k = 1 - Math.exp(-dt * rate);
    let moving = false;
    for (const key of ['x', 'z', 'dist', 'pitch', 'yaw']) {
      let gap = goal[key] - eye[key];
      if (key === 'yaw') gap = Math.atan2(Math.sin(gap), Math.cos(gap));
      if (Math.abs(gap) > (key === 'pitch' ? 0.05 : key === 'yaw' ? 0.001 : 0.004)) {
        eye[key] += gap * k;
        moving = true;
      } else eye[key] = goal[key];
    }
    place(eye);
    return moving;
  }

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BALL_R);
  const pointer = new THREE.Vector2();
  const hit = new THREE.Vector3();

  /**
   * The heading, in the core's angle, opposite on the screen to a pull of `dx`, `dy` pixels, as it looks at the ball: a
   * pull straight down the screen sends the ball straight up it, wherever on the screen the pull was made.
   */
  function pullHeading(dx, dy) {
    const len = Math.hypot(dx, dy);
    if (!len) return null;
    const r = canvas.getBoundingClientRect();
    ndc.copy(ball.position).project(camera);
    // A short step from the ball on the screen, so that the point stays on the table even for a pull toward the horizon.
    const k = 40 / len;
    const to = under(ndc.x - ((dx * k) / r.width) * 2, ndc.y + ((dy * k) / r.height) * 2);
    return to && Math.atan2(to[1] - ball.position.z, to[0] - ball.position.x);
  }

  // ---- each frame ------------------------------------------------------------------------------------------------------
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();

  function blend(object, a, b, t) {
    pa.set(...a.p);
    pb.set(...b.p);
    object.position.lerpVectors(pa, pb, t);
    qa.set(...a.q);
    qb.set(...b.q);
    object.quaternion.copy(qa).slerp(qb, t);
  }

  /** Places the ball, the parts and the pin a share `t` of the way from the state `a` to the state `b`, a step apart. */
  function pose(a, b, t) {
    blend(ball, a.ball, b.ball, t);
    parts.forEach((p, k) => blend(p.node, a.parts[k], b.parts[k], t));
    if (pin) {
      const speed = Math.hypot(b.ball.p[0] - a.ball.p[0], b.ball.p[2] - a.ball.p[2]) / STEP;
      pin.position.y = pinLift(Math.hypot(ball.position.x - cupAt[0], ball.position.z - cupAt[1]), speed, b.dropped);
    }
  }

  /** The putter stands behind the ball: `aimShape` says where. */
  function placePutter(heading, shape) {
    putter.visible = true;
    putter.position.set(shape.at[0], 0, shape.at[1]);
    putter.rotation.y = -heading;
  }

  /** The aim: `heading` in the core's angle, `power` from 0 to 1. Both hidden with `power` of 0. */
  function setAim(heading, power) {
    if (!(power > 0)) {
      aimDots.count = 0;
      arrow.visible = false;
      putter.visible = false;
      return;
    }
    const shape = aimShape(ball.position.x, ball.position.z, heading, power);
    const m = new THREE.Matrix4();
    const still = new THREE.Quaternion();
    shape.dots.forEach(([x, z], i) => {
      const s = 0.8 + (i / DOTS) * 0.9;
      m.compose(new THREE.Vector3(x, 0.03, z), still, new THREE.Vector3(s, 1, s));
      aimDots.setMatrixAt(i, m);
    });
    aimDots.count = shape.dots.length;
    aimDots.instanceMatrix.needsUpdate = true;
    arrow.visible = true;
    arrow.position.set(shape.tip[0], 0.031, shape.tip[1]);
    arrow.rotation.y = -heading - Math.PI / 2;
    placePutter(heading, shape);
    mats.aim.opacity = 0.55 + power * 0.4;
  }

  /** The putter, `t` from 0 (drawn back) to 1 (touching the ball), for the swing. */
  function swing(heading, power, t) {
    placePutter(heading, aimShape(ball.position.x, ball.position.z, heading, power, t));
  }


  // The cost of a frame is in its pixels. A screen that cannot keep up draws the table with fewer of them, a step at a time,
  // so that a slow phone still moves smoothly: below about 20 frames a second it draws a softer picture.
  let drawnAt = 0;
  let gaps = [];
  function pace(now) {
    const gap = now - drawnAt;
    drawnAt = now;
    // A gap of more than a quarter of a second is a pause, as when nothing moved, not a slow screen.
    if (gap <= 0 || gap > 250) return;
    gaps.push(gap);
    if (gaps.length < 30) return;
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    gaps = [];
    if (mean > 50 && sharp < SHARPNESS.length - 1) {
      sharp++;
      resize(width, height, insets.top, insets.bottom);
    }
  }

  function render(now = 0) {
    pace(now);
    for (const f of timed) f(now / 1000);
    renderer.render(scene, camera);
  }

  function dispose() {
    clearHole();
    for (const g of bits) g.dispose();
    for (const o of shared) o.dispose?.();
    renderer.dispose();
  }

  return {
    setHole,
    clearHole,
    setScheme,
    resize,
    look,
    fly,
    pose,
    setAim,
    swing,
    pullHeading,
    render,
    dispose,
    get mode() {
      return mode;
    },
    get lost() {
      return renderer.getContext().isContextLost();
    },
  };
}
