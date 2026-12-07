import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from '../src/vendor/three.module.js';
import { CONFIG } from '../src/data/config.js';
import { ROOM_CLUES } from '../src/data/case.js';
import { LAKE, SPAWN, TERRAIN_SEED, WORLD_HALF, dockHeight, height, lakeRadius, makeRidges, makeTerrain, surfaceHeight, walkHeight } from '../src/terrain.js';
import { routes, buildPaths, populateNature } from '../src/scenery.js';
import { buildStructure } from '../src/structures.js';
import { makeClueProp, markClueGlow } from '../src/clueProps.js';
import { CHARACTER_MODELS, WORLD_UNITS_PER_METER, loadCharacter } from '../src/models.js';

const points = [[-74, -1], [53, -57], [24, 13], [0, -61]];
assert.deepEqual(points.map(p => height(...p)), points.map(p => height(...p, TERRAIN_SEED)));
assert.notDeepEqual(points.map(p => height(...p)), points.map(p => height(...p, TERRAIN_SEED + 1)));
console.log('✓ 固定种子可复现，不同种子改变积雪地貌');

const mesh = makeTerrain(null); mesh.updateMatrixWorld(true);
for (const [x, z] of points) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 130, z), new THREE.Vector3(0, -1, 0));
  const [hit] = ray.intersectObject(mesh);
  assert.ok(hit && Math.abs(hit.point.y - surfaceHeight(x, z)) < 1e-5);
}
const { position, color } = mesh.geometry.attributes;
assert.equal(position.count, 192 ** 2);
assert.equal(mesh.geometry.index.count, 191 ** 2 * 6);
const cell = 2 * WORLD_HALF / 191;
for (const [ix, iz] of [[1, 117], [15, 140], [96, 67], [190, 190]]) {
  for (const [fx, fz] of [[0.18, 0.31], [0.57, 0.43], [0.69, 0.83]]) {
    const x = (ix + fx) * cell - WORLD_HALF, z = (iz + fz) * cell - WORLD_HALF;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 150, z), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObject(mesh);
    assert.ok(hit && Math.abs(hit.point.y - surfaceHeight(x, z)) < 1e-5);
  }
}
const sampleIndex = (x, z) => Math.round((x + WORLD_HALF) / cell) + 192 * Math.round((z + WORLD_HALF) / cell);
const ic = sampleIndex(LAKE.x, LAKE.z), sn = sampleIndex(-15, 48);
assert.ok(color.getZ(ic) / color.getX(ic) > color.getZ(sn) / color.getX(sn));
console.log('✓ 192×192 顶点，渲染与脚下采样在各三角形内一致，冰湖与平地雪色可区分');

const ridges = makeRidges();
const ridgePos = ridges.geometry.attributes.position;
assert.equal(ridgePos.count, 3 * 4 * 192);
assert.deepEqual([0, 1, 2].map(i => Math.round(Math.hypot(ridgePos.getX(i * 768 + 576), ridgePos.getZ(i * 768 + 576)) / 10)), [17, 24, 30]);
assert.notEqual(ridges.geometry.attributes.color.getX(576), ridges.geometry.attributes.color.getX(2112));
console.log('✓ 三层不同距离和色调的山脊合并为单个网格');

const tiers = [0, 25, 60].map(h => CONFIG.locations.filter(s => s.h === h));
for (const group of tiers) assert.ok(group.length > 0);
for (const { id, x, z, h } of CONFIG.locations) {
  assert.ok(Math.abs(surfaceHeight(x, z) - h) < 0.5);
  if (id === 'dock') continue;
  for (const dx of [-5.25, 0, 5.25]) for (const dz of [-3.82, 0, 3.82]) {
    assert.ok(Math.abs(surfaceHeight(x + dx, z + dz) - h) < 0.05, id);
  }
}
assert.ok(Math.max(...tiers[0].map(s => surfaceHeight(s.x, s.z))) + 20 < surfaceHeight(tiers[1][0].x, tiers[1][0].z));
assert.ok(surfaceHeight(tiers[1][0].x, tiers[1][0].z) + 30 < surfaceHeight(tiers[2][0].x, tiers[2][0].z));
console.log('✓ 十二处调查点的地基与 0/25/60 米地形对齐');

