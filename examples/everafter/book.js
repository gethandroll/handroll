// The book on the quilt, drawn with three.js. Every card of a spread is cut into one mesh, and the vertex shader does what
// paper does: a card stands on its fold, lies down as its page closes, and goes with the page as the page turns and bends.
// So a turn costs two draws a spread, whatever is on the page, and a card that crosses the spine creases where the book does.
import * as T from '/_handroll/lib/three@0.187.0/index.js';
import { bounds, move, stream } from './paper.js';

const W = 4.35; // a page's width
const D = 5.7; // its depth
const STEP = 0.042; // one thickness of card
const SHARP = [1, 0.75, 0.55]; // how much of the screen's sharpness is drawn, from the most
const REST = 24; // seconds after the last touch before the picture settles and the drawing stops

const SCHEME = {
  light: { quilt: ['#b4d5cd', '#a3cbc8', '#c2dbd0', '#98c3c6', '#bcd5bd', '#a9cbd2'], room: '#e4f0ea', thread: '#ffffff', stitch: '#3f7f8a', key: '#fff1d8', keyPower: 400, sky: '#ffffff', earth: '#c9dedd', fill: 2.05, glow: 0.85, lamp: 5 },
  dark: { quilt: ['#1c3c4d', '#234c59', '#183347', '#2a5558', '#1f3a56', '#2d5068'], room: '#16293f', thread: '#8fb7bd', stitch: '#8fb7bd', key: '#ffd9ae', keyPower: 470, sky: '#8fb2f5', earth: '#232a44', fill: 1.25, glow: 1, lamp: 13 },
};

const PAPER_GLSL = /* glsl */ `
  attribute vec4 aFold; // the depth of the fold, when it rises, how far the card is lifted when it lies flat, 1 if it is new
  attribute vec4 aSway; // where it turns about (x, y), how much, and when
  attribute vec3 aDrift; // from side to side, up and down, and falling
  uniform float uOpen, uNew, uTime, uCalm;
  uniform vec2 uLeft, uRight;
  void fold(inout vec3 p, inout vec3 n) {
    float s = sin(uTime * 0.9 + aSway.w) * uCalm;
    float t = aSway.z * s;
    vec2 q = p.xy - aSway.xy;
    p.xy = aSway.xy + mat2(cos(t), sin(t), -sin(t), cos(t)) * q;
    n.xy = mat2(cos(t), sin(t), -sin(t), cos(t)) * n.xy;
    p.x += aDrift.x * s;
    p.y += aDrift.y * sin(uTime * 1.3 + aSway.w * 1.7) * uCalm;
    if (aDrift.z != 0.0) p.y += mod(aSway.y - 0.3 - uTime * aDrift.z, 3.7) + 0.3 - aSway.y;
    float open = min(uOpen, mix(1.0, uNew, aFold.w));
    float o = clamp(open * 1.5 - aFold.y, 0.0, 1.0);
    float e = 1.0 + 2.1 * pow(o - 1.0, 3.0) + 1.1 * pow(o - 1.0, 2.0);
    float a = (1.0 - e) * 1.5707963;
    float ca = cos(a), sa = sin(a);
    float dz = (p.z - aFold.x) * mix(1.0, 0.1, clamp(sa, 0.0, 1.0)); // a shut card is pressed flat
    p = vec3(p.x, p.y * ca - dz * sa + aFold.z * clamp(sa, 0.0, 1.0), aFold.x + p.y * sa + dz * ca);
    n = vec3(n.x, n.y * ca - n.z * sa, n.y * sa + n.z * ca);
    float side = p.x < 0.0 ? -1.0 : 1.0;
    vec2 page = p.x < 0.0 ? uLeft : uRight;
    float x = abs(p.x);
    float th = page.x + page.y * x;
    vec2 at = abs(page.y) < 0.001 ? x * vec2(cos(page.x), sin(page.x)) : vec2(sin(th) - sin(page.x), cos(page.x) - cos(th)) / page.y;
    vec2 up = vec2(-sin(th), cos(th));
    vec2 out2 = at + up * p.y;
    p.xy = vec2(side * out2.x, out2.y);
    vec2 m = vec2(side * n.x, n.y);
    m = m.x * vec2(cos(th), sin(th)) + m.y * up;
    n.xy = vec2(side * m.x, m.y);
  }`;

