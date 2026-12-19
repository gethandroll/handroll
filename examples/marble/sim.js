// The rules of Marble: a ball on a table that tilts, and one hole. Nothing here touches the page, the clock or Math.random,
// so the same tilts always give the same run. Every size the page draws is exported from here, in metres.

export const HZ = 120; // physics steps a second
export const TABLE = 8; // the floor is a square of this side, its top at y = 0
export const WALL_H = 0.5;
export const WALL_T = 0.25;
export const BALL_R = 0.3;
export const HOLE = { x: 1.5, z: -1.5 }; // the centre of the hole in the floor
export const HOLE_R = 0.55;
export const HOLE_DEPTH = 1.2; // how far the opening goes down: the sensor fills it below the ball's radius
export const START = { x: -2.5, z: 2.5 }; // where the ball starts, on the diagonal that leads to the hole
export const TILT_MAX = 0.35; // radians the table leans at a full tilt

// The four walls round the floor, as the centre and the sides of each box.
export const WALLS = [
  { x: 0, z: -(TABLE + WALL_T) / 2, w: TABLE + 2 * WALL_T, d: WALL_T },
  { x: 0, z: (TABLE + WALL_T) / 2, w: TABLE + 2 * WALL_T, d: WALL_T },
  { x: -(TABLE + WALL_T) / 2, z: 0, w: WALL_T, d: TABLE },
  { x: (TABLE + WALL_T) / 2, z: 0, w: WALL_T, d: TABLE },
];

const GRAVITY = 9.81;
const EASE = 0.12; // the table follows a new tilt by this share of the way each step, so it leans rather than snaps
const RIM_POINTS = 32; // the corners of the hole's rim, besides the four where it meets the floor's corners

/**
 * The floor as triangles, a square with the hole cut out of it: the page draws them and the world collides with them.
 * Rays from the hole's centre meet the rim and the square's edge; the square's corners are among them, so every strip
 * between two rays has one straight side on the edge.
 */
export function floorMesh() {
  const half = TABLE / 2;
  const corners = [-half, half].flatMap((x) => [-half, half].map((z) => Math.atan2(z - HOLE.z, x - HOLE.x)));
  const rays = [...Array.from({ length: RIM_POINTS }, (_, i) => (2 * Math.PI * i) / RIM_POINTS - Math.PI), ...corners].sort((a, b) => a - b);
  // A corner on a rim point's ray would make a strip with no width.
  const angles = rays.filter((a, i) => i === 0 || a - rays[i - 1] > 1e-9);
  // How far a ray reaches along one axis before the edge of the floor: never, if it runs along the other.
  const toEdge = (from, along) => (along === 0 ? Infinity : ((along > 0 ? half : -half) - from) / along);
  const vertices = [];
  for (const a of angles) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const reach = Math.min(toEdge(HOLE.x, c), toEdge(HOLE.z, s));
    vertices.push(HOLE.x + HOLE_R * c, 0, HOLE.z + HOLE_R * s, HOLE.x + reach * c, 0, HOLE.z + reach * s);
  }
  const indices = [];
  for (let k = 0; k < angles.length; k++) {
    // Each ray has two vertices: 2k on the rim and 2k + 1 on the edge. The triangles face up.
    const next = (k + 1) % angles.length;
    indices.push(2 * k, 2 * next + 1, 2 * k + 1, 2 * k, 2 * next, 2 * next + 1);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

/**
 * Makes the world: the floor, the walls, the ball and the sensor under the hole.
 * @param RAPIER the Rapier module, already initialised
 */
export function createSim(RAPIER) {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = 1 / HZ;

  const floor = floorMesh();
  world.createCollider(RAPIER.ColliderDesc.trimesh(floor.vertices, floor.indices).setFriction(0.8));
  for (const { x, z, w, d } of WALLS) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, WALL_H / 2, d / 2)
        .setTranslation(x, WALL_H / 2, z)
        .setRestitution(0.3),
    );
  }

  // A sensor reports what overlaps it and pushes nothing. This one fills the opening from the bottom up to a ball's radius under the
  // floor, so it reports the ball once its centre is below the floor, which only an opening lets it be.
  const depth = HOLE_DEPTH - BALL_R;
  const sensor = world.createCollider(
    RAPIER.ColliderDesc.cylinder(depth / 2, HOLE_R)
      .setTranslation(HOLE.x, -BALL_R - depth / 2, HOLE.z)
      .setSensor(true),
  );

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.3).setAngularDamping(0.3).setCcdEnabled(true).setCanSleep(false));
  const ball = world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setFriction(0.8).setRestitution(0.2), body);

  const sim = {
    /** The table's lean, each in [-1, 1] and eased: the ball is pulled toward +x and +z by `x` and `z`. */
    tilt: { x: 0, z: 0 },
    /** The ball before the last step, now, and its turn as a quaternion: what the page draws between. */
    prev: [0, 0, 0],
    pos: [0, 0, 0],
    rot: [0, 0, 0, 1],
    /** Steps since the first tilt after a reset. */
    steps: 0,
    get time() {
      return sim.steps / HZ;
    },

    /**
     * Leans the table toward `{ x, z }` (each in [-1, 1], longer than 1 is cut to 1) and steps physics once.
     * @returns {boolean} whether the sensor reports the ball in the hole
     */
    step({ x = 0, z = 0 } = {}) {
      const longest = Math.max(1, Math.hypot(x, z));
      sim.tilt.x += (x / longest - sim.tilt.x) * EASE;
      sim.tilt.z += (z / longest - sim.tilt.z) * EASE;
      // The table leaning is the ball pulled down the slope: gravity turned by the lean's angle, toward its direction.
      const lean = Math.hypot(sim.tilt.x, sim.tilt.z);
      const angle = lean * TILT_MAX;
      const slope = (GRAVITY * Math.sin(angle)) / (lean || 1);
      world.gravity = { x: slope * sim.tilt.x, y: -GRAVITY * Math.cos(angle), z: slope * sim.tilt.z };
      if (sim.steps > 0 || x !== 0 || z !== 0) sim.steps++;

      sim.prev = sim.pos;
      world.step();
      const { x: bx, y: by, z: bz } = body.translation();
      const { x: qx, y: qy, z: qz, w: qw } = body.rotation();
      sim.pos = [bx, by, bz];
      sim.rot = [qx, qy, qz, qw];
      return world.intersectionPair(sensor, ball);
    },

    /** Puts the ball back at the start, at rest, the table level and the clock at zero. */
    reset() {
      body.setTranslation({ x: START.x, y: BALL_R, z: START.z }, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      sim.tilt = { x: 0, z: 0 };
      sim.steps = 0;
      sim.pos = sim.prev = [START.x, BALL_R, START.z];
      sim.rot = [0, 0, 0, 1];
    },
  };
  sim.reset();
  return sim;
}