assert.ok(surfaceHeight(LAKE.x, LAKE.z) + 4 < LAKE.level);
assert.ok(surfaceHeight(LAKE.x + LAKE.rx * 1.2, LAKE.z) > LAKE.level);
assert.ok(walkHeight(LAKE.x, LAKE.z) > LAKE.level);
assert.ok(lakeRadius(SPAWN.x, SPAWN.z) > 1);
console.log('✓ 湖盆下凹，码头栈道在冰面以上');

for (const route of routes) {
  const nodes = route.curve.getSpacedPoints(Math.ceil(route.length));
  const ys = nodes.map(p => walkHeight(p.x, p.z));
  assert.ok(ys.every(y => Number.isFinite(y)));
  assert.ok(ys.slice(1).every((y, i) => Math.abs(y - ys[i]) <= 1.65));
  for (const p of route.curve.getSpacedPoints(Math.ceil(route.length * 4))) {
    assert.ok(!CONFIG.locations.some(s => s.id !== 'dock' && Math.abs(p.x - s.x) < 5.68 && Math.abs(p.z - s.z) < 4.9));
    assert.ok(lakeRadius(p.x, p.z) >= 1.01 || dockHeight(p.x, p.z) !== undefined);
  }
}
console.log('✓ 六条主路不穿过建筑或非栈道冰面，坡度满足通行要求');

const materials = Object.fromEntries(['stone', 'wood', 'snow', 'metal'].map(key => [key, new THREE.MeshStandardMaterial()]));
const paths = new THREE.Group(); buildPaths(paths, materials);
const ribbons = paths.children.filter(child => child.name === 'snowbank-path');
assert.equal(ribbons.length, routes.filter(route => route.kind !== 'board').length);
for (const { geometry } of ribbons) {
  const { position, color } = geometry.attributes;
  assert.ok(color.getX(2 * 15 + 1) > color.getX(2 * 15 + 7));
  for (let i = 0; i < position.count; i += 11) {
    const lift = position.getY(i) - surfaceHeight(position.getX(i), position.getZ(i));
    assert.ok(lift > -0.021 && lift < 0.17);
  }
}
const footprints = paths.getObjectByName('boot-tracks').geometry.attributes.position;
assert.ok(footprints.count > 180);
assert.ok(footprints.getY(0) - surfaceHeight(footprints.getX(0), footprints.getZ(0)) < footprints.getY(1) - surfaceHeight(footprints.getX(1), footprints.getZ(1)));
const treads = paths.getObjectByName('stone-treads');
assert.ok(treads.isInstancedMesh && treads.count > 30);
console.log('✓ 路缘积雪贴地，鞋印中心低于边缘，石阶批量实例化');

for (const site of CONFIG.locations) {
  const structure = buildStructure(site, materials);
  let meshes = 0;
  structure.traverse(node => { if (node.isMesh) { assert.ok(node.isInstancedMesh); meshes++; } });
  assert.ok(meshes > 0 && meshes <= (['study', 'lounge'].includes(site.id) ? 42 : 32), site.id);
  if (site.id === 'dock') continue;
  const base = structure.getObjectByName('foundation');
  const bounds = new THREE.Box3().setFromObject(base);
  assert.ok(bounds.min.y < 0 && bounds.max.y > 0.37, site.id);
  if (site.kind === 'greenhouse') assert.ok(structure.getObjectByName('glazing').children.some(child => child.material.transparent));
  else if (site.kind === 'tower') {
    assert.ok(structure.getObjectByName('room-radar').children.some(child => child.geometry.type === 'LatheGeometry'));
    assert.ok(structure.getObjectByName('tower-mast').children.some(child => child.material.emissiveIntensity > 1));
  } else {
    assert.ok(structure.getObjectByName('roof').children.some(child => child.geometry.type === 'CylinderGeometry' && !child.castShadow && child.count > 6));
    assert.ok(structure.getObjectByName('facade').children.some(child => child.material.type === 'MeshBasicMaterial'));
    const chimney = new THREE.Box3().setFromObject(structure.getObjectByName('chimney'));
    assert.ok(structure.userData.smokeAnchor.y > chimney.max.y);
    if (['study', 'lounge'].includes(site.id)) {
      const roof = new THREE.Box3().setFromObject(structure.getObjectByName('roof'));
      const turret = new THREE.Box3().setFromObject(structure.getObjectByName('main-turret'));
      assert.ok(turret.max.y > roof.max.y + 1);
    }
  }
}
console.log('✓ 石基嵌入地表，建筑细节全部分批实例化，主楼塔楼、机房雷达、温室和通信塔可区分');

