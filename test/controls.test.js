import assert from 'node:assert/strict';
import * as THREE from '../src/vendor/three.module.js';
import { movementFromForward, movementFromYaw } from '../src/player.js';

const origin = new THREE.Vector3(4, 12, 7);
for (const degrees of [0, 90, 180, 270]) {
  const yaw = degrees * Math.PI / 180, camera = new THREE.PerspectiveCamera(52, 1.6, 0.1, 300);
  camera.position.copy(origin).add(new THREE.Vector3(-Math.sin(yaw) * 14, 8, -Math.cos(yaw) * 14));
  camera.lookAt(origin); camera.updateMatrixWorld();
  const before = origin.clone().project(camera), view = camera.getWorldDirection(new THREE.Vector3());
  for (const [key, f, s, axis, sign] of [['A',0,-1,'x',-1], ['D',0,1,'x',1], ['W',1,0,'y',1], ['S',-1,0,'y',-1]]) {
    const v = movementFromForward(view.x, view.z, f, s), pure = movementFromYaw(yaw, f, s);
    assert.ok(Math.abs(v.x - pure.x) + Math.abs(v.z - pure.z) < 1e-9);
    const after = origin.clone().add(new THREE.Vector3(v.x, 0, v.z)).project(camera);
    assert.ok((after[axis] - before[axis]) * sign > 0.001, `${degrees}°: ${key} should move toward ${axis} ${sign}`);
  }
  console.log(`✓ 镜头 ${degrees}°：A/D 左右、W/S 前后`);
}
assert.deepEqual(movementFromYaw(0, 0, 0), { x: 0, z: 0 });
const diagonal = movementFromYaw(0.91, 1, 1);
assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-10);
console.log('✓ 斜向移动不额外加速');
