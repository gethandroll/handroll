// Camera helpers for three.js: frame a box, follow a target past walls, and the two checks they are built on.
//
// The module imports nothing. Each function takes the app's own `THREE` namespace first, so it works with whichever
// version of three.js the app loads. Cameras are `PerspectiveCamera`s, +y is up, and a camera's matrices are brought up
// to date (`updateMatrixWorld`) before it is read, so a camera moved by hand needs no call of its own.

/**
 * Places a camera so that every corner of a box is inside the view, as close as it can be, looking at the box's centre.
 *
 * The camera sits `distance` from the centre along the direction given by `pitch` and `yaw`, with +y up. At `yaw` 0 the
 * camera is on the +z side looking toward -z; `yaw` turns it about +y, so a quarter turn puts it on +x looking toward -x.
 * `pitch` must be below a quarter turn: straight down has no "up" to keep upright.
 *
 * The distance is exact, not searched for: each corner needs the camera at least `depth + extent / (tan * (1 - margin))`
 * back from the centre, where `extent` is its offset across the view and `tan` the half-view's tangent on that axis, and
 * the farthest of those over all corners and both axes is the distance. The camera's `fov`, `aspect` and `zoom` are
 * read as they are, so set `aspect` first; its projection matrix is updated before returning.
 *
 * @param {any} THREE the app's three.js namespace
 * @param {{ position: any, fov: number, aspect: number, zoom: number, lookAt(v: any): void, updateProjectionMatrix(): void, updateMatrixWorld(): void }} camera a `PerspectiveCamera`
 * @param {{ min: {x: number, y: number, z: number}, max: {x: number, y: number, z: number}, getCenter(v: any): any }} box a `Box3`
 * @param {{ margin?: number, pitch: number, yaw?: number }} options `margin` is the fraction of the half-view kept empty
 * at the edges, in normalised device coordinates: 0.05 keeps corners inside 95% of it. `pitch` and `yaw` are in radians;
 * `pitch` is the camera's elevation above the horizontal.
 * @returns {number} the distance from the box's centre to the camera
 */
export function frame(THREE, camera, box, { margin = 0.05, pitch, yaw = 0 }) {
  const [sinP, cosP, sinY, cosY] = [Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw)];
  // The camera's axes: `back` points from the centre to the camera, `right` and `up` span the view.
  const back = [sinY * cosP, sinP, cosY * cosP];
  const right = [cosY, 0, -sinY];
  const up = [-sinP * sinY, cosP, -sinP * cosY];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const tanY = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
  const tanX = tanY * camera.aspect;
  const centre = box.getCenter(new THREE.Vector3());
  let distance = 0;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const corner = [x - centre.x, y - centre.y, z - centre.z];
        const across = Math.max(Math.abs(dot(corner, right)) / tanX, Math.abs(dot(corner, up)) / tanY);
        distance = Math.max(distance, dot(corner, back) + across / (1 - margin));
      }

  camera.position.set(centre.x + back[0] * distance, centre.y + back[1] * distance, centre.z + back[2] * distance);
  camera.lookAt(centre);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return distance;
}

/**
 * Whether a point projects inside the camera's view: between its near and far planes, and no nearer the edge of the
 * screen than `margin`.
 *
 * @param {any} THREE the app's three.js namespace
 * @param {any} camera a camera
 * @param {any} point a `Vector3` in world space
 * @param {number} [margin] the fraction of the half-view that must stay clear at the edges, in normalised device
 * coordinates: 0.1 needs the point inside 90% of the view
 * @returns {boolean}
 */
export function inView(THREE, camera, point, margin = 0) {
  camera.updateMatrixWorld();
  const { x, y, z } = point.clone().project(camera);
  const limit = 1 - margin;
  // A point behind the camera projects with z above 1, so the depth test also rules it out.
  return Math.abs(x) <= limit && Math.abs(y) <= limit && z >= -1 && z <= 1;
}

/** Whether a ray from `origin` to `point` meets a solid on the way. A hit at the point itself, such as the floor it stands on, does not count. */
function blocked(THREE, origin, point, solids) {
  const away = point.clone().sub(origin);
  const distance = away.length() - 1e-3;
  if (distance <= 0) return false;
  const raycaster = new THREE.Raycaster(origin, away.normalize(), 0, distance);
  return raycaster.intersectObjects(solids, true).length > 0;
}

/**
 * Whether something in `solids` is between the camera and a point: a ray from the camera to the point meets one of
 * them first. Only hits nearer than the point count, so a point on a solid's surface is not hidden by that solid.
 * The solids' world matrices must be current, as they are after a render.
 *
 * @param {any} THREE the app's three.js namespace
 * @param {any} camera a camera
 * @param {any} point a `Vector3` in world space
 * @param {any[]} solids `Object3D`s, each tested together with its children
 * @returns {boolean}
 */
export function hidden(THREE, camera, point, solids) {
  camera.updateMatrixWorld();
  return blocked(THREE, new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), point, solids);
}

/**
 * A camera that follows an object, keeps looking at it, and rises to see over what comes between them.
 *
 * Each `update(dt)` moves the camera toward `target.position + offset` by at most `speed * dt`, so it trails a moving
 * target and settles on a still one. While the target is `hidden` from the camera, the camera also rises by up to
 * `lift` that step, on top of the speed limit, and keeps what it gained as part of its goal, so it does not sink back
 * and lose sight again. The raise is given back, at `speed`, once the goal itself has a clear view. It never exceeds
 * the length of `offset`, so a target inside a solid does not send the camera away for good.
 *
 * @param {any} THREE the app's three.js namespace
 * @param {any} camera a `PerspectiveCamera`
 * @param {{ target: any, solids?: any[], offset: any, speed?: number, lift?: number }} options `target` is an
 * `Object3D` whose `position` is read on each update; `solids` are the `Object3D`s that can hide it, tested with their
 * children; `offset` is a `Vector3` from the target to the camera's resting place; `speed` is in world units a second;
 * `lift` is in world units a step.
 * @returns {{ update(dt: number): void, snap(): void }} `update` takes the seconds since the last one. `snap` puts the
 * camera at its goal at once, with no raise, looking at the target: use it for a start or a reset.
 */
export function follow(THREE, camera, { target, solids = [], offset, speed = 8, lift = 0.5 }) {
  let raised = 0;
  const base = () => target.position.clone().add(offset);
  const finish = () => {
    camera.lookAt(target.position);
    camera.updateMatrixWorld();
  };
  return {
    update(dt) {
      camera.updateMatrixWorld();
      const goal = base();
      if (hidden(THREE, camera, target.position, solids)) {
        const rise = Math.min(lift, offset.length() - raised);
        if (rise > 0) {
          camera.position.y += rise;
          raised += rise;
        }
      } else if (raised > 0 && !blocked(THREE, goal, target.position, solids)) raised = Math.max(0, raised - speed * dt);
      goal.y += raised;

      const step = speed * dt;
      const toGoal = goal.clone().sub(camera.position);
      if (toGoal.length() <= step) camera.position.copy(goal);
      else camera.position.addScaledVector(toGoal, step / toGoal.length());
      finish();
    },
    snap() {
      raised = 0;
      camera.position.copy(base());
      finish();
    },
  };
}
