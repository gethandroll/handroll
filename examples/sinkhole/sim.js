// Sinkhole rules and physics. No DOM, clock or Math.random here: the same level and the same inputs give the same run.
// RAPIER (the physics) and THREE (only its geometry, to shape the floor) are handed in, so a check page can drive it.

export const STEP = 1 / 120;
export const COLS = 10, ROWS = 14; // the playing field, in cells of 1 unit
export const MARBLE_R = 0.36;
export const TRAP_R = 0.48;
export const GOAL_R = 0.5;
export const WALL_H = 0.8; // above the floor, where the glass lid sits
export const RIM = 0.5; // thickness of the outer wall
export const FLOOR_T = 0.5;
export const MAX_TILT = 0.2; // radians, about 11 degrees
export const TILT_RATE = 0.45; // radians a second the table can turn at most
const TILT_K = 70, TILT_C = 2 * Math.sqrt(TILT_K); // the table follows the hand like a damped spring, with no jolt
export const GRAVITY = -26;

// One level is a map of COLS x ROWS cells, row 0 at the far edge of the table:
// '.' floor, '#' wall block, 'S' start, 'G' goal hole, 'o' trap hole.
// `path` is a route through the cell centres; only the check page uses it, to prove the level can be won.
export const LEVELS = [
  {
    name: 'First drop',
    map: [
      '..........',
      '....G.....',
      '..........',
      '..........',
      '.###..###.',
      '..........',
      '..........',
      '..........',
      '..........',
      '.###..###.',
      '..........',
      '..........',
      '.....S....',
      '..........',
    ],
    path: [[5, 12], [4.5, 9], [4.5, 4], [4, 1]],
  },
  {
    name: 'Pinholes',
    map: [
      '..........',
      '.G........',
      '..........',
      '#######...',
      '..........',
      '...o...o..',
      '..........',
      '.o...o....',
      '..........',
      '...#######',
      '..........',
      '.......o..',
      '..S.......',
      '..........',
    ],
    path: [[2, 12], [1.5, 10], [1, 8], [3, 6], [5, 6], [8, 4.5], [8.5, 2], [5, 1.5], [1, 1]],
  },
  {
    name: 'Switchback',
    map: [
      'G...o.....',
      '..........',
      '######.###',
      '..........',
      '.o......o.',
      '.###.#####',
      '..........',
      '....o.....',
      '#####.###.',
      '..........',
      '....o..o..',
      '...#######',
      '..........',
      '........S.',
    ],
    path: [[8, 13], [5, 12.5], [1, 12], [1, 10], [2, 9], [5, 9], [5, 8], [5.5, 7], [6, 6], [4, 6], [4, 5], [4, 4], [5, 3], [6, 3], [6, 2], [6, 1], [2, 1], [0, 0]],
  },
  {
    name: 'Moat',
    map: [
      '..........',
      '..........',
      '..oooooo..',
      '..o....o..',
      '..o.G..o..',
      '..o....o..',
      '..ooo.oo..',
      '..........',
      '..........',
      '.##....##.',
      '..........',
      '....o.....',
      '..........',
      '......S...',
    ],
    path: [[6, 13], [6.5, 11], [5.5, 9], [5, 7.5], [5, 6], [5, 5], [4, 4]],
  },
  {
    name: 'Gauntlet',
    map: [
      '.....G....',
      '..........',
      '.o.o.o.o..',
      '..........',
      '..o.o.o.o.',
      '..........',
      '.o.o.o.o..',
      '..........',
      '..o.o.o.o.',
      '..........',
      '.o.o.o.o..',
      '..........',
      '..........',
      '....S.....',
    ],
    path: [[4, 13], [4, 11.5], [4, 10], [4.5, 9], [5, 8], [5.5, 7], [6, 6], [5.5, 5], [5, 4], [4.5, 3], [4, 2], [4.5, 1], [5, 0]],
  },
  {
    name: 'Spiral',
    map: [
      '..........',
      '.########.',
      '.#......#.',
      '.#.####.#.',
      '.#.#..#.#.',
      '.#.#G.#.#.',
      '.#.##.#.#.',
      '.#....#.#.',
      '.######.#.',
      '........#.',
      '#########.',
      '...o......',
      '.......o..',
      '.S........',
    ],
    path: [[1, 13], [5, 13], [9, 13], [9, 11], [9, 0], [0, 0], [0, 9], [7, 9], [7, 2], [2, 2], [2, 7], [5, 7], [5, 5.5], [4, 5]],
  },
];

// The centre of a cell, in table units: x to the right, z toward the player, the table's middle at 0.
export const cellX = (c) => c - COLS / 2 + 0.5;
export const cellZ = (r) => r - ROWS / 2 + 0.5;

