// A throw, worked out from start to rest before any of it is drawn, with the Rapier engine it is handed. The dice fly, hit
// the sides, the floor and each other, and lie flat; which number each shows was settled before (fair.js), so each die is
// numbered by how it landed (die.js). Knows nothing of the page: it runs in a worker, and in the tests.
import { ROUND, numbered, part, times, topOf } from './die.js';

/** Steps a second of the engine, and how many go to a frame that is kept: 60 frames a second. */
const HZ = 120;
const SKIP = 2;
export const FPS = HZ / SKIP;
/** Heavier than on earth, so that a throw is over soon and still looks like one: a die here is as large as a hand. */
const PULL = 78;
/** No throw is shown for longer, in seconds. */
export const LONGEST = 1.3;
const TRIES = 30;
/** Seconds in which a die in the air is turned to its numbering. */
const TURNING = 0.2;

/** Numbers from 0 to 1 that are the same for the same start. */
function stream(seed) {
  let s = Math.floor(seed * 2 ** 32) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Dice let go, until they lie still or the time is up. `well`: all lie flat on the floor, none on an edge or on another. */
function run(RAPIER, { dice, speed, size: [wide, deep] }, random, longest) {
  const world = new RAPIER.World({ x: 0, y: -PULL, z: 0 });
  world.timestep = 1 / HZ;
  const wall = (x, y, z, hx, hy, hz, bounce) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRestitution(bounce).setFriction(0.55));
  wall(0, -1, 0, wide, 1, deep, 0.32);
  for (const side of [-1, 1]) {
    wall(side * (wide / 2 + 1), 10, 0, 1, 12, deep, 0.5);
    wall(0, 10, side * (deep / 2 + 1), wide, 12, 1, 0.5);
  }
  const force = Math.hypot(...speed);
  const bodies = dice.map(({ at, turn }) => {
    const wild = () => random() * 2 - 1;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...at)
        .setRotation({ x: turn[0], y: turn[1], z: turn[2], w: turn[3] })
        .setLinvel(speed[0] * (0.85 + 0.3 * random()) + wild() * 1.5, -2 - 3 * random(), speed[1] * (0.85 + 0.3 * random()) + wild() * 1.5)
        // Rolling the way it flies, and a little of its own.
        .setAngvel({ x: speed[1] * 1.1 + wild() * (5 + force * 0.4), y: wild() * 9, z: -speed[0] * 1.1 + wild() * (5 + force * 0.4) }),
    );
    const h = 0.5 - ROUND;
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(h, h, h, ROUND).setRestitution(0.3).setFriction(0.5), body);
    return body;
  });

  const frames = [];
  const hits = [];
  const last = bodies.map(() => [0, 0, 0]);
  let still = 0;
  let resting = false;
  for (let step = 0; step <= longest * HZ; step++) {
    if (step % SKIP === 0)
      frames.push(
        bodies.map((body) => {
          const [p, q] = [body.translation(), body.rotation()];
          return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        }),
      );
    let moving = 0;
    let knock = 0;
    bodies.forEach((body, i) => {
      const v = body.linvel();
      const w = body.angvel();
      moving = Math.max(moving, Math.hypot(v.x, v.y, v.z), Math.hypot(w.x, w.y, w.z) * 0.5);
      // A sudden change of speed, beyond what falling makes, is a knock to be heard.
      knock = Math.max(knock, Math.hypot(v.x - last[i][0], v.y - last[i][1] + PULL / HZ, v.z - last[i][2]));
      last[i] = [v.x, v.y, v.z];
    });
    // Knocks as good as at once are heard as one.
    if (knock > 3 && step / HZ - (hits.at(-1)?.[0] ?? -1) > 0.045) hits.push([step / HZ, Math.min(1, knock / 24)]);
    still = moving < 0.12 ? still + 1 : 0;
    if (still > 3) {
      resting = true;
      break;
    }
    world.step();
  }
  world.free();
  const well = resting && frames.at(-1).every(([, y, , ...turn]) => Math.abs(y - 0.5) < 0.02 && topOf(turn).flat > 0.9995);
  return { frames, hits, well };
}

/**
 * The flight of the dice that are thrown.
 * @param {any} RAPIER The engine, started.
 * @param {{ dice: { at: number[], turn: number[], value: number }[], speed: number[], size: number[], luck: number }} thrown
 *   Where each die leaves the hand, how it is turned there and what it will show; the speed across and towards the player;
 *   the floor between the sides; and a number from 0 to 1 that makes this throw like no other. None of it chooses a number.
 * @returns {{ frames: Float32Array, count: number, hits: number[][] } | null} Seven numbers a die a frame: where it is and
 *   its turn, numbered. Null when no try ended with every die flat, which leaves the caller to lay them down.
 */
export function fly(RAPIER, thrown) {
  const random = stream(thrown.luck);
  let tries = 0;
  let found;
  do found = run(RAPIER, thrown, random, LONGEST);
  while (!found.well && ++tries < TRIES);
  if (!found.well) return null;
  const { frames, hits } = found;
  const out = new Float32Array(frames.length * thrown.dice.length * 7);
  thrown.dice.forEach(({ value }, i) => {
    const mark = numbered(frames.at(-1)[i].slice(3), value);
    frames.forEach((frame, f) => {
      const [x, y, z, ...turn] = frame[i];
      out.set([x, y, z, ...times(turn, part(mark, Math.min(1, f / FPS / TURNING)))], (f * thrown.dice.length + i) * 7);
    });
  });
  return { frames: out, count: frames.length, hits };
}

/** Many dice let fall from above, for the end of a game. They need not lie flat, and what they show means nothing. */
export function pour(RAPIER, { count, size, luck, seconds }) {
  const random = stream(luck);
  const dice = Array.from({ length: count }, (_, i) => ({
    at: [(random() - 0.5) * (size[0] - 1.6), 4 + i * 0.7, (random() - 0.5) * (size[1] - 1.6)],
    turn: part([random(), random(), random(), random()], 1),
  }));
  const { frames, hits } = run(RAPIER, { dice, speed: [0, 0], size }, random, seconds);
  return { frames: Float32Array.from(frames.flat(2)), count: frames.length, hits };
}
