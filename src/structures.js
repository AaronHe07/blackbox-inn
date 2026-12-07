import * as THREE from './vendor/three.module.js';
import { rng, surfaceHeight } from './terrain.js';

const HALF_PI = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYLINDER = new THREE.CylinderGeometry(.5, .5, 1, 10);
const CASK = new THREE.LatheGeometry([
  new THREE.Vector2(0, -.5), new THREE.Vector2(.41, -.5),
  new THREE.Vector2(.5, -.22), new THREE.Vector2(.5, .22),
  new THREE.Vector2(.41, .5), new THREE.Vector2(0, .5),
], 10);
const CONE = new THREE.ConeGeometry(.5, 1, 10);
const ICICLE = new THREE.CylinderGeometry(.5, .035, 1, 7).translate(0, -.5, 0);
const DRIFT = new THREE.DodecahedronGeometry(.5);
const RADAR = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => {
  const r = i / 24;
  return new THREE.Vector2(r, r * r * 1.26);
}), 24);
const PANE = new THREE.PlaneGeometry(1, 1);
const ROOF_PANE = PANE.clone().rotateX(-HALF_PI);
const GABLE = new THREE.ExtrudeGeometry(new THREE.Shape([
  new THREE.Vector2(-.5, 0), new THREE.Vector2(.5, 0), new THREE.Vector2(0, 1),
]), { depth: 1, bevelEnabled: false }).translate(0, 0, -.5);
const SHARD = new THREE.BufferGeometry();
SHARD.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, .28, 1, 0], 3));
SHARD.computeVertexNormals();

const TRIM = new THREE.MeshStandardMaterial({ color: '#403530', roughness: .92 });
const ROOF = new THREE.MeshStandardMaterial({ color: '#35434a', roughness: .93 });
const TILE = new THREE.MeshStandardMaterial({ color: '#687580', roughness: .96 });
const ICE = new THREE.MeshStandardMaterial({ color: '#aacbdc', roughness: .33, metalness: .10 });
const BRICK = new THREE.MeshStandardMaterial({ color: '#9b827d', roughness: 1 });
const SILHOUETTE = new THREE.MeshBasicMaterial({ color: '#64463c' });
const RADAR_METAL = new THREE.MeshStandardMaterial({ color: '#95a7b0', roughness: .58, metalness: .43, side: THREE.DoubleSide });
const WINDOW = new THREE.MeshStandardMaterial({
  name: 'structure-window', color: '#ffc782', emissive: '#ff9e4b', emissiveIntensity: .92, roughness: .63,
});
const ENTRY_LIGHT = new THREE.MeshStandardMaterial({
  color: '#ffdba1', emissive: '#ed9c47', emissiveIntensity: .66, roughness: .63,
});
const GLASS = new THREE.MeshStandardMaterial({
  color: '#9cbbc0', transparent: true, opacity: .31, depthWrite: false,
  roughness: .42, side: THREE.DoubleSide,
});
const BEACON = new THREE.MeshStandardMaterial({
  color: '#ff8261', emissive: '#ff492b', emissiveIntensity: 1.5, roughness: .42,
});

const HOUSES = {
  cabin: { halfWidth: 4.95, halfDepth: 3.72, eaveY: 4.95, rise: 2.38, chimneyX: -2.65 },
  watch: { halfWidth: 4.35, halfDepth: 3.72, eaveY: 5.85, rise: 1.72, chimneyX: 2.24 },
  manor: { halfWidth: 5.2, halfDepth: 3.75, eaveY: 6.05, rise: 2.6, chimneyX: 3.06 },
};

// 每个独立部件按几何体、材质和阴影设置分批，既能单独隐藏或调整，又不用逐件绘制。
function part(parent, name) {
  const group = new THREE.Group();
  group.name = name;
  parent.add(group);
  const batches = new Map();
  const dummy = new THREE.Object3D();
  const add = (geometry, material, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, tint, shadows = true) => {
    const key = `${geometry.id}:${material.id}:${shadows}`;
    let batch = batches.get(key);
    if (!batch) {
      batch = { geometry, material, shadows, items: [] };
      batches.set(key, batch);
    }
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(rx, ry, rz);
    dummy.updateMatrix();
    batch.items.push([dummy.matrix.clone(), tint]);
  };
  return {
    add,
    box: (...args) => add(BOX, ...args),
    beam(material, a, b, size, tint) {
      const delta = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const length = delta.length();
      const [x, y, z] = a.map((v, i) => (v + b[i]) / 2);
      dummy.rotation.setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.divideScalar(length)));
      add(BOX, material, x, y, z, size, length, size, dummy.rotation.x, dummy.rotation.y, dummy.rotation.z, tint);
    },
    flush() {
      const color = new THREE.Color();
      for (const { geometry, material, shadows, items } of batches.values()) {
        const mesh = new THREE.InstancedMesh(geometry, material, items.length);
        const tinted = items.some(([, tint]) => tint !== undefined);
        items.forEach(([matrix, tint], i) => {
          mesh.setMatrixAt(i, matrix);
          if (tinted) mesh.setColorAt(i, color.set(tint ?? 0xffffff));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = mesh.receiveShadow = shadows;
        group.add(mesh);
      }
    },
  };
}

