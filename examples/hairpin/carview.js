// The car, cut from flat pieces: a short, square rally car with a big wing. It faces -z, 3.9 metres long and 1.85 wide.
import { CARS } from './paint.js';

/** A solid from a list of cross-sections along z, each [z, half width at the foot, at the top, foot, top]. */
function hull(THREE, sections, { cap = true } = {}) {
  const at = [];
  const ring = ([z, w0, w1, y0, y1]) => [[-w0, y0, z], [w0, y0, z], [w1, y1, z], [-w1, y1, z]];
  const quad = (a, b, c, d) => at.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < sections.length - 1; i++) {
    const p = ring(sections[i]), q = ring(sections[i + 1]);
    for (let s = 0; s < 4; s++) quad(p[s], p[(s + 1) % 4], q[(s + 1) % 4], q[s]);
  }
  if (cap) {
    const p = ring(sections[0]), q = ring(sections.at(-1));
    quad(p[3], p[2], p[1], p[0]);
    quad(q[0], q[1], q[2], q[3]);
  }
  // Sections run from the back (+z) to the front, so the faces are turned to look outwards.
  const flipped = [];
  for (let i = 0; i < at.length; i += 9) flipped.push(...at.slice(i, i + 3), ...at.slice(i + 6, i + 9), ...at.slice(i + 3, i + 6));
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(sections[0][0] > sections.at(-1)[0] ? flipped : at, 3));
  shape.computeVertexNormals();
  return shape;
}

const BODY = [[-1.95, 0.8, 0.74, 0.34, 0.62], [-1.75, 0.9, 0.84, 0.24, 0.78], [-0.75, 0.93, 0.86, 0.2, 0.9], [0.9, 0.93, 0.87, 0.2, 0.96], [1.75, 0.91, 0.85, 0.26, 0.98], [1.92, 0.84, 0.8, 0.4, 0.92]];
const GLASS = [[-0.92, 0.8, 0.79, 0.88, 0.9], [-0.18, 0.81, 0.66, 0.9, 1.38], [1.0, 0.81, 0.66, 0.94, 1.4], [1.62, 0.8, 0.76, 0.94, 1.0]];
const ROOF = [[-0.24, 0.68, 0.64, 1.37, 1.44], [1.04, 0.68, 0.64, 1.39, 1.46]];
const box = (THREE, w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function buildCar(THREE) {
  const { body, dark, trim } = CARS.you;
  const paint = (color, more) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...more });
  const glow = (color) => new THREE.MeshBasicMaterial({ color });
  const lime = paint(body), ink = paint(dark), pink = paint(trim), glass = paint('#3a1fb0'), lamp = glow('#fffbd0');
  const stop = glow('#ff1f4d');
  const car = new THREE.Group(), shell = new THREE.Group();
  car.add(shell);
  const add = (shape, material, to = shell) => {
    const mesh = new THREE.Mesh(shape, material);
    to.add(mesh);
    return mesh;
  };
  add(hull(THREE, BODY), lime);
  add(hull(THREE, GLASS), glass);
  add(hull(THREE, ROOF), lime);
  // Stripes along the bonnet, roof and tail; sills, bumpers, arches, the wing and the lamps.
  for (const x of [-0.24, 0.24]) {
    add(box(THREE, 0.2, 0.02, 1.0, x, 0.862, -1.28), pink).rotation.x = -0.0;
    add(box(THREE, 0.2, 0.02, 1.28, x, 1.462, 0.4), pink);
  }
  add(box(THREE, 1.9, 0.16, 2.2, 0, 0.28, 0), ink);
  add(box(THREE, 1.7, 0.2, 0.2, 0, 0.36, -1.9), ink);
  add(box(THREE, 1.74, 0.22, 0.2, 0, 0.42, 1.87), ink);
  for (const x of [-0.92, 0.92]) for (const z of [-1.2, 1.22]) add(box(THREE, 0.12, 0.2, 0.92, x, 0.72, z), pink);
  add(box(THREE, 1.78, 0.07, 0.42, 0, 1.52, 1.72), pink);
  for (const x of [-0.7, 0.7]) add(box(THREE, 0.07, 0.55, 0.3, x, 1.24, 1.68), ink);
  add(box(THREE, 1.1, 0.06, 0.34, 0, 1.52, -0.02), ink);
  for (const x of [-0.62, 0.62]) {
    add(box(THREE, 0.34, 0.16, 0.06, x, 0.6, -1.92), lamp);
    add(box(THREE, 0.42, 0.16, 0.06, x, 0.74, 1.94), stop);
  }
  add(box(THREE, 0.6, 0.18, 0.05, 0, 0.72, 1.945), ink);
  for (const x of [-0.3, 0, 0.3]) add(box(THREE, 0.22, 0.2, 0.1, x, 0.86, -1.86), lamp);

  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.3, 6).rotateZ(Math.PI / 2);
  const wheels = [[-0.82, -1.2], [0.82, -1.2], [-0.82, 1.22], [0.82, 1.22]].map(([x, z]) => {
    const hub = new THREE.Group(), roll = new THREE.Group();
    hub.position.set(x, 0.36, z);
    roll.add(new THREE.Mesh(tyre, ink), new THREE.Mesh(rim, glow('#ffffff')));
    hub.add(roll);
    car.add(hub);
    return { hub, roll };
  });

  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#12062e', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  shade.renderOrder = 2;
  return { car, shell, wheels, shade, stop };
}

/** The same car as a shape of light: whoever drove here before. */
export function buildGhost(THREE, color) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: true });
  const edge = new THREE.MeshBasicMaterial({ color: '#1a0b3d', transparent: true, opacity: 0.5 });
  const car = new THREE.Group();
  for (const [shape, m] of [
    [hull(THREE, BODY), material], [hull(THREE, GLASS), edge], [hull(THREE, ROOF), material],
    [box(THREE, 1.78, 0.07, 0.42, 0, 1.52, 1.72), material],
    ...[[-0.82, -1.2], [0.82, -1.2], [-0.82, 1.22], [0.82, 1.22]].map(([x, z]) => [new THREE.CylinderGeometry(0.36, 0.36, 0.28, 10).rotateZ(Math.PI / 2).translate(x, 0.36, z), edge]),
  ]) {
    const mesh = new THREE.Mesh(shape, m);
    mesh.renderOrder = 3;
    car.add(mesh);
  }
  return { car, material, edge };
}
