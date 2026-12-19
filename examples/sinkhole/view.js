// Where the camera stands. Shared by the 3D scene and the flat drawing, so both see the same table.
import { frame } from '/_handroll/lib/view3d@1.0.0/index.js';
import { COLS, ROWS, RIM, WALL_H, FLOOR_T, MAX_TILT } from './sim.js';

const PITCH = (66 * Math.PI) / 180; // the camera looks down at the table from the player's side, this high above level

// Fits the whole table, at any tilt, between `top` and `bottom` CSS pixels of a w x h screen: `frame` fits it in a view
// the height of the free band, and the view offset moves that band down past the top bar.
export function fitCamera(THREE, camera, w, h, top = 0, bottom = 0) {
  const hx = COLS / 2 + RIM, hz = ROWS / 2 + RIM;
  const lift = Math.sin(MAX_TILT) * Math.max(hx, hz);
  const box = new THREE.Box3(new THREE.Vector3(-hx, -FLOOR_T - lift, -hz), new THREE.Vector3(hx, WALL_H + lift, hz));
  const band = Math.max(h * 0.2, h - top - bottom);
  const fov = 34;
  camera.clearViewOffset();
  camera.fov = (2 * Math.atan((Math.tan((fov * Math.PI) / 360) * band) / h) * 180) / Math.PI;
  camera.aspect = w / band;
  frame(THREE, camera, box, { pitch: PITCH, margin: 0.04 });
  camera.fov = fov;
  camera.aspect = w / h;
  camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
  camera.updateProjectionMatrix();
  return camera;
}
