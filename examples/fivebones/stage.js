// The dice on the screen: five of them on a violet floor under one hard light, thrown, kept, and set out again. It is told
// what to show and draws it; what is thrown is settled before (fair.js) and how it flies is worked out in a worker
// (thrower.js). Space is that of the throw: one unit is the edge of a die, y is up, and +z is towards the player.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { flat, times } from './die.js';
import { dieGeometry, dieMaterial } from './model.js';
import { FPS } from './physics.js';

const HZ = 120;
const TILT = 69; // degrees above the floor the camera looks from
const VIEW = 20; // degrees of its view: narrow, so that a die at the edge is seen from the same side as one in the middle
const BIGGEST = 92; // pixels of a die's edge, at most
const RACK = 1.2; // from one kept die to the next
const HAND = 2.5; // how high the dice are held
const BONE = new THREE.Color('#fff3df');
const CORAL = new THREE.Color('#ff5a30');

const ease = (t) => 1 - (1 - t) ** 3;
/** A die standing on one corner, which shows no number: nothing is thrown yet. */
const onPoint = (angle) => times([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)], [0.325058, 0, 0.325058 * -1, 0.888074]);

/**
 * @param {HTMLCanvasElement} canvas Transparent: what is behind it is the floor.
 * @param {{ hit: (strength: number) => void, moved: () => void, lost: () => void }} on `hit`: a die knocked on something;
 *   `moved`: the dice came to lie elsewhere; `lost`: there is no 3D here any more.
 */