export function parseLevel(def) {
  const walls = [], traps = [];
  let goal = null, start = null;
  def.map.forEach((row, r) => {
    let run = -1;
    for (let c = 0; c <= COLS; c++) {
      const ch = row[c];
      if (ch === '#') { if (run < 0) run = c; continue; }
      // A run of wall blocks along a row is one box, so the marble meets no seams along it.
      if (run >= 0) { walls.push({ x: (cellX(run) + cellX(c - 1)) / 2, z: cellZ(r), w: c - run, d: 1 }); run = -1; }
      if (ch === 'o') traps.push({ x: cellX(c), z: cellZ(r), r: TRAP_R });
      else if (ch === 'G') goal = { x: cellX(c), z: cellZ(r), r: GOAL_R };
      else if (ch === 'S') start = { x: cellX(c), z: cellZ(r) };
    }
  });
  const hx = COLS / 2, hz = ROWS / 2;
  // The outer walls, around the playing field.
  walls.push(
    { x: 0, z: -hz - RIM / 2, w: COLS + RIM * 2, d: RIM, rim: true },
    { x: 0, z: hz + RIM / 2, w: COLS + RIM * 2, d: RIM, rim: true },
    { x: -hx - RIM / 2, z: 0, w: RIM, d: ROWS, rim: true },
    { x: hx + RIM / 2, z: 0, w: RIM, d: ROWS, rim: true },
  );
  return { name: def.name, walls, traps, goal, start, holes: [...traps, goal] };
}

// The floor as a solid slab with round holes cut through it, its top at y = 0. The screen draws this same geometry,
// and the physics collides with it, so a marble that looks in a hole is in it.
export function floorGeometry(THREE, level) {
  const hx = COLS / 2 + RIM, hz = ROWS / 2 + RIM;
  // The shape is drawn in (x, -z) and laid flat, so its y becomes the table's -z.
  const shape = new THREE.Shape();
  shape.moveTo(-hx, -hz); shape.lineTo(hx, -hz); shape.lineTo(hx, hz); shape.lineTo(-hx, hz); shape.closePath();
  for (const h of level.holes) {
    const p = new THREE.Path();
    p.absarc(h.x, -h.z, h.r, 0, Math.PI * 2, true);
    shape.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: FLOOR_T, bevelEnabled: false, curveSegments: 28 });
  g.rotateX(-Math.PI / 2);
  // after the turn the slab runs from y = 0 up to FLOOR_T: lower it so its top is at 0
  g.translate(0, -FLOOR_T, 0);
  return g;
}

function quatFromTilt(pitch, roll) {
  // Turn about x by pitch, then about z by roll (q = qz * qx).
  const cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2), cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  return { x: sx * cz, y: sx * sz, z: cx * sz, w: cx * cz };
}
// Rotate v by the inverse of q.
function invRotate(q, v) {
  const x = -q.x, y = -q.y, z = -q.z, w = q.w;
  const tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x);
  return { x: v.x + w * tx + (y * tz - z * ty), y: v.y + w * ty + (z * tx - x * tz), z: v.z + w * tz + (x * ty - y * tx) };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// A run of one level. step(ix, iy) moves it on by STEP: ix tilts right (+1) or left (-1), iy tilts away from the player