function buriedBox(p, material, ground, x, z, w, d, top, tint) {
  const bottom = Math.min(ground(x, z), ...[-1, 1].flatMap(sx => [-1, 1].map(sz => ground(x + sx * w / 2, z + sz * d / 2)))) - .17;
  if (bottom < top) p.box(material, x, (top + bottom) / 2, z, w, top - bottom, d, 0, 0, 0, tint);
}

function foundation(p, m, ground, x, z, w, d) {
  buriedBox(p, m.stone, ground, x, z, w, d, .50, '#888e96');
  p.box(m.stone, x, .49, z, w + .08, .14, d + .08, 0, 0, 0, '#cbced1');
  for (const side of [-1, 1]) {
    for (const acrossX of [true, false]) {
      const span = acrossX ? w : d, count = Math.ceil(span / 1.03);
      for (let i = 0; i < count; i++) {
        const u = (i + .5) * span / count - span / 2;
        const px = x + (acrossX ? u : side * (w / 2 + .03));
        const pz = z + (acrossX ? side * (d / 2 + .03) : u);
        const length = span / count - .054, depth = i % 2 ? .20 : .14, split = .21 + (i % 3) * .026;
        const tint = ['#bbc0c3', '#d8dadd', '#a5aeb6'][(i + (side > 0 ? 1 : 0)) % 3];
        buriedBox(p, m.stone, ground, px, pz, acrossX ? length : depth, acrossX ? depth : length, split - .022, tint);
        p.box(m.stone, px, (split + .43) / 2, pz, acrossX ? length : depth, .43 - split, acrossX ? depth : length, 0, 0, 0, tint);
      }
    }
    for (let i = 0; i < 5; i++) {
      if (i === 2 && side > 0) continue;
      p.add(DRIFT, m.snow, x + (i - 2) * w / 5, .57, z + side * (d / 2 + .025), w / 5, .11, i % 2 ? .27 : .18);
    }
    p.box(m.snow, x + side * (w / 2 - .01), .56, z - .12, .17, .068, d - .35);
  }
}

function warmWindow(p, m, x, y, z, w, h, angle = 0, shutters = false, tint) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const piece = (material, u, v, depth, sx, sy, sz, color, shadow = true) => {
    p.box(material, x + u * c + depth * s, y + v, z - u * s + depth * c,
      sx, sy, sz, 0, angle, 0, color, shadow);
  };
  piece(TRIM, 0, 0, .055, w + .22, h + .24, .14);
  piece(WINDOW, 0, 0, .137, w, h, .035, tint, false);
  for (const side of [-1, 1]) {
    piece(m.wood, side * (w / 2 + .025), 0, .164, .091, h + .13, .08);
    piece(m.wood, 0, side * (h / 2 + .018), .164, w + .14, .092, .08);
    if (shutters) {
      const u = side * (w / 2 + .31);
      piece(m.wood, u, 0, .054, .39, h + .03, .115, '#899295');
      for (const v of [-h * .31, h * .31]) piece(TRIM, u, v, .12, .39, .074, .03);
    }
  }
  if (shutters || tint) {
    // 剪影位于灯面之后的视觉层、格条之前的深度，格条仍遮住陈设的边缘。
    piece(SILHOUETTE, -w * .23, -h * .38, .158, w * .44, h * .17, .010, undefined, false);
    piece(SILHOUETTE, -w * .24, -h * .20, .158, w * .042, h * .30, .010, undefined, false);
    piece(SILHOUETTE, -w * .24, -h * .055, .158, w * .18, h * .11, .010, undefined, false);
    piece(SILHOUETTE, w * .26, -h * .38, .158, w * .28, h * .20, .010, undefined, false);
    piece(SILHOUETTE, w * .32, -h * .25, .158, w * .045, h * .17, .010, undefined, false);
  }
  piece(TRIM, 0, 0, .174, .055, h, .055);
  piece(TRIM, 0, h * .09, .174, w, .055, .055);
  piece(m.stone, 0, -h / 2 - .13, .151, w + .34, .135, .33);
  piece(m.snow, .025, -h / 2 - .054, .203, w + .2, .04, .22);
}

