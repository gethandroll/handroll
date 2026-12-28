// Everything seen: the world of one road, the cars on it, the eye that follows, and what the wheels throw up. It reads runs
// and never changes them. When frames come late it lowers its own detail, and says so to nobody.
import { buildCar, buildGhost } from './carview.js';
import { CARS, SKIES } from './paint.js';
import { buildSky, buildWorld } from './world.js';
import { SHOULDER, place } from './road.js';
import { WIDE } from './car.js';
import { clamp, hash, lerp, wrap } from './exact.js';

/** From full detail down: sharpness of the picture (of the screen's own, up to 2), how far the scenery is drawn, and how many puffs fly. */
export const LEVELS = [
  { sharp: 1, far: 460, puffs: 90 },
  { sharp: 0.8, far: 400, puffs: 70 },
  { sharp: 0.65, far: 320, puffs: 45 },
  { sharp: 0.52, far: 240, puffs: 24 },
  { sharp: 0.42, far: 180, puffs: 12 },
];
const SKIDS = 420;
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

export function createScene(THREE, canvas, options) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.5, 1800);
  scene.fog = new THREE.Fog('#ffffff', 110, 460);
  const sun = new THREE.DirectionalLight('#ffffff', 2.6), fill = new THREE.HemisphereLight('#ffffff', '#8070ff', 1.5);
  scene.add(sun, sun.target, fill);

  const car = buildCar(THREE);
  const ghosts = [buildGhost(THREE, CARS.best), buildGhost(THREE, CARS.rival)];
  scene.add(car.car, car.shade, ...ghosts.map((g) => g.car));

  // Puffs of dust: solid little shapes that swell and shrink, as a drawing has them.
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 90);
  puffs.frustumCulled = false;
  const flying = Array.from({ length: 90 }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, long: 1 }));
  let nextPuff = 0;
  // Streaks of air, seen at speed.
  const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }), 26);
  streaks.frustumCulled = false;
  const air = Array.from({ length: 26 }, () => ({ x: 0, y: 0, z: 0, on: false }));
  // Paper thrown at the finish.
  const paper = { at: -99, x: 0, y: 0, z: 0 };
  const sheets = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.28), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 110);
  sheets.frustumCulled = false;
  [CARS.you.body, CARS.you.trim, '#ffffff', '#ffc400'].forEach((ink, k) => {
    for (let i = k; i < 110; i += 4) sheets.setColorAt(i, new THREE.Color(ink));
  });
  scene.add(sheets);
  // Marks on the road: two ribbons of quads, written over and over.
  const skidAt = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3).setUsage(THREE.DynamicDrawUsage);
  const skidShape = new THREE.BufferGeometry().setAttribute('position', skidAt);
  const skids = new THREE.Mesh(skidShape, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }));
  skids.frustumCulled = false;
  skids.renderOrder = 1;
  scene.add(puffs, streaks, skids);
  let nextSkid = 0;
  const last = [null, null];

  let world = null, heaven = null, road = null, sky = null;
  let level = 0, width = 1, height = 1;
  const eye = { yaw: 0, y: 0, wide: 66, lift: 0, round: 0, back: 0, dx: 0, dy: 0, set: false };
  const where = { i: 0, t: 0, d: 0, metre: 1 };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();
  let surface = 0, squash = 0, knock = 0; // what lies under the wheels; how low the shell sits after a landing; how far a blow threw it
  let time = 0, roll = 0, pitch = 0, spun = 0;

  function free(group) {
    group?.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    group?.removeFromParent();
  }

  function sharpen() {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * LEVELS[level].sharp);
    renderer.setSize(width, height, false);
    scene.fog.far = LEVELS[level].far;
    scene.fog.near = LEVELS[level].far * 0.24;
  }

  const ink = new THREE.Color();
  function puff(x, y, z, vx, vz, size, long, colour = sky.dust[['tar', 'dirt', 'snow'][surface]], vy = 0.6 + size) {
    if (nextPuff >= LEVELS[level].puffs) nextPuff = 0;
    puffs.setColorAt(nextPuff, ink.set(colour));
    puffs.instanceColor.needsUpdate = true;
    Object.assign(flying[nextPuff++], { life: long, long, x, y, z, vx, vy, vz, size });
  }

  /** The ground's height and lean under a car, and its place between two steps. */
  function lay(run, was, alpha, group, out) {
    const back = !was || Math.abs(run.x - was.x) + Math.abs(run.z - was.z) > 4;
    const x = back ? run.x : lerp(was.x, run.x, alpha), z = back ? run.z : lerp(was.z, run.z, alpha), y = back ? run.y : lerp(was.y, run.y, alpha);
    const a = back ? run.a : lerp(was.a, run.a, alpha);
    const { i } = run.at;
    const climb = run.state === 'fall' ? 0 : Math.atan(road.y[Math.min(i + 2, road.n - 1)] - road.y[Math.max(0, i - 1)]) / 3;
    const facing = Math.sin(a) * road.tx[i] - Math.cos(a) * road.tz[i];
    out.x = x;
    out.y = y;
    out.z = z;
    out.a = a;
    out.nose = climb * facing;
    group.position.set(x, y, z);
    group.rotation.set(out.nose, -a, 0, 'YXZ');
    return out;
  }
  const pose = {}, shape = {};

  function follow(run, p, dt) {
    const { still, view } = options;
    if (!run) return;
    const tall = clamp((height / width - 0.8) / 0.9, 0, 1); // 1 on a phone held upright
    // It looks where the road goes as much as where the car goes, so a bend opens before the car is in it.
    const ahead = Math.min(road.n - 1, run.at.i + 9 + Math.round(run.speed * 0.42));
    const toRoad = Math.atan2(road.x[ahead] - p.x, -(road.z[ahead] - p.z));
    const moving = run.speed > 3 && run.state !== 'fall' ? Math.atan2(run.vx, -run.vz) : p.a;
    const turn = moving + clamp(wrap(toRoad - moving), -1.1, 1.1) * 0.45;
    eye.yaw = eye.set ? eye.yaw + wrap(turn - eye.yaw) * (1 - Math.exp(-(still ? 3.6 : 4.6) * dt)) : turn;
    // Further off and higher at a tight bend, so that its way out is in the picture; and on the title, for the view.
    let sharp = 0;
    for (let i = run.at.i; i < Math.min(road.n, run.at.i + 26); i += 5) sharp = Math.max(sharp, Math.abs(road.k[i]));
    const menu = view === 'menu', over = view === 'over' || view === 'result';
    const back = menu ? 0.8 : over ? -0.3 : clamp((sharp - 0.022) / 0.045, 0, 1);
    eye.back = eye.set ? ease(eye.back, back, 2, dt) : back;
    const behind = lerp(8.6, 11.4, tall) + (still ? 1.5 : 0) + eye.back * lerp(1.6, 3.4, tall);
    const high = lerp(3.7, 6.3, tall) + (still ? 1 : 0) + eye.back * lerp(1.4, 2.5, tall);
    // Past the finish the eye walks round to the car's face.
    eye.round = eye.set ? ease(eye.round, over && !still ? 2.5 : 0, 1.5, dt) : 0;
    const fell = run.state === 'fall';
    eye.y = eye.set ? ease(eye.y, p.y, fell ? 0.9 : run.grounded ? 5.5 : 0.8, dt) : p.y;
    const a = eye.yaw + eye.round;
    const sx = Math.sin(a), cz = -Math.cos(a);
    let x = p.x - sx * behind, z = p.z - cz * behind;
    if (!fell && !over) {
      // It keeps to the road's own side of the rail: beyond stand boards, people and trees.
      place(road, x, z, run.at.i, where);
      const most = road.half[where.i] + SHOULDER - 0.4;
      const out = Math.abs(where.d) - most;
      if (out > 0 && (Math.abs(road.k[where.i]) < 0.01 || road.k[where.i] * where.d < 0)) {
        const side = where.d > 0 ? 1 : -1;
        x += road.tz[where.i] * side * out;
        z -= road.tx[where.i] * side * out;
      }
    }
    const floor = world.ground(x, z)[0] + 2.1 - (eye.y + high);
    eye.lift = eye.set ? ease(eye.lift, Math.max(0, floor), 7, dt) : Math.max(0, floor);
    const fast = still || menu ? 0 : clamp((run.speed - 14) / 30, 0, 1);
    eye.wide = eye.set ? ease(eye.wide, lerp(52, 64, tall) + fast * 11 + (run.grounded || still || fell ? 0 : 9), 2.6, dt) : lerp(52, 64, tall);
    camera.fov = eye.wide;
    camera.position.set(x, eye.y + high + eye.lift, z);
    const ahead2 = lerp(9, 8, tall) * (1 - Math.min(1, eye.round / 2));
    camera.lookAt(p.x + sx * ahead2, (fell ? p.y : eye.y) + lerp(1.1, 0.4, tall), p.z + cz * ahead2);
    // The picture moves aside for what lies over it: the title's deck, and the result.
    const aside = view === 'result' ? (tall > 0.3 ? [0, 0.27] : [0.17, 0]) : menu ? (tall > 0.3 ? [0, 0.12] : [0.1, 0]) : [0, 0];
    eye.dx = eye.set && !still ? ease(eye.dx, aside[0], 5, dt) : aside[0];
    eye.dy = eye.set && !still ? ease(eye.dy, aside[1], 5, dt) : aside[1];
    camera.setViewOffset(width, height, eye.dx * width, eye.dy * height, width, height);
    eye.set = true;
    camera.updateProjectionMatrix();
  }

  function wheels(run, p, dt) {
    const { still } = options;
    spun -= (run.speed * dt) / 0.36;
    car.wheels.forEach(({ hub, roll: r }, i) => {
      if (i < 2) hub.rotation.y = -run.wheel;
      r.rotation.x = i > 1 && run.brake > 0.7 ? r.rotation.x : spun;
    });
    // The shell leans away from the bend and dips under the brakes. Only the car leans, never the picture.
    roll = ease(roll, clamp(run.side * 0.0085, -0.13, 0.13), 9, dt);
    pitch = ease(pitch, run.grounded ? -run.brake * 0.055 + (run.push > 5 ? 0.02 : 0) : 0.05, 8, dt);
    squash = ease(squash, 0, 7, dt);
    knock = ease(knock, 0, 6, dt);
    car.shell.rotation.set(pitch, 0, roll + knock * Math.cos(time * 26));
    car.shell.position.y = Math.abs(roll) * 0.25 - squash;
    car.stop.color.set(run.brake > 0.15 ? '#ff1f4d' : '#8a0f3c');

    const sliding = run.grounded && run.state !== 'fall' && (Math.abs(run.slip) > 0.17 || (run.brake > 0.8 && run.speed > 8));
    const c = Math.cos(p.a), d = Math.sin(p.a);
    surface = run.loose ? 1 : run.on;
    [-0.82, 0.82].forEach((wx, w) => {
      const x = p.x + c * wx - d * 1.2, z = p.z + d * wx + c * 1.2, y = p.y + 0.03;
      if (sliding || (run.on > 0 && run.grounded && run.state !== 'fall')) {
        const l = last[w];
        if (l && Math.hypot(x - l.x, z - l.z) < 3) {
          if (Math.hypot(x - l.x, z - l.z) > 0.45) {
            const n = Math.hypot(x - l.x, z - l.z), hx = (-(z - l.z) / n) * (sliding ? 0.17 : 0.08), hz = ((x - l.x) / n) * (sliding ? 0.17 : 0.08);
            skidAt.array.set([l.x - l.hx, l.y, l.z - l.hz, l.x + l.hx, l.y, l.z + l.hz, x + hx, y, z + hz, l.x - l.hx, l.y, l.z - l.hz, x + hx, y, z + hz, x - hx, y, z - hz], nextSkid * 18);
            skidAt.addUpdateRange(nextSkid * 18, 18);
            skidAt.needsUpdate = true;
            nextSkid = (nextSkid + 1) % SKIDS;
            last[w] = { x, y, z, hx, hz };
          }
        } else last[w] = { x, y, z, hx: 0, hz: 0 };
      } else last[w] = null;
      const smoke = still ? 0.35 : 1;
      const rate = (sliding ? clamp(run.speed / 22, 0.3, 1) * (run.on ? 1 : 0.75) : run.on || run.loose ? clamp(run.speed / 60, 0, 0.45) : 0) * smoke;
      if (run.grounded && run.state !== 'fall' && Math.random() < rate * dt * 60 * 0.55)
        puff(x, y + 0.15, z, run.vx * 0.22 + (Math.random() - 0.5) * 2, run.vz * 0.22 + (Math.random() - 0.5) * 2, 0.24 + Math.random() * (run.on ? 0.42 : 0.28), 0.32 + Math.random() * 0.3);
    });
  }

  function effects(run, p, dt) {
    let any = false;
    flying.forEach((f, i) => {
      if (f.life > 0) {
        f.life -= dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;
        f.vy *= 1 - 1.6 * dt;
        const t = clamp(1 - f.life / f.long, 0, 1);
        const size = f.size * (t < 0.35 ? 0.4 + (t / 0.35) * 0.6 : 1 - (t - 0.35) / 0.65);
        q.setFromEuler(e.set(i, i * 2 + t, 0));
        m.compose(v.set(f.x, f.y, f.z), q, s.setScalar(Math.max(0.001, size)));
      } else m.makeScale(0, 0, 0);
      puffs.setMatrixAt(i, m);
      any ||= f.life > 0;
    });
    puffs.visible = any;
    puffs.instanceMatrix.needsUpdate = any;

    const t = time - paper.at;
    sheets.visible = t < 5;
    if (sheets.visible) {
      for (let i = 0; i < 110; i++) {
        const a = i * 2.4, r = 2 + (i % 13), fall = Math.max(0.05, 0.5 + (i % 7) * 0.8 + 9 * t * Math.exp(-1.4 * t) - t * (0.5 + (i % 5) * 0.3));
        q.setFromEuler(e.set(a + t * 5, a * 2 + t * 3, 0));
        const k = i * 0.35; // some of it further down the road, where the car rolls out
        m.compose(v.set(paper.x + Math.cos(a) * r + road.tx[road.finish] * k, paper.y + fall, paper.z + Math.sin(a) * r + road.tz[road.finish] * k), q, s.setScalar(1));
        sheets.setMatrixAt(i, m);
      }
      sheets.instanceMatrix.needsUpdate = true;
    }

    const fast = !options.still && options.view !== 'menu' && run ? clamp((run.speed - 27) / 14, 0, 1) : 0;
    streaks.visible = fast > 0;
    if (!fast) return;
    const n = run.speed || 1, dx = run.vx / n, dz = run.vz / n;
    q.setFromAxisAngle(up, Math.atan2(dx, dz));
    air.forEach((a, i) => {
      const along = (a.x - p.x) * dx + (a.z - p.z) * dz;
      if (!a.on || along < -9 || along > 46) {
        const out = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 7), l = a.on ? 30 + Math.random() * 14 : Math.random() * 44;
        Object.assign(a, { x: p.x + dx * l - dz * out, z: p.z + dz * l + dx * out, y: p.y + 1 + Math.random() * 6, on: true });
      }
      m.compose(v.set(a.x, a.y, a.z), q, s.set(1, 1, 1 + fast * 4));
      streaks.setMatrixAt(i, m);
    });
    streaks.material.opacity = fast * 0.5;
    streaks.instanceMatrix.needsUpdate = true;
  }

  return {
    camera, scene, renderer,
    get level() {
      return level;
    },
    /** The number of triangles and calls of the last frame. */
    get cost() {
      return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
    },
    setLevel(next) {
      level = clamp(next, 0, LEVELS.length - 1);
      sharpen();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      camera.aspect = width / height;
      sharpen();
    },
    /** Makes the world of a road: a tenth of a second or two. */
    show(laid, skyName, seed) {
      free(world?.near);
      free(world?.extra);
      free(heaven);
      road = laid;
      sky = SKIES[skyName];
      world = buildWorld(THREE, road, sky, hash(seed), level > 2 ? 0.55 : 1);
      heaven = buildSky(THREE, sky, hash(seed) % 1000);
      scene.add(world.near, world.extra, heaven);
      scene.fog.color.set(sky.fog);
      scene.background = null;
      sun.position.set(sky.sunAt[0] > 0 ? 0.6 : -0.6, 1, 0.5);
      fill.groundColor.set(sky.rock);
      skids.material.color.set(sky.skid);
      this.reset();
      this.clearRoad();
    },
    /** A new try: the eye goes back behind the car at once. */
    reset() {
      eye.set = false;
      eye.lift = 0;
      paper.at = -99;
      last[0] = last[1] = null;
      squash = knock = 0;
      for (const f of flying) f.life = 0;
      for (const a of air) a.on = false;
    },
    clearRoad() {
      skidAt.array.fill(0);
      skidAt.clearUpdateRanges();
      skidAt.needsUpdate = true;
    },
    /** Over the line: a shower of paper in the car's colours. */
    cheer(run) {
      if (options.still) return;
      paper.at = time;
      const { i } = run.at;
      paper.x = road.x[i];
      paper.y = road.y[i];
      paper.z = road.z[i];
    },
    /** A rail is met: sparks off it, more the harder, and the shell rocks. */
    sparks(run, hard) {
      const side = run.at.d > 0 ? 1 : -1, { i } = run.at;
      const nx = -road.tz[i] * side, nz = road.tx[i] * side;
      for (let k = 0; k < Math.min(16, 2 + hard * 1.6); k++) {
        const out = 2 + Math.random() * 5;
        puff(run.x + nx * WIDE, run.y + 0.5, run.z + nz * WIDE, run.vx * (0.4 + Math.random() * 0.5) - nx * out, run.vz * (0.4 + Math.random() * 0.5) - nz * out, 0.1 + Math.random() * 0.14, 0.25 + Math.random() * 0.3, k % 3 ? '#ffe45c' : sky.rail[k % 2], 1 + Math.random() * 5);
      }
      if (!options.still) knock = Math.min(0.16, hard * 0.018);
    },
    /** The car comes down: it sinks on its springs, and dust goes out in a ring. */
    land(run, hard) {
      squash = Math.min(0.2, hard * 0.035);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        puff(run.x + Math.cos(a) * 1.4, run.y + 0.2, run.z + Math.sin(a) * 1.4, run.vx * 0.75 + Math.cos(a) * 6, run.vz * 0.75 + Math.sin(a) * 6, 0.3 + Math.random() * 0.35, 0.45 + Math.random() * 0.3);
      }
    },
    /**
     * Draws a frame. `runs` are the car's and up to two ghosts', each {run, was}: this step's state and the last one's.
     */
    draw(runs, alpha, dt) {
      if (!world) return;
      time += dt;
      const [mine, ...others] = runs;
      const show = Boolean(mine);
      car.car.visible = car.shade.visible = show;
      if (show) {
        const { run, was } = mine;
        lay(run, was, alpha, car.car, pose);
        const { i, t } = run.at;
        const ground = lerp(road.y[i], road.y[Math.min(i + 1, road.n - 1)], t);
        car.shade.visible = run.state !== 'fall' && Math.abs(run.at.d) < road.half[i] + SHOULDER + 1;
        car.shade.position.set(pose.x - Math.sign(sky.sunAt[0]) * 0.3, ground + 0.03, pose.z - 0.2);
        car.shade.rotation.set(pose.nose, -pose.a, 0, 'YXZ');
        car.shade.scale.setScalar(clamp(1 - (pose.y - ground) * 0.12, 0.4, 1));
        wheels(run, pose, dt);
      }
      ghosts.forEach((g, i) => {
        const other = show ? others[i] : null;
        g.car.visible = Boolean(other) && other.run.state !== 'fall';
        if (!g.car.visible) return;
        lay(other.run, other.was, alpha, g.car, shape);
        // One that drives where you drive must not hide your car.
        const away = Math.hypot(shape.x - pose.x, shape.z - pose.z);
        // Nor may one between the car and the eye stand across the picture.
        const near = clamp((Math.hypot(shape.x - camera.position.x, shape.z - camera.position.z) - 6.5) / 5, 0, 1);
        g.material.opacity = clamp((away - 1.5) / 9, 0.1, 0.62) * near;
        g.car.visible = near > 0;
        g.edge.opacity = g.material.opacity * 0.8;
      });
      follow(mine?.run, pose, dt);
      heaven.position.set(camera.position.x, camera.position.y * 0.85, camera.position.z);
      effects(mine?.run, pose, dt);
      renderer.render(scene, camera);
    },
    /** Where a ghost stands on the screen, for its name: x and y in parts of the screen, or null when it is out of sight. */
    nameSpot(i, out) {
      const g = ghosts[i].car;
      if (!g.visible) return null;
      v.copy(g.position);
      v.y += 2.6;
      v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;
      out.x = (v.x + 1) / 2;
      out.y = (1 - v.y) / 2;
      return out;
    },
    free() {
      renderer.dispose();
    },
  };
}
