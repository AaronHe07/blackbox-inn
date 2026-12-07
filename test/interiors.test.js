import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../src/vendor/three.module.js';
import { CONFIG } from '../src/data/config.js';
import { ROOM_CLUES } from '../src/data/case.js';
import { buildInterior, INDOOR_NPCS, ROOM_BOUNDS, ROOM_RANGE, ROOM_TRANSITION_MS, ROOMS, roomCamera, roomTarget, roomZoom } from '../src/interiors.js';
import { loadCharacter } from '../src/models.js';
import { applyPose } from '../src/poses.js';
import { t, setLanguage } from '../src/i18n/index.js';

assert.deepEqual(Object.fromEntries(Object.entries(ROOMS).map(([id, room]) => [id, room.npc])), {
  lounge: 'elena', study: 'vale', greenhouse: 'mira', tower: 'kade', kitchen: 'ash', cabin: 'rusk',
});
assert.equal(INDOOR_NPCS.size, 6);
assert.equal(ROOM_TRANSITION_MS, 300);
const point = (x, z) => new THREE.Vector3(x, 0, z);
const used = new Set();
const cameras = new THREE.PerspectiveCamera();
for (const site of Object.keys(ROOMS)) {
  const room = buildInterior(site);
  assert.ok(CONFIG.locations.some(s => s.id === site));
  assert.ok(ROOM_CLUES[site]?.length);
  for (const lang of ['zh', 'en']) { setLanguage(lang); assert.notEqual(t(`room.${site}`), `room.${site}`); }
  assert.ok(room.scene.isScene && !used.has(room.scene)); used.add(room.scene);
  assert.equal(room.scene.getObjectByName(`room-${site}`).children.some(child => child.userData.clueGlow), false);
  assert.equal(room.blocked(room.spawn.x, room.spawn.z), false);
  assert.ok(room.blocked(room.actor.position.x, room.actor.position.z));
  const exit = { kind: 'exit', object: room.exit }; const person = { kind: 'character', object: room.actor };
  assert.equal(roomTarget(room.spawn, [person, exit]), exit);
  assert.equal(roomTarget(room.actor.position, [exit, person]), person);
  assert.equal(roomTarget(point(room.exit.position.x + ROOM_RANGE, room.exit.position.z), [exit]), null);
  assert.equal(roomTarget(point(room.exit.position.x + ROOM_RANGE - .01, room.exit.position.z), [exit]), exit);
  assert.equal(roomTarget(point(-5, 2.8), [exit, person]), null);
  for (const pos of [room.spawn, point(-5.5, -5), point(5.5, 5), point(0, 0)]) {
    for (const zoom of [2, 5, 8]) for (const aspect of [.55, 1.6]) {
      roomCamera(cameras, pos, zoom, aspect);
      assert.ok(Math.abs(cameras.position.x) < ROOM_BOUNDS.x && Math.abs(cameras.position.z) < ROOM_BOUNDS.z);
      assert.ok(cameras.position.y > 0 && cameras.fov < 90);
    }
  }
}
assert.equal(roomZoom(2, -1), 2); assert.equal(roomZoom(8, 1), 8); assert.equal(roomZoom(5, 1), 6.2);
console.log('✓ 六间独立室内、原站点物证、双语房名、碰撞、两米交互和相机范围');

const nativeFetch = globalThis.fetch;
const nativeProgress = globalThis.ProgressEvent;
globalThis.fetch = request => Promise.resolve(new Response(readFileSync(new URL(typeof request === 'string' ? request : request.url))));
if (!nativeProgress) globalThis.ProgressEvent = class { constructor(type, fields) { Object.assign(this, { type }, fields); } };
try {
  const profiles = new Set();
  for (const [site, spec] of Object.entries(ROOMS)) {
    const rig = await loadCharacter(spec.npc);
    rig.play('talk'); rig.mixer.update(.45);
    const activity = applyPose(rig, spec.pose ?? site);
    const { bones, prop, update, seated } = activity;
    assert.equal(prop.parent, bones.HandR, site);
    assert.equal(seated, !['greenhouse', 'kitchen'].includes(site));
    assert.equal(bones.KneeR.rotation.x > 1, seated);
    profiles.add([bones.KneeL.rotation.x, bones.ElbowL.rotation.x, bones.Head.rotation.x].join(','));
    const hipY = bones.Hips.position.y;
    const saved = bones.Torso.quaternion.clone();
    rig.play('talk'); rig.mixer.update(1.2);
    assert.ok(saved.angleTo(bones.Torso.quaternion) < 1e-6, site);
    const hand = prop.getWorldPosition(new THREE.Vector3());
    update(1.34);
    assert.ok(saved.angleTo(bones.Torso.quaternion) > .004, site);
    assert.ok(hand.distanceTo(prop.getWorldPosition(new THREE.Vector3())) > .003, site);
    for (let i = 0; i < 150; i++) update(1000 + i * .08);
    assert.equal(bones.Hips.position.y, hipY);
    assert.ok(Math.abs(bones.Torso.rotation.x) < .19);
    rig.root.updateWorldMatrix(true, true);
    const heels = new THREE.Box3().setFromObject(bones.FootL, true).union(new THREE.Box3().setFromObject(bones.FootR, true));
    assert.ok(Math.abs(heels.min.y) < 1e-5, site);
  }
  assert.equal(profiles.size, 6);
} finally {
  globalThis.fetch = nativeFetch;
  if (!nativeProgress) delete globalThis.ProgressEvent;
}
console.log('✓ 真实冬装骨骼：六种姿势可区分，手骨挂件随动，停止 mixer 后不回站姿，循环不积累误差');