/** A card's outline as three.js shapes: the sheet, with its holes. */
function shapeOf(d) {
  const [sheet, ...holes] = d.split('|');
  const trace = (into, path) => {
    const k = path.match(/[MLCQZ]|-?[\d.]+/g);
    let i = 0;
    let op = 'M';
    const v = () => +k[i++];
    while (i < k.length) {
      if (/[A-Z]/.test(k[i])) op = k[i++];
      if (op === 'M') into.moveTo(v(), v());
      else if (op === 'L') into.lineTo(v(), v());
      else if (op === 'C') into.bezierCurveTo(v(), v(), v(), v(), v(), v());
      else if (op === 'Q') into.quadraticCurveTo(v(), v(), v(), v());
      else into.closePath();
    }
    return into;
  };
  const shape = trace(new T.Shape(), sheet);
  shape.holes = holes.map((h) => trace(new T.Path(), h));
  return shape;
}

const EDGE = new T.Color('#fff8ea');

/** Cuts every triangle that crosses one of the lines x = 0, ±0.7, ±1.4..., so a card can crease at the spine and bend with a page. */
function creased(tri, out) {
  const [lo, hi] = [Math.min(tri[0][0], tri[1][0], tri[2][0]), Math.max(tri[0][0], tri[1][0], tri[2][0])];
  const line = (Math.floor(lo / 0.7 + 1e-6) + 1) * 0.7;
  if (line >= hi - 1e-6) return void out.push(tri);
  const mid = (p, q) => {
    const t = (line - p[0]) / (q[0] - p[0]);
    return p.map((v, i) => (i ? v + (q[i] - v) * t : line));
  };
  const [near, far] = [[], []];
  for (let i = 0; i < 3; i++) {
    const [p, q] = [tri[i], tri[(i + 1) % 3]];
    if (p[0] <= line) near.push(p);
    if (p[0] >= line) far.push(p);
    if ((p[0] < line && q[0] > line) || (p[0] > line && q[0] < line)) {
      const m = mid(p, q);
      near.push(m);
      far.push(m);
    }
  }
  for (let i = 1; i + 1 < near.length; i++) out.push([near[0], near[i], near[i + 1]]);
  for (let i = 1; i + 1 < far.length; i++) creased([far[0], far[i], far[i + 1]], out);
}

