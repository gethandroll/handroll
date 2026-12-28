// Blue Chalk's table, drawn with three.js. It takes every size from the physics, so what is seen is what a ball can hit, and
// decides nothing: the app tells it where the balls are, what to aim along and which view to take.
//
// The physics has x across, y along and z up; here that is x, -z and y. Light is painted into the cloth and the shadows are
// soft discs, as a lamp hung low over a table makes them: a shadow map would cost an old phone a second drawing of it all.
import { AIR, CUSHIONS, GONE, HEAD, FOOT, LENGTH, POCKETS, R, REST, WIDTH } from './sim.js';

const HX = WIDTH / 2, HY = LENGTH / 2;
const DEEP = 0.05; // of a cushion, from its nose to the wood
const WOOD = 0.08; // and of the wood
const NOSE = R * 1.27, TOP = 0.041; // heights above the slate of the cushion's nose and of the rail
const FLOOR = -0.8;

export const COLOURS = ['#fffaf0', '#ffd21f', '#1b3fe0', '#f0202c', '#8b22d8', '#ff7a0a', '#0b9a45', '#9c0f3a', '#14101f'];
export const colourOf = (ball) => COLOURS[ball > 8 ? ball - 8 : ball];
const CLOTH = '#0fb3e6', CLOTH_DARK = '#0a86bd', RAIL = 0xff2b7d, SIGHT = 0xffd400, NIGHT = 0x180a55;

/** What the canvas can be drawn at, of the screen's own pixels: the sharpest first, and down when frames come late. */
const SHARP = [2, 1.5, 1.1];

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return canvas;
}