function entrance(front, base, m, ground, x, z, w, h, withLight = true) {
  const floor = .55;
  const mid = floor + h / 2;
  front.box(TRIM, x, mid + .018, z + .035, w + .33, h + .15, .17);
  for (let i = 0; i < 5; i++) {
    front.box(m.wood, x + (i - 2) * w / 5, mid, z + .13, w / 5 - .023, h, .11,
      0, 0, 0, i % 2 ? '#c1a78e' : '#a78c76');
  }
  for (const side of [-1, 1]) {
    front.box(m.wood, x + side * (w / 2 + .078), mid + .028, z + .17, .126, h + .08, .16);
  }
  front.box(m.wood, x, floor + h + .06, z + .17, w + .34, .16, .18);
  front.box(m.metal, x + w * .32, mid - .12, z + .204, .105, .26, .048);
  front.box(m.metal, x + w * .28, mid - .10, z + .257, .145, .05, .08);
  if (withLight) {
    front.box(TRIM, x + w * .7, mid + .59, z + .104, .26, .34, .19);
    front.box(ENTRY_LIGHT, x + w * .7, mid + .59, z + .222, .132, .20, .10, 0, 0, 0, undefined, false);
    front.box(m.metal, x + w * .7, mid + .75, z + .196, .26, .073, .29);
  }
  const approach = ground(x, z + 1.02);
  for (const [fraction, depth] of [[1 / 3, .99], [2 / 3, .69], [1, .39]]) {
    const height = THREE.MathUtils.lerp(approach, floor, fraction);
    buriedBox(base, m.stone, ground, x, z + depth / 2 + .005, w + .65, depth, height);
    base.box(m.stone, x, height - .042, z + depth - .043, w + .68, .084, .12, 0, 0, 0, '#c9ced3');
    for (const side of [-1, 1]) {
      base.box(m.snow, x + side * (w / 2 + .20), height + .018, z + depth - .09, .22, .045, .2);
    }
  }
}

function pitchedRoof(p, m, halfWidth, halfDepth, eaveY, rise, rand, center = 0) {
  const overhang = halfWidth + .33;
  const halfLength = halfDepth + .42;
  const angle = Math.atan2(rise, halfWidth);
  const c = Math.cos(angle), s = Math.sin(angle);
  const length = overhang / c;
  for (const side of [-1, 1]) {
    const onSlope = (material, along, z, width, height, depth, lift, tint) => {
      p.box(material, center + side * (along * c + lift * s), eaveY + rise - along * s + lift * c, z,
        width, height, depth, 0, 0, -side * angle, tint);
    };
    onSlope(ROOF, length / 2, 0, length + .065, .19, halfLength * 2, 0);
    const tiles = Math.max(5, Math.round(halfLength * 2 / .43));
    for (let i = 0; i < tiles; i++) {
      const step = 2 * halfLength / tiles, z = -halfLength + (i + .5) * step;
      onSlope(TILE, length - .34, z, .69, .065, step - .025, .11, ['#a3b1bf', '#bbc4cc', '#cbd1d5'][i % 3]);
    }
    const cover = length - .62;
    onSlope(m.snow, cover / 2, -.04, cover + .06, .20, halfLength * 2 - .31, .192);
    const lanes = Math.max(5, Math.round(halfLength * 2 / .58));
    for (let i = 0; i < lanes; i++) {
      const span = (2 * halfLength - .37) / lanes, z = -halfLength + .18 + (i + .5) * span;
      const tail = .24 + rand() * .43;
      onSlope(m.snow, cover + tail / 2 - .045, z, tail + .13, .12 + rand() * .075, span + .05, .177);
      if (i % 3 !== 1) {
        p.add(DRIFT, m.snow, center + side * (overhang - .36), eaveY + rise - length * s + .38, z,
          .94, .26 + rand() * .19, span * 1.73, 0, side * .12, -side * angle);
      }
      if (i % 4 < 2) {
        for (let j = 0, count = 2 + Math.floor(rand() * 3); j < count; j++) {
          const tip = .19 + rand() ** 1.65 * .71;
          const width = .062 + tip * .14;
          p.add(ICICLE, ICE, center + side * (overhang + .08 + rand() * .05), eaveY + rise - length * s - .072,
            z + (rand() - .5) * span * .96, width, tip, width, (rand() - .5) * .17, 0, side * .072, undefined, false);
        }
      }
    }
    for (const z of [-halfLength, halfLength]) onSlope(TRIM, length / 2, z, length + .045, .223, .11, -.02);
    p.box(m.wood, center + side * overhang, eaveY + rise - length * s - .09, 0, .18, .26, halfLength * 2);
  }
  p.box(m.snow, center, eaveY + rise + .25, -.035, .36, .20, halfLength * 2 - .25);
}

