import * as THREE from './vendor/three.module.js';
import { CONFIG } from './data/config.js';
import { LAKE, lakeRadius, surfaceHeight, walkHeight, rng } from './terrain.js';

const at = id => CONFIG.locations.find(s => s.id === id);
const door = id => { const s = at(id); return [s.x, s.z + 8]; };
const route = (kind, nodes) => {
  const curve = new THREE.CatmullRomCurve3(nodes.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const length = curve.getLength();
  return { kind, curve, length, points: curve.getSpacedPoints(Math.ceil(length / 2.3)) };
};
export const routes = [
  route('board', [[-45, 64], [-45, 45], [-45, 39]]),
  route('path', [[-45, 39], [-44, 33], [-35, 36], [-28, 47], [-23, 53], door('cabin'), [-4, 53], door('kitchen'), [16, 42], [19, 51], [22, 58], door('watchhouse')]),
  route('steps', [[-45, 33], [-49, 20], [-37, 16], [-26, 12], [-38, 5], [-43, 0], door('workshop'), [-39, -9], door('study')]),
  route('path', [door('study'), [-14, -11], door('lounge'), [8, -14], door('office'), [30, -13], door('medical'), [50, -16], [56.25, -5], [56.25, 4], door('greenhouse')]),
  route('path', [door('study'), [-32, -14], [-37, -20], [-39, -25], door('library')]),
  route('steps', [door('lounge'), [5, -20], [8, -33], [-4, -40], [-21, -46], [-24, -53], [-11, -55], [8, -56], [23, -61], [20, -69], door('tower')]),
];

export function batch(parent, geometries, material, matrices, { cast = false, receive = true, name = '' } = {}) {
  if (!matrices.length) return;
  geometries.forEach(({ geometry, matrix }) => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length), out = new THREE.Matrix4();
    for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrix ? out.multiplyMatrices(matrices[i], matrix) : matrices[i]);
    mesh.name = name; mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.computeBoundingSphere(); parent.add(mesh);
  });
}
const unit = [{ geometry: new THREE.BoxGeometry(1, 1, 1) }];
const dummy = new THREE.Object3D();
function transform(x, y, z, sx, sy, sz, yaw = 0, tilt = 0, roll = 0) {
  dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(tilt, yaw, roll, 'YXZ'); dummy.updateMatrix(); return dummy.matrix.clone();
}
function ribbon(parent, r, material, width, rand, boots) {
  const pos = [], uv = [], colors = [], indices = [], steps = Math.ceil(r.length / 0.22), strips = 15;
  const gravel = new THREE.Color('#8998a4'), snow = new THREE.Color('#d5e1e8'), shade = new THREE.Color();
  for (let i = 0; i <= steps; i++) {
    const p = r.curve.getPointAt(i / steps), t = r.curve.getTangentAt(i / steps);
    const left = width * (1 + Math.sin(i * 0.14) * 0.08 + (rand() - 0.5) * 0.06);
    const right = width * (1 + Math.cos(i * 0.19) * 0.08 + (rand() - 0.5) * 0.06);
    for (let j = 0; j < strips; j++) {
      const u = j / (strips - 1), side = 2 * u - 1, edge = Math.abs(side);
      const offset = (side < 0 ? left : right) * side;
      const x = p.x - t.z * offset, z = p.z + t.x * offset;
      const bank = THREE.MathUtils.smoothstep(edge, 0.61 + Math.sin(i * 0.23 + Math.sign(side)) * 0.11, 0.9);
      const fringe = THREE.MathUtils.smoothstep(edge, 0.89, 1);
      const end = Math.min(1, i / 5, (steps - i) / 5);
      const lift = (0.052 + 0.11 * bank) * end * (1 - fringe) - 0.018 * fringe;
      pos.push(x, surfaceHeight(x, z) + lift, z); uv.push(u, i * 0.072);
      shade.copy(gravel).lerp(snow, bank).multiplyScalar(0.93 + rand() * 0.11); colors.push(shade.r, shade.g, shade.b);
    }
    if (i < steps) for (let j = 0; j < strips - 1; j++) { const a = i * strips + j; indices.push(a, a + 1, a + strips, a + 1, a + strips + 1, a + strips); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.setIndex(indices); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material); mesh.name = 'snowbank-path'; mesh.receiveShadow = true; parent.add(mesh);

  // 鞋底和鞋跟的边缘略高于压实中心，随路面投影，远处仍是一批绘制。
  const tread = new THREE.Color('#637482'), lip = new THREE.Color('#a1b2bf');
  const count = Math.floor(r.length / 0.8);
  for (let i = 2; i < count - 2; i++) {
    if (i % 26 >= 11 || rand() < 0.14 || (i % 2 && r.kind === 'steps')) continue;
    const u = (i + rand() * 0.23) / count;
    const p = r.curve.getPointAt(u), t = r.curve.getTangentAt(u), side = i % 2 ? -1 : 1;
    const offset = side * (0.18 + rand() * 0.09) + Math.sin(i * 0.13) * 0.37;
    const put = (along, across, y, color) => {
      const x = p.x + t.x * along - t.z * (offset + across), z = p.z + t.z * along + t.x * (offset + across);
      boots.pos.push(x, surfaceHeight(x, z) + y, z); boots.colors.push(color.r, color.g, color.b);
    };
    for (const [along, length, halfWidth] of [[0.09, 0.35, 0.136], [-0.19, 0.16, 0.102]]) {
      const a = boots.pos.length / 3;
      put(along, 0, 0.069, tread);
      for (let j = 0; j < 8; j++) {
        const phi = j / 8 * Math.PI * 2;
        put(along + Math.cos(phi) * length / 2, Math.sin(phi) * halfWidth, 0.089, lip);
        boots.indices.push(a, a + 1 + (j + 1) % 8, a + 1 + j);
      }
    }
  }
}
export function buildPaths(parent, mats) {
  const wood = [], stone = [], metal = [], caps = [], lit = [], wirePts = [], rand = rng(3901);
  const boots = { pos: [], colors: [], indices: [] };
  const gravel = new THREE.MeshStandardMaterial({ vertexColors: true, map: mats.snow.map, roughness: 1, side: THREE.DoubleSide });
  for (const r of routes) {
    if (r.kind !== 'board') ribbon(parent, r, gravel, r.kind === 'steps' ? 2.1 : 1.85, rand, boots);
    if (r.kind === 'board' || r.kind === 'steps') {
      const count = Math.ceil(r.length / (r.kind === 'board' ? 0.64 : 1.8));
      for (let i = 0; i < count; i++) {
        const p = r.curve.getPointAt((i + 0.5) / count), t = r.curve.getTangentAt((i + 0.5) / count), yaw = Math.atan2(t.x, t.z);
        if (r.kind === 'board') {
          wood.push(transform(p.x, 0.61, p.z, 5.2, 0.25, 0.61, yaw));
          if (i % 5 === 0) for (const dx of [-2.46, 2.46]) {
            const floor = surfaceHeight(p.x + dx, p.z) - 0.38;
            if (floor < 0.57) wood.push(transform(p.x + dx, (floor + 0.57) / 2, p.z, 0.24, 0.57 - floor, 0.27));
          }
        } else {
          const dy = (surfaceHeight(p.x + t.x, p.z + t.z) - surfaceHeight(p.x - t.x, p.z - t.z)) / 2;
          const cross = (surfaceHeight(p.x - t.z, p.z + t.x) - surfaceHeight(p.x + t.z, p.z - t.x)) / 2;
          if (Math.abs(dy) < 0.88 && Math.abs(cross) < 0.95) {
            for (let col = -1; col <= 1; col++) {
              const lateral = col * 1.02, x = p.x + t.z * lateral, z = p.z - t.x * lateral;
              const y = surfaceHeight(x, z), pitch = -Math.atan(dy * 0.86), roll = Math.atan(cross * -0.86);
              stone.push(transform(x, y + 0.02, z, 1.00, 0.22, 0.93, yaw, pitch, roll));
              if (col && rand() < 0.6) caps.push(transform(x + t.z * col * 0.36, y - cross * col * 0.36 + 0.137, z - t.x * col * 0.36, 0.22 + rand() * 0.14, 0.039, 0.66, yaw, pitch, roll));
            }
          }
        }
      }
    }
    const n = Math.ceil(r.length / 3.5);
    let previous = null;
    for (let i = 0; i <= n; i++) {
      const p = r.curve.getPointAt(i / n), t = r.curve.getTangentAt(i / n), side = r.kind === 'board' ? 2.39 : 2.9;
      const x = p.x - t.z * side, z = p.z + t.x * side;
      const y = r.kind === 'board' ? 0.76 : surfaceHeight(x, z);
      const post = new THREE.Vector3(x, y + 0.8, z);
      if (r.kind === 'board' || (i % 9 >= 2 && i % 9 <= 6)) {
        wood.push(transform(x, y + 0.52, z, 0.24, 1.14, 0.23)); caps.push(transform(x, y + 1.12, z, 0.29, 0.12, 0.28));
        if (previous && previous.distanceTo(post) < 5) {
          const m = previous.clone().add(post).multiplyScalar(0.5), v = post.clone().sub(previous);
          wood.push(transform(m.x, m.y, m.z, 0.15, 0.21, v.length(), Math.atan2(v.x, v.z), -Math.atan2(v.y, Math.hypot(v.x, v.z))));
        }
        previous = post;
      } else previous = null;
      if (i % 6 === 2 && r.kind !== 'board') {
        const wx = p.x + t.z * 4.4, wz = p.z - t.x * 4.4, wy = surfaceHeight(wx, wz);
        if (CONFIG.locations.some(s => Math.hypot(s.x - wx, s.z - wz) < 9)) continue;
        wood.push(transform(wx, wy + 2.55, wz, 0.25, 5.4, 0.27), transform(wx, wy + 5.1, wz, 1.74, 0.16, 0.19));
        metal.push(transform(wx, wy + 4.64, wz, 0.95, 0.14, 0.18));
        lit.push(transform(wx + 0.51, wy + 4.57, wz, 0.28, 0.26, 0.22));
        wirePts.push(new THREE.Vector3(wx, wy + 5.2, wz));
      }
    }
  }
  const prints = new THREE.BufferGeometry();
  prints.setAttribute('position', new THREE.Float32BufferAttribute(boots.pos, 3));
  prints.setAttribute('color', new THREE.Float32BufferAttribute(boots.colors, 3));
  prints.setIndex(boots.indices); prints.computeVertexNormals();
  const tracks = new THREE.Mesh(prints, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  tracks.name = 'boot-tracks'; tracks.receiveShadow = true; parent.add(tracks);
  const wires = [];
  for (let i = 1; i < wirePts.length; i++) {
    const a = wirePts[i - 1], b = wirePts[i], d = a.distanceTo(b); if (d > 31 || d < 3) continue;
    const m = a.clone().lerp(b, 0.5); m.y -= d * 0.105;
    const points = new THREE.QuadraticBezierCurve3(a, m, b).getPoints(12);
    for (let j = 1; j < points.length; j++) wires.push(points[j - 1], points[j]);
  }
  parent.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wires), new THREE.LineBasicMaterial({ color: '#252d37' })));
  batch(parent, unit, mats.wood, wood); batch(parent, unit, mats.stone, stone, { name: 'stone-treads' });
  batch(parent, unit, mats.metal, metal); batch(parent, unit, mats.snow, caps);
  batch(parent, unit, new THREE.MeshStandardMaterial({ color: '#ffc88d', emissive: '#eb9444', emissiveIntensity: 1.28 }), lit);
}

