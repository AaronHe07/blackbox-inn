import assert from 'node:assert/strict';
import { Box3, Vector3 } from '../src/vendor/three.module.js';
import { CONFIG } from '../src/data/config.js';
import { CAMERA, cameraClearance, orbitYaw, sceneAction, zoomDistance, WORLD_UNITS_PER_METER } from '../src/camera.js';
import { mapSites, MAP_SIZE, projectMap, markerBearing } from '../src/minimap.js';
import { movementFromYaw } from '../src/player.js';
import { INTRO_LINE_KEYS, INTRO_TIMING } from '../src/intro.js';
import { DICTIONARIES } from '../src/i18n/index.js';

const amount = .2;
const initial = 0;
const q = orbitYaw(initial, new Set(['q']), amount), e = orbitYaw(initial, new Set(['e']), amount);
const screenRight = movementFromYaw(initial, 0, 1);
assert.ok(Math.sin(e) * screenRight.x > 0, 'E points toward the prior screen right');
assert.ok(Math.sin(q) * screenRight.x < 0, 'Q points toward the prior screen left');
assert.equal(orbitYaw(q, new Set(), 4), q);
assert.equal(orbitYaw(q, new Set(['q', 'e']), 4), q);
assert.ok(orbitYaw(q, new Set(['q']), amount) > q);
assert.equal(sceneAction('e'), 'orbit'); assert.equal(sceneAction('q'), 'orbit'); assert.equal(sceneAction('f'), 'interact');
console.log('✓ Q/E 持续向正确屏幕两侧旋转，松键停止；F 独立交互');

let distance = 16;
for (let i = 0; i < 100; i++) distance = zoomDistance(distance, 1);
assert.equal(distance, 28);
for (let i = 0; i < 100; i++) distance = zoomDistance(distance, -1);
assert.equal(distance, 2);
assert.equal(zoomDistance(10, 1), 10 + CAMERA.step);
assert.ok(WORLD_UNITS_PER_METER > 1);
console.log('✓ 滚轮以米为单位按 1.2 调整，范围 2–28 米');

const pivot = new Vector3(0, 2, 0), endpoint = new Vector3(12, 2, 0);
const wall = new Box3(new Vector3(3, 0, -1), new Vector3(5, 4, 1));
assert.equal(cameraClearance(pivot, endpoint, [], () => 0), 12);
assert.ok(cameraClearance(pivot, endpoint, [wall], () => 0) < 3);
assert.ok(cameraClearance(pivot, endpoint, [], x => x > 6 && x < 7 ? 3 : 0) < 6);
assert.equal(cameraClearance(pivot, new Vector3(-12, 2, 0), [wall], () => 0), 12);
console.log('✓ 视线射线在建筑前缩臂，且检查终点前的地形遮挡');

assert.equal(mapSites.length, 12);
assert.equal(new Set(mapSites.map(({ site }) => site.id)).size, 12);
for (const [i, { site, x, y }] of mapSites.entries()) {
  assert.equal(site, CONFIG.locations[i]); assert.deepEqual(projectMap(site.x, site.z), { x, y });
  assert.ok(x > 0 && x < MAP_SIZE.width && y > 0 && y < MAP_SIZE.height);
}
assert.equal(markerBearing(Math.PI), 0); assert.equal(markerBearing(Math.PI / 2), 90);
console.log('✓ 小地图 12 个点共享原坐标，方向箭头对应人物世界朝向');

assert.equal(INTRO_LINE_KEYS.length, 6); assert.equal(INTRO_TIMING.skip, 800);
assert.ok(INTRO_TIMING.char >= 40 && INTRO_TIMING.char <= 60);
for (const key of INTRO_LINE_KEYS) for (const dictionary of Object.values(DICTIONARIES)) assert.ok(dictionary[key].trim());
console.log('✓ 六句双语旁白齐全，48 毫秒打字与 800 毫秒跳过定时');
