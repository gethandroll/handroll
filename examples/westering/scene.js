// Westering on the screen: the sky, the sea, the islands, the air and the glider, and the camera behind it.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { lerp, smooth } from './islands.js';
import { LIGHT } from './flight.js';
import { createLook, createSea, createSky } from './look.js';
import { createLand } from './land.js';
import { createAir } from './air.js';
import { createCraft } from './craft.js';

// What a slow phone gives up, a step at a time, before a frame: sharpness first, then small things, then the far islands.
const STEPS = [
  { sharp: 2, few: 1, haze: 1500, detail: 1 },
  { sharp: 1.5, few: 1, haze: 1500, detail: 1 },
  { sharp: 1.25, few: 0.6, haze: 1300, detail: 1 },
  { sharp: 1, few: 0.45, haze: 1100, detail: 0 },
  { sharp: 0.75, few: 0.3, haze: 900, detail: 0 },
];
export const LEVELS = STEPS.length;

export function createScene(canvas, { still = false, level = 0 } = {}) {
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 1.5, 6000);
  let look;
  let land;
  let air;
  let craft;
  let sky;
  let sea;
  let chain;
  let width = 1;
  let height = 1;
  const eye = { x: 0, y: 0, s: 0, head: 0, bank: 0, wide: 66, menu: 1, shake: 0 };
  const at = new THREE.Vector3();
  const seen = {}; // the glider between two steps

  function quality(next) {
    level = Math.max(0, Math.min(LEVELS - 1, next));
    const step = STEPS[level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, step.sharp));
    renderer.setSize(width, height, false);
    if (!look) return;
    look.uniforms.haze.value = step.haze;
    look.uniforms.detail.value = step.detail;
    land.few = step.few;
    air.few = step.few;
  }

  function clear() {
    if (!look) return;
    land.dispose();
    air.dispose();
    craft.dispose();
    for (const mesh of [sky, sea]) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  return {
    get level() {
      return level;
    },
    set level(next) {
      quality(next);
    },
    /** Draws another chain from now on, all of what is near at once. */
    open(next, flight, sail) {
      clear();
      chain = next;
      look = createLook(THREE, chain.look);
      sky = createSky(THREE, look);
      sea = createSea(THREE, look);
      scene.add(sky, sea);
      land = createLand(THREE, scene, look, chain);
      air = createAir(THREE, scene, look, chain);
      craft = createCraft(THREE, scene, look);
      craft.dress(flight.wings, sail);
      quality(level);
      land.ready(flight.s, 700, 0, 500);
      this.snap(flight);
    },
    set lines(list) {
      air.lines = list;
    },
    dress: (flight, sail) => craft.dress(flight.wings, sail),
    burst: (...all) => air.burst(...all),
    shake(k) {
      if (!still) eye.shake = Math.max(eye.shake, k);
    },
    /** Puts the camera where it belongs at once. */
    snap(f, menu = 0) {
      eye.x = f.x;
      eye.y = f.y;
      eye.s = f.s;
      eye.head = f.head;
      eye.bank = f.bank;
      eye.menu = menu;
      craft.fresh();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      camera.aspect = width / height;
      quality(level);
    },
    /**
     * Draws the flight `part` of the way from the step `was` to the step `now`, `dt` seconds after the frame before. `menu`
     * stands beside the glider at its cliff.
     */
    draw(was, now, part, dt, menu = false) {
      const { uniforms } = look;
      uniforms.time.value += dt;
      for (const key of ['x', 'y', 's', 'v', 'climb', 'head', 'bank', 'load']) seen[key] = lerp(was[key], now[key], part);
      seen.lantern = now.lantern;
      seen.taken = now.taken;
      const f = seen;
      const time = uniforms.time.value;
      if (menu) {
        // Held on the wind at the edge.
        f.y += Math.sin(time * 0.9) * 0.9;
        f.bank = Math.sin(time * 0.6) * 0.1;
        f.v = 24 + Math.sin(time * 0.7) * 3;
      }
      // A calm evening goes round: dusk, night, and gold again.
      const sun = now.calm ? 0.5 + 0.5 * Math.cos(now.t / 60 / 45) : now.light / LIGHT;
      const dark = now.calm ? smooth(0.22, 0.02, sun) : now.light > 0 ? 0 : smooth(0, 700, now.dark);
      look.set(sun, dark);
      land.ready(f.s, 2300 * (uniforms.haze.value / 1500), 2.2, 300);
      const ground = Math.max(0, chain.ground(f.x, f.s));
      const slope = ground > 0 ? [(chain.ground(f.x + 5, f.s) - ground) / 5, (chain.ground(f.x, f.s + 5) - ground) / 5] : [0, 0];
      craft.pose(f, ground, slope, dt);
      air.draw(f, now.calm ? 1 : sun, dt);

      // The camera is behind and above, slower than the glider, so that a dive drops away from it and a turn shows its lean.
      const ease = (rate) => 1 - Math.exp(-dt * rate);
      const fast = Math.max(0, Math.min(1, (f.v - 26) / 46));
      eye.x += (f.x - eye.x) * ease(7);
      eye.y += (f.y - eye.y) * ease(5.5);
      eye.s = f.s;
      eye.head += (f.head * 0.72 - eye.head) * ease(3.2);
      eye.bank += (f.bank * (still ? 0 : 0.3) - eye.bank) * ease(4);
      eye.wide += (64 + fast * (still ? 6 : 20) - eye.wide) * ease(3);
      eye.menu += ((menu ? 1 : 0) - eye.menu) * ease(2.2);
      eye.shake *= Math.exp(-dt * 7);
      const m = eye.menu * eye.menu * (3 - 2 * eye.menu);
      const back = lerp(25 - fast * 4, 23, m);
      const turn = eye.head + m * (0.24 + Math.sin(time * 0.13) * 0.12);
      camera.position.set(eye.x - Math.sin(turn) * back, eye.y + lerp(13 + Math.max(0, -f.climb - 0.08) * 11 - Math.max(0, f.climb) * 3, 5, m), -(eye.s - Math.cos(turn) * back));
      const floor = Math.max(0, chain.ground(camera.position.x, -camera.position.z)) + 2.6;
      if (camera.position.y < floor) camera.position.y = floor;
      if (eye.shake > 0.01) {
        camera.position.x += Math.sin(time * 71) * eye.shake * 0.5;
        camera.position.y += Math.sin(time * 83) * eye.shake * 0.5;
      }
      const ahead = lerp(30, 40, m);
      at.set(eye.x + Math.sin(turn) * ahead, eye.y + lerp(1 + f.climb * (f.climb < 0 ? 7 : 15), 0, m), -(eye.s + Math.cos(turn) * ahead));
      // Wider than it is high, as on a computer, a narrower lens keeps the glider its size.
      camera.fov = eye.wide - (camera.aspect > 1 ? 14 : 0);
      camera.up.set(Math.sin(eye.bank), Math.cos(eye.bank), 0);
      camera.lookAt(at);
      camera.updateProjectionMatrix();
      sea.position.set(camera.position.x, 0, camera.position.z);
      renderer.clearDepth();
      renderer.render(scene, camera);
    },
    /** Where a place of the world is on the screen, in pixels, or null behind the camera. */
    place(x, y, s) {
      at.set(x, y, -s).project(camera);
      return at.z > 1 ? null : { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height };
    },
    info: () => renderer.info.render,
  };
}