function barrel(p, m, x, z, scale = 1) {
  p.add(CASK, m.wood, x, .49 * scale, z, .83 * scale, .98 * scale, .83 * scale);
  for (const h of [.29, .69]) {
    p.add(CYLINDER, m.metal, x, h * scale, z, .85 * scale, .08 * scale, .85 * scale);
  }
  p.add(CYLINDER, m.snow, x, scale, z, .66 * scale, .065 * scale, .68 * scale);
}

function crate(p, m, x, z, size) {
  p.box(m.wood, x, size * .405, z, size, size * .81, size);
  for (const side of [-1, 1]) {
    p.box(TRIM, x + side * size * .36, size * .42, z + size * .5, size * .1, size * .78, .055);
  }
  p.box(m.snow, x - .04, size * .84, z, size * .85, .07, size * .91);
}

function woodpile(p, m, x, z) {
  p.box(m.wood, x, .10, z, 1.67, .20, .85);
  for (let row = 0; row < 3; row++) {
    const count = 5 - row;
    for (let i = 0; i < count; i++) {
      const u = x + (i - (count - 1) / 2) * .31;
      const y = .33 + row * .245;
      const length = .63 + ((i + row * 2) % 3) * .075;
      p.add(CYLINDER, m.wood, u, y, z, .31, length, .31, HALF_PI, 0, 0, i % 2 ? '#c3a88b' : '#a78d77');
      p.add(CYLINDER, m.wood, u, y, z + length / 2 + .007, .24, .02, .24,
        HALF_PI, 0, 0, '#e6cb9c', false);
    }
  }
  p.add(DRIFT, m.snow, x, .95, z - .04, 1.26, .20, .7);
}

function shovel(p, m, x, z) {
  p.beam(m.wood, [x, .25, z], [x - .38, 1.53, z - .21], .075);
  p.box(m.metal, x - .42, 1.54, z - .21, .27, .084, .085, 0, 0, .31);
  p.box(m.metal, x + .022, .233, z + .02, .37, .37, .085, -.14, .03, .27);
  p.box(m.snow, x + .06, .06, z + .07, .27, .06, .15);
}

function timberWalls(p, m, w, d, eaveY, woodSiding) {
  for (const [span, depth, yaw] of [[w, d, 0], [w, d, Math.PI], [d, w, HALF_PI], [d, w, -HALF_PI]]) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (u, v, inset) => [u * c + (depth + inset) * s, v, -u * s + (depth + inset) * c];
    const boardTop = woodSiding ? eaveY - .15 : 1.55;
    const rows = Math.ceil((boardTop - .58) / .30), height = (boardTop - .58) / rows;
    for (let row = 0; row < rows; row++) {
      const split = (row % 3 - 1) * span * .28;
      for (const [l, r] of [[-span + .05, split], [split + .035, span - .05]]) {
        const tint = ['#bfab94', '#ab9785', '#cebaaa', '#aa998b'][(row + (l > -span / 2 ? 1 : 0)) % 4];
        p.box(m.wood, ...at((l + r) / 2, .58 + (row + .5) * height, .015), r - l, height - .034, .065, 0, yaw, 0, tint);
      }
    }
    for (const y of [.68, eaveY - .12]) p.box(TRIM, ...at(0, y, .075), 2 * span + .14, .21, .22, 0, yaw, 0);
    const mid = (.68 + eaveY) / 2;
    for (const u of [-span + .14, span - .14]) {
      p.box(TRIM, ...at(u, mid, .075), .25, eaveY - .54, .24, 0, yaw, 0);
      p.beam(TRIM, at(u, eaveY - 1.26, .10), at(u * .72, eaveY - .14, .10), .18);
    }
  }
}

