// A plain 2D drawing of the same table, from the same camera, for a device that has no WebGL.
// It projects the 3D points with three.js maths and paints back to front.
import { COLS, ROWS, RIM, WALL_H, FLOOR_T, MARBLE_R } from './sim.js';
import { fitCamera } from './view.js';

export function createFlat(THREE, canvas) {
  const g = canvas.getContext('2d');
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 200);
  const q = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const light = new THREE.Vector3(-0.35, 0.85, 0.4).normalize();
  let w = 1, h = 1, dpr = 1, level = null;

  const api = { camera, lost: false };
  api.setLevel = (lv) => { level = lv; };
  api.resize = (cw, ch, top = 0, bottom = 0) => {
    w = cw; h = ch; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    fitCamera(THREE, camera, w, h, top, bottom);
    camera.updateMatrixWorld();
  };

  // Table point to screen [x, y, depth].
  const P = (x, y, z) => {
    v.set(x, y, z).applyQuaternion(q).project(camera);
    return [(v.x + 1) * w / 2, (1 - v.y) * h / 2, v.z];
  };
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  };
  const poly = (pts, fill) => {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fillStyle = fill; g.fill();
  };
  const circle = (x, z, r, y) => { const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; pts.push(P(x + Math.cos(a) * r, y, z + Math.sin(a) * r)); } return pts; };
  const N = new THREE.Vector3();
  const faceLight = (nx, ny, nz) => { N.set(nx, ny, nz).applyQuaternion(q); return 0.55 + 0.5 * Math.max(0, N.dot(light)); };

  function box(wl, color) {
    const y0 = wl.rim ? -FLOOR_T : 0, y1 = WALL_H;
    const x0 = wl.x - wl.w / 2, x1 = wl.x + wl.w / 2, z0 = wl.z - wl.d / 2, z1 = wl.z + wl.d / 2;
    const faces = [
      [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 0, 1, 0],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1],
      [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], 0, 0, -1],
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 1, 0, 0],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0],
    ];
    const camLocal = camera.position.clone().applyQuaternion(q.clone().invert());
    for (const f of faces) {
      const c = f[0]; // a corner of the face: draw it only if the camera is on its outer side
      if ((camLocal.x - c[0]) * f[4] + (camLocal.y - c[1]) * f[5] + (camLocal.z - c[2]) * f[6] <= 0) continue;
      poly(f.slice(0, 4).map((p) => P(p[0], p[1], p[2])), shade(color, faceLight(f[4], f[5], f[6])));
    }
  }

  api.draw = (s, alpha, t, flash = 0) => {
    if (!level) return;
    q.set(s.prevTableQ.x, s.prevTableQ.y, s.prevTableQ.z, s.prevTableQ.w);
    qb.set(s.tableQ.x, s.tableQ.y, s.tableQ.z, s.tableQ.w);
    q.slerp(qb, alpha);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const hx = COLS / 2 + RIM, hz = ROWS / 2 + RIM;
    // The slab's front edge, then its top.
    poly([P(-hx, 0, hz), P(hx, 0, hz), P(hx, -FLOOR_T, hz), P(-hx, -FLOOR_T, hz)], '#8a2a0a');
    poly([P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz)], shade('#ff6a2b', faceLight(0, 1, 0)));
    g.strokeStyle = 'rgba(200,60,10,0.45)'; g.lineWidth = 1;
    g.beginPath();
    for (let x = -COLS / 2; x <= COLS / 2; x++) { const a = P(x, 0, -ROWS / 2), b = P(x, 0, ROWS / 2); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    for (let z = -ROWS / 2; z <= ROWS / 2; z++) { const a = P(-COLS / 2, 0, z), b = P(COLS / 2, 0, z); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    g.stroke();
    for (const tr of level.traps) { poly(circle(tr.x, tr.z, tr.r + 0.1, 0.002), '#ff2d55'); poly(circle(tr.x, tr.z, tr.r, 0.003), '#12071d'); }
    const gl = level.goal, pulse = 0.5 + 0.5 * Math.sin(t * 3);
    poly(circle(gl.x, gl.z, gl.r + 0.14, 0.002), '#c8ff3d');
    poly(circle(gl.x, gl.z, gl.r, 0.003), `rgba(${Math.round(120 + 80 * pulse + 50 * flash)},170,40,1)`);

    // Walls and marble, farthest first.
    const items = level.walls.map((wl) => ({ d: P(wl.x, WALL_H / 2, wl.z)[2], draw: () => box(wl, wl.rim ? '#3a1d5c' : '#fdf0dc') }));
    const mp = { x: s.prevPos.x + (s.pos.x - s.prevPos.x) * alpha, y: s.prevPos.y + (s.pos.y - s.prevPos.y) * alpha, z: s.prevPos.z + (s.pos.z - s.prevPos.z) * alpha };
    if (s.local.y > -MARBLE_R) {
      v.set(mp.x, mp.y, mp.z).project(camera);
      const sx = (v.x + 1) * w / 2, sy = (1 - v.y) * h / 2, depth = v.z;
      v.set(mp.x + MARBLE_R, mp.y, mp.z).project(camera);
      const r = Math.abs((v.x + 1) * w / 2 - sx);
      items.push({ d: depth, draw: () => {
        const grd = g.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
        grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.65, '#e9def5'); grd.addColorStop(1, '#8f74b0');
        g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fillStyle = grd; g.fill();
      } });
    }
    items.sort((a, b) => b.d - a.d);
    for (const it of items) it.draw();
  };
  return api;
}