/** One mesh's worth of cards. `fresh(part)` says which are new to a spread that is already standing. */
function cardsOf(parts, fresh = () => false, veil = false) {
  const list = { position: [], normal: [], uv: [], color: [], aGlow: [], aFold: [], aSway: [], aDrift: [] };
  const c = new T.Color();
  const back = new T.Color();
  for (const [order, part] of parts.entries()) {
    const { x, y, z, size, flip, delay = 0, fall = 0 } = part;
    const m = part.move ?? {};
    const deep = Math.max(...part.layers.map((l) => l.z)) * STEP + 0.05;
    const foldAt = [z, delay, deep * 0.1 + 0.006 * (order % 24), fresh(part) ? 1 : 0];
    const swayAt = [x, y + (m.pivot ?? 0) * size, m.turn ?? 0, m.phase ?? 0];
    const driftAt = [m.slide ?? 0, m.bob ?? 0, fall];
    for (const l of part.layers) {
      if (!!l.veil !== veil) continue;
      const d = move(l.d, x, y, flip ? -size : size, 0, size);
      const [left, , right] = bounds(d);
      const depth = l.thin ? 0.014 : STEP * 0.92;
      const geometry = new T.ExtrudeGeometry(shapeOf(d), { depth, bevelEnabled: false, curveSegments: right - left > 3 ? 9 : right - left > 0.35 ? 7 : 4 });
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      const [p, n] = [g.attributes.position.array, g.attributes.normal.array];
      c.set(l.colour);
      back.set(l.colour).lerp(EDGE, 0.22);
      const z0 = z + l.z * STEP;
      for (let i = 0; i < p.length; i += 9) {
        const nz = n[i + 2];
        const tint = nz > 0.5 ? c : nz < -0.5 ? back : EDGE;
        // The far side of a thin sheet glued to another is never seen.
        if (nz < -0.5 && l.thin) continue;
        const tris = [];
        creased([0, 3, 6].map((k) => [p[i + k], p[i + k + 1], p[i + k + 2] + z0]), tris);
        for (const tri of tris)
          for (const v of tri) {
            list.position.push(v[0], v[1], v[2]);
            list.normal.push(n[i], n[i + 1], n[i + 2]);
            list.uv.push(v[0] * 0.42 + l.z * 0.37, v[1] * 0.42 + order * 0.29);
            // Paper near its fold sits in the page's own shade.
            const shade = part.fall === undefined && y < 1 ? 0.8 + 0.2 * Math.min(1, v[1] / 0.75) : 1;
            list.color.push(tint.r * shade, tint.g * shade, tint.b * shade);
            list.aGlow.push(l.glow && nz > 0.5 ? l.glow : 0);
            list.aFold.push(...foldAt);
            list.aSway.push(...swayAt);
            list.aDrift.push(...driftAt);
          }
      }
      geometry.dispose();
    }
  }
  const g = new T.BufferGeometry();
  const wide = { uv: 2, aGlow: 1, aFold: 4, aSway: 4 };
  for (const [k, v] of Object.entries(list)) g.setAttribute(k, new T.Float32BufferAttribute(v, wide[k] ?? 3));
  return g;
}