function modelBatches(template, materialAdjust) {
  const groups = []; template.updateMatrixWorld(true);
  template.traverse(mesh => {
    if (!mesh.isMesh || mesh.isSkinnedMesh) return;
    groups.push({ geometry: mesh.geometry, matrix: mesh.matrixWorld.clone(), material: mesh.material });
  });
  return groups.map(m => ({ ...m, material: materialAdjust ? materialAdjust(m.material) : m.material }));
}
function forestFallback(parent, matrices, mats) {
  const branch = [], cover = [], trunks = [], rand = rng(4851), tilt = new THREE.Matrix4();
  const base = [{ geometry: new THREE.CylinderGeometry(0.08, 0.62, 1, 7, 1) }], wood = [{ geometry: new THREE.CylinderGeometry(0.11, 0.21, 1, 6) }];
  for (const matrix of matrices) {
    trunks.push(new THREE.Matrix4().multiplyMatrices(matrix, transform(0, 1.48, 0, 1, 3.0, 1)));
    for (let j = 0; j < 5; j++) {
      const y = 1.6 + j * 0.83, s = 2.85 - j * 0.49, a = rand() * 6.28;
      tilt.multiplyMatrices(matrix, transform(0, y, 0, s, 1.43, s * 0.82, a, (rand() - 0.5) * 0.24)); branch.push(tilt.clone());
      cover.push(new THREE.Matrix4().multiplyMatrices(matrix, transform(-0.08, y + 0.31, 0.03, s * 0.79, 1.05, s * 0.66, a, (rand() - 0.5) * 0.12)));
    }
  }
  batch(parent, wood, mats.wood, trunks, { cast: true });
  batch(parent, base, new THREE.MeshStandardMaterial({ color: '#304d50', flatShading: true, roughness: 1 }), branch, { cast: true });
  batch(parent, base, mats.snow, cover);
}
export function populateNature(parent, mats, models = {}) {
  parent.clear();
  const r = rng(81291), trees = [], rocks = [], powder = [], stumps = [];
  const roadPts = routes.flatMap(path => path.points), closeRoad = (x, z, d) => roadPts.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < d * d);
  const clear = (x, z, d) => !CONFIG.locations.some(s => Math.hypot(x - s.x, z - s.z) < d) && !(Math.abs(x - LAKE.x) < 5 && z > 27 && z < 69);
  const treeSpots = [];
  for (let i = 0; trees.length < 420 && i < 4500; i++) {
    const x = (r() - 0.5) * 201, z = (r() - 0.5) * 198, y = surfaceHeight(x, z);
    if (lakeRadius(x, z) < 1.22 || !clear(x, z, 12.5) || closeRoad(x, z, 4.9) || (y > 54 && r() < 0.61) || treeSpots.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 8)) continue;
    const s = 0.74 + r() * 0.66, yaw = r() * 6.28;
    treeSpots.push([x, z]); trees.push(transform(x, y - 0.08, z, s * 0.91, s, s * 0.91, yaw));
    if (i % 11 === 0) stumps.push(transform(x - 1, y - 0.05, z + 1, 1, 0.65, 1, yaw));
  }
  for (let i = 0; rocks.length < 178 && i < 1500; i++) {
    const x = (r() - 0.5) * 201, z = (r() - 0.5) * 201;
    if (lakeRadius(x, z) < 0.99 || !clear(x, z, 8.2) || closeRoad(x, z, 3.8)) continue;
    const s = 0.35 + r() * 1.52;
    rocks.push(transform(x, surfaceHeight(x, z) - 0.1, z, s, s * (0.55 + r() * 0.55), s * (0.68 + r() * 0.51), r() * 6.28));
  }
  for (let i = 0; powder.length < 254 && i < 2000; i++) {
    const s = CONFIG.locations[i % CONFIG.locations.length], a = r() * 6.28, rad = 7.1 + r() * 16;
    const x = s.x + Math.cos(a) * rad, z = s.z + Math.sin(a) * rad;
    if (lakeRadius(x, z) < 1.11 || !clear(x, z, 6.9) || closeRoad(x, z, 2.5)) continue;
    powder.push(transform(x, surfaceHeight(x, z) - 0.16, z, 0.6 + r() * 1.7, 0.4 + r() * 0.66, 0.68 + r() * 1.33, a));
  }
  for (const [set, variants, material, type] of [[trees, models.trees, mats.snow, 'tree'], [rocks, models.rocks, mats.stone, 'rock']]) {
    if (variants?.length) {
      variants.forEach((template, i) => {
        const parts = modelBatches(template);
        const size = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3());
        const desired = type === 'tree' ? 6.8 - (i % 4) * 0.55 : 2.38 + (i % 3) * 0.18;
        const scale = desired / Math.max(0.001, type === 'tree' ? size.y : Math.max(size.x, size.z));
        const resize = new THREE.Matrix4().makeScale(scale, scale, scale);
        const instances = set.filter((_, index) => index % variants.length === i);
        for (const part of parts) {
          part.matrix.premultiply(resize);
          batch(parent, [part], part.material, instances, { cast: type === 'tree' });
        }
        if (type === 'tree' && parts.length && !template.name.includes('snow-pine')) {
          size.multiplyScalar(scale);
          const snowCap = [{ geometry: new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2) }];
          const layers = [];
          for (const matrix of instances) for (const [ratio, spread] of [[0.45, 0.39], [0.63, 0.30], [0.79, 0.19]]) {
            layers.push(new THREE.Matrix4().multiplyMatrices(matrix, transform(0.11, size.y * ratio, -0.11, size.x * spread, size.y * 0.105, size.z * spread)));
          }
          batch(parent, snowCap, mats.snow, layers);
        }
      });
    } else if (type === 'tree') forestFallback(parent, set, mats);
    else {
      const g = new THREE.IcosahedronGeometry(1.15, 1); g.translate(0, 0.63, 0); batch(parent, [{ geometry: g }], material, set);
    }
  }
  const driftGeo = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  batch(parent, [{ geometry: driftGeo }], mats.snow, powder);
  batch(parent, [{ geometry: new THREE.CylinderGeometry(0.44, 0.59, 1, 7) }], mats.wood, stumps);
  parent.userData.density = { trees: trees.length, rocks: rocks.length, snow: powder.length };
}
