import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import RAPIER from '/_handroll/lib/rapier3d@0.21.0/index.js';
import { createLoop } from '/_handroll/lib/loop@1.0.0/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.0.0/index.js';
import { follow, frame } from '/_handroll/lib/view3d@1.0.0/index.js';
import { BALL_R, HOLE, HOLE_DEPTH, HOLE_R, HZ, TABLE, TILT_MAX, WALLS, WALL_H, WALL_T, createSim, floorMesh } from './sim.js';

const $ = (selector) => document.querySelector(selector);
const PULL = 140; // pixels of drag for a full tilt

// The rules are in sim.js; this file draws them and turns the player's hands into tilts.
const sim = createSim(RAPIER);

// ---------- the scene ----------
const canvas = $('#table');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1630);
scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x2a2f55, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(-3, 9, 5);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

// The table is a group that leans. The ball is in it, as it is in the world of sim.js.
const table = new THREE.Group();
scene.add(table);
const { vertices, indices } = floorMesh();
const floorGeometry = new THREE.BufferGeometry();
floorGeometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
floorGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
floorGeometry.computeVertexNormals();
const floor = new THREE.Mesh(floorGeometry, new THREE.MeshStandardMaterial({ color: 0x3c7a6a, roughness: 0.9 }));
const wood = new THREE.MeshStandardMaterial({ color: 0xb8864b, roughness: 0.7 });
const walls = WALLS.map(({ x, z, w, d }) => {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), wood);
  wall.position.set(x, WALL_H / 2, z);
  return wall;
});
// The inside of the opening, drawn from within: its far wall and bottom are what is seen through the hole.
const shaft = new THREE.Mesh(
  new THREE.CylinderGeometry(HOLE_R, HOLE_R, HOLE_DEPTH, 48),
  new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.BackSide }),
);
shaft.position.set(HOLE.x, -HOLE_DEPTH / 2, HOLE.z);
const ball = new THREE.Mesh(
  new THREE.IcosahedronGeometry(BALL_R, 2),
  new THREE.MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.4, metalness: 0.1, flatShading: true }),
);
table.add(floor, shaft, ball, ...walls);

// The camera follows the ball in the world, over the walls: it rises when one is between them.
const focus = new THREE.Object3D();
const chase = follow(THREE, camera, { target: focus, solids: [floor, ...walls], offset: new THREE.Vector3(0, 6.5, 3.5) });
// Read by the end-to-end spec, which checks the ball is in view and not hidden on every frame.
window.marble = { camera, ball, solids: [floor, ...walls] };

/** Leans the table as the sim's tilt says, and puts `focus` where the ball is in the world. */
function lean() {
  const { x, z } = sim.tilt;
  const size = Math.hypot(x, z);
  // Tilting toward (x, z) lowers that side: a turn about the level axis at a right angle to it.
  if (size) table.quaternion.setFromAxisAngle(new THREE.Vector3(z / size, 0, -x / size), size * TILT_MAX);
  else table.quaternion.identity();
  table.updateMatrixWorld();
  table.localToWorld(focus.position.set(...sim.pos));
}

function resize() {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

// ---------- the player's hands ----------
const pressed = keys();
let pull = null; // while a finger or the mouse is down: the drag, in the units of a tilt
drag(canvas, {
  start: () => (pull = { x: 0, z: 0 }),
  move: (p) => (pull = { x: p.dx / PULL, z: p.dy / PULL }),
  end: () => (pull = null),
});
const side = (low, high) => Number(pressed.held(high)) - Number(pressed.held(low));
const input = () => pull ?? { x: side('ArrowLeft', 'ArrowRight'), z: side('ArrowUp', 'ArrowDown') };

// ---------- the game ----------
function step() {
  const sunk = sim.step(input());
  lean();
  chase.update(1 / HZ);
  if (!sunk) return;
  $('#empty').hidden = true;
  $('#last').hidden = false;
  $('#last').textContent = `Through in ${sim.time.toFixed(1)} s`;
  sim.reset();
  lean();
  chase.snap();
}

const clock = $('#clock');
function draw(alpha) {
  ball.position.set(...sim.prev.map((from, i) => from + (sim.pos[i] - from) * alpha));
  ball.quaternion.set(...sim.rot);
  const time = `${sim.time.toFixed(1)} s`;
  if (clock.textContent !== time) clock.textContent = time;
  renderer.render(scene, camera);
}

// Hiding the page stops the loop, and coming back to it finds the game paused.
const paused = $('#paused');
const loop = createLoop(step, draw, {
  hz: HZ,
  onHide() {
    pull = null;
    paused.hidden = false;
    $('#resume').focus();
  },
});
$('#resume').addEventListener('click', () => {
  paused.hidden = true;
  loop.start();
});

// The first view is the whole table, which the camera then leaves to follow the ball.
resize();
const edge = TABLE / 2 + WALL_T;
frame(THREE, camera, new THREE.Box3(new THREE.Vector3(-edge, 0, -edge), new THREE.Vector3(edge, WALL_H, edge)), { pitch: 1.1 });
lean();
loop.start();
