// The glider: cloth wings with a pilot under them. The wings fold back in a dive, spread as it slows and bend with what they
// carry, so weight and speed are read from the glider itself.
import { solid } from './look.js';

// The five pairs of wings: half their span, the breadth at the root and the tip, how far the tip lies back and how it is cut.
export const SHAPES = {
  tern: { span: 6.2, root: 2.3, tip: 0.5, back: 1.7, bow: 0.5, tail: 2.6, fork: 1 },
  heron: { span: 8.6, root: 2.6, tip: 1.5, back: 0.5, bow: 0.9, tail: 1.5, fork: 0 },
  swift: { span: 5.4, root: 1.9, tip: 0.2, back: 3.9, bow: -0.4, tail: 1.8, fork: 0.7 },
  kite: { span: 6.4, root: 3.2, tip: 1.9, back: 0.9, bow: 0.4, tail: 3.6, fork: 0.5 },
  petrel: { span: 6.9, root: 2, tip: 0.9, back: 2.2, bow: 0.8, tail: 1.6, fork: 0.2 },
};
/** The colour a hoop and its sign have, by the wings in it. */
export const SIGNS = { tern: '#ffffff', heron: '#2de2ff', swift: '#ff3b3b', kite: '#ffd21f', petrel: '#b06bff' };

/** The sails: how the cloth is dyed. The first is there from the start, each other comes with a mark. */
export const SAILS = {
  plain: { dye: ['#ffffff', '#f0147d', '#ffd21f'], cut: 'band' },
  skim: { dye: ['#0fd6c4', '#ffffff', '#1458ff'], cut: 'edge' },
  cloud: { dye: ['#ffffff', '#ffb3e2', '#8f6bff'], cut: 'rows' },
  stone: { dye: ['#ff5a2b', '#ffffff', '#24123f'], cut: 'chequer' },
  vent: { dye: ['#24123f', '#ff3d1f', '#ffd21f'], cut: 'flame' },
  canyon: { dye: ['#ff8b2b', '#d11f5a', '#ffe08a'], cut: 'rows' },
  weave: { dye: ['#19c37d', '#fff27a', '#0a6b66'], cut: 'chequer' },
  rain: { dye: ['#5b3df0', '#7df3ff', '#ffffff'], cut: 'band' },
  fast: { dye: ['#ff1f4b', '#ffffff', '#ff1f4b'], cut: 'edge' },
  strings: { dye: ['#ffd21f', '#ff6f1f', '#ffffff'], cut: 'fan' },
  night: { dye: ['#1a1c6b', '#cfe0ff', '#f0147d'], cut: 'stars' },
  far5: { dye: ['#00b3ff', '#ffe14a', '#ff4f8b'], cut: 'fan' },
  far10: { dye: ['#f0147d', '#ffd21f', '#22d3c0'], cut: 'rainbow' },
};
const RAINBOW = ['#ff2e63', '#ff8a1f', '#ffd21f', '#23d18b', '#12b5ff', '#7a4dff', '#f0147d', '#ffffff'];

/** The dye of a patch of a wing, `k` of 8 from the body to the tip and `row` 0 in front or 1 behind. */
export function dye(sail, k, row) {
  const { dye: d, cut } = SAILS[sail] ?? SAILS.plain;
  switch (cut) {
    case 'band':
      return k === 4 || k === 5 ? d[1] : k === 7 ? d[2] : d[0];
    case 'edge':
      return row ? d[k % 4 === 3 ? 2 : 1] : d[0];
    case 'rows':
      return d[k % 3];
    case 'chequer':
      return k === 7 ? d[2] : d[(k + row) % 2];
    case 'flame':
      return row ? (k % 2 ? d[2] : d[1]) : k > 5 ? d[1] : d[0];
    case 'fan':
      return row ? d[k % 2 ? 1 : 2] : d[0];
    case 'stars':
      return (k * 3 + row * 5) % 4 === 0 ? d[1] : k === 7 ? d[2] : d[0];
    default:
      return RAINBOW[k];
  }
}

const CELLS = 8;
/** A point of a wing: `t` from the body to the tip, `c` from the front edge to the back. `tuck` folds it, `flex` bends it up. */
function point(shape, side, t, c, tuck, flex, out) {
  const span = shape.span * (1 - tuck * 0.42);
  const chord = shape.root + (shape.tip - shape.root) * t ** 1.3;
  const back = shape.back * t ** 1.5 + tuck * shape.span * 0.62 * t - shape.bow * Math.sin(t * Math.PI) * 0.8;
  out[0] = side * (0.25 + span * t);
  out[1] = 0.5 + t * 0.35 + flex * t * t * shape.span * 0.16 + Math.sin(c * Math.PI) * 0.16 * (1 - t);
  out[2] = -1.1 + back + c * chord;
}