function house(root, shell, site, m, ground, rand) {
  const { halfWidth: w, halfDepth: d, eaveY, rise, chimneyX } = HOUSES[site.kind] ?? HOUSES.cabin;
  const manor = site.kind === 'manor', watch = site.kind === 'watch';
  const roof = part(root, 'roof'), base = part(root, 'foundation'), front = part(root, 'facade');
  const chimney = part(root, 'chimney'), props = part(root, 'props');
  const walls = watch || manor ? m.stone : m.wood;
  shell.box(walls, 0, (eaveY + .5) / 2, 0, w * 2, eaveY - .5, d * 2,
    0, 0, 0, manor ? '#acb0b3' : watch ? '#8f9ca3' : '#a89484');
  timberWalls(front, m, w, d, eaveY, !manor && !watch);
  for (const side of [-1, 1]) {
    shell.add(GABLE, walls, 0, eaveY, side * (d - .09), w * 2, rise, .18, 0, 0, 0, '#a8a2a0');
    const z = side * (d + .05);
    front.box(TRIM, 0, eaveY + .13, z, w * 1.94, .17, .17);
    front.box(TRIM, 0, eaveY + rise * .43, z, .19, rise * .86, .18);
    for (const end of [-1, 1]) front.beam(TRIM, [end * w * .79, eaveY + .15, z], [0, eaveY + rise * .83, z], .16);
  }
  foundation(base, m, ground, 0, 0, w * 2 + .21, d * 2 + .17);
  pitchedRoof(roof, m, w, d, eaveY, rise, rand);
  if (site.id === 'lounge' || site.id === 'study') {
    const turret = part(root, 'main-turret'), tx = (site.id === 'lounge' ? 1 : -1) * (w - 1.50), top = eaveY + 3.18;
    turret.box(m.stone, tx, (top + eaveY - .8) / 2, 0, 2.50, top - eaveY + .8, 2.38, 0, 0, 0, '#aeb7bf');
    for (const side of [-1, 1]) for (const face of [-1, 1]) turret.box(TRIM, tx + side * 1.15, top - 1.47, face * 1.103, .18, 2.96, .18);
    warmWindow(turret, m, tx, top - .80, 1.19, .64, 1.06, 0, false, '#ffdfa4');
    pitchedRoof(turret, m, 1.25, 1.19, top, 2.27, rand, tx);
    turret.flush();
  }

  entrance(front, base, m, ground, 0, d, manor ? 1.68 : 1.44, manor ? 2.94 : 2.65);
  root.userData.entrance = [0, d + .28];
  for (const side of [-1, 1]) {
    warmWindow(front, m, side * (manor ? 3.07 : 2.62), 2.77, d, manor ? 1.41 : 1.26, watch ? 1.09 : 1.48,
      0, !watch, side === 1 ? '#ffdfa4' : undefined);
    if (manor || watch) warmWindow(front, m, side * (manor ? 2.45 : 1.77), eaveY - 1.05, d,
      manor ? 1.44 : .82, manor ? 1.29 : .98);
  }
  if (!manor && !watch) warmWindow(front, m, w, 2.67, -.73, 1.13, 1.28, HALF_PI, true);
  if (manor) front.box(TRIM, 0, 3.92, d + .10, 2 * w - .22, .18, .26);

  const chimneyZ = -1.67;
  const bottom = eaveY + rise * (1 - Math.abs(chimneyX) / w - .48 / w) - .22;
  const top = eaveY + rise + (watch ? .40 : .64);
  chimney.box(TRIM, chimneyX, (top + bottom) / 2, chimneyZ, .87, top - bottom, .80);
  const courses = Math.ceil((top - bottom) / .19), course = (top - bottom) / courses;
  for (let row = 0; row < courses; row++) {
    const y = bottom + (row + .5) * course, split = row % 2 ? -.135 : .135;
    for (const side of [-1, 1]) for (const [l, r] of [[-.46, split - .012], [split + .012, .46]]) {
      const tint = ['#d2beb5', '#b4a09b', '#c0aaa3'][(row + (l < -.2 ? 1 : 0)) % 3];
      chimney.box(BRICK, chimneyX + (l + r) / 2, y, chimneyZ + side * .41, r - l, course - .02, .095, 0, 0, 0, tint);
      chimney.box(BRICK, chimneyX + side * .414, y, chimneyZ + (l + r) * .42, .093, course - .02, (r - l) * .84, 0, 0, 0, tint);
    }
  }
  chimney.box(m.stone, chimneyX, top, chimneyZ, 1.12, .19, 1.04, 0, 0, 0, '#aeb7be');
  for (const side of [-1, 1]) {
    chimney.box(m.snow, chimneyX + side * .43, top + .11, chimneyZ, .25, .085, 1.03);
    chimney.box(m.stone, chimneyX + side * .33, top + .24, chimneyZ, .13, .33, .62);
  }
  chimney.box(ROOF, chimneyX, top + .415, chimneyZ, .90, .10, .81);
  root.userData.smokeAnchor = new THREE.Vector3(chimneyX, top + .53, chimneyZ);

  if (site.id === 'kitchen' || manor) {
    barrel(props, m, -w + .76, d + .53, .91);
    if (site.id === 'kitchen') barrel(props, m, -w + 1.65, d + .42, .72);
  } else {
    woodpile(props, m, -w + 1.07, d + .50);
  }
  if (manor || watch) crate(props, m, w - .64, d + .43, .83);
  shovel(props, m, w - 1.49, d + .54);
  for (const p of [base, roof, front, chimney, props]) p.flush();
}