function canvas(w, h, draw) {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  draw(e.getContext('2d'), w, h);
  const t = new T.CanvasTexture(e);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** What is printed on the open pages: the ground of the place, darker into the spine. */
function printed({ base, ink, print }, sharp) {
  return canvas(1536 * sharp, 1024 * sharp, (x, w, h) => {
    const r = stream(11);
    x.fillStyle = base;
    x.fillRect(0, 0, w, h);
    x.strokeStyle = x.fillStyle = ink;
    x.lineCap = 'round';
    const u = w / 1536;
    if (print === 'waves')
      for (let j = 0; j < 24; j++) {
        x.lineWidth = (j % 3 ? 5 : 8) * u;
        x.globalAlpha = j % 2 ? 0.75 : 0.45;
        x.beginPath();
        for (let a = 0; a <= w; a += 12 * u) x.lineTo(a, h * 0.03 + j * 44 * u + Math.sin(a / (46 * u) + j * 1.7) * 8 * u);
        x.stroke();
      }
    else if (print === 'grass' || print === 'leaves')
      for (let i = 0; i < 520; i++) {
        const [a, b, k] = [r() * w, r() * h, (7 + r() * 9) * u];
        x.globalAlpha = 0.25 + r() * 0.5;
        x.lineWidth = 4 * u;
        x.beginPath();
        if (print === 'grass') for (const s of [-0.5, 0, 0.5]) { x.moveTo(a, b); x.lineTo(a + s * k * 1.4, b - k * 1.5); }
        else x.ellipse(a, b, k, k * 0.45, r() * 6, 0, 7);
        if (print === 'grass') x.stroke();
        else x.fill();
      }
    else if (print === 'stones')
      for (let j = 0; j * 46 * u < h; j++)
        for (let i = -1; i * 92 * u < w; i++) {
          x.globalAlpha = 0.35 + r() * 0.5;
          x.beginPath();
          x.roundRect(i * 92 * u + (j % 2) * 46 * u + 4 * u, j * 46 * u + 4 * u, 84 * u, 38 * u, 12 * u);
          x.fill();
        }
    else if (print === 'boards')
      for (let j = 0; j * 78 * u < h; j++) {
        x.globalAlpha = 0.8;
        x.fillRect(0, j * 78 * u, w, 5 * u);
        for (let i = 0; i < 4; i++) x.fillRect((((i * 430 + (j % 3) * 170) * u) % w), j * 78 * u, 5 * u, 78 * u);
      }
    else
      for (let i = 0; i < 260; i++) {
        x.globalAlpha = 0.25 + r() * 0.5;
        x.beginPath();
        x.arc(r() * w, r() * h, (2 + r() * 7) * u, 0, 7);
        x.fill();
      }
    x.globalAlpha = 1;
    const g = x.createLinearGradient(w * 0.38, 0, w * 0.62, 0);
    g.addColorStop(0, 'rgba(12,24,50,0)');
    g.addColorStop(0.47, 'rgba(12,24,50,.34)');
    g.addColorStop(0.5, 'rgba(12,24,50,.62)');
    g.addColorStop(0.53, 'rgba(12,24,50,.34)');
    g.addColorStop(1, 'rgba(12,24,50,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    // An unprinted edge, as a page has.
    x.strokeStyle = '#fbf4e4';
    x.lineWidth = 26 * u;
    x.strokeRect(0, 0, w, h);
  });
}

/** Whether this browser can draw the book at all. */
export function canDraw() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

/**
 * The book on a canvas.
 * @param {HTMLCanvasElement} canvasEl
 * @param {{ dark: boolean, still: boolean, cover: (c: CanvasRenderingContext2D, w: number, h: number) => void }} options
 *   `still`: nothing moves by itself and a page changes at once.
 */
export function createBook(canvasEl, { dark, still, cover }) {
  const renderer = new T.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, 1, 80);
  const small = Math.min(screen.width, screen.height) < 700;
  const print = small ? 0.75 : 1;

  const grain = canvas(512, 512, (x, w) => {
    const r = stream(3);
    const image = x.createImageData(w, w);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = 236 + r() * 19;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
    x.putImageData(image, 0, 0);
    x.globalAlpha = 0.14;
    for (let i = 0; i < 500; i++) {
      x.strokeStyle = r() < 0.5 ? '#ffffff' : '#b9ad98';
      const [a, b, t] = [r() * w, r() * w, r() * 6.3];
      x.beginPath();
      x.moveTo(a, b);
      x.quadraticCurveTo(a + Math.cos(t) * 9, b + Math.sin(t) * 9, a + Math.cos(t + 0.6) * 18, b + Math.sin(t + 0.6) * 18);
      x.stroke();
    }
  });
  grain.wrapS = grain.wrapT = T.RepeatWrapping;

  // ---------- the bed ----------
  const quiltMaterial = new T.MeshLambertMaterial();
  const quiltGeometry = new T.PlaneGeometry(56, 56, 168, 168).rotateX(-Math.PI / 2);
  {
    const p = quiltGeometry.attributes.position;
    const r = stream(5);
    const tuft = Array.from({ length: 1024 }, () => 0.75 + r() * 0.5);
    for (let i = 0; i < p.count; i++) {
      const [a, b] = [p.getX(i) / 2, p.getZ(i) / 2];
      const puff = Math.sqrt(Math.abs(Math.sin(a * Math.PI) * Math.sin(b * Math.PI)));
      const k = tuft[(Math.floor(a + 14) * 31 + Math.floor(b + 14)) & 1023];
      const flat = Math.min(1, Math.max(0, Math.max(Math.abs(p.getX(i)) - 4.2, Math.abs(p.getZ(i)) - 2.6) / 1.4));
      p.setY(i, puff * 0.34 * k * (0.25 + 0.75 * flat) + Math.sin(a * 0.7 + b * 0.4) * 0.16 * flat);
    }
    quiltGeometry.computeVertexNormals();
  }
  const quilt = new T.Mesh(quiltGeometry, quiltMaterial);
  quilt.position.y = -0.98;
  quilt.rotation.y = 0.2;
  quilt.receiveShadow = true;
  scene.add(quilt);
  function sew(s) {
    quiltMaterial.map?.dispose();
    quiltMaterial.map = canvas(2048, 2048, (x, w) => {
      const [k, q] = [14, w / 14];
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++) {
          x.save();
          x.translate(i * q, j * q);
          x.beginPath();
          x.rect(0, 0, q, q);
          x.clip();
          x.fillStyle = s.quilt[(i * 2 + j * 3 + ((i * j) % 3)) % 6];
          x.fillRect(0, 0, q, q);
          x.fillStyle = x.strokeStyle = s.thread;
          x.globalAlpha = dark ? 0.1 : 0.26;
          const kind = (i * 3 + j * 5) % 5;
          if (kind === 0) for (let a = 8; a < q; a += 21) for (let b = 8; b < q; b += 21) { x.beginPath(); x.arc(a + (((b - 8) / 21) % 2) * 10, b, 2.6, 0, 7); x.fill(); }
          if (kind === 1) for (let a = -q; a < q; a += 17) { x.lineWidth = 2.5; x.beginPath(); x.moveTo(a, 0); x.lineTo(a + q, q); x.stroke(); }
          if (kind === 2) for (let a = 16; a < q; a += 36) for (let b = 16; b < q; b += 36) for (let p = 0; p < 5; p++) { x.beginPath(); x.arc(a + Math.cos(p * 1.257) * 5, b + Math.sin(p * 1.257) * 5, 3.6, 0, 7); x.fill(); }
          if (kind === 3) for (let a = 0; a < q; a += 24) { x.globalAlpha *= 0.96; x.fillRect(a, 0, 10, q); x.fillRect(0, a, q, 10); }
          x.restore();
          x.strokeStyle = s.stitch;
          x.globalAlpha = dark ? 0.35 : 0.45;
          x.lineWidth = 1.8;
          x.setLineDash([7, 5]);
          x.strokeRect(i * q + 5, j * q + 5, q - 10, q - 10);
          x.globalAlpha = 1;
        }
    });
    quiltMaterial.map.wrapS = quiltMaterial.map.wrapT = T.RepeatWrapping;
    quiltMaterial.map.repeat.set(2, 2);
    quiltMaterial.needsUpdate = true;
  }

  // ---------- the book ----------
  const book = new T.Group();
  scene.add(book);
  const board = new T.MeshLambertMaterial({ color: '#d2452f', map: grain });
  const leaves = canvas(64, 256, (x, w, h) => {
    x.fillStyle = '#fbf3e2';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < h; i += 9) { x.fillStyle = i % 2 ? '#dccfb4' : '#e9dec6'; x.fillRect(0, i, w, 3); }
  });
  const pages = new T.MeshLambertMaterial({ map: leaves });
  const plain = new T.MeshLambertMaterial({ color: '#fdf7ea', map: grain });
  const half = (side) => {
    const g = new T.Group();
    const block = new T.Mesh(new T.BoxGeometry(W + 0.02, 0.42, D - 0.06), [pages, pages, plain, plain, pages, pages]);
    block.position.set((side * W) / 2, -0.225, 0);
    const lid = new T.Mesh(new T.BoxGeometry(W + 0.16, 0.1, D + 0.3), board);
    lid.position.set(side * (W / 2 + 0.14), -0.49, 0);
    for (const m of [block, lid]) {
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    book.add(g);
    return g;
  };
  const leftHalf = half(-1);
  half(1);
  const title = new T.Mesh(new T.PlaneGeometry(W + 0.1, D + 0.2), new T.MeshLambertMaterial({ transparent: true }));
  title.rotation.set(Math.PI / 2, 0, Math.PI);
  title.position.set(-(W / 2 + 0.14), -0.543, 0);
  leftHalf.add(title);
  const spine = new T.Mesh(new T.BoxGeometry(1, 0.1, D + 0.3), board);
  spine.castShadow = true;
  book.add(spine);
  function bind() {
    title.material.map?.dispose();
    title.material.map = canvas(870, 1180, (x, w, h) => cover(x, w, h));
    title.material.needsUpdate = true;
  }

  // ---------- light ----------
  const fill = new T.HemisphereLight();
  const key = new T.SpotLight('#fff', 1, 60, 0.72, 0.85, 1.75);
  key.position.set(-6.2, 11.5, 8.2);
  key.target.position.set(0.2, 0.4, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 2048 : 4096);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = small ? 3 : 4;
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 26;
  const lamps = [0, 1].map(() => new T.PointLight('#ffc566', 0, 5.5, 1.7));
  scene.add(fill, key, key.target);
  book.add(...lamps);

  let glow = 1;
  function dress(isDark) {
    dark = isDark;
    const s = SCHEME[dark ? 'dark' : 'light'];
    sew(s);
    scene.background = new T.Color(s.room);
    fill.color.set(s.sky);
    fill.groundColor.set(s.earth);
    fill.intensity = s.fill;
    key.color.set(s.key);
    key.intensity = s.keyPower;
    glow = s.glow;
    for (const v of [now, next]) if (v) v.u.uGlow.value = glow;
    draw();
  }

  // ---------- a spread ----------
  const foldInto = (u, extra) => (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PAPER_GLSL}\n${extra ? 'attribute float aGlow; varying float vGlow;' : ''}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal); { vec3 at = position; fold(at, objectNormal); }')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); { vec3 none = vec3(0.0, 0.0, 1.0); fold(transformed, none); } ${extra ? 'vGlow = aGlow;' : ''}`);
    if (extra)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uGlow;')
        // Lit paper keeps its own colour, however bright or dark the room.
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, min(1.0, vGlow * uGlow));\n#include <opaque_fragment>');
  };

  function spreadOf(picture) {
    const u = { uOpen: { value: 0 }, uNew: { value: 1 }, uTime: time, uCalm: calm, uGlow: { value: glow }, uLeft: { value: new T.Vector2() }, uRight: { value: new T.Vector2() } };
    const group = new T.Group();
    const material = new T.MeshLambertMaterial({ vertexColors: true, map: grain });
    material.onBeforeCompile = foldInto(u, true);
    const depth = new T.MeshDepthMaterial();
    depth.onBeforeCompile = foldInto(u, false);
    const cards = new T.Mesh(cardsOf(picture.parts), material);
    cards.customDepthMaterial = depth;
    cards.castShadow = cards.receiveShadow = true;
    cards.frustumCulled = false;
    // Tracing paper: a beam of light, which shows what is behind it and throws no shadow.
    const tracing = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    tracing.onBeforeCompile = foldInto(u, false);
    const veils = new T.Mesh(cardsOf(picture.parts, undefined, true), tracing);
    veils.frustumCulled = false;
    const sheet = new T.PlaneGeometry(2 * W, D, 48, 1).rotateX(-Math.PI / 2);
    const zeros = (k) => new T.Float32BufferAttribute(new Float32Array(sheet.attributes.position.count * k), k);
    for (const [k, w] of [['aFold', 4], ['aSway', 4], ['aDrift', 3]]) sheet.setAttribute(k, zeros(w));
    // The page itself never folds: it rose long ago.
    for (let i = 0; i < sheet.attributes.aFold.count; i++) sheet.attributes.aFold.setY(i, -9);
    const ground = new T.MeshLambertMaterial({ map: printed(picture.ground, print) });
    ground.onBeforeCompile = foldInto(u, false);
    // The page a turn lifts is over the one under it.
    const page = new T.Mesh(sheet, ground);
    page.customDepthMaterial = depth;
    page.castShadow = page.receiveShadow = true;
    page.frustumCulled = false;
    group.add(page, cards, veils);
    group.visible = false;
    book.add(group);
    const spread = { u, group, cards, picture, light: 1 };
    // Both programs are ready before the first frame that needs them.
    return spread;
  }
  function drop(s) {
    if (!s) return;
    book.remove(s.group);
    s.group.traverse((m) => {
      m.geometry?.dispose();
      if (m.material?.map !== grain) m.material?.map?.dispose();
      m.material?.dispose();
      m.customDepthMaterial?.dispose();
    });
  }

  // ---------- time ----------
  const time = { value: still ? 0.7 : 0 };
  const calm = { value: still ? 0 : 1 };
  let now = null;
  let next = null;
  let motion = null; // { kind, t, long, done }
  let lid = 0; // 0 shut, 1 open
  let raf = 0;
  let last = 0;
  let quietFor = 0;
  let lean = 0;
  let leanTo = 0;
  let sharp = 0;
  let slow = 0;
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

  function light(spread, k) {
    const list = [...(spread?.picture.lamps ?? [])].sort((p, q) => q.power - p.power);
    const s = SCHEME[dark ? 'dark' : 'light'];
    lamps.forEach((l, i) => {
      l.intensity = list[i] ? list[i].power * s.lamp * k : 0;
      if (list[i]) l.position.set(list[i].x, list[i].y, list[i].z);
    });
  }

  /** Lays the leaf of a turn: `t` from 0, flat on the right, to 1, flat on the left. */
  function lay(front, back, t) {
    const bend = Math.sin(2 * Math.PI * t) * 0.19;
    const mean = Math.PI * t;
    const root = Math.min(Math.PI, Math.max(0, mean - (bend * W) / 2));
    front.u.uRight.value.set(root, bend);
    back.u.uLeft.value.set(Math.PI - root, -bend);
    front.u.uLeft.value.set(0, 0);
    back.u.uRight.value.set(0, 0);
  }

  function pose() {
    const k = ease(lid);
    leftHalf.rotation.z = -Math.PI * (1 - k);
    const a = (-Math.PI / 2) * (1 - k);
    spine.rotation.z = a;
    spine.position.set(Math.sin(a) * 0.49, -Math.cos(a) * 0.49, 0);
    if (now && motion?.kind !== 'turn') {
      now.u.uLeft.value.set(Math.PI * (1 - k), 0);
      now.u.uRight.value.set(0, 0);
      now.group.visible = lid > 0.12; // folded, a figure can be longer than the page: nothing peeps out of the shut book
    }
    book.position.x = -2.1 * (1 - k);
  }

  function step(dt) {
    if (!motion) return;
    motion.t = Math.min(1, motion.t + dt / motion.long);
    const { t, kind } = motion;
    if (kind === 'open') {
      lid = part(t, 0, 0.62);
      now.u.uOpen.value = part(t, 0.42, 1);
      light(now, part(t, 0.6, 1));
    } else if (kind === 'turn') {
      const [front, back] = motion.ahead ? [now, next] : [next, now];
      const turn = ease(part(t, 0.16, 0.8));
      now.u.uOpen.value = 1 - part(t, 0, 0.46);
      next.u.uOpen.value = part(t, 0.5, 1);
      next.group.visible = true;
      lay(front, back, motion.ahead ? turn : 1 - turn);
      front.group.position.y = 0.006;
      back.group.position.y = turn > 0.5 === motion.ahead ? 0.004 : 0;
      light(t < 0.5 ? now : next, t < 0.5 ? 1 - part(t, 0, 0.35) : part(t, 0.7, 1));
    } else if (kind === 'add') now.u.uNew.value = t;
    if (t === 1) {
      const { done } = motion;
      if (kind === 'turn') {
        drop(now);
        now = next;
        next = null;
        now.group.position.y = 0;
        now.u.uLeft.value.set(0, 0);
      }
      motion = null;
      done?.();
    }
  }

  function draw() {
    pose();
    const s = lean * 0.16;
    book.rotation.y = s - 0.05;
    renderer.render(scene, camera);
  }

  let late = false;
  function frame(at) {
    raf = requestAnimationFrame(frame);
    const gap = (at - last) / 1000;
    last = at;
    // One late frame, as when a page has just been cut, holds the paper still; on a screen that is always late it keeps time.
    const dt = Math.min(late ? 0.25 : 0.05, gap);
    // A screen that keeps falling behind is drawn with fewer pixels.
    if (gap > 0.026 && (late || gap < 0.3)) slow += late ? 6 : 1;
    else slow = Math.max(0, slow - 2);
    late = gap > 0.1;
    if (slow > 24 && sharp < SHARP.length - 1) {
      sharp++;
      slow = 0;
      size();
    }
    if (!still) {
      time.value += dt;
      quietFor += dt;
      calm.value = 1 - part(quietFor, REST - 3, REST);
    }
    lean += (leanTo - lean) * Math.min(1, dt * 5);
    step(dt);
    draw();
    if (!motion && (still || quietFor > REST) && Math.abs(leanTo - lean) < 0.002) stop();
  }
  function start() {
    if (raf || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  const wake = () => {
    quietFor = 0;
    start();
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : wake()));
  canvasEl.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvasEl.addEventListener('webglcontextrestored', wake);

  // ---------- the camera ----------
  let view = { w: 1, h: 1, x: 0, y: 0, vw: 1, vh: 1 };
  function size() {
    const { w, h, x, y, vw, vh } = view;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * SHARP[sharp]);
    renderer.setSize(w, h, false);
    // The book fills the part of the screen the words leave: the camera is fitted to that part, and sees past it.
    const narrow = view.tight;
    camera.fov = 27;
    camera.aspect = vw / vh;
    const pitch = narrow ? 0.4 : 0.42;
    const [tall, wide] = [Math.tan((camera.fov * Math.PI) / 360), Math.tan((camera.fov * Math.PI) / 360) * camera.aspect];
    const mid = new T.Vector3(0, narrow ? 1.35 : 1.25, 0);
    let far = 0;
    const across = narrow ? 3.62 : 4.75;
    for (const px of [-across, across])
      for (const [py, pz] of [[4.35, -2.4], [-0.5, 3.0], [0, 3.0]]) {
        const [dy, dz] = [py - mid.y, pz - mid.z];
        const depthAt = dy * Math.sin(pitch) + dz * Math.cos(pitch);
        const up = dy * Math.cos(pitch) - dz * Math.sin(pitch);
        // Of the near corners on a narrow screen only the scenery has to be in view, not the page's outer edge.
        const px2 = narrow && py <= 0 ? px * 0.8 : px;
        far = Math.max(far, depthAt + Math.max(Math.abs(px2) / wide, Math.abs(up) / tall));
      }
    camera.position.set(0, mid.y + Math.sin(pitch) * far, Math.cos(pitch) * far);
    camera.lookAt(mid);
    camera.setViewOffset(vw, vh, -x, -y, w, h);
    camera.updateProjectionMatrix();
  }

  dress(dark);
  bind();

  return {
    /** Fits the canvas: its size, and the part of it the book is to fill. */
    resize(v) {
      view = v;
      size();
      draw();
      wake();
    },
    /** Shows a picture at once, or opens the shut book on it. */
    open(picture, done) {
      drop(next);
      drop(now);
      next = null;
      now = spreadOf(picture);
      if (still || lid === 1) {
        lid = 1;
        now.u.uOpen.value = 1;
        light(now, 1);
        motion = null;
        draw();
        done?.();
      } else motion = { kind: 'open', t: 0, long: 2.5, done };
      wake();
    },
    /** Turns to a picture, ahead or back. A turn under way is finished first. */
    turn(picture, ahead, done) {
      if (motion) {
        const { kind } = motion;
        motion.t = 1;
        step(1);
        if (kind === 'open') lid = 1;
      }
      if (still || !now) return this.open(picture, done);
      now.u.uOpen.value = now.u.uNew.value = 1;
      next = spreadOf(picture);
      motion = { kind: 'turn', ahead, t: 0, long: 1.9, done };
      wake();
    },
    /** Changes the picture that is standing: the piece `fresh` names rises, the rest stays as it is. */
    change(picture, fresh) {
      if (motion) {
        motion.t = 1;
        step(1);
      }
      if (!now) return;
      const old = now;
      now = spreadOf(picture);
      now.u.uOpen.value = 1;
      now.cards.geometry.dispose();
      now.cards.geometry = cardsOf(picture.parts, (part) => fresh !== undefined && part.piece === fresh);
      now.group.visible = true;
      drop(old);
      light(now, 1);
      if (!still) motion = { kind: 'add', t: 0, long: 1.1 };
      draw();
      wake();
    },
    dress,
    bind,
    /** Tilts the book a little, from -1 to 1. */
    lean(v) {
      if (still) return;
      leanTo = v;
      wake();
    },
    wake,
  };
}
