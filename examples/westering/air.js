// What the air carries, drawn from the same numbers that move the glider: clouds and the light that climbs under them, gulls,
// rain, streaks of wind, sparks, hoops, and the lines others flew to.
import { smooth, stream } from './islands.js';
import { HOOP } from './flight.js';
import { SKY, solid } from './look.js';
import { SIGNS, cloth } from './craft.js';

const AHEAD = 5; // how many islands on the air is drawn

/** Many of one small shape in one call, each with a few numbers of its own. */
function many(THREE, shape, most, fields, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = shape.index;
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
  const data = {};
  for (const [name, size] of Object.entries(fields)) {
    data[name] = new Float32Array(most * size);
    g.setAttribute(name, new THREE.InstancedBufferAttribute(data[name], size).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    data,
    most,
    set count(n) {
      g.instanceCount = Math.min(most, n);
    },
    changed: () => Object.keys(fields).forEach((name) => (g.attributes[name].needsUpdate = true)),
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}

export function createAir(THREE, scene, look, chain) {
  const { uniforms } = look;
  const own = { ...uniforms, warmth: { value: 1 }, level: { value: 0 } };
  const quad = new THREE.PlaneGeometry(1, 1);

  // ---- rising light: short strokes that climb each column as fast as its air does ----
  const motes = many(THREE, quad, 560, { column: 4, one: 4 }, new THREE.ShaderMaterial({
    uniforms: own,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 column; // x, s, radius, top
      attribute vec4 one; // angle, distance out, start, speed: below 0 in a volcano's column
      uniform float time;
      uniform float warmth;
      varying vec2 vUv;
      varying float vStrong;
      varying float vHot;
      void main() {
        vUv = uv;
        vHot = one.w < 0.0 ? 1.0 : 0.0;
        float up = abs(one.w) * mix(warmth, 1.0, vHot);
        float t = fract(one.z + time * up / column.w);
        float turn = one.x + t * 4.0;
        float r = column.z * one.y * (0.75 + t * 0.35);
        vec3 at = vec3(column.x + cos(turn) * r, t * column.w, -column.y + sin(turn) * r);
        float d = length(at - cameraPosition);
        vec3 side = normalize(vec3(at.z - cameraPosition.z, 0.0, cameraPosition.x - at.x));
        float wide = 2.4 + d * 0.011;
        at += side * position.x * wide + vec3(0.0, position.y * wide * 1.1, 0.0);
        vStrong = sin(t * 3.1416) * (0.35 + 0.65 * warmth) * smoothstep(18.0, 95.0, d) * smoothstep(2100.0, 900.0, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 band[7];
      varying vec2 vUv;
      varying float vStrong;
      varying float vHot;
      void main() {
        // An arrowhead that points up, so that a still picture says it too: rain is lines.
        float y = vUv.y + abs(vUv.x - 0.5) * 0.9;
        float side = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
        float a = smoothstep(0.62, 0.68, y) * smoothstep(1.0, 0.94, y) * side;
        // Edged below in ink, so that it is read on a yellow sky too.
        float edge = smoothstep(0.48, 0.52, y) * smoothstep(0.7, 0.64, y) * side;
        vec3 c = mix(vec3(1.0, 0.98, 0.82), vec3(1.0, 0.66, 0.22), vHot);
        gl_FragColor = vec4(mix(vec3(0.3, 0.12, 0.5), c, a), max(a * 0.95, edge * 0.6) * vStrong);
      }`,
  }));

  // ---- gulls, which circle where the air rises ----
  const wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, -1.3, 0, 0, 0, 0, 0.45, -1.3, 0, 0, -2.9, 0, 0.75, -1.1, 0, 0.45, 0, 0, -0.5, 0, 0, 0.45, 1.3, 0, 0, 1.3, 0, 0, 1.1, 0, 0.45, 2.9, 0, 0.75], 3));
  const gulls = many(THREE, wing, 70, { column: 4, one: 4 }, new THREE.ShaderMaterial({
    uniforms: uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 column; // x, s, radius, height
      attribute vec4 one; // angle, distance out, beat, way round
      uniform float time;
      varying vec3 vAt;
      void main() {
        float turn = one.x + time * one.w * 14.0 / (column.z * one.y);
        float r = column.z * one.y;
        float beat = sin(time * 7.0 + one.z * 9.0) * smoothstep(0.2, 0.9, sin(time * 0.5 + one.z * 6.0));
        vec3 p = position * 2.1;
        p.y += abs(p.x) * (0.1 + beat * 0.22);
        // Turned the way it flies, and leaning in.
        float lean = 0.3 * one.w;
        p.xy = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * p.xy;
        float a = one.w > 0.0 ? turn + 3.1416 : turn;
        vec3 q = vec3(cos(a) * p.x - sin(a) * p.z, p.y, sin(a) * p.x + cos(a) * p.z);
        vec4 at = vec4(column.x + cos(turn) * r + q.x, column.w + sin(time * 0.3 + one.z * 6.0) * 12.0 + q.y, -column.y + sin(turn) * r + q.z, 1.0);
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      ${SKY}
      uniform float dark;
      varying vec3 vAt;
      void main() { gl_FragColor = vec4(far(vec3(1.0, 0.98, 0.95) * (1.0 - dark * 0.5), vAt), 1.0); }`,
  }));

  // ---- clouds ----
  const puffs = [];
  for (const [x, y, z, r] of [[0, 0.32, 0, 0.62], [-0.62, 0.16, 0.08, 0.42], [0.6, 0.18, -0.06, 0.46], [0.22, 0.2, 0.42, 0.4], [-0.3, 0.24, -0.38, 0.42], [-1, 0.05, 0, 0.26], [1.02, 0.06, 0.04, 0.27]]) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate(x, y, z);
    puffs.push(...g.attributes.position.array);
  }
  // Flat below, as a cloud is where its air turns to mist.
  for (let i = 1; i < puffs.length; i += 3) puffs[i] = Math.max(0, puffs[i]);
  const puff = new THREE.BufferGeometry();
  puff.setAttribute('position', new THREE.Float32BufferAttribute(puffs, 3));
  puff.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(puffs.length).fill(1), 3));
  const clouds = new THREE.InstancedMesh(puff, solid(THREE, look, { cloud: true }), 60);
  clouds.frustumCulled = false;

  // ---- rain ----
  const curtain = new THREE.CylinderGeometry(1, 0.86, 1, 18, 1, true);
  curtain.translate(0, 0.5, 0);
  const rainy = new THREE.ShaderMaterial({
    uniforms: uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying vec3 vAt; void main() { vUv = uv; vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: `
      ${SKY}
      uniform float time;
      varying vec2 vUv;
      varying vec3 vAt;
      void main() {
        float k = floor(vUv.x * 260.0 + vUv.y * 7.0);
        float r = fract(sin(k * 78.2) * 4375.8);
        float fall = fract(vUv.y * 5.0 + time * (1.6 + r) + r * 7.0);
        float across = abs(fract(vUv.x * 260.0 + vUv.y * 7.0) - 0.5);
        float drop = smoothstep(0.35, 0.6, fall) * smoothstep(1.0, 0.7, fall) * step(0.45, r) * smoothstep(0.34, 0.16, across);
        float near = smoothstep(15.0, 90.0, length(vAt - cameraPosition));
        // Each fall ends at a height of its own, so that the curtain is ragged below.
        float foot = smoothstep(0.0, 0.35, vUv.y + drop * 0.12);
        vec3 c = far(mix(vec3(0.3, 0.2, 0.7), vec3(0.75, 0.88, 1.0), drop), vAt);
        gl_FragColor = vec4(c, (0.12 + 0.34 * vUv.y + drop * 0.5) * foot * near * smoothstep(2400.0, 1200.0, length(vAt - cameraPosition)));
      }`,
  });
  const rains = Array.from({ length: 3 }, () => {
    const mesh = new THREE.Mesh(curtain, rainy);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return mesh;
  });

  // ---- whales, which breathe out high and warm ----
  const whaleWorks = solid(THREE, look, { side: THREE.DoubleSide });
  const hide = new THREE.BufferGeometry();
  {
    const at = [];
    const skin = [];
    const add = (shape, x, y, z, ...colour) => {
      const g = shape.index ? shape.toNonIndexed() : shape;
      g.translate(x, y, z);
      at.push(...g.attributes.position.array);
      for (let i = 0; i < g.attributes.position.count; i++) skin.push(...colour);
    };
    const back = new THREE.SphereGeometry(1, 10, 7);
    back.scale(8, 7, 21);
    add(back, 0, -1.5, 0, 0.16, 0.3, 0.98);
    const jaw = new THREE.SphereGeometry(1, 8, 5);
    jaw.scale(7.4, 4, 13);
    add(jaw, 0, -1.6, -9.5, 0.98, 0.9, 0.95);
    // The tail lifted behind it, and the breath over its head.
    const flukes = new THREE.BufferGeometry();
    flukes.setAttribute('position', new THREE.Float32BufferAttribute([0, 8, 25, 0, 11, 29, -13, 15, 31, 0, 8, 25, 13, 15, 31, 0, 11, 29], 3));
    add(flukes, 0, 0, 0, 0.12, 0.2, 0.8);
    const stock = new THREE.CylinderGeometry(0.9, 4, 17, 6);
    stock.rotateX(0.85);
    add(stock, 0, 4, 19, 0.12, 0.2, 0.8);
    const stem = new THREE.CylinderGeometry(1.6, 0.6, 15, 6, 1, true);
    add(stem, 0, 12, -10, 0.98, 0.98, 0.98);
    for (const [x, y, z, r] of [[0, 21, -10, 3.4], [-4, 19, -10, 2.4], [4, 19, -10, 2.4], [-7, 15.5, -10, 1.6], [7, 15.5, -10, 1.6]]) add(new THREE.IcosahedronGeometry(r, 0), x, y, z, 0.98, 0.98, 0.98);
    hide.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    hide.setAttribute('color', new THREE.Float32BufferAttribute(skin, 3));
  }
  const whales = Array.from({ length: AHEAD + 2 }, () => {
    const mesh = new THREE.Mesh(hide, whaleWorks);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });

  // ---- wind: strokes that go where the air goes ----
  const STREAKS = 90;
  const streaks = many(THREE, quad, STREAKS, { at: 3, along: 3, heat: 2 }, new THREE.ShaderMaterial({
    uniforms: uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 at;
      attribute vec3 along;
      attribute vec2 heat; // how it rises, from -1 to 1, and how clear it is
      varying vec2 vUv;
      varying vec2 vHeat;
      void main() {
        vUv = uv;
        vHeat = heat;
        vec3 to = at - cameraPosition;
        vec3 side = normalize(cross(along, to));
        vec3 p = at + along * position.y + side * position.x * (0.22 + length(to) * 0.0022) * (1.0 + abs(heat.x) * 0.9);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec2 vHeat;
      void main() {
        vec3 c = mix(vec3(1.0), vHeat.x > 0.0 ? vec3(1.0, 0.9, 0.35) : vec3(0.27, 0.1, 0.62), smoothstep(0.12, 0.5, abs(vHeat.x)));
        float a = sin(vUv.y * 3.1416) * smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        gl_FragColor = vec4(c, a * vHeat.y);
      }`,
  }));
  const winds = Array.from({ length: STREAKS }, () => ({ x: 0, y: 0, s: 0, life: 0, whole: 1 }));
  const chance = stream(7); // only for where strokes are drawn: nothing of the flight hangs on it
  let blowing = STREAKS;

  // ---- sparks, and the ring one leaves ----
  const sparks = many(THREE, quad, 220, { at: 3, one: 2 }, new THREE.ShaderMaterial({
    uniforms: own,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 at;
      attribute vec2 one; // its place in the string, and its size: 0 once taken
      uniform float time;
      uniform float level;
      varying vec2 vUv;
      varying float vLevel;
      void main() {
        vUv = position.xy * 2.0;
        // White and larger at the glider's own height, amber above it and below.
        vLevel = smoothstep(26.0, 9.0, abs(at.y - level));
        vec4 p = viewMatrix * vec4(at, 1.0);
        float beat = 1.0 + 0.35 * pow(max(0.0, sin(time * 5.0 - one.x * 0.75)), 6.0);
        p.xy += position.xy * one.y * beat * (5.6 + vLevel * 2.4 + max(0.0, -p.z - 60.0) * 0.016) * smoothstep(1900.0, 1100.0, -p.z);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vLevel;
      void main() {
        vec2 q = abs(vUv);
        float reach = pow(q.x, 0.62) + pow(q.y, 0.62);
        float star = smoothstep(0.72, 0.64, reach);
        // Edged in ink, or it is lost in the sun's road.
        float ink = smoothstep(0.98, 0.9, reach);
        float glow = max(0.0, 1.0 - length(vUv));
        vec3 c = mix(vec3(0.3, 0.07, 0.4), mix(vec3(1.0, 0.7, 0.05), vec3(1.0, 1.0, 0.94), vLevel), star);
        gl_FragColor = vec4(mix(vec3(1.0, 0.8, 0.2), c, ink), max(ink, glow * glow * 0.5));
      }`,
  }));
  const rings = many(THREE, quad, 14, { at: 3, one: 3 }, new THREE.ShaderMaterial({
    uniforms: uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      attribute vec3 at;
      attribute vec3 one; // when, how large, and white water at 1
      uniform float time;
      varying vec2 vUv;
      varying float vAge;
      varying float vWet;
      void main() {
        vUv = position.xy * 2.0;
        vAge = (time - one.x) / 0.55;
        vWet = one.z;
        vec4 p = viewMatrix * vec4(at, 1.0);
        p.xy += position.xy * vec2(1.0, mix(1.0, 0.3, one.z)) * one.y * (0.3 + 1.7 * sqrt(clamp(vAge, 0.0, 1.0)));
        gl_Position = vAge < 0.0 || vAge > 1.0 ? vec4(2.0) : projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vAge;
      varying float vWet;
      void main() {
        float d = length(vUv);
        float a = smoothstep(1.0, 0.94, d) * smoothstep(0.55 + vAge * 0.35, 0.8 + vAge * 0.14, d);
        gl_FragColor = vec4(mix(vec3(1.0, 0.86, 0.3), vec3(1.0), vWet), a * (1.0 - vAge));
      }`,
  }));
  rings.count = 14;
  rings.data.one.fill(-10);
  let ring = 0;

  for (const m of [motes, gulls, streaks, sparks, rings]) scene.add(m.mesh);
  motes.mesh.renderOrder = 4;
  streaks.mesh.renderOrder = 5;
  sparks.mesh.renderOrder = 6;
  rings.mesh.renderOrder = 7;
  scene.add(clouds);

  // ---- hoops ----
  const hoops = [];
  const hoopShape = new THREE.TorusGeometry(HOOP - 4, 1.2, 5, 28);
  const hoopWorks = solid(THREE, look, { side: THREE.DoubleSide });
  function hoop(name, x, y, s) {
    const group = new THREE.Group();
    group.position.set(x, y, -s);
    const c = new THREE.Color(SIGNS[name]);
    const shape = hoopShape.clone();
    const n = shape.attributes.position.count;
    const colour = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const stripe = Math.floor((i % 29) / 2) % 2;
      colour.set(stripe ? [1.25, 1.25, 1.25] : [c.r * 1.02 + 0.03, c.g * 1.02 + 0.03, c.b * 1.02 + 0.03], i * 3);
    }
    shape.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    group.add(new THREE.Mesh(shape, hoopWorks));
    // Its wings hang in the middle, seen from above, as a sign.
    const sign = cloth(THREE, name, 'plain');
    const tint = sign.geometry.attributes.color.array;
    for (let i = 0; i < tint.length; i += 3) tint.set([c.r + 0.35, c.g + 0.35, c.b + 0.35], i);
    const bird = new THREE.Mesh(sign.geometry, hoopWorks);
    bird.rotation.x = 1.25;
    bird.scale.setScalar(2.1);
    group.add(bird);
    scene.add(group);
    return { group, bird, shape, sign: sign.geometry, s };
  }

  // ---- the lines others flew to ----
  let lines = [];
  const flagShape = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 14, 0, 0.5, 14, 0, 0, 0, 0, 0.5, 14, 0, 0.5, 0, 0, 0.5, 14, 0, 9, 11.4, 0, 0.5, 8.8, 0], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(1), 3));
    return g;
  })();
  const flagWorks = solid(THREE, look, { side: THREE.DoubleSide });
  function words(text, colour) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const g = canvas.getContext('2d');
    g.font = '800 52px system-ui, sans-serif';
    let name = text;
    while (g.measureText(name).width > 450 && name.length > 2) name = `${name.slice(0, -2).trimEnd()}…`;
    const w = g.measureText(name).width + 48;
    g.fillStyle = colour;
    g.beginPath();
    g.roundRect(256 - w / 2, 6, w, 84, 10);
    g.fill();
    g.fillStyle = '#24123f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, 256, 51);
    const map = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, transparent: true }));
    sprite.scale.set(84, 15.75, 1);
    sprite.renderOrder = 8;
    return sprite;
  }
  function line({ far, name, colour }) {
    const group = new THREE.Group();
    const middle = chain.middle(far);
    const flags = new THREE.InstancedMesh(flagShape, flagWorks, 13);
    const m = new THREE.Matrix4();
    const c = new THREE.Color(colour);
    for (let i = 0; i < 13; i++) {
      const x = middle + (i - 6) * 42;
      m.makeTranslation(x, Math.max(0, chain.ground(x, far)) + 0.5, -far);
      flags.setMatrixAt(i, m);
      flags.setColorAt(i, c);
    }
    flags.frustumCulled = false;
    const sign = words(name, colour);
    sign.position.set(middle, Math.max(0, chain.ground(middle, far)) + 46, -far);
    group.add(flags, sign);
    scene.add(group);
    return { far, group, flags, sign };
  }
  const unline = (l) => {
    scene.remove(l.group);
    l.flags.dispose();
    l.sign.material.map.dispose();
    l.sign.material.dispose();
  };

  let here = -1;
  /** @type {{ id: number, k: number }[]} The sparks drawn, by the number a flight keeps of each. */
  let shown = [];

  /** Lays out what stands still, when the flight comes to another island. */
  function layOut(i) {
    here = i;
    const from = Math.max(0, i - 1);
    let m = 0;
    let g = 0;
    let c = 0;
    let rain = 0;
    let pod = 0;
    for (const mesh of whales) mesh.visible = false;
    shown = [];
    const place = new THREE.Matrix4();
    const tint = new THREE.Color();
    for (const mesh of rains) mesh.visible = false;
    for (const h of hoops.splice(0)) {
      scene.remove(h.group);
      h.shape.dispose();
      h.sign.dispose();
    }
    const cloud = (x, y, s, size, high, colour) => {
      if (c >= 60) return;
      place.makeScale(size, high, size * 0.8).setPosition(x, y, -s);
      clouds.setMatrixAt(c, place);
      clouds.setColorAt(c++, tint.set(colour));
    };
    for (let k = from; k <= i + AHEAD; k++) {
      const island = chain.at(k);
      const r = stream(island.seed + 5);
      for (const w of island.warm) {
        const count = Math.min(20, Math.round(w.up * 1.3));
        for (let n = 0; n < count && m < motes.most; n++, m++) {
          motes.data.column.set([w.x, w.s, w.r, w.top], m * 4);
          motes.data.one.set([r() * 6.28, Math.sqrt(r.in(0.02, 1)), r(), w.vent ? -w.up : w.up], m * 4);
        }
        if (w.whale) {
          if (pod < whales.length) {
            const whale = whales[pod++];
            whale.visible = true;
            whale.position.set(w.x, 0, -w.s);
            // Side on, as a whale is known.
            whale.rotation.y = r.side() * 1.57 + r.in(-0.5, 0.5);
          }
          continue;
        }
        cloud(w.x, w.top - 6, w.s, w.r * (w.vent ? 1.5 : 1.15 + w.up * 0.03), w.r * (w.vent ? 1.3 : 0.75), w.vent ? '#ff8f7a' : '#fffdf6');
        if (!w.vent)
          for (let n = 0; n < 5 && g < gulls.most; n++, g++) {
            gulls.data.column.set([w.x, w.s, w.r, r.in(50, w.top - 40)], g * 4);
            gulls.data.one.set([r() * 6.28, r.in(0.45, 0.85), r(), w.x > island.x ? 1 : -1], g * 4);
          }
      }
      for (let n = 0; n < 3; n++) cloud(island.x + r.side() * r.in(480, 1300), r.in(170, 460), island.s + r.in(-500, 500), r.in(90, 190), r.in(40, 80), '#ffeef4');
      if (island.rain && rain < 3) {
        const w = island.rain;
        cloud(w.x, 205, w.s, w.r * 1.35, w.r * 0.7, '#6a4fc4');
        const mesh = rains[rain++];
        mesh.visible = true;
        mesh.position.set(w.x, 0, -w.s);
        mesh.scale.set(w.r, 212, w.r);
      }
      island.strings.forEach((string, j) =>
        string.sparks.forEach((p, n) => {
          if (shown.length >= sparks.most) return;
          const at = shown.length;
          sparks.data.at.set([p.x, chain.sparkY(p), -p.s], at * 3);
          sparks.data.one.set([n, 1], at * 2);
          shown.push({ id: k * 1000 + j * 100 + n, k: at });
        }),
      );
      if (island.gate) island.gate.at.forEach((x, n) => hoops.push(hoop(island.gate.wings[n], x, island.gate.y, island.gate.s)));
    }
    motes.count = m;
    gulls.count = g;
    clouds.count = c;
    clouds.instanceMatrix.needsUpdate = true;
    clouds.instanceColor.needsUpdate = true;
    sparks.count = shown.length;
    for (const x of [motes, gulls, sparks]) x.changed();
  }

  const wind = { x: 0, y: 0, s: 0, warm: 0, rain: 0 };
  let taken = -1;
  return {
    /** The lines to draw: `{ far, name, colour }`, a distance in metres and whose it is. */
    set lines(next) {
      lines.forEach(unline);
      lines = next.map(line);
    },
    set few(part) {
      blowing = Math.round(STREAKS * part);
    },
    burst(x, y, s, size, wet = false) {
      rings.data.at.set([x, y, -s], ring * 3);
      rings.data.one.set([uniforms.time.value, size, wet ? 1 : 0], ring * 3);
      ring = (ring + 1) % 14;
      rings.changed();
    },
    draw(f, sun, dt) {
      const i = chain.near(f.s).i;
      const fresh = i !== here;
      if (fresh) layOut(i);
      if (fresh || f.taken.length !== taken) {
        taken = f.taken.length;
        for (const { id, k } of shown) sparks.data.one[k * 2 + 1] = f.taken.includes(id) ? 0 : 1;
        sparks.changed();
      }
      own.warmth.value = 0.2 + 0.8 * smooth(0, 0.45, sun);
      own.level.value = f.y;
      const time = uniforms.time.value;
      for (const h of hoops) {
        h.bird.rotation.z = Math.sin(time * 1.6 + h.s) * 0.25;
        h.group.visible = h.s > f.s - 40;
      }
      whales.forEach((w, n) => (w.position.y = Math.sin(time * 0.8 + n * 2) * 0.7));
      for (const l of lines) {
        l.group.visible = l.far > f.s - 60 && l.far < f.s + 1700;
        l.sign.material.opacity = Math.max(0, Math.min(1, (l.far - f.s - 70) / 90));
      }
      // Strokes of wind near the glider: each starts somewhere ahead, goes with the air for a second or two and fades.
      const quick = Math.max(0, f.v - 38) * 0.02;
      for (let n = 0; n < blowing; n++) {
        const w = winds[n];
        w.life -= dt;
        if (w.life <= 0 || w.s < f.s - 25) {
          w.whole = w.life = 0.9 + chance() * 1.1;
          w.s = f.s + 25 + chance() * 230;
          w.x = f.x + Math.sin(f.head) * (w.s - f.s) + (chance() - 0.5) * (50 + (w.s - f.s) * 0.75);
          w.y = Math.max(Math.max(0, chain.ground(w.x, w.s)) + 3 + chance() * 12, f.y + (chance() - 0.52) * (50 + (w.s - f.s) * 0.45));
        }
        chain.air(w.x, w.y, w.s, sun, wind);
        w.x += wind.x * dt;
        w.y += wind.y * dt;
        w.s += wind.s * dt;
        const t = w.life / w.whole;
        streaks.data.at.set([w.x, w.y, -w.s], n * 3);
        streaks.data.along.set([wind.x * 0.7 - Math.sin(f.head) * f.v * quick * 0.3, wind.y * 0.9 - Math.sin(f.climb) * f.v * quick * 0.3, -wind.s * 0.7 + f.v * quick * 0.3], n * 3);
        streaks.data.heat.set([Math.max(-1, Math.min(1, wind.y / 9)), Math.min(1, t * 4) * Math.min(1, (1 - t) * 4) * Math.min(0.85, 0.28 + Math.abs(wind.y) * 0.07 + quick * 0.3)], n * 2);
      }
      streaks.count = blowing;
      streaks.changed();
    },
    dispose() {
      lines.forEach(unline);
      for (const m of [motes, gulls, streaks, sparks, rings]) {
        scene.remove(m.mesh);
        m.dispose();
      }
      for (const h of hoops) {
        scene.remove(h.group);
        h.shape.dispose();
        h.sign.dispose();
      }
      for (const m of [...rains, ...whales]) scene.remove(m);
      scene.remove(clouds);
      clouds.dispose();
      for (const x of [puff, hide, whaleWorks, clouds.material, curtain, rainy, hoopShape, hoopWorks, flagShape, flagWorks, quad, wing]) x.dispose();
    },
  };
}