export function createStage(canvas, on) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    on.lost();
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW, 1, 1, 200);
  const sun = new THREE.DirectionalLight('#fffaf0', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  // The floor throws its violet back up at the dice.
  const sky = new THREE.HemisphereLight('#ffffff', '#8a3cff', 1.6);
  scene.add(sun, sun.target, sky);

  const plane = (material, y) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
    mesh.position.y = y;
    scene.add(mesh);
    return mesh;
  };
  const shade = plane(new THREE.ShadowMaterial({ color: '#1e0058', opacity: 0.62 }), 0.004);
  shade.receiveShadow = true;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
  scene.add(pool);
  const slotMaterial = new THREE.MeshBasicMaterial();
  const slots = [0, 1, 2, 3, 4].map(() => plane(slotMaterial, 0.002));

  const geometry = dieGeometry();
  // One material for all the dice of a colour: drawn one after another, they cost one change of it.
  const material = dieMaterial();
  const bone = material.clone();
  bone.color.copy(BONE);
  const coral = material.clone();
  coral.color.copy(CORAL);
  const dice = [0, 1, 2, 3, 4].map((i) => {
    const mesh = new THREE.Mesh(geometry, bone);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    // `move`: the way it is on, if any. `spot`: where it lies when it is not kept.
    return { mesh, value: 0, kept: false, move: null, spot: null, turn: onPoint(i) };
  });
  let heap = null; // the many dice at the end of a game
  let set = 0; // counts how often the floor was set anew: what was worked out for an earlier one comes too late
  const clearHeap = () => {
    heap?.mesh.removeFromParent();
    heap?.mesh.dispose();
    heap = null;
  };

  // ---- the floor and the camera ----

  const floor = { wide: 7, deep: 5, z: 0, rack: 3, unit: 60 };
  let [width, height] = [0, 0];
  const ray = new THREE.Raycaster();
  /** The place on a level `y` above the floor that is seen at a point of the canvas. */
  function under(x, y, level = 0) {
    ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    const { origin, direction } = ray.ray;
    return origin.clone().addScaledVector(direction, (level - origin.y) / direction.y);
  }
  const seen = new THREE.Vector3();
  function screen({ x, y, z }) {
    seen.set(x, y, z).project(camera);
    return [((seen.x + 1) / 2) * width, ((1 - seen.y) / 2) * height];
  }

  function fit() {
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (!width || !height) return false;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    floor.unit = Math.min(width / 6.9, height / 4.3, BIGGEST);
    const far = height / floor.unit / 2 / Math.tan(((VIEW / 2) * Math.PI) / 180);
    const tilt = (TILT * Math.PI) / 180;
    camera.aspect = width / height;
    camera.position.set(0, Math.sin(tilt) * far, Math.cos(tilt) * far);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const front = under(width / 2, height).z;
    const back = under(width / 2, 0, 1.1).z; // a die against the far side is seen to its top
    floor.rack = front - 0.82;
    const fore = front - 1.62;
    floor.deep = Math.max(2.4, fore - back);
    floor.z = fore - floor.deep / 2;
    // As wide as is seen at its near end, where the screen shows the least of it.
    floor.wide = Math.min(12, under(width, screen({ x: 0, y: 1, z: fore })[1], 1).x * 2 - 0.1);
    const lit = Math.max(width, height) / floor.unit + 6;
    shade.scale.set(lit * 1.5, 1, lit * 1.5);
    pool.scale.set(Math.min(floor.wide * 0.47, 5), 1, floor.deep * 0.5);
    pool.position.z = floor.z + 0.2;
    slots.forEach((slot, i) => {
      slot.position.set((i - 2) * RACK, 0.002, floor.rack);
      slot.scale.set(1.1, 1, 1.1);
    });
    sun.position.set(-7, 11, floor.z - 5);
    sun.target.position.set(0, 0, 0);
    const reach = Math.max(floor.wide, floor.deep + 3) / 2 + 2;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
    sun.shadow.camera.updateProjectionMatrix();
    return true;
  }

  // ---- moving ----

  let rate = 1;
  let hand = null; // where the dice in the hand are drawn to: { x, z }
  let flight = null; // a throw being shown: { frames, count, hits, dice, t, heard }
  let done = null;
  const drawing = () => flight || hand || heap?.t < heap?.count - 1 || dice.some((d) => d.move);
  const loop = createLoop(step, draw, { hz: HZ, onHide: () => finish() });

  const place = (die, [x, y, z], turn) => {
    die.mesh.position.set(x, y, z);
    die.mesh.quaternion.set(...turn);
  };
  const turnOf = (die) => die.mesh.quaternion.toArray();
  const go = () => {
    if (width) loop.start();
  };

  /** Sends a die to a place, over `s` seconds and `high` through the air. */
  function send(die, to, turn, s, high = 0, wait = 0, spin = 0) {
    die.move = { from: die.mesh.position.clone(), was: die.mesh.quaternion.clone(), to: new THREE.Vector3(...to), turn: new THREE.Quaternion(...turn), s, high, t: -wait, spin };
  }

  const twist = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  function step() {
    for (const [i, die] of dice.entries()) {
      const { move, mesh } = die;
      if (move) {
        move.t = Math.min(move.s, move.t + rate / HZ);
        const t = Math.max(0, move.t / move.s);
        mesh.position.lerpVectors(move.from, move.to, ease(t));
        mesh.position.y += Math.sin(t * Math.PI) * move.high;
        mesh.quaternion.slerpQuaternions(move.was, move.turn, ease(t));
        if (move.spin) mesh.quaternion.premultiply(twist.setFromAxisAngle(UP, ease(t) * move.spin));
        if (t === 1) die.move = null;
      } else if (hand && !die.kept && !flight) {
        const [x, y, z] = held(i);
        const [dx, dz] = [x - mesh.position.x, z - mesh.position.z];
        mesh.position.x += dx * 0.13;
        mesh.position.z += dz * 0.13;
        mesh.position.y += (y - mesh.position.y) * 0.09;
        // They roll about in the hand as it moves.
        mesh.quaternion.premultiply(twist.set(dz * 0.05 + 0.004, 0.006, -dx * 0.05, 1).normalize());
      }
    }
    if (flight) {
      flight.t = Math.min(flight.count - 1, flight.t + (rate * FPS) / HZ);
      while (flight.heard < flight.hits.length && flight.hits[flight.heard][0] * FPS <= flight.t) {
        if (rate === 1) loudest = Math.max(loudest, flight.hits[flight.heard][1]);
        flight.heard++;
      }
    }
    if (heap && heap.t < heap.count - 1) heap.t = Math.min(heap.count - 1, heap.t + (rate * FPS) / HZ);
  }

  const [a, b] = [new THREE.Quaternion(), new THREE.Quaternion()];
  /** Puts a mesh where the frames have it at a time between two of them. */
  function show({ frames, t }, each, i, object) {
    const f = Math.floor(t);
    const p = (f * each + i) * 7;
    const q = Math.min(frames.length - (each - i) * 7, p + each * 7);
    const mix = t - f;
    const at = (k) => frames[p + k] + (frames[q + k] - frames[p + k]) * mix;
    object.position.set(at(0), at(1), at(2));
    a.fromArray(frames, p + 3);
    b.fromArray(frames, q + 3);
    object.quaternion.slerpQuaternions(a, b, mix);
  }

  const shape = new THREE.Object3D();
  let loudest = 0; // the knock to be heard with the next frame: one is enough, however much time the frame covers
  function draw() {
    if (loudest) on.hit(loudest);
    loudest = 0;
    if (flight) {
      flight.dice.forEach((die, i) => {
        show(flight, flight.dice.length, i, die.mesh);
        die.mesh.position.z += floor.z;
      });
      if (flight.t >= flight.count - 1) {
        for (const die of flight.dice) die.spot = { at: die.mesh.position.toArray(), turn: turnOf(die) };
        flight = null;
      }
    }
    if (heap) {
      for (let i = 0; i < heap.each; i++) {
        show(heap, heap.each, i, shape);
        shape.position.z += floor.z;
        shape.updateMatrix();
        heap.mesh.setMatrixAt(i, shape.matrix);
      }
      heap.mesh.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (drawing()) return;
    loop.stop();
    rate = 1;
    done?.();
    done = null;
    on.moved();
  }

  /** What is on its way is there at once. */
  function finish() {
    hand = null;
    if (flight) flight.t = flight.count - 1;
    if (heap) heap.t = heap.count - 1;
    for (const die of dice)
      if (die.move) {
        die.mesh.position.copy(die.move.to);
        die.mesh.quaternion.copy(die.move.turn);
        die.move = null;
      }
    if (width) draw();
  }

  const arrived = () =>
    new Promise((resolve) => {
      const before = done;
      done = () => {
        before?.();
        resolve();
      };
      if (drawing()) go();
      else if (width) draw();
      else done();
    });

  // ---- where dice lie ----

  const slotOf = (i) => [(i - 2) * RACK, 0.5, floor.rack];
  /** Where a die stands on its corner until the first throw. */
  const waiting = (i) => [(i - 2) * Math.min(1.25, floor.wide / 5.2), 0.866, floor.z + (i % 2 ? 0.55 : -0.35)];
  const loose = () => dice.filter((die) => !die.kept);
  /** The place of a die in the hand, about where the hand is. */
  const held = (i) => [hand.x + ((i % 3) - 1) * 1.16 + (i > 2 ? 0.58 : 0), HAND + (i > 2 ? 1.1 : 0), hand.z + (i % 2) * 0.24];
  const inHand = ({ x, z }) => ({
    x: Math.max(1.9 - floor.wide / 2, Math.min(floor.wide / 2 - 2.5, x)),
    z: Math.max(floor.z - floor.deep / 2 + 0.8, Math.min(floor.z + floor.deep / 2 - 0.9, z)),
  });

  /** Sets the dice that are not kept out in a row on the floor, a little out of line, as if by hand. */
  function spread(list) {
    list.forEach((die, k) => {
      const x = (k - (list.length - 1) / 2) * Math.min(1.42, floor.wide / 5.1);
      const askew = [0.2, -0.32, 0.12, -0.18, 0.36][k];
      die.spot = { at: [x, 0.5, floor.z + (k % 2 ? 0.34 : -0.34) * Math.min(1, floor.deep / 4)], turn: flat(die.value, askew) };
    });
  }
  /** A place on the floor clear of the other dice: where this one lay, when it still is. */
  function clear(die) {
    const others = loose().filter((d) => d !== die && d.spot);
    const room = ([x, , z]) => Math.min(9, ...others.map((d) => Math.hypot(d.spot.at[0] - x, d.spot.at[2] - z)));
    if (die.spot && room(die.spot.at) >= 1.4) return;
    let most = null;
    for (let x = -2; x <= 2; x++)
      for (let z = -1; z <= 1; z++) {
        const at = [(x / 2) * (floor.wide / 2 - 0.9), 0.5, floor.z + z * (floor.deep / 2 - 0.8)];
        if (!most || room(at) > room(most) + 0.01) most = at;
      }
    die.spot = { at: most, turn: flat(die.value, 0.2) };
  }

  function colour(die) {
    die.mesh.material = die.kept ? coral : bone;
  }

  const settle = () => {
    for (const [i, die] of dice.entries()) {
      die.move = null;
      colour(die);
      if (!die.value) place(die, waiting(i), onPoint(0.35 + i * 1.1));
      else if (die.kept) place(die, slotOf(i), flat(die.value));
      else place(die, die.spot.at, die.spot.turn);
    }
  };

  const api = {
    /** Colours that are the page's: the pool of light and the places of the kept dice. */
    paint({ light, slot }) {
      pool.material.color.set(light);
      slotMaterial.color.set(slot);
      if (width && !loop.running) draw();
    },
    /** The canvas has another size, or is somewhere else: everything lies anew. */
    resize() {
      finish();
      if (!fit()) return;
      if (!heap) {
        spread(loose().filter((die) => die.value));
        settle();
      }
      draw();
    },
    /** Shows a table with nothing moving: the five numbers, or null before the first throw of a turn, and the places kept. */
    lay(values, kept = [], { rack = true } = {}) {
      set++;
      clearHeap();
      finish();
      flight = null;
      dice.forEach((die, i) => {
        die.mesh.visible = true;
        die.value = values?.[i] ?? 0;
        die.kept = Boolean(values) && kept.includes(i);
      });
      for (const slot of slots) slot.visible = rack;
      if (!width && !fit()) return;
      spread(loose().filter((die) => die.value));
      settle();
      draw();
    },
    /** Keeps some dice and lets the others go: those that change side hop over. */
    keep(kept) {
      dice.forEach((die, i) => {
        const now = kept.includes(i);
        if (die.kept === now) return;
        die.kept = now;
        colour(die);
        if (!now) clear(die);
        const { at, turn } = now ? { at: slotOf(i), turn: flat(die.value) } : die.spot;
        send(die, at, turn, 0.24, 0.9);
      });
      return arrived();
    },
    /** Takes the dice that are not kept into the hand, or moves the hand: `x` and `y` are pixels of the canvas. */
    grab(x, y) {
      hand = inHand(under(x, y, HAND));
      go();
    },
    /** One die goes where the finger is. */
    carry(i, x, y) {
      const { x: across, z } = under(x, y, 1.3);
      dice[i].move = null;
      dice[i].mesh.position.set(across, 1.3, z);
      go();
    },
    /** Whether a point of the canvas is over the places of the kept dice. */
    overRack: (x, y) => under(x, y, 0.5).z > floor.z + floor.deep / 2,
    /** Puts what is in the hand or under the finger back where it was. */
    drop() {
      hand = null;
      dice.forEach((die, i) => {
        const { at, turn } = !die.value ? { at: waiting(i), turn: onPoint(0.35 + i * 1.1) } : die.kept ? { at: slotOf(i), turn: flat(die.value) } : die.spot;
        send(die, at, turn, 0.2);
      });
      return arrived();
    },
    /**
     * Throws the dice that are not kept, to show `values`. `ask` works the flight out and may answer null; `push` is the
     * speed of the finger in pixels a millisecond, or null for a tap, which throws well by itself.
     */
    async fling(values, push, ask) {
      const mine = set;
      const thrown = loose();
      const from = hand;
      hand ??= inHand({ x: 0, z: floor.z + floor.deep });
      const places = thrown.map((die) => held(dice.indexOf(die)));
      // From a tap the dice are first picked up: they gather as the flight is worked out.
      thrown.forEach((die, i) => {
        if (from) places[i] = [die.mesh.position.x, Math.max(1.4, die.mesh.position.y), die.mesh.position.z];
        else send(die, places[i], turnOf(die), 0.15, 0.5);
      });
      const pace = (v) => (v * 1000) / floor.unit;
      let speed = push ? [pace(push.vx), pace(push.vy)] : [(Math.random() - 0.5) * 9, -17 - Math.random() * 3];
      const fast = Math.hypot(...speed);
      if (fast > 26) speed = speed.map((v) => (v * 26) / fast);
      go();
      const [answer] = await Promise.all([
        ask({
          dice: thrown.map((die, i) => ({ at: [places[i][0], places[i][1], places[i][2] - floor.z], turn: turnOf(die), value: values[dice.indexOf(die)] })),
          speed,
          size: [floor.wide, floor.deep],
          luck: Math.random(),
        }),
        from ? null : arrivedAll(thrown),
      ]);
      if (mine !== set) return;
      thrown.forEach((die) => (die.value = values[dice.indexOf(die)]));
      hand = null;
      if (answer && !document.hidden) flight = { ...answer, dice: thrown, t: 0, heard: 0 };
      else {
        // No flight: they are laid down.
        spread(thrown);
        for (const die of thrown) send(die, die.spot.at, die.spot.turn, 0.25);
      }
      return arrived();
    },
    /** What is moving goes on five times as fast. */
    hurry() {
      rate = 5;
    },
    get moving() {
      return Boolean(drawing());
    },
    finish,
    /** Whether the many dice lie there, or fall. */
    get heaped() {
      return Boolean(heap);
    },
    /** Where each die is seen: its middle on the canvas and how wide it is, in pixels. */
    places: () => dice.map(({ mesh }) => ({ at: screen(mesh.position), wide: floor.unit })),
    /** All five jump and turn, one after the other. */
    cheer() {
      dice.forEach((die, i) => {
        die.mesh.material = coral;
        send(die, die.mesh.position.toArray(), turnOf(die), 0.5, 1.5, i * 0.09, Math.PI * 2);
      });
      return arrived().then(() => dice.forEach(colour));
    },
    /** Dice without number fall and pile up: the end of a game. `flightOf` works it out. */
    async pour(count, flightOf) {
      const mine = ++set;
      clearHeap();
      finish();
      for (const die of dice) die.mesh.visible = false;
      for (const slot of slots) slot.visible = false;
      if (!width && !fit()) return;
      const answer = await flightOf({ count, size: [floor.wide, floor.deep + 1.6], luck: Math.random(), seconds: 1.9 });
      if (!answer || mine !== set) return;
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      for (let i = 0; i < count; i++) mesh.setColorAt(i, i % 4 ? BONE : CORAL);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      heap = { ...answer, mesh, each: count, t: 0 };
      return arrived();
    },
  };
  /** When these dice are where they were sent, whatever else still moves. */
  const arrivedAll = (list) =>
    new Promise((resolve) => {
      const look = () => (list.some((die) => die.move) ? requestAnimationFrame(look) : resolve());
      look();
    });
  return api;
}