function greenhouse(root, shell, m, ground) {
  const base = part(root, 'foundation'), glazing = part(root, 'glazing'), props = part(root, 'props');
  const w = 4.74, d = 3.62, eave = 3.48, peak = 5.56;
  root.userData.entrance = [0, d + .28];
  const ribs = [-d, -1.81, 0, 1.81, d];
  const arc = (side, i, z) => {
    const angle = i * Math.PI / 8;
    return [side * w * Math.cos(angle), eave + (peak - eave) * Math.sin(angle), z];
  };
  for (const side of [-1, 1]) {
    buriedBox(base, m.stone, ground, side * w, 0, .44, d * 2 + .31, .40);
    base.box(m.snow, side * w, .422, -.47, .34, .055, d * 2 - 1.05);
    shell.beam(m.metal, [side * w, eave, -d], [side * w, eave, d], .15, '#899d94');
    shell.beam(m.metal, [side * w, 1.78, -d], [side * w, 1.78, d], .09, '#82988e');
    for (const [i, z] of ribs.entries()) {
      shell.beam(m.metal, [side * w, .40, z], [side * w, eave, z], .16, '#82988e');
      if (side === 1 && (i === 2 || i === 3)) {
        shell.beam(m.metal, arc(side, 0, z), arc(side, 1, z), .13, '#899d94');
        shell.beam(m.metal, arc(side, 1, z), [w * (i === 2 ? .75 : .83), eave + (i === 2 ? .43 : .29), z + (i === 2 ? -.20 : .31)], .12, '#899d94');
      } else {
        for (let j = 0; j < 4; j++) shell.beam(m.metal, arc(side, j, z), arc(side, j + 1, z), .13, '#899d94');
      }
    }
    buriedBox(base, m.stone, ground, side * (w + 1.29) / 2, d, w - 1.11, .44, .40);
    shell.beam(m.metal, [side * 1.17, .39, d], [side * 1.17, 3.04, d], .14, '#82988e');
    shell.beam(m.metal, [side * w, 1.78, d], [side * 1.17, 1.78, d], .10, '#899d94');
  }
  buriedBox(base, m.stone, ground, 0, -d, w * 2, .42, .40);
  for (const side of [-1, 1]) {
    shell.beam(m.metal, arc(side, 2, -d), arc(side, 2, side < 0 ? d : -1.81), .085, '#899d94');
  }
  shell.beam(m.metal, [0, peak, -d], [0, peak, -.62], .15, '#899d94');
  shell.beam(m.metal, [.28, peak - .18, .80], [0, peak, d], .15, '#899d94');
  shell.beam(m.metal, [-1.22, 3.04, d], [1.22, 3.04, d], .14, '#82988e');
  shell.beam(m.metal, [1.24, .44, d - .14], [2.69, 2.51, d + .22], .096, '#899d94');

  for (const [side, z, panes] of [[-1, -2.7, 4], [-1, -.91, 3], [-1, 2.7, 2], [1, -2.7, 4]]) {
    for (let j = 0; j < panes; j++) {
      const [ax, ay] = arc(side, j, z), [bx, by] = arc(side, j + 1, z);
      const dx = Math.abs(bx - ax), dy = by - ay;
      glazing.add(ROOF_PANE, GLASS, (ax + bx) / 2, (ay + by) / 2 + .022, z,
        Math.hypot(dx, dy) - .035, 1, 1.72, 0, 0, -side * Math.atan2(dy, dx), undefined, false);
    }
  }
  for (const [side, y, z] of [[-1, 2.62, -2.71], [-1, 2.62, .91], [1, 2.62, -2.71], [1, 1.07, 2.71]]) {
    glazing.add(PANE, GLASS, side * (w + .014), y, z, 1.68, y > 2 ? 1.52 : 1.33, 1,
      0, side * HALF_PI, 0, undefined, false);
  }
  glazing.add(PANE, GLASS, -2.95, 2.63, d + .015, 3.39, 1.53, 1, 0, 0, 0, undefined, false);
  glazing.add(SHARD, GLASS, 1.26, 1.83, d + .022, 3.39, 1.51, 1, 0, 0, 0, undefined, false);
  glazing.add(SHARD, GLASS, 4.67, 1.74, d + .026, 2.95, 1.32, 1, 0, 0, Math.PI, undefined, false);
  glazing.add(SHARD, GLASS, 2.85, .438, d + .20, 1.11, .56, 1, -HALF_PI, 0, .42, undefined, false);

  for (const x of [-2.91, 2.91]) {
    props.box(m.wood, x, .37, -.48, 1.18, .74, 3.10, 0, 0, 0, '#879081');
    props.box(TRIM, x, .752, -.48, .99, .055, 2.90);
    props.add(DRIFT, m.snow, x + .15, .78, .34, .93, .20, 1.57);
  }
  for (const [x, y, z, size] of [[-2.95, .77, -.98, .37], [2.87, .77, -1.61, .41], [3.32, 0, 2.72, .35]]) {
    props.add(CONE, m.wood, x, y + size * .5, z, size * 1.04, size, size * 1.04,
      0, 0, Math.PI, '#8b6354');
    props.add(CYLINDER, TRIM, x, y + size, z, size * 1.09, size * .14, size * 1.09);
  }
  for (const [x, z, sx, sz] of [[-.53, 1.73, 1.83, 1.32], [1.62, -.19, 1.38, .97], [-3.61, -2.96, 1.33, .87]]) {
    props.add(DRIFT, m.snow, x, .081, z, sx, .16, sz);
  }
  for (const edge of [base, glazing, props]) edge.flush();
}