const nature = new THREE.Group(); populateNature(nature, materials);
assert.deepEqual(nature.userData.density, { trees: 420, rocks: 178, snow: 254 });
assert.ok(nature.children.every(child => child.isInstancedMesh && !child.userData.clueGlow));
console.log('✓ 420 棵树、178 块岩石、254 处雪堆均批量实例化，且不带线索微光');

const ordinary = new THREE.Group();
const physicalIds = [...new Set(Object.values(ROOM_CLUES).flat())];
for (const id of physicalIds) {
  const prop = makeClueProp(id); assert.ok(prop.children.length, id);
  const glow = markClueGlow(prop); assert.equal(prop.userData.clueGlow, true);
  const light = () => { let total = 0; prop.traverseVisible(m => { const e = m.material?.emissive; if (e) total += Math.hypot(e.r, e.g, e.b) * m.material.emissiveIntensity; }); return total; };
  glow.update(15, 2); const baseline = light();
  glow.update(3, 2); assert.ok(light() > baseline);
  glow.update(9, 2); assert.equal(light(), baseline);
}
assert.equal(ordinary.userData.clueGlow, undefined);
console.log('✓ 所有现场物证均有造型和近距微光；远处恢复原色');

const directory = new URL('../src/vendor/models/', import.meta.url);
const manifest = readFileSync(new URL('THIRD-PARTY.txt', directory), 'utf8');
const local = new Map();
for (const f of readdirSync(directory).filter(f => f.endsWith('.glb'))) {
  const b = readFileSync(new URL(f, directory));
  assert.equal(b.toString('ascii', 0, 4), 'glTF', f);
  assert.equal(b.readUInt32LE(8), b.length, f);
  assert.ok(manifest.includes(`${createHash('sha256').update(b).digest('hex')}  ${f}`), f);
  const asset = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  assert.ok([...(asset.buffers ?? []), ...(asset.images ?? [])].every(a => !a.uri || a.uri.startsWith('data:')), f);
  local.set(f, asset);
}
assert.ok(local.get('WinterHead.glb')?.meshes.length);
assert.equal(Object.keys(CHARACTER_MODELS).length, 12);
assert.equal(new Set(Object.values(CHARACTER_MODELS).map(spec => spec.style)).size, 12);
console.log(`✓ ${local.size} 个本地 GLB 校验和有效，无外部依赖`);

// Serve bundled bytes to r160's actual GLTFLoader without starting an HTTP server.
const nativeFetch = globalThis.fetch;
const nativeProgress = globalThis.ProgressEvent;
globalThis.fetch = request => {
  const url = typeof request === 'string' ? request : request.url;
  assert.ok(url.startsWith(directory.href), url);
  return Promise.resolve(new Response(readFileSync(new URL(url)), { headers: { 'Content-Type': 'model/gltf-binary' } }));
};
if (!nativeProgress) globalThis.ProgressEvent = class { constructor(type, fields) { Object.assign(this, { type }, fields); } };
try {
  const measure = new THREE.Box3();
  for (const [id, spec] of Object.entries(CHARACTER_MODELS)) {
    const { root, mixer, play } = await loadCharacter(id);
    root.updateMatrixWorld(true);
    measure.setFromObject(root, true);
    assert.ok(Math.abs(measure.min.y) < 1e-4, id);
    assert.ok(Math.abs(measure.max.y - spec.height * WORLD_UNITS_PER_METER) < 1e-4, id);
    assert.ok(root.getObjectByProperty('isSkinnedMesh', true), id);
    const head = root.getObjectByName('Head'), first = head.quaternion.clone();
    play(id === 'victor' ? 'still' : id === 'player' ? 'walk' : 'talk');
    mixer.update(0.33);
    assert.equal(first.angleTo(head.quaternion) < 1e-5, id === 'victor', id);
  }
} finally {
  globalThis.fetch = nativeFetch;
  if (!nativeProgress) delete globalThis.ProgressEvent;
}
console.log('✓ 12 套冬装人形实际载入、待机贴地、动态角色骨骼变化，Victor 保持静止');
