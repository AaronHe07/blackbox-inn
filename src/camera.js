import { Box3, Ray, Vector3 } from './vendor/three.module.js';

// Matches the existing 3-world-unit / 1.7-metre character scale.
export const WORLD_UNITS_PER_METER = 3 / 1.7;
export const CAMERA = Object.freeze({ min: 2, max: 28, step: 1.2, radiansPerSecond: 1.38 });
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const zoomDistance = (metres, direction) => clamp(metres + Math.sign(direction) * CAMERA.step, CAMERA.min, CAMERA.max);

// Looking along +Z, screen-right is -X. E turns the view toward that right side.
export const orbitYaw = (yaw, keys, seconds) => yaw + (Number(keys.has('q')) - Number(keys.has('e'))) * CAMERA.radiansPerSecond * seconds;
export const sceneAction = key => key === 'f' ? 'interact' : key === 'q' || key === 'e' ? 'orbit' : null;

export function cameraObstacles(structures, terminal) {
  const boxes = [];
  for (const { site, structure } of structures) {
    if (site.kind === 'dock') continue;
    for (const name of ['shell', 'roof', 'chimney', 'glazing', 'tower-mast', 'room-radar', 'main-turret']) {
      const part = structure.getObjectByName(name);
      if (!part) continue;
      const box = new Box3().setFromObject(part);
      if (!box.isEmpty()) boxes.push(box.expandByScalar(0.22));
    }
  }
  if (terminal) boxes.push(new Box3().setFromObject(terminal).expandByScalar(0.2));
  return boxes;
}

const ray = new Ray(), hit = new Vector3();
export function cameraClearance(origin, end, obstacles, height) {
  const length = origin.distanceTo(end);
  if (length < 1e-6) return length;
  ray.origin.copy(origin);
  ray.direction.subVectors(end, origin).divideScalar(length);
  let stop = length;
  for (const box of obstacles) {
    // The expanded box can just graze the camera pivot. Ignore its exit only
    // when the pivot is already inside it; an entry hit still shortens the arm.
    if (box.containsPoint(origin)) continue;
    if (ray.intersectBox(box, hit)) stop = Math.min(stop, Math.max(0, origin.distanceTo(hit) - 0.24));
  }
  const above = d => {
    ray.at(d, hit);
    return hit.y > height(hit.x, hit.z) + 0.27;
  };
  // Trace along the same sampled terrain used by player movement, including
  // slopes between the pivot and far endpoint. Refine the first contact.
  const steps = Math.max(1, Math.ceil(stop / 0.28));
  for (let i = 1; i <= steps; i++) {
    const d = stop * i / steps;
    if (above(d)) continue;
    let lo = stop * (i - 1) / steps, hi = d;
    for (let j = 0; j < 7; j++) {
      const mid = (lo + hi) / 2;
      if (above(mid)) lo = mid; else hi = mid;
    }
    return Math.max(0, lo - 0.16);
  }
  return stop;
}