/** Both wings and the tail as one geometry; `pose` moves them. */
export function cloth(THREE, name, sail) {
  const g = new THREE.BufferGeometry();
  const count = 2 * CELLS * 2 * 6 + 12;
  const at = new Float32Array(count * 3);
  const colour = new Float32Array(count * 3);
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  const c = new THREE.Color();
  let n = 0;
  const tint = (hex, k) => {
    c.set(hex);
    // A white of its own: pure white would take a colour from outside.
    for (let i = 0; i < k; i++) colour.set([Math.min(0.985, c.r), Math.min(0.985, c.g), Math.min(0.985, c.b)], n++ * 3);
  };
  for (let side = 0; side < 2; side++) for (let k = 0; k < CELLS; k++) for (let row = 0; row < 2; row++) tint(dye(sail, k, row), 6);
  tint(dye(sail, 4, 1), 6);
  tint(dye(sail, 7, 0), 6);
  const shape = SHAPES[name];
  const p = [0, 0, 0];
  const tips = [[0, 0, 0], [0, 0, 0]];
  function pose(tuck, flex, lean = 0) {
    let i = 0;
    const put = (side, t, row) => {
      // Leaning, the inner wing gives and the outer one carries.
      point(shape, side, t, row / 2, tuck, flex - lean * side * 0.5, p);
      at[i++] = p[0];
      at[i++] = p[1];
      at[i++] = p[2];
    };
    for (const side of [-1, 1]) {
      for (let k = 0; k < CELLS; k++)
        for (let row = 0; row < 2; row++) {
          const [a, b] = [k / CELLS, (k + 1) / CELLS];
          put(side, a, row);
          put(side, b, row);
          put(side, b, row + 1);
          put(side, a, row);
          put(side, b, row + 1);
          put(side, a, row + 1);
        }
      point(shape, side, 1, 0.5, tuck, flex - lean * side * 0.5, tips[side < 0 ? 0 : 1]);
    }
    const open = (0.55 - tuck * 0.3) * shape.tail * 0.62;
    for (const side of [-1, 1]) {
      const root = [0, 0.35, 1.5];
      const inner = [0, 0.3 - flex * 0.1, 1.5 + shape.tail * (1 - shape.fork * 0.45)];
      const outer = [side * open, 0.35 - flex * 0.12, 1.5 + shape.tail];
      const front = [side * 0.35, 0.4, 1.5];
      for (const q of [root, inner, outer, root, outer, front]) for (const v of q) at[i++] = v;
    }
    g.attributes.position.needsUpdate = true;
  }
  pose(0, 0.2);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  return { geometry: g, pose, tips };
}

