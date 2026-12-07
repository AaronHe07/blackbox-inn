import * as THREE from './vendor/three.module.js';
import { CONFIG } from './data/config.js';

export const TERRAIN_SEED = 418261;
export const WORLD_HALF = 110;
export const LAKE = Object.freeze({ x: -45, z: 62, rx: 26, rz: 16, level: 0.15 });
export const SPAWN = Object.freeze({ x: -45, z: 30 });
const SIDE = 192, N = SIDE - 1, cell = WORLD_HALF * 2 / N;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (lo, hi, n) => { const t = clamp((n - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
export function rng(seed = TERRAIN_SEED) {
  let n = seed >>> 0;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function grad(ix, iz, x, z, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const angle = ((h >>> 0) & 65535) * Math.PI / 32768;
  return Math.cos(angle) * x + Math.sin(angle) * z;
}
function noise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), a = x - ix, b = z - iz;
  const u = a ** 3 * (a * (a * 6 - 15) + 10), v = b ** 3 * (b * (b * 6 - 15) + 10);
  return lerp(lerp(grad(ix, iz, a, b, seed), grad(ix + 1, iz, a - 1, b, seed), u),
    lerp(grad(ix, iz + 1, a, b - 1, seed), grad(ix + 1, iz + 1, a - 1, b - 1, seed), u), v);
}
export function fbm(x, z, seed = TERRAIN_SEED) {
  let value = 0, f = 0.029, a = 1;
  for (let i = 0; i < 4; i++, f *= 2, a *= 0.48) value += a * noise(x * f, z * f, seed + i * 3037);
  return value;
}
export const lakeRadius = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
export function dockHeight(x, z) {
  if (Math.abs(x - LAKE.x) <= 2.6 && z >= 39 && z <= 64) return 0.76;
  return undefined;
}
export function height(x, z, seed = TERRAIN_SEED) {
  const shape = fbm(x, z, seed), edge = smooth(45, 105, Math.abs(x - 6 + 8 * Math.sin(z * 0.04)));
  const slope = 25 * smooth(31, -10, z) + 35 * smooth(-42, -78, z);
  let y = slope + shape * (6 + edge * 14) + edge * (16 + 10 * Math.cos(z * 0.05));
  y += 1.15 * smooth(26, 29, z);
  y += 0.27 * noise(x * 0.32, z * 0.32, seed + 521) + 0.10 * noise(x * 0.69, z * 0.69, seed + 2147);
  let apron = 0;
  for (const s of CONFIG.locations) {
    const d = Math.hypot(x - s.x, (z - s.z) * 0.94);
    if (d < 14) y = lerp(s.h + (s.id === 'dock' ? 0.36 : 0), y, smooth(7.45, 14, d));
    if (s.id !== 'dock' && d < 8.8) apron = Math.max(apron, 1 - smooth(7.45, 8.8, d));
  }
  const r = lakeRadius(x, z);
  if (r < 1.22) {
    const bank = Math.max(smooth(0.95, 1.22, r), apron * smooth(1.02, 1.10, r));
    y = lerp(-5.6 + 7.4 * Math.min(r, 1.01) ** 3 + shape * 0.4, y, bank);
  }
  if (z > 37 && z < 66 && Math.abs(x - LAKE.x) < 5) {
    const trim = (1 - smooth(2.8, 5, Math.abs(x - LAKE.x))) * smooth(37, 41, z) * (1 - smooth(64, 66, z));
    y = lerp(y, Math.min(y, 0.42), trim);
  }
  return y;
}
const samples = new Float32Array(SIDE ** 2);
for (let iz = 0; iz < SIDE; iz++) for (let ix = 0; ix < SIDE; ix++) {
  samples[iz * SIDE + ix] = height(ix * cell - WORLD_HALF, iz * cell - WORLD_HALF);
}
// 渲染与碰撞共用高程和同一条网格对角线。
export function surfaceHeight(x, z) {
  const u = clamp((x + WORLD_HALF) / cell, 0, N), v = clamp((z + WORLD_HALF) / cell, 0, N);
  const ix = Math.min(N - 1, Math.floor(u)), iz = Math.min(N - 1, Math.floor(v));
  const fx = u - ix, fz = v - iz, a = iz * SIDE + ix, b = a + SIDE;
  if (fx + fz <= 1) return samples[a] + fx * (samples[a + 1] - samples[a]) + fz * (samples[b] - samples[a]);
  return samples[b + 1] + (1 - fx) * (samples[b] - samples[b + 1]) + (1 - fz) * (samples[a + 1] - samples[b + 1]);
}
export function walkHeight(x, z) { return Math.max(surfaceHeight(x, z), dockHeight(x, z) ?? -Infinity); }
export function makeTerrain(snowTexture) {
  const position = [], colors = [], uv = [], idx = [];
  const snow = new THREE.Color('#ccdbe6'), ice = new THREE.Color('#799fb5');
  const stone = new THREE.Color('#526276'), powder = new THREE.Color('#a4b9ca'), tint = new THREE.Color();
  for (let iz = 0; iz < SIDE; iz++) for (let ix = 0; ix < SIDE; ix++) {
    const x = ix * cell - WORLD_HALF, z = iz * cell - WORLD_HALF, a = iz * SIDE + ix;
    const y = samples[a], r = lakeRadius(x, z);
    const dx = (samples[a + (ix < N ? 1 : 0)] - samples[a - (ix > 0 ? 1 : 0)]) / (cell * (ix === 0 || ix === N ? 1 : 2));
    const dz = (samples[a + (iz < N ? SIDE : 0)] - samples[a - (iz > 0 ? SIDE : 0)]) / (cell * (iz === 0 || iz === N ? 1 : 2));
    const gradient = Math.hypot(dx, dz);
    const mottling = fbm(x + 63, z - 57), grain = noise(x * 0.17, z * 0.17, TERRAIN_SEED + 7723);
    const wind = smooth(37, 72, y + mottling * 22);
    const rock = smooth(0.48, 1.28, gradient + wind * 0.35 + mottling * 0.7 + grain * 0.26);
    const shore = (1 - smooth(0.76, 1.18, r + mottling * 0.13)) * (1 - smooth(0.3, 3.5, y));
    const crust = wind * smooth(0.09, 0.41, mottling + grain * 0.46) * (1 - smooth(0.35, 0.88, gradient));
    const frozen = Math.max(shore, crust * 0.69);
    tint.copy(snow).lerp(powder, smooth(-0.35, 0.46, mottling + grain * 0.24) * 0.50)
      .lerp(stone, rock * (1 - frozen * 0.65)).lerp(ice, frozen);
    position.push(x, y, z); uv.push((x + WORLD_HALF) / 28, (z + WORLD_HALF) / 28); colors.push(tint.r, tint.g, tint.b);
    if (ix < N && iz < N) idx.push(a, a + SIDE, a + 1, a + 1, a + SIDE, a + SIDE + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, map: snowTexture, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}
export function makeIce(texture) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({
    color: '#81b3cb', map: texture, transparent: true, opacity: 0.76, roughness: 0.24, metalness: 0.12,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(LAKE.rx * 0.99, LAKE.rz * 0.99, 1);
  mesh.position.set(LAKE.x, LAKE.level, LAKE.z);
  return mesh;
}
export function makeRidges() {
  const count = 192, pos = [], col = [], indices = [], random = rng(918043);
  const layers = [
    [151, 73, 0.8, ['#3b4e61', '#475b6e', '#647d92', '#8ba3b8']],
    [218, 104, 2.1, ['#465a6c', '#506578', '#647c90', '#7f96aa']],
    [294, 137, 4.2, ['#4a6072', '#556a7e', '#647b90', '#708a9f']],
  ];
  for (const [radius, height, phase, palette] of layers) {
    const offset = pos.length / 3, colors = palette.map(hex => new THREE.Color(hex)), color = new THREE.Color();
    const peaks = Array.from({ length: count }, (_, i) => {
      const a = i / count * 2 * Math.PI;
      return height + 18 * Math.sin(5 * a + phase) + 13 * Math.sin(9 * a - phase) + 8 * Math.cos(17 * a + phase) + random() * 7;
    });
    for (let row = 0; row < 4; row++) for (let i = 0; i < count; i++) {
      const a = i / count * 2 * Math.PI;
      const r = radius + [-10, 0, 9, 17][row] + Math.sin(a * 7 + phase) * (4 + row);
      const y = [-14, peaks[i] * 0.37, peaks[i] * (0.68 + random() * 0.09), peaks[i]][row];
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      color.copy(colors[row]).lerp(colors[Math.max(0, row - 1)], random() * 0.4);
      col.push(color.r, color.g, color.b);
      if (row < 3) {
        const v = offset + row * count + i, next = offset + row * count + (i + 1) % count;
        indices.push(v, next, v + count, next, next + count, v + count);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(indices);
  // 远景已按层烘入雾色，避免再叠场景雾后变成同一色带。
  const ridges = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  ridges.name = 'layered-ridges';
  return ridges;
}