function tower(root, shell, m, ground) {
  const base = part(root, 'foundation'), roof = part(root, 'roof'), front = part(root, 'facade');
  const mast = part(root, 'tower-mast');
  const roomX = -1.5, roomZ = .17, roomW = 6.35, roomD = 6.86, top = 4.17;
  const face = roomZ + roomD / 2;
  shell.box(m.stone, roomX, (top + .5) / 2, roomZ, roomW, top - .5, roomD, 0, 0, 0, '#9da9b1');
  foundation(base, m, ground, roomX, roomZ, roomW + .18, roomD + .17);
  roof.box(ROOF, roomX, top + .07, roomZ, roomW + .52, .24, roomD + .55);
  roof.box(m.snow, roomX - .09, top + .234, roomZ - .08, roomW + .13, .14, roomD + .16);
  for (let i = 0; i < 7; i++) {
    const px = roomX + (i - 3) * roomW / 7;
    roof.add(DRIFT, m.snow, px, top + .29, face + .12, 1.16, .18 + (i % 3) * .09, .63);
    if (i % 3 !== 1) roof.add(ICICLE, ICE, px, top + .02, face + .31, .087, .21 + (i % 3) * .12, .087, -.04, 0, 0, undefined, false);
  }
  const radar = part(root, 'room-radar');
  const rx = -.86, rz = -.84;
  radar.box(ROOF, rx, top + .30, rz, .83, .22, .83);
  radar.add(CYLINDER, m.metal, rx, top + .82, rz, .24, 1.07, .24);
  radar.add(RADAR, RADAR_METAL, rx, top + 1.35, rz, 1.93, 1.52, 1.93, .94, .10, -.26);
  radar.beam(m.metal, [rx, top + 1.39, rz], [rx + .12, top + 1.86, rz + .56], .067);
  radar.box(m.metal, rx + .12, top + 1.86, rz + .56, .17, .16, .19);
  radar.beam(m.metal, [roomX - 1.85, top + .27, -1.9], [roomX - 1.85, top + 2.06, -1.9], .076);
  radar.box(m.metal, roomX - 1.85, top + 1.86, -1.9, .63, .066, .066);
  radar.flush();
  entrance(front, base, m, ground, roomX, face, 1.24, 2.55, false);
  root.userData.entrance = [roomX, face + .28];
  for (const side of [-1, 1]) warmWindow(front, m, roomX + side * 1.93, 2.36, face, .85, .73);

  const x = 3.52, z = -1.51;
  const legs = [-1, 1].flatMap(u => [-1, 1].map(v => [u, v]));
  const sections = [[.32, 1.11], [3.2, .97], [6.03, .82], [8.87, .71], [11.69, .62]];
  const edges = [[0, 1], [1, 3], [3, 2], [2, 0]];
  const at = ([y, radius], [u, v]) => [x + u * radius, y, z + v * radius];
  for (const leg of legs) {
    const [lx, , lz] = at(sections[0], leg);
    buriedBox(base, m.stone, ground, lx, lz, .52, .52, .36);
    mast.beam(m.metal, at(sections[0], leg), at(sections[4], leg), .21, '#bbcad3');
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (const [a, b] of edges) {
      const lo = sections[i], hi = sections[i + 1];
      mast.beam(m.metal, at(hi, legs[a]), at(hi, legs[b]), .12);
      mast.beam(m.metal, at(lo, legs[i % 2 ? b : a]), at(hi, legs[i % 2 ? a : b]), .091);
    }
  }

  const deckY = 8.87, railW = 1.64, railD = 1.38;
  mast.box(m.metal, x, deckY, z, railW * 2 + .12, .23, railD * 2 + .12);
  for (const [u, v] of legs) {
    mast.box(m.metal, x + u * railW, deckY + .62, z + v * railD, .10, 1.23, .10);
  }
  for (const side of [-1, 1]) {
    mast.box(m.metal, x + side * railW, deckY + 1.175, z, .115, .095, railD * 2);
    mast.box(m.metal, x, deckY + 1.175, z + side * railD, railW * 2, .095, .115);
    mast.box(m.snow, x + side * 1.27, deckY + .135, z - .15, .43, .05, 2.15);
  }
  for (const side of [-1, 1]) {
    mast.box(m.metal, x + side * .42, 4.53, z + 1.18, .09, 8.94, .095);
  }
  for (let i = 0; i < 18; i++) mast.box(m.metal, x, .42 + .48 * i, z + 1.18, .84, .065, .075);

  mast.box(m.metal, x, 12.62, z, .21, 2.02, .21);
  mast.box(m.metal, x, 13.54, z, .40, .10, .40);
  mast.add(CYLINDER, BEACON, x, 13.72, z, .31, .26, .31, 0, 0, 0, undefined, false);
  mast.box(ROOF, x, 13.88, z, .36, .065, .36);
  mast.beam(m.metal, [x, 11.73, z], [x + 1.13, 11.73, z], .11);
  mast.box(m.metal, x + 1.13, 12.12, z, .095, .83, .095);
  mast.box(m.metal, x + 1.13, 12.57, z, 1.02, .062, .058);
  mast.box(m.metal, x + 1.13, 12.57, z, .058, .062, 1.02);
  for (const [dx, dz] of [[.50, 0], [-.50, 0], [0, .50], [0, -.50]]) {
    mast.add(DRIFT, ROOF, x + 1.13 + dx, 12.57, z + dz, .245, .18, .245);
  }
  mast.add(CONE, m.metal, x - 1.06, 10.69, z + .78, 1.36, .31, 1.36,
    HALF_PI, 0, 0, '#c6d1d9');
  mast.beam(m.metal, [x - .57, 10.2, z + .47], [x - 1.06, 10.69, z + 1.18], .085);
  mast.box(m.metal, x + .54, 5.9, z + .78, .58, .82, .30);
  for (const p of [base, roof, front, mast]) p.flush();
}