// (+1, the marble rolls up the screen) or toward them (-1).
export function createSim(RAPIER, THREE, levelIndex) {
  const level = parseLevel(LEVELS[levelIndex]);
  const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
  world.timestep = STEP;

  const table = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const geo = floorGeometry(THREE, level);
  const pos = geo.attributes.position.array;
  const verts = new Float32Array(pos);
  const idx = new Uint32Array(verts.length / 3).map((_, i) => i);
  const flags = RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined;
  world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx, flags).setFriction(0.8), table);
  geo.dispose();
  for (const w of level.walls) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(w.w / 2, (WALL_H + FLOOR_T) / 2, w.d / 2)
        .setTranslation(w.x, (WALL_H - FLOOR_T) / 2, w.z)
        .setFriction(0.3)
        .setRestitution(0.35),
      table,
    );
  }

  // A glass lid on the walls, as on a real tilt maze: a hard jolt bounces the marble off it rather than over a wall.
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(COLS / 2 + RIM, 0.05, ROWS / 2 + RIM).setTranslation(0, WALL_H + 0.05, 0).setFriction(0.1).setRestitution(0.2),
    table,
  );

  const marble = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(level.start.x, MARBLE_R + 0.01, level.start.z)
      .setCcdEnabled(true)
      .setLinearDamping(0.08)
      .setAngularDamping(0.35)
      .setCanSleep(false),
  );
  world.createCollider(RAPIER.ColliderDesc.ball(MARBLE_R).setDensity(2.5).setFriction(0.8).setRestitution(0.3), marble);

  const s = {
    level, levelIndex,
    state: 'play', // 'play', 'fall' (into a trap, or off the table), 'won'
    steps: 0, // steps played this run, the clock
    falls: 0,
    pitch: 0, roll: 0, pitchV: 0, rollV: 0,
    tableQ: { x: 0, y: 0, z: 0, w: 1 }, prevTableQ: { x: 0, y: 0, z: 0, w: 1 },
    pos: { ...marble.translation() }, prevPos: { ...marble.translation() },
    rot: { ...marble.rotation() }, prevRot: { ...marble.rotation() },
    local: { x: 0, y: 0, z: 0 }, lvel: { x: 0, y: 0, z: 0 }, // the marble and its velocity in the table's frame
    speed: 0, rolling: false,
    events: [], // read and cleared by the caller: {type: 'knock'|'fall'|'win'|'respawn', power}
    stateT: 0,
  };

  function respawn() {
    s.pitch = 0; s.roll = 0; s.pitchV = 0; s.rollV = 0;
    const q = quatFromTilt(0, 0);
    table.setNextKinematicRotation(q);
    table.setRotation(q, true);
    marble.setTranslation({ x: level.start.x, y: MARBLE_R + 0.01, z: level.start.z }, true);
    marble.setLinvel({ x: 0, y: 0, z: 0 }, true);
    marble.setAngvel({ x: 0, y: 0, z: 0 }, true);
    s.tableQ = { ...q }; s.prevTableQ = { ...q };
    s.pos = { ...marble.translation() }; s.prevPos = { ...s.pos };
    s.state = 'play'; s.stateT = 0;
    s.events.push({ type: 'respawn' });
  }

  s.step = (ix, iy) => {
    ix = clamp(ix || 0, -1, 1); iy = clamp(iy || 0, -1, 1);
    // The table turns toward the tilt asked for, no faster than TILT_RATE, and lies level once the run is over.
    const live = s.state === 'play';
    const tRoll = live ? -ix * MAX_TILT : 0, tPitch = live ? -iy * MAX_TILT : 0;
    // A table that starts or stops turning with a jolt would throw the marble off it, as a real one would.
    s.rollV = clamp(s.rollV + (TILT_K * (tRoll - s.roll) - TILT_C * s.rollV) * STEP, -TILT_RATE, TILT_RATE);
    s.pitchV = clamp(s.pitchV + (TILT_K * (tPitch - s.pitch) - TILT_C * s.pitchV) * STEP, -TILT_RATE, TILT_RATE);
    s.roll += s.rollV * STEP;
    s.pitch += s.pitchV * STEP;
    s.prevTableQ = s.tableQ;
    s.tableQ = quatFromTilt(s.pitch, s.roll);
    table.setNextKinematicRotation(s.tableQ);

    const v0 = marble.linvel();
    world.step();
    const v1 = marble.linvel();
    s.prevPos = s.pos; s.prevRot = s.rot;
    s.pos = { ...marble.translation() }; s.rot = { ...marble.rotation() };
    s.local = invRotate(s.tableQ, s.pos);
    s.lvel = invRotate(s.tableQ, v1);
    s.speed = Math.hypot(v1.x, v1.y, v1.z);
    s.rolling = s.local.y < MARBLE_R + 0.06 && s.local.y > MARBLE_R - 0.08;
    // A sharp change of velocity is a knock against a wall.
    const dv = Math.hypot(v1.x - v0.x, v1.y - v0.y - GRAVITY * STEP, v1.z - v0.z);
    if (dv > 1.2 && s.state === 'play') s.events.push({ type: 'knock', power: Math.min(1, dv / 8) });

    s.stateT += STEP;
    if (s.state === 'play') {
      s.steps++;
      // Below the top of the floor by more than a marble's width, it has gone through a hole.
      if (s.local.y < -0.55 || Math.abs(s.local.x) > COLS / 2 + 2 || Math.abs(s.local.z) > ROWS / 2 + 2) {
        const g = level.goal;
        const inGoal = Math.hypot(s.local.x - g.x, s.local.z - g.z) < g.r + 0.1;
        s.state = inGoal ? 'won' : 'fall';
        s.stateT = 0;
        if (inGoal) s.events.push({ type: 'win' });
        else { s.falls++; s.events.push({ type: 'fall' }); }
      }
    } else if (s.state === 'fall' && s.stateT > 0.8) {
      respawn();
    }
  };

  s.restart = () => { s.steps = 0; s.falls = 0; respawn(); s.events.length = 0; };
  s.ms = () => Math.round((s.steps * 1000) / 120);
  s.free = () => world.free();
  return s;
}

// A steady hand toward a point on the table: the tilt that brings the marble there and slows it on arrival.
// The check page uses it to play each level's path.
export function steer(s, tx, tz, maxV = 2.6) {
  const p = s.local;
  const lv = s.lvel;
  const ex = tx - p.x, ez = tz - p.z;
  const dvx = clamp(ex * 2.2, -maxV, maxV), dvz = clamp(ez * 2.2, -maxV, maxV);
  return [clamp((dvx - lv.x) * 0.7, -1, 1), clamp(-(dvz - lv.z) * 0.7, -1, 1)];
}
