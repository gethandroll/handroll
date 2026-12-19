// The 3D view: the table, its walls and holes, the marble and the light. It only draws what the sim says.
import { COLS, ROWS, RIM, WALL_H, FLOOR_T, MARBLE_R, floorGeometry } from './sim.js';
import { fitCamera } from './view.js';

const C = {
  floor: '#ff6a2b', floorLine: '#e85418', side: '#8a2a0a', wall: '#fdf0dc', rim: '#3a1d5c',
  trap: '#ff2d55', goal: '#c8ff3d', pit: '#12071d', marble: '#fbf7ff', band: '#6b3fa0',
};

function gridTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = C.floor; g.fillRect(0, 0, 128, 128);
  g.fillStyle = C.floorLine; g.fillRect(0, 0, 128, 3); g.fillRect(0, 0, 3, 128);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(64, 64, 3, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function marbleTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = C.marble; g.fillRect(0, 0, 256, 128);
  // Two bands that wrap the ball, so you can see it roll.
  g.fillStyle = C.band;
  g.fillRect(0, 54, 256, 20);
  g.fillStyle = '#ff6a2b';
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(32 + i * 64, 24, 9, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function envMap(THREE, renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), new THREE.MeshBasicMaterial({ color: '#2a1640', side: THREE.BackSide }));
  scene.add(room);
  const panel = (color, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel('#ffffff', 10, 6, -4, 13, 4);
  panel('#ffd2b0', 8, 4, 10, 6, -6);
  panel('#b48cff', 12, 3, -12, 3, -4);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.04).texture;
  pm.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}

export function createScene3D(THREE, canvas, { onLost, onRestored } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.environment = envMap(THREE, renderer);
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight('#ffe9d6', '#3a1d5c', 1.1));
  const sun = new THREE.DirectionalLight('#fff3e0', 2.4);
  sun.position.set(-5, 14, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -9; sc.right = 9; sc.top = 10; sc.bottom = -10; sc.near = 2; sc.far = 40;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const tex = { grid: gridTexture(THREE), marble: marbleTexture(THREE) };
  const mat = {
    floor: new THREE.MeshStandardMaterial({ map: tex.grid, roughness: 0.55, metalness: 0 }),
    side: new THREE.MeshStandardMaterial({ color: C.side, roughness: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ color: C.wall, roughness: 0.6 }),
    rim: new THREE.MeshStandardMaterial({ color: C.rim, roughness: 0.45, metalness: 0.05 }),
    trap: new THREE.MeshStandardMaterial({ color: C.trap, roughness: 0.4, emissive: C.trap, emissiveIntensity: 0.25 }),
    goal: new THREE.MeshStandardMaterial({ color: C.goal, roughness: 0.3, emissive: C.goal, emissiveIntensity: 0.7 }),
    glow: new THREE.MeshBasicMaterial({ color: C.goal }),
    pit: new THREE.MeshBasicMaterial({ color: C.pit }),
    lid: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.06, depthWrite: false }),
    marble: new THREE.MeshStandardMaterial({ map: tex.marble, roughness: 0.18, metalness: 0.05 }),
  };

  const table = new THREE.Group();
  scene.add(table);
  const marble = new THREE.Mesh(new THREE.SphereGeometry(MARBLE_R, 48, 32), mat.marble);
  marble.castShadow = true;
  scene.add(marble);
  const goalLight = new THREE.PointLight(C.goal, 0, 4, 2);
  table.add(goalLight);

  const view = { w: 1, h: 1, top: 0, bottom: 0 };
  const api = { renderer, scene, camera, table, marble, walls: [], goal: null, lost: false };
  let level = null;

  function clearTable() {
    // Filtered first, as a copy: removing from table.children while walking it would skip every other one.
    for (const o of table.children.filter((c) => c !== goalLight)) {
      table.remove(o);
      o.geometry?.dispose();
    }
    api.walls = [];
  }

  api.setLevel = (lv) => {
    level = lv;
    clearTable();
    const floor = new THREE.Mesh(floorGeometry(THREE, lv), [mat.floor, mat.side]);
    floor.receiveShadow = true;
    table.add(floor);
    for (const w of lv.walls) {
      const h = w.rim ? WALL_H + FLOOR_T : WALL_H;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w.w, h, w.d), w.rim ? mat.rim : mat.wall);
      m.position.set(w.x, w.rim ? (WALL_H - FLOOR_T) / 2 : WALL_H / 2, w.z);
      m.castShadow = true; m.receiveShadow = true;
      table.add(m);
      api.walls.push(m);
    }
    for (const t of lv.traps) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(t.r, t.r + 0.1, 40), mat.trap);
      ring.rotation.x = -Math.PI / 2; ring.position.set(t.x, 0.004, t.z);
      table.add(ring);
      const pit = new THREE.Mesh(new THREE.CircleGeometry(t.r + 0.2, 32), mat.pit);
      pit.rotation.x = -Math.PI / 2; pit.position.set(t.x, -FLOOR_T - 0.02, t.z);
      table.add(pit);
    }
    const g = lv.goal;
    const ring = new THREE.Mesh(new THREE.RingGeometry(g.r, g.r + 0.14, 48), mat.goal);
    ring.rotation.x = -Math.PI / 2; ring.position.set(g.x, 0.005, g.z);
    table.add(ring);
    api.goal = ring;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(g.r + 0.2, 40), mat.glow);
    glow.rotation.x = -Math.PI / 2; glow.position.set(g.x, -FLOOR_T - 0.02, g.z);
    table.add(glow);
    goalLight.position.set(g.x, 0.6, g.z);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(COLS + RIM * 2, 0.04, ROWS + RIM * 2), mat.lid);
    lid.position.y = WALL_H + 0.02;
    lid.renderOrder = 2;
    table.add(lid);
  };

  api.resize = (w, h, top = 0, bottom = 0) => {
    Object.assign(view, { w, h, top, bottom });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    fitCamera(THREE, camera, w, h, top, bottom);
  };

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  // alpha: how far between the last two physics steps this frame falls; t: seconds, for the goal's pulse.
  api.draw = (s, alpha, t, flash = 0) => {
    if (api.lost) return;
    qa.set(s.prevTableQ.x, s.prevTableQ.y, s.prevTableQ.z, s.prevTableQ.w);
    qb.set(s.tableQ.x, s.tableQ.y, s.tableQ.z, s.tableQ.w);
    table.quaternion.slerpQuaternions(qa, qb, alpha);
    const p0 = s.prevPos, p1 = s.pos;
    marble.position.set(p0.x + (p1.x - p0.x) * alpha, p0.y + (p1.y - p0.y) * alpha, p0.z + (p1.z - p0.z) * alpha);
    qa.set(s.prevRot.x, s.prevRot.y, s.prevRot.z, s.prevRot.w);
    qb.set(s.rot.x, s.rot.y, s.rot.z, s.rot.w);
    marble.quaternion.slerpQuaternions(qa, qb, alpha);
    marble.visible = marble.position.y > -4;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    goalLight.intensity = 1.2 + pulse * 1.2 + flash * 8;
    mat.goal.emissiveIntensity = 0.5 + pulse * 0.4 + flash * 2;
    renderer.render(scene, camera);
  };

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); api.lost = true; onLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => {
    api.lost = false;
    tex.grid.needsUpdate = true; tex.marble.needsUpdate = true;
    scene.environment = envMap(THREE, renderer);
    if (level) api.setLevel(level);
    api.resize(view.w, view.h, view.top, view.bottom);
    onRestored?.();
  });
  return api;
}