function dock(root, m) {
  const props = part(root, 'props');
  const x = 3.74, z = 1.54;
  props.box(m.wood, x, 1.19, z, .23, 2.38, .24);
  props.box(m.wood, x + .06, 1.93, z + .13, 1.76, .59, .15);
  props.box(TRIM, x + .05, 1.93, z + .217, 1.55, .42, .045);
  props.box(m.snow, x + .06, 2.257, z + .13, 1.8, .065, .21);
  props.box(m.snow, x + .05, 1.93, z + .248, .83, .08, .025);
  for (const side of [-1, 1]) {
    props.box(m.snow, x + .40, 1.93 + side * .10, z + .248, .30, .075, .025, 0, 0, -side * .76);
  }
  barrel(props, m, -3.63, 1.96, .88);
  crate(props, m, -4.59, 1.21, .89);
  props.flush();
}

export function buildStructure(site, mats) {
  const root = new THREE.Group();
  const shell = part(root, 'shell');
  const datum = surfaceHeight(site.x, site.z);
  const ground = (x, z) => surfaceHeight(site.x + x, site.z + z) - datum;
  if (site.kind === 'greenhouse') greenhouse(root, shell, mats, ground);
  else if (site.kind === 'tower') tower(root, shell, mats, ground);
  else if (site.kind === 'dock') dock(root, mats);
  else house(root, shell, site, mats, ground, rng(Math.imul(site.x, 4603) ^ Math.imul(site.z, 7127)));
  shell.flush();
  return root;
}