/** A band of cloth or light through the places it is given, one a frame, drawn round a middle that moves with the glider. */
function ribbon(THREE, look, scene, { length, colour, wide, clear }) {
  const g = new THREE.BufferGeometry();
  const at = new Float32Array(length * 6);
  const fade = new Float32Array(length * 2);
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('fade', new THREE.BufferAttribute(fade, 1));
  const index = [];
  for (let i = 0; i < length - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setIndex(index);
  const material = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(colour) } },
    transparent: clear,
    depthWrite: !clear,
    side: THREE.DoubleSide,
    vertexShader: `attribute float fade; varying float vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 tint; varying float vFade; void main() { gl_FragColor = vec4(tint, vFade); }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const places = Array.from({ length }, () => ({ x: 0, y: 0, z: 0, a: 0 }));
  let head = 0;
  let gap = 0;
  return {
    mesh,
    tint: material.uniforms.tint.value,
    clear() {
      for (const p of places) p.a = -1;
    },
    /** `a` is how strong it is here; a new place is kept each `step` seconds, and the newest follows the wing. */
    add(x, y, z, a, dt, step) {
      gap += dt;
      if (gap >= step) {
        gap %= step;
        head = (head + 1) % length;
      }
      const p = places[head];
      p.x = x;
      p.y = y;
      p.z = z;
      p.a = a;
      mesh.position.set(x, y, z);
      let last = p;
      for (let i = 0; i < length; i++) {
        let q = places[(head - i + length) % length];
        if (q.a < 0) q = last;
        const t = i / (length - 1);
        const w = wide * (clear ? 1 - t * 0.6 : 1 - t);
        const k = i * 6;
        at[k] = at[k + 3] = q.x - x;
        at[k + 1] = q.y - y + w;
        at[k + 4] = q.y - y - w;
        at[k + 2] = at[k + 5] = q.z - z;
        fade[i * 2] = fade[i * 2 + 1] = clear ? Math.max(0, q.a) * (1 - t) : 1;
        last = q;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.fade.needsUpdate = true;
    },
    dispose() {
      scene.remove(mesh);
      g.dispose();
      material.dispose();
    },
  };
}

export function createCraft(THREE, scene, look) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  scene.add(group);
  const material = solid(THREE, look, { side: THREE.DoubleSide, shown: 0.5 });
  const body = new THREE.Group();
  const lump = (geometry, colour, x, y, z) => {
    const n = geometry.attributes.position.count;
    const c = new THREE.Color(colour);
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    body.add(mesh);
    return mesh;
  };
  // The pilot lies under the wings, head first.
  const trunk = new THREE.SphereGeometry(0.42, 8, 6);
  trunk.scale(1, 0.85, 3);
  lump(trunk, '#24123f', 0, -0.25, 0.2);
  lump(new THREE.SphereGeometry(0.36, 8, 6), '#ffd21f', 0, -0.1, -1.35);
  const keel = new THREE.BoxGeometry(0.14, 0.14, 3.6);
  lump(keel, '#24123f', 0, 0.45, 0.3);
  group.add(body);

  let wings = null;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  group.add(mesh);
  const trails = [0, 1].map(() => ribbon(THREE, look, scene, { length: 34, colour: '#ffffff', wide: 0.13, clear: true }));
  const tails = [0, 1].map(() => ribbon(THREE, look, scene, { length: 9, colour: '#f0147d', wide: 0.13, clear: false }));

  // A paper lantern on a cord, with a dark cap and foot.
  const lantern = new THREE.Group();
  body.add(lantern);
  const hang = (geometry, colour, y) => lantern.add(lump(geometry, colour, 0, y, 1.6));
  hang(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 4), '#24123f', -0.75);
  hang(new THREE.CylinderGeometry(0.28, 0.4, 0.16, 7), '#24123f', -1.3);
  const paper = new THREE.SphereGeometry(0.62, 7, 5);
  hang(paper, '#ffffff', -1.85);
  paper.attributes.color.array.forEach((_, i, a) => (a[i] = [1.7, 0.75, 0.2][i % 3]));
  hang(new THREE.CylinderGeometry(0.38, 0.28, 0.16, 7), '#24123f', -2.4);

  // A dark shape under it on the sea or the ground, by which its height is read.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20),
    new THREE.ShaderMaterial({
      uniforms: { strong: { value: 0 } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -40,
      vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float strong; varying vec2 vAt; void main() { gl_FragColor = vec4(0.07, 0.03, 0.22, strong * smoothstep(1.0, 0.7, length(vAt))); }`,
    }),
  );
  shadow.frustumCulled = false;
  scene.add(shadow);

  let tuck = 0;
  let flex = 0.2;
  let time = 0;
  let dressed = '';
  const tip = new THREE.Vector3();
  const flat = new THREE.Vector3();
  const face = new THREE.Vector3(0, 0, 1);

  return {
    group,
    dress(name, sail) {
      if (dressed === name + sail) return;
      dressed = name + sail;
      wings?.geometry.dispose();
      wings = cloth(THREE, name, sail);
      mesh.geometry = wings.geometry;
      tails[0].tint.set((SAILS[sail] ?? SAILS.plain).dye[1]);
      tails[1].tint.set((SAILS[sail] ?? SAILS.plain).dye[2]);
    },
    /** Forgets where it has been, as when a flight begins. */
    fresh() {
      for (const r of [...trails, ...tails]) r.clear();
    },
    pose(f, ground, slope, dt) {
      time += dt;
      const fast = Math.max(0, Math.min(1, (f.v - 30) / 36));
      const want = Math.max(0, Math.min(1, fast * 0.75 + Math.max(0, -f.climb - 0.15) * 0.9));
      tuck += (want - tuck) * Math.min(1, dt * 7);
      const bend = 0.15 + (f.load - 1) * 0.42 + (1 - fast) * 0.12 + Math.sin(time * 2.1) * 0.03 + Math.sin(time * 23) * 0.03 * fast;
      flex += (bend - flex) * Math.min(1, dt * 11);
      wings.pose(tuck, flex, f.bank * 0.35);
      group.position.set(f.x, f.y, -f.s);
      // In a dive it is drawn flatter than it falls, so that its back is seen and not its edge.
      group.rotation.set(f.climb * (f.climb < 0 ? 0.38 : 0.85) + Math.min(0.2, Math.max(0, (24 - f.v) * 0.02)), -f.head, -f.bank);
      group.updateMatrixWorld();
      lantern.visible = f.lantern;
      const strong = Math.max(0, Math.min(1, (f.v - 34) / 30)) * 0.6 + Math.max(0, f.load - 1.35) * 0.45;
      wings.tips.forEach((t, i) => {
        tip.set(...t).applyMatrix4(group.matrixWorld);
        trails[i].add(tip.x, tip.y, tip.z, Math.min(0.85, strong), dt, 0.028);
        tip.set((i - 0.5) * 0.7, 0.3 + Math.sin(time * 9 + i * 2) * 0.12, 3.6).applyMatrix4(group.matrixWorld);
        tails[i].add(tip.x + Math.sin(time * 7 + i) * 0.12, tip.y, tip.z, 1, dt, 0.022);
      });
      const over = Math.max(0, f.y - ground);
      shadow.visible = over < 170;
      const wide = 5.4 + over * 0.03;
      shadow.scale.set(wide, wide * 0.42, 1);
      shadow.position.set(f.x, ground + 0.35, -f.s);
      shadow.quaternion.setFromUnitVectors(face, flat.set(-slope[0], 1, slope[1]).normalize());
      shadow.material.uniforms.strong.value = 0.62 * (1 - over / 170);
    },
    dispose() {
      for (const r of [...trails, ...tails]) r.dispose();
      scene.remove(group, shadow);
      wings?.geometry.dispose();
      body.traverse((part) => part.geometry?.dispose());
      shadow.geometry.dispose();
      shadow.material.dispose();
      material.dispose();
    },
  };
}