export function createScene(THREE, canvas, { frame, onLost, onRestored }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the colours come out as they were picked
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 40);
  const at = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
  const texture = (image, repeat) => {
    const t = new THREE.CanvasTexture(image);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };

  // ---------- light ----------
  // What the balls and the lacquer mirror: a long lamp over the table and two coloured walls.
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x241066);
    const panel = (w, h, d, x, y, z, colour, power) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power) }));
      m.position.set(x, y, z);
      room.add(m);
    };
    panel(1.1, 0.1, 3.4, 0, 3, 0, 0xffffff, 9);
    panel(0.1, 1.6, 5, -5, 1.6, 0, 0xff2b7d, 1.6);
    panel(0.1, 1.6, 5, 5, 1.6, 0, 0x2fd0ff, 1.6);
    panel(5, 1.2, 0.1, 0, 1.4, -5, 0xffd400, 1.2);
    panel(9, 0.1, 9, 0, -2, 0, 0x0fa0d0, 0.8);
    const maker = new THREE.PMREMGenerator(renderer);
    scene.environment = maker.fromScene(room, 0.02).texture;
    maker.dispose();
  }
  const sky = new THREE.HemisphereLight(0xffffff, 0x7a5cff, 1.5);
  const lamp = new THREE.DirectionalLight(0xffffff, 1.6);
  lamp.position.set(0.3, 3, 0.4);
  scene.add(sky, lamp);

  // ---------- the table ----------
  const table = new THREE.Group();
  scene.add(table);
  const lacquer = new THREE.MeshStandardMaterial({ color: RAIL, roughness: 0.4, metalness: 0, envMapIntensity: 0.1 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x0c0430 });
  const circle = (path, x, y, r) => path.absarc(x, y, r, 0, Math.PI * 2, true);

  // The cloth, with the lamp's light painted on: brightest in the middle.
  {
    const PX = 640;
    const w = WIDTH + 2 * DEEP, l = LENGTH + 2 * DEEP;
    const image = paint(Math.round(w * PX), Math.round(l * PX), (ctx, W, H) => {
      ctx.fillStyle = CLOTH;
      ctx.fillRect(0, 0, W, H);
      const X = (x) => (x + w / 2) * PX, Y = (y) => (l / 2 - y) * PX;
      for (const y of [-0.55, 0.55]) {
        const g = ctx.createRadialGradient(X(0), Y(y), 0, X(0), Y(y), 0.95 * PX);
        g.addColorStop(0, 'rgba(150,240,255,0.34)');
        g.addColorStop(1, 'rgba(150,240,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      // The weave: short threads both ways, the same each time.
      let s = 7;
      const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
      for (let i = 0; i < 26000; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(0,50,110,0.10)' : 'rgba(255,255,255,0.07)';
        const long = 2 + next() * 3;
        if (i % 4 < 2) ctx.fillRect(next() * W, next() * H, long, 1);
        else ctx.fillRect(next() * W, next() * H, 1, long);
      }
      // The shade the cushions throw.
      for (const [x0, y0, x1, y1, a] of [[X(-HX), 0, X(-HX + 0.05), 0, 1], [X(HX), 0, X(HX - 0.05), 0, 1], [0, Y(HY), 0, Y(HY - 0.05), 1], [0, Y(-HY), 0, Y(-HY + 0.05), 1]]) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(0,30,90,${0.42 * a})`);
        g.addColorStop(1, 'rgba(0,30,90,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(X(-HX), Y(HEAD) - 1.5, WIDTH * PX, 3);
      for (const y of [HEAD, 0, FOOT]) {
        ctx.beginPath();
        ctx.arc(X(0), Y(y), y ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, -l / 2);
    shape.lineTo(w / 2, -l / 2);
    shape.lineTo(w / 2, l / 2);
    shape.lineTo(-w / 2, l / 2);
    for (const p of POCKETS) shape.holes.push(circle(new THREE.Path(), p.x, p.y, p.r));
    const geometry = new THREE.ShapeGeometry(shape, 24);
    const uv = geometry.attributes.uv, place = geometry.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, place.getX(i) / w + 0.5, place.getY(i) / l + 0.5);
    geometry.rotateX(-Math.PI / 2);
    table.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture(image) })));
  }

  // The cushions: a nose above the slate, sloped back under it, and the top up to the wood.
  {
    const place = [], colour = [];
    const light = new THREE.Color(CLOTH).lerp(new THREE.Color('#9beeff'), 0.22), mid = new THREE.Color(CLOTH), deep = new THREE.Color(CLOTH_DARK).multiplyScalar(0.55);
    const quad = (a, b, c, d, ca, cb) => {
      for (const [p, k] of [[a, ca], [b, ca], [c, cb], [a, ca], [c, cb], [d, cb]]) {
        place.push(p.x, p.y, p.z);
        colour.push(k.r, k.g, k.b);
      }
    };
    for (const line of CUSHIONS) {
      const n = line.length;
      const [a, b] = [line[0], line[n - 1]];
      for (let i = 0; i + 1 < n; i++) {
        const [p, q] = [line[i], line[i + 1]];
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const nx = (q[1] - p[1]) / long, ny = -(q[0] - p[0]) / long; // back under the cushion
        const low = (k) => at(k[0] + nx * 0.014, k[1] + ny * 0.014, 0.001);
        quad(low(p), low(q), at(q[0], q[1], NOSE), at(p[0], p[1], NOSE), deep, mid);
      }
      // The top: a strip between the nose and the back, which are parallel.
      quad(at(...line[1], NOSE), at(...line[2], NOSE), at(b[0], b[1], TOP), at(a[0], a[1], TOP), light, mid);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    table.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }

  // The wood, lacquered: one frame with the pockets cut out of it. Both its edges are seen whole from the middle of the table,
  // so it is walked round by angle, a strip from the inner edge to the outer at a time.
  {
    const w = HX + DEEP + WOOD, l = HY + DEEP + WOOD, r = 0.07;
    const inner = [], outer = [];
    for (let i = 0; i < 1440; i++) {
      const a = (i / 1440) * 2 * Math.PI;
      const dx = Math.cos(a), dy = Math.sin(a);
      const along = (x, y) => x * dx + y * dy;
      // How far out along this line a circle's far side is.
      const reach = (x, y, radius) => {
        const off = radius * radius - (x * x + y * y - along(x, y) ** 2);
        return along(x, y) > 0 && off > 0 ? along(x, y) + Math.sqrt(off) : 0;
      };
      let near = Math.min((HX + DEEP) / Math.abs(dx || 1e-9), (HY + DEEP) / Math.abs(dy || 1e-9));
      for (const p of POCKETS) near = Math.max(near, reach(p.x, p.y, p.r + 0.003));
      let far = Math.min(w / Math.abs(dx || 1e-9), l / Math.abs(dy || 1e-9));
      if (Math.abs(dx * far) > w - r && Math.abs(dy * far) > l - r) far = reach(Math.sign(dx) * (w - r), Math.sign(dy) * (l - r), r);
      inner.push([dx * near, dy * near]);
      outer.push([dx * far, dy * far]);
    }
    const place = [];
    const strip = (from, z0, to, z1) => from.forEach((a, i) => {
      const k = (i + 1) % from.length;
      for (const [q, z] of [[a, z0], [to[i], z1], [from[k], z0], [from[k], z0], [to[i], z1], [to[k], z1]]) place.push(q[0], z, -q[1]);
    });
    const inside = (edge, by) => edge.map(([x, y]) => { const far = Math.hypot(x, y); return [x * (1 - by / far), y * (1 - by / far)]; });
    strip(inner, TOP - 0.1, inner, TOP);
    strip(inner, TOP, inside(outer, 0.012), TOP);
    strip(inside(outer, 0.012), TOP, inside(outer, 0.004), TOP - 0.003);
    strip(inside(outer, 0.004), TOP - 0.003, outer, TOP - 0.012);
    strip(outer, TOP - 0.012, outer, TOP - 0.12);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
    geometry.computeVertexNormals();
    table.add(new THREE.Mesh(geometry, lacquer));
    // The body under it, narrower.
    const body = new THREE.Mesh(new THREE.BoxGeometry(2 * w - 0.12, 0.2, 2 * l - 0.12), new THREE.MeshStandardMaterial({ color: 0x5a14c8, roughness: 0.5, envMapIntensity: 0.4 }));
    body.position.y = TOP - 0.24;
    table.add(body);
    const leg = new THREE.CylinderGeometry(0.075, 0.045, -FLOOR - 0.28, 20);
    const brass = new THREE.MeshStandardMaterial({ color: SIGHT, roughness: 0.35, envMapIntensity: 0.6 });
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const m = new THREE.Mesh(leg, brass);
      m.position.copy(at(x * (w - 0.2), y * (l - 0.25), (FLOOR - 0.28) / 2));
      table.add(m);
    }
    // Eighteen sights, 11 1/2 inches apart, 3 11/16 from the nose.
    const diamond = new THREE.CircleGeometry(0.0105, 4);
    diamond.rotateX(-Math.PI / 2);
    const spots = [];
    const step = LENGTH / 8, out = 0.0937;
    for (const k of [-3, -2, -1, 1, 2, 3]) spots.push([HX + out, k * step], [-HX - out, k * step]);
    for (const k of [-1, 0, 1]) spots.push([k * step, HY + out], [k * step, -HY - out]);
    const sights = new THREE.InstancedMesh(diamond, new THREE.MeshBasicMaterial({ color: SIGHT }), spots.length);
    spots.forEach(([x, y], i) => sights.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, TOP + 0.0006, -y)));
    table.add(sights);
  }

  // The pockets: a dark well, and a rim round the side away from the table.
  for (const p of POCKETS) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(p.r + 0.006, p.r * 0.8, 0.14, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0x1c0a5e, side: THREE.BackSide }));
    well.position.copy(at(p.x, p.y, -0.071));
    const floor = new THREE.Mesh(new THREE.CircleGeometry(p.r * 0.83, 28), dark);
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(at(p.x, p.y, -0.135));
    const open = p.side ? 0.62 : 0.3; // of a half turn, to either side of the mouth
    const away = Math.atan2(-p.in[1], -p.in[0]);
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(p.r + 0.003, p.r + 0.017, 36, 1, away - Math.PI * (1 - open), 2 * Math.PI * (1 - open)),
      new THREE.MeshStandardMaterial({ color: SIGHT, roughness: 0.3, envMapIntensity: 0.7 }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.copy(at(p.x, p.y, TOP + 0.001));
    table.add(well, floor, rim);
  }

  // A cube of chalk, left on the head rail.
  {
    const side = new THREE.MeshStandardMaterial({ color: 0x2340ff, roughness: 0.9 });
    const top = new THREE.MeshBasicMaterial({
      map: texture(paint(64, 64, (ctx) => {
        ctx.fillStyle = '#4f7bff';
        ctx.fillRect(0, 0, 64, 64);
        const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 26);
        g.addColorStop(0, '#1c34b8');
        g.addColorStop(1, '#6d95ff');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(32, 32, 26, 0, 7);
        ctx.fill();
      })),
    });
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.023, 0.023), [side, side, top, side, side, side]);
    cube.position.copy(at(0.22, -HY - DEEP - 0.045, TOP + 0.0118));
    cube.rotation.y = 0.5;
    table.add(cube);
  }

  // The floor: rings round the table, fading into the dark.
  {
    const image = paint(1024, 1024, (ctx, W) => {
      ctx.fillStyle = '#180a55';
      ctx.fillRect(0, 0, W, W);
      const rings = [[500, '#1f0d6b'], [430, '#2a1189'], [368, '#1f0d6b'], [340, '#c81f78'], [328, '#3416a6'], [262, '#e0a800'], [252, '#4a1cc4'], [190, '#3416a6']];
      for (const [r, colour] of rings) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(W / 2, W / 2, r, 0, 7);
        ctx.fill();
      }
      const g = ctx.createRadialGradient(W / 2, W / 2, 200, W / 2, W / 2, 512);
      g.addColorStop(0, 'rgba(24,10,85,0)');
      g.addColorStop(1, 'rgba(24,10,85,1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, W);
      // The table's own shade.
      ctx.translate(W / 2, W / 2);
      ctx.scale(1, 1.55);
      const shade = ctx.createRadialGradient(0, 0, 40, 0, 0, 118);
      shade.addColorStop(0, 'rgba(8,2,40,0.85)');
      shade.addColorStop(1, 'rgba(8,2,40,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(-120, -120, 240, 240);
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ map: texture(image) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR;
    scene.add(floor);
  }

  // ---------- the balls ----------
  const sphere = new THREE.SphereGeometry(R, 32, 22);
  const face = (n) =>
    texture(paint(512, 256, (ctx, W, H) => {
      const striped = n > 8;
      ctx.fillStyle = striped || !n ? COLOURS[0] : colourOf(n);
      ctx.fillRect(0, 0, W, H);
      if (striped) {
        ctx.fillStyle = colourOf(n);
        ctx.fillRect(0, H * 0.21, W, H * 0.58);
      }
      if (!n) {
        // Small spots, so that its spin is seen.
        ctx.fillStyle = '#ff2b7d';
        for (const [x, y] of [[0.125, 0.5], [0.375, 0.5], [0.625, 0.5], [0.875, 0.5]]) { ctx.beginPath(); ctx.arc(x * W, y * H, 13, 0, 7); ctx.fill(); }
        for (const y of [0, H - 12]) ctx.fillRect(0, y, W, 12);
        return;
      }
      for (const x of [0.25, 0.75]) {
        ctx.fillStyle = COLOURS[0];
        ctx.beginPath();
        ctx.arc(x * W, H / 2, 40, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#14101f';
        ctx.font = `900 ${n > 9 ? 44 : 54}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n), x * W, H / 2 + 3);
        if (n === 6 || n === 9) ctx.fillRect(x * W - 15, H / 2 + 24, 30, 5);
      }
    }));
  const balls = Array.from({ length: 16 }, (_, n) => {
    const mesh = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ map: face(n), roughness: 0.1, metalness: 0, envMapIntensity: 0.75 }));
    mesh.visible = false;
    // The number up, and toward the near end.
    mesh.quaternion.setFromEuler(new THREE.Euler(0.75, -Math.PI / 2 + (((n * 37) % 11) - 5) * 0.05, 0, 'XYZ'));
    scene.add(mesh);
    return mesh;
  });
  const soft = texture(paint(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,10,60,0.85)');
    g.addColorStop(0.45, 'rgba(0,14,70,0.5)');
    g.addColorStop(1, 'rgba(0,20,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }));
  const flat = new THREE.PlaneGeometry(1, 1);
  flat.rotateX(-Math.PI / 2);
  const shades = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }), 16);
  shades.frustumCulled = false;
  shades.renderOrder = 1;
  scene.add(shades);

  // ---------- the aim ----------
  /** Flat ribbons on the cloth, all in one mesh that is written again when the aim moves. */
  const MOST = 400;
  const lines = new THREE.BufferGeometry();
  const linePlace = new THREE.BufferAttribute(new Float32Array(MOST * 12), 3), lineColour = new THREE.BufferAttribute(new Float32Array(MOST * 16), 4);
  lines.setAttribute('position', linePlace);
  lines.setAttribute('color', lineColour);
  lines.setIndex(Array.from({ length: MOST }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => k + i * 4)).flat());
  const ribbon = new THREE.Mesh(lines, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 2;
  scene.add(ribbon);
  let pieces = 0;
  const ink = new THREE.Color();
  function segment(x0, y0, x1, y1, width, colour, a0 = 1, a1 = a0, z = 0.0012) {
    if (pieces >= MOST) return;
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / l) * width * 0.5, ny = ((x1 - x0) / l) * width * 0.5;
    const k = pieces++ * 4;
    ink.set(colour);
    [[x0 + nx, y0 + ny, a0], [x0 - nx, y0 - ny, a0], [x1 + nx, y1 + ny, a1], [x1 - nx, y1 - ny, a1]].forEach(([x, y, a], i) => {
      linePlace.setXYZ(k + i, x, z, -y);
      lineColour.setXYZW(k + i, ink.r, ink.g, ink.b, a);
    });
  }
  function ringOn(x, y, r, width, colour, a = 1, count = 28, z = 0.0012) {
    for (let i = 0; i < count; i++) {
      const [p, q] = [(i / count) * 2 * Math.PI, ((i + 1.05) / count) * 2 * Math.PI];
      segment(x + r * Math.cos(p), y + r * Math.sin(p), x + r * Math.cos(q), y + r * Math.sin(q), width, colour, a, a, z);
    }
  }
  function drawLines(draw) {
    pieces = 0;
    draw?.({
      segment,
      ring: ringOn,
      /** Marks a pocket, over its rim. */
      pocket: (k) => ringOn(POCKETS[k].x, POCKETS[k].y, 0.083, 0.02, '#ffffff', 1, 32, TOP + 0.004),
    });
    lines.setDrawRange(0, pieces * 6);
    linePlace.needsUpdate = lineColour.needsUpdate = true;
  }
  drawLines();

  // The cue: its tip at the ball, its shaft over the rail behind.
  const cue = new THREE.Group();
  {
    const rod = (r0, r1, from, to, material) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, to - from, 18), material);
      m.position.y = -(from + to) / 2;
      cue.add(m);
    };
    const paintOf = (color, rough = 0.35) => new THREE.MeshStandardMaterial({ color, roughness: rough, envMapIntensity: 0.6 });
    rod(0.0058, 0.0062, 0, 0.007, paintOf(0x2f55ff, 0.95)); // chalk
    rod(0.0062, 0.0064, 0.007, 0.03, paintOf(0xffffff));
    rod(0.0064, 0.0105, 0.03, 0.72, paintOf(0xffd400));
    rod(0.0106, 0.0112, 0.72, 0.76, paintOf(0xffffff));
    rod(0.0112, 0.0135, 0.76, 1.1, paintOf(0x5a14c8));
    rod(0.0135, 0.015, 1.1, 1.45, paintOf(0xff2b7d));
    cue.visible = false;
    scene.add(cue);
  }
  const down = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3();

  // ---------- the camera ----------
  // One rig, always looking at a point of the table: where that is, which way it faces, how steeply it looks down, from how
  // far, its lens, and how far up the screen the middle is moved, out from under the bars. Every view is a setting of these, and it only ever glides from one to the next: it cannot be lost.
  let width = 1, height = 1, bars = { top: 0, bottom: 0 };
  let sharp = 0;
  const rig = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0.6, far: 4, lens: 40, shift: 0 };
  const goal = { ...rig };
  const fitter = new THREE.PerspectiveCamera();
  const around = new THREE.Box3(new THREE.Vector3(-HX - DEEP - WOOD, 0, -HY - DEEP - WOOD), new THREE.Vector3(HX + DEEP + WOOD, TOP, HY + DEEP + WOOD));
  /** How far back shows the whole table, between the bars at the top and bottom of the screen. */
  const fit = (pitch, yaw, lens, margin = 0.015) => {
    const band = Math.max(100, height - bars.top - bars.bottom);
    fitter.fov = (2 * Math.atan((Math.tan((lens * Math.PI) / 360) * band) / height) * 180) / Math.PI;
    fitter.aspect = width / band;
    return frame(THREE, fitter, around, { margin, pitch, yaw });
  };
  let glide = 6;
  let usual = 5; // how far off the view from above last was
  function placeCamera() {
    const { x, y, z, yaw, pitch, far, lens, shift } = rig;
    const fx = Math.sin(yaw), fy = Math.cos(yaw);
    camera.position.copy(at(x - fx * Math.cos(pitch) * far, y - fy * Math.cos(pitch) * far, z + Math.sin(pitch) * far));
    camera.up.copy(at(fx * Math.sin(pitch), fy * Math.sin(pitch), Math.cos(pitch)));
    camera.lookAt(at(x, y, z));
    camera.fov = lens;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, 0, shift, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => onRestored?.());

  const put = new THREE.Matrix4(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();

  return {
    camera, renderer, scene, table, balls,
    /** Keeps `top` and `bottom` pixels of the screen clear of the table, from the next view on. */
    clear(top, bottom) {
      bars = { top, bottom };
    },
    resize(w, h) {
      width = w;
      height = h;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, SHARP[sharp]));
      renderer.setSize(w, h, false);
      placeCamera();
    },
    /** Draws with fewer pixels from now on. Returns whether there was a step left to take. */
    coarser() {
      if (sharp + 1 >= SHARP.length || (devicePixelRatio || 1) <= SHARP[sharp + 1]) return false;
      sharp++;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, SHARP[sharp]));
      renderer.setSize(width, height, false);
      return true;
    },
    /**
     * Puts a ball where `p` says, as `where` gives it, and turns it by its spin over `dt` seconds.
     * `since` is how long ago it left the table, and `pocket` the one it went down, if it did.
     */
    ball(n, p, dt = 0, since = 0, pocket = null) {
      const mesh = balls[n];
      if (!p || (p.state === GONE && since > (pocket === null ? 0.7 : 0.45))) {
        mesh.visible = false;
        shades.setMatrixAt(n, hide);
        shades.instanceMatrix.needsUpdate = true;
        return;
      }
      let { x, y } = p;
      let z = p.state === AIR ? p.z : 0;
      if (p.state === GONE) {
        if (pocket !== null) {
          // It drops, and the leather stops it.
          const q = POCKETS[pocket];
          const out = Math.hypot(x - q.x, y - q.y), most = q.r - R * 0.75;
          if (out > most) { x = q.x + ((x - q.x) * most) / out; y = q.y + ((y - q.y) * most) / out; }
          z = -4.9 * since * since - 0.12 * since;
        } else z = 0.05 + 0.8 * since - 4.9 * since * since;
      }
      mesh.visible = true;
      mesh.position.set(x, R + z, -y);
      const spin = Math.hypot(p.wx || 0, p.wy || 0, p.wz || 0);
      if (dt && spin > 0.01) {
        axis.set(p.wx, p.wz, -p.wy).divideScalar(spin);
        mesh.quaternion.premultiply(turn.setFromAxisAngle(axis, spin * dt)).normalize();
      }
      const size = p.state === GONE ? 0 : 0.105 * (1 + z * 4);
      put.makeScale(size, 1, size).setPosition(x * 1.01, 0.0008 + n * 0.00001, -y * 1.006);
      shades.setMatrixAt(n, put);
      shades.instanceMatrix.needsUpdate = true;
    },
    /** All the balls at rest. */
    set(list) {
      for (let n = 0; n < 16; n++) this.ball(n, list[n] ? { ...list[n], state: REST } : null);
    },
    lines: drawLines,
    /** The cue behind the ball at (x, y), drawn back by `pull` metres, its tip `side` and `top` off the middle; null hides it. */
    cue(aim) {
      cue.visible = !!aim;
      if (!aim) return;
      const { x, y, dx, dy, side = 0, top = 0, pull = 0, lift = 0 } = aim;
      // It is raised over a ball that lies behind the cue ball, as a player raises it.
      let over = 0.11;
      for (const mesh of balls) {
        if (!mesh.visible) continue;
        const bx = mesh.position.x - x, by = -mesh.position.z - y;
        const behind = -(bx * dx + by * dy);
        if (behind > R && behind < 1.2 && Math.abs(bx * dy - by * dx) < R + 0.016) over = Math.max(over, Math.min(0.75, (2 * R + 0.012) / Math.hypot(behind, 2 * R)));
      }
      const sin = Math.max(lift, over), cos = Math.sqrt(1 - sin * sin);
      way.set(dx * cos, -sin, -dy * cos); // the way the cue points
      const back = R * Math.sqrt(1 - side * side - top * top) + 0.004 + pull;
      cue.position.set(x + dy * side * R, R + top * R * cos, -y + dx * side * R).addScaledVector(way, -back);
      cue.quaternion.setFromUnitVectors(down, way);
    },
    /**
     * Chooses the view. `top`: the whole table from above. `cue`: from behind the cue ball, along the aim, `tilt` from low (0) to
     * high (1), and `near` when only a strip of the screen is left for it. `watch`: the whole table at a slant, for the balls to
     * run, and `low` for a jump. `chase`: close behind a place, looking along (dx, dy). `show`: going slowly round, for the menu.
     * Whatever is seen whole is seen from the same end: a table studied once does not turn round.
     */
    look(view, { x = 0, y = 0, dx = 0, dy = 1, tilt = 0.4, near = false, low = false, turn: round = 0 } = {}) {
      const whole = (pitch, lens) => Object.assign(goal, { x: 0, y: 0, z: 0, yaw: 0, pitch, lens, far: fit(pitch, 0, lens) });
      if (view === 'top') {
        whole(1.5, 26);
        // With the spin sheet up, the same table at the same size, moved so that the cue ball and what lies ahead are over the sheet.
        if (near) Object.assign(goal, { y: Math.max(-0.55, Math.min(0.55, y + dy * 0.25)), far: usual });
        else usual = goal.far;
      }
      else if (view === 'watch') whole(low ? 0.55 : 1.12, 34);
      else if (view === 'cue') {
        const ahead = near ? 0.3 : 0.55 + 0.1 * tilt;
        Object.assign(goal, { x: x + dx * ahead, y: y + dy * ahead, z: 0, yaw: Math.atan2(dx, dy), pitch: near ? 0.85 : 0.5 + 0.75 * tilt, lens: 52, far: near ? 1.75 : 1.45 + 0.75 * tilt });
      } else if (view === 'chase') Object.assign(goal, { x, y, z: 0, yaw: Math.atan2(dx, dy), pitch: 0.52, lens: 50, far: 1.15 });
      else Object.assign(goal, { x, y, z: 0, yaw: round, pitch: 0.62, lens: 44, far: 2.5 });
      goal.shift = (bars.bottom - bars.top) / 2;
      if (view === 'cue') {
        // The cue ball always stands at one height, clear of the controls: how far below the middle it would be, made up for.
        const ahead = Math.hypot(goal.x - x, goal.y - y);
        const below = ((ahead * Math.sin(goal.pitch)) / (goal.far - ahead * Math.cos(goal.pitch)) / Math.tan((goal.lens * Math.PI) / 360)) * (height / 2);
        goal.shift = height / 2 + below - (height - bars.bottom - Math.min(78, height * 0.09));
      }
      glide = view === 'cue' ? 9 : view === 'show' ? 2 : view === 'chase' ? 3 : view === 'top' ? 7 : 4.5;
    },
    /** Moves the camera toward its view. Returns whether it is still on its way. */
    move(dt, reduced = false) {
      const part = reduced || dt === Infinity ? 1 : 1 - Math.exp(-glide * dt);
      let most = 0;
      for (const key of Object.keys(rig)) {
        let by = goal[key] - rig[key];
        if (key === 'yaw') by = Math.atan2(Math.sin(by), Math.cos(by));
        rig[key] += by * part;
        most = Math.max(most, Math.abs(by) * (key === 'lens' || key === 'shift' ? 0.02 : 1));
      }
      placeCamera();
      return most > 0.0004;
    },
    /** The point of the cloth under a place on the screen, or null. */
    toTable(px, py) {
      ndc.set((px / width) * 2 - 1, 1 - (py / height) * 2);
      ray.setFromCamera(ndc, camera);
      const { origin, direction } = ray.ray;
      if (direction.y >= -1e-3) return null;
      hit.copy(direction).multiplyScalar((R - origin.y) / direction.y).add(origin);
      return { x: hit.x, y: -hit.z };
    },
    /** Where a point of the cloth is on the screen. */
    toScreen(x, y, z = R) {
      hit.copy(at(x, y, z)).project(camera);
      return { x: ((hit.x + 1) / 2) * width, y: ((1 - hit.y) / 2) * height, seen: hit.z < 1 };
    },
    draw: () => renderer.render(scene, camera),
  };
}
