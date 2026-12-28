// The die as it is drawn: a cube with round edges, its pips sunk into it. The numbers lie as die.js says.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { ROUND, SIDES } from './die.js';

const CELL = 256; // pixels of one side in the picture that holds all six, three across and two down
const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** Paints the six sides side by side: `pip` draws one pip in the middle of a square as wide as the pip. */
function sheet(ground, pip) {
  const canvas = Object.assign(document.createElement('canvas'), { width: CELL * 3, height: CELL * 2 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let n = 1; n <= 6; n++)
    for (const [x, y] of PIPS[n]) {
      ctx.save();
      ctx.translate((((n - 1) % 3) + 0.5 + x * 0.245) * CELL, (Math.floor((n - 1) / 3) + 0.5 + y * 0.245) * CELL);
      pip(ctx, CELL * (n === 1 ? 0.17 : 0.112));
      ctx.restore();
    }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}
const disc = (ctx, r) => {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
};

export function dieGeometry() {
  // Where the grid of a side is cut: fine where it bends, one wide piece where it is flat.
  const bend = [0, 0.3, 0.55, 0.78, 1].map((t) => 0.5 - ROUND * t);
  const cuts = [...bend.map((x) => -x), ...bend.toReversed()];
  const [positions, normals, uvs, index] = [[], [], [], []];
  for (const [n, [nx, ny, nz]] of Object.entries(SIDES)) {
    const from = positions.length / 3;
    const u = [ny, nz, nx]; // along the side, and across it below
    const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
    for (const b of cuts)
      for (const a of cuts) {
        const p = [nx, ny, nz].map((c, i) => c * 0.5 + u[i] * a + v[i] * b);
        const inner = p.map((c) => Math.max(ROUND - 0.5, Math.min(0.5 - ROUND, c)));
        const out = p.map((c, i) => c - inner[i]);
        const far = Math.hypot(...out);
        normals.push(...out.map((c) => c / far));
        positions.push(...out.map((c, i) => inner[i] + (c / far) * ROUND));
        uvs.push((((n - 1) % 3) + a + 0.5) / 3, 1 - (Math.floor((n - 1) / 3) + b + 0.5) / 2);
      }
    const w = cuts.length;
    for (let y = 0; y < w - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const i = from + y * w + x;
        index.push(i, i + 1, i + w, i + 1, i + w + 1, i + w);
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The material of a die. Its colour is laid over the picture, so ink pips stay ink on bone and on coral. */
export function dieMaterial() {
  const map = sheet('#ffffff', (ctx, r) => {
    ctx.fillStyle = '#1a0636';
    disc(ctx, r);
  });
  map.colorSpace = THREE.SRGBColorSpace;
  // How deep: white is the side, and a pip is a bowl.
  const bumpMap = sheet('#ffffff', (ctx, r) => {
    for (let i = 0; i < 24; i++) {
      const t = 1 - i / 24;
      const depth = Math.round(255 * (0.15 + 0.85 * t ** 3));
      ctx.fillStyle = `rgb(${depth} ${depth} ${depth})`;
      disc(ctx, r * 1.08 * t);
    }
  });
  return new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 5, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 });
}
