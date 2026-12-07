import * as THREE from './vendor/three.module.js';
import { CAMERA, WORLD_UNITS_PER_METER, clamp } from './camera.js';

// Only the six relocated witnesses are overridden. The existing site and clue tables stay intact.
export const ROOMS = Object.freeze({
  lounge: { npc: 'elena', floor: '#74574a', wall: '#716352', accent: '#984e45', wood: '#51392e', light: '#ffd5a5' },
  study: { npc: 'vale', floor: '#614940', wall: '#76716a', accent: '#6e4f78', wood: '#45332f', light: '#ffdcad' },
  greenhouse: { npc: 'mira', floor: '#67746c', wall: '#52766b', accent: '#36706a', wood: '#556358', light: '#d9f6d0' },
  tower: { npc: 'kade', pose: 'server', floor: '#4e5d66', wall: '#4d6672', accent: '#386c77', wood: '#36434e', light: '#bbe7f1' },
  kitchen: { npc: 'ash', floor: '#826052', wall: '#8c8371', accent: '#a75f43', wood: '#5d4636', light: '#ffd2a3' },
  cabin: { npc: 'rusk', pose: 'store', floor: '#60554c', wall: '#75644e', accent: '#795e43', wood: '#473c32', light: '#ffcd91' },
});
export const INDOOR_NPCS = new Set(Object.values(ROOMS).map(({ npc }) => npc));
export const ROOM_BOUNDS = Object.freeze({ x: 6, z: 5.6 });
export const ROOM_TRANSITION_MS = 300;
export const ROOM_RANGE = 2 * WORLD_UNITS_PER_METER;
export const ROOM_CAMERA = Object.freeze({ min: 2, max: 8, initial: 6.3 });
export const roomZoom = (distance, direction) => clamp(distance + Math.sign(direction) * CAMERA.step, ROOM_CAMERA.min, ROOM_CAMERA.max);

export function roomTarget(position, candidates) {
  let best = null, distance = ROOM_RANGE;
  for (const item of candidates) {
    const anchor = item.object.position;
    const d = Math.hypot(position.x - anchor.x, position.z - anchor.z);
    if (d < distance) { distance = d; best = item; }
  }
  return best;
}

export function roomCamera(camera, player, zoom, aspect = camera.aspect) {
  const distance = clamp(zoom, ROOM_CAMERA.min, ROOM_CAMERA.max);
  const wide = (distance - ROOM_CAMERA.min) / (ROOM_CAMERA.max - ROOM_CAMERA.min);
  const target = new THREE.Vector3(player.x * (1 - wide * .89), .95, player.z * (1 - wide * .92) - wide * .54);
  const arm = distance * WORLD_UNITS_PER_METER;
  camera.position.set(clamp(target.x + arm * .16, -5.73, 5.73), target.y + arm * .78,
    clamp(target.z + arm * .66, -5.28, 5.28));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(46 / 2)) / Math.min(1, Math.max(.55, aspect))));
  camera.updateProjectionMatrix(); camera.lookAt(target); camera.updateMatrixWorld();
}

const cube = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(.5, .5, 1, 16);
const planter = new THREE.CylinderGeometry(.52, .38, 1, 12), round = new THREE.SphereGeometry(.5, 12, 8);
const leaf = new THREE.IcosahedronGeometry(.5, 0), torus = new THREE.TorusGeometry(.44, .06, 6, 24);
const palette = new Map();
function material(color, glow = false) {
  const key = `${color}|${glow}`;
  if (!palette.has(key)) palette.set(key, new THREE.MeshStandardMaterial({ color, roughness: .84, ...(glow ? { emissive: color, emissiveIntensity: .55 } : {}) }));
  return palette.get(key);
}
const metal = '#414b50', steel = '#6d8286', brass = '#bc9561', black = '#252e35';
const linen = '#d5c3a4', trim = '#39312e';

export function buildInterior(site) {
  const spec = ROOMS[site];
  if (!spec) throw new RangeError(`No interior at ${site}`);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#17212a');
  const root = new THREE.Group(); root.name = `room-${site}`; scene.add(root);
  const solids = [];
  const player = new THREE.Group(); const actor = new THREE.Group(); const exit = new THREE.Group();
  const spawn = new THREE.Vector3(.84, 0, 4.23);
  actor.position.set(.65, 0, -1.65); actor.rotation.y = -.69;
  exit.position.set(.84, 0, 5.24); exit.name = 'room-exit';
  scene.add(player, actor, exit);
  const local = (parent, name, x, z) => { const g = new THREE.Group(); g.name = name; g.position.set(x, 0, z); parent.add(g); return g; };
  const work = local(root, 'activity-station', actor.position.x, actor.position.z); work.rotation.y = actor.rotation.y;
  const add = (p, geo, c, x, y, z, w, h, d, glow = false) => {
    const mesh = new THREE.Mesh(geo, material(c, glow));
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d); mesh.castShadow = !glow; mesh.receiveShadow = true; p.add(mesh); return mesh;
  };
  const box = (p, ...args) => add(p, cube, ...args), tube = (p, ...args) => add(p, cyl, ...args);
  const occupy = (p, x, z, w, d) => solids.push({ p, x, z, w, d });
  const pillar = (p, color, x, z, h, w = .09) => box(p, color, x, h / 2, z, w, h, w);
  const furniture = (n, x, z) => local(root, n, x, z);
  const table = (p, x, z, w, d, y, c = spec.wood) => {
    box(p, c, x, y - .065, z, w, .13, d);
    for (const a of [-1, 1]) for (const b of [-1, 1]) pillar(p, c, x + a * (w / 2 - .10), z + b * (d / 2 - .10), y, .14);
    occupy(p, x, z, w, d);
  };
  const chair = (p, x, z, y) => {
    box(p, spec.wood, x, y - .08, z, .93, .16, .92);
    box(p, spec.accent, x, y - .02, z + .025, .79, .14, .78);
    box(p, spec.wood, x, y + .65, z - .44, .87, .45, .14);
    for (const a of [-1, 1]) for (const b of [-1, 1]) pillar(p, spec.wood, x + a * .36, z + b * .38, y + (b < 0 ? .81 : 0), .14);
    occupy(p, x, z, .96, 1.04);
  };
  const book = (p, x, y, z, w, c) => {
    box(p, c, x, y, z, w, .11, .41);
    box(p, linen, x, y, z + .207, w * .89, .068, .012);
  };
  const shelf = (name, x, z, w, h, fill) => {
    const p = furniture(name, x, z);
    for (const a of [-1, 1]) box(p, spec.wood, a * w / 2, h / 2, 0, .13, h, .60);
    for (const y of [.20, h * .44, h * .75, h]) box(p, spec.wood, 0, y, 0, w, .11, .60);
    occupy(p, 0, 0, w + .13, .60); fill?.(p); return p;
  };
  const lamp = (p, x, y, z, scale = 1) => {
    tube(p, brass, x, y + .04 * scale, z, .34 * scale, .08, .34 * scale);
    tube(p, brass, x, y + .42 * scale, z, .06, .78 * scale, .06);
    add(p, planter, linen, x, y + .80 * scale, z, .42 * scale, .31 * scale, .42 * scale, true).rotation.z = Math.PI;
  };
  const potPlant = (p, x, y, z, s = 1, color = '#ad7355') => {
    add(p, planter, color, x, y + .23 * s, z, .59 * s, .46 * s, .59 * s);
    tube(p, '#3e3c32', x, y + .45 * s, z, .52 * s, .05 * s, .52 * s);
    for (let i = 0; i < 6; i++) {
      const a = i * 2.399, radius = .15 * s, offset = i % 3 * .085 * s;
      const f = add(p, leaf, ['#668653', '#7ba367', '#466d56'][i % 3], x + Math.sin(a) * radius, y + .55 * s + offset, z + Math.cos(a) * radius, .22 * s, .47 * s, .16 * s);
      f.rotation.set(Math.cos(a) * .78, a, -Math.sin(a) * .78);
    }
  };
  const crate = (p, x, y, z, w, h, d) => {
    box(p, spec.wood, x, y + h / 2, z, w, h, d);
    for (const a of [-1, 1]) box(p, '#9b7a58', x + a * w * .37, y + h / 2, z + d / 2, .13, h, .07);
    box(p, '#8f6e50', x, y + h * .83, z + d / 2, w, .09, .08);
  };
  const bottle = (p, x, y, z, color = '#845b3c') => {
    tube(p, color, x, y + .25, z, .24, .47, .24); tube(p, color, x, y + .50, z, .10, .21, .10);
    tube(p, linen, x, y + .26, z, .246, .12, .246); tube(p, brass, x, y + .62, z, .105, .065, .105);
  };

  // A cutaway keeps the foreground clear. The two intact walls have real window openings.
  box(root, trim, 0, -.20, 0, 12.13, .38, 11.33).castShadow = false;
  const planks = ['#ffffff', '#e1d6ca', '#faeee2', '#cfcbc2'].map(tint => new THREE.Color(spec.floor).multiply(new THREE.Color(tint)).getStyle());
  const tile = ['kitchen', 'greenhouse', 'tower'].includes(site);
  for (let i = 0; i < 16; i++) {
    const count = tile ? 9 : 3;
    for (let j = 0; j < count; j++) box(root, planks[(i * 5 + j * 3 + (i % 3) * j) % planks.length], -6 + (i + .5) * .75, -.02,
      -5.6 + (j + .5) * 11.2 / count, .733, .04, 11.2 / count - .017).castShadow = false;
  }
  const window = (p, x, z, width, yaw) => {
    const g = local(p, 'frosted-window', x, z); g.rotation.y = yaw;
    box(g, spec.wall, 0, .74, 0, width + .04, 1.48, .24);
    box(g, spec.wall, 0, 3.64, 0, width + .04, .75, .24);
    box(g, '#88a6b7', 0, 2.38, -.045, width, 1.79, .07, true);
    for (const a of [-1, 0, 1]) box(g, trim, a * width / 2, 2.37, .067, .09, 1.9, .15);
    for (const y of [1.48, 2.35, 3.26]) box(g, spec.wood, 0, y, .095, width + .11, .09, .19);
    box(g, linen, 0, 1.46, .075, width + .23, .09, .34);
    for (const a of [-1, 1]) box(g, '#abc4cd', a * width * .25, 2.53, .01, .055, .57, .01, true).rotation.z = -.48;
  };
  const wallWindow = site === 'greenhouse' ? [-2.9, 2.9] : [-.25];
  const edges = [-6, ...wallWindow.flatMap(x => [x - 1.43, x + 1.43]), 6];
  for (let i = 0; i < edges.length; i += 2) box(root, spec.wall, (edges[i] + edges[i + 1]) / 2, 2, -5.6, edges[i + 1] - edges[i], 4, .24);
  for (const x of wallWindow) window(root, x, -5.6, 2.86, 0);
  box(root, spec.wall, -6, 2, -3.50, .24, 4, 4.16);
  window(root, -6, 0, 2.86, Math.PI / 2);
  box(root, spec.wall, -6, 2, 3.50, .24, 4, 4.16);
  for (const y of [.19, 3.96]) {
    box(root, trim, 0, y, -5.45, 12.18, .21, .17);
    box(root, trim, -5.89, y, 0, .22, .21, 11.22);
  }
  box(root, trim, 6, .09, 0, .17, .18, 11.24);
  box(root, trim, 0, .09, 5.6, 12.14, .18, .17);
  for (const x of [-5.85, 5.88]) box(root, spec.wood, x, 2, -5.46, .24, 4.03, .29);
  for (const x of [-.77, .77]) box(exit, spec.wood, x, 1.43, .23, .17, 2.86, .23);
  box(exit, spec.wood, 0, 2.88, .23, 1.71, .21, .27);
  const door = local(exit, 'open-door', -.69, .29); door.rotation.y = -1.25;
  box(door, spec.wood, .62, 1.41, 0, 1.27, 2.77, .14);
  for (const y of [.66, 1.42, 2.24]) box(door, spec.floor, .62, y, -.076, 1.05, .10, .04);
  tube(door, brass, 1.13, 1.33, -.097, .08, .12, .08).rotation.x = Math.PI / 2;
  box(exit, spec.accent, 0, .028, -.57, 1.68, .055, 1.05);
  box(exit, linen, 0, .057, -.25, 1.58, .011, .047);
  const rug = furniture('woven-rug', 1.35, 2.40);
  box(rug, spec.accent, 0, .020, 0, 4.54, .04, 2.56);
  for (const a of [-1, 1]) {
    box(rug, linen, a * 2.10, .046, 0, .085, .011, 2.39);
    for (const o of [0, .12]) box(rug, linen, 0, .047, a * (1.14 - o), 4.17, .012, .034);
  }
  const lampPoint = new THREE.PointLight(spec.light, 33, 14, 1.7); lampPoint.position.set(-3.7, 3.17, -2.6); scene.add(lampPoint);
  scene.add(new THREE.HemisphereLight('#e2ecf4', '#746456', 1.52));
  const light = new THREE.DirectionalLight(spec.light, 2.1); light.position.set(2.6, 8.5, 4.6); light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024); light.shadow.normalBias = .085; light.shadow.bias = -.00045;
  Object.assign(light.shadow.camera, { left: -9, right: 9, bottom: -9, top: 9, near: .1, far: 25 });
  light.shadow.camera.updateProjectionMatrix(); scene.add(light);
  const wallLamp = furniture('lit-sconce', -4.68, -5.16); lamp(wallLamp, 0, 2.1, 0, .71);

  if (site === 'lounge') {
    box(work, spec.wood, 0, .24, -.14, 3.37, .48, 1.29);
    box(work, spec.accent, 0, 1.06, -.67, 3.48, 1.37, .31);
    for (const a of [-1, 0, 1]) box(work, a ? '#ae6560' : '#9c534c', a, .60, -.03, .96, .23, 1.02);
    for (const a of [-1, 1]) {
      box(work, '#78443d', a * 1.61, .76, -.07, .30, .91, 1.30);
      box(work, a < 0 ? linen : '#6e8589', a * .99, 1.11, -.47, .67, .54, .20).rotation.z = a * .16;
    }
    occupy(work, 0, -.22, 3.54, 1.42);
    const coffee = furniture('low-coffee-table', 2.82, 1.36); table(coffee, 0, 0, 2.12, 1.06, .77);
    book(coffee, -.27, .82, 0, .58, '#727b87'); tube(coffee, '#e6d4b8', .54, .83, -.07, .27, .13, .27);
    shelf('lounge-bookcase', 3.95, -4.92, 2.58, 2.90, p => { for (let i = 0; i < 10; i++) box(p, ['#9d865c', '#7e6f5e', '#876164'][i % 3], (i % 5 - 2) * .33, (i < 5 ? .55 : 1.66), .05, .22, .59, .40); });
    const hearth = furniture('stone-hearth', -4.43, -4.62);
    box(hearth, '#847a70', 0, 1.30, 0, 1.86, 2.60, 1.27); box(hearth, black, 0, .63, .647, 1.12, .85, .04);
    box(hearth, '#e8a26a', 0, .34, .674, .75, .22, .038, true); box(hearth, spec.wood, 0, 1.77, .09, 2.01, .18, 1.43); occupy(hearth, 0, .09, 2.01, 1.38);
    const side = furniture('floor-lamp', 4.10, -2.67); lamp(side, 0, 0, 0, 2.30); occupy(side, 0, 0, .70, .70);
    const trunk = furniture('blanket-chest', -4.74, 1.02); crate(trunk, 0, 0, 0, 1.24, .65, .73); occupy(trunk, 0, 0, 1.24, .73);
  } else if (site === 'study') {
    chair(work, 0, -.075, .73); table(work, 0, 1.25, 2.85, 1.39, 1.37);
    box(work, spec.wood, .79, 1.15, .90, .86, .34, .63); box(work, brass, .79, 1.16, .566, .29, .04, .05);
    lamp(work, .98, 1.37, 1.43); book(work, -.93, 1.42, 1.35, .55, '#965f42'); book(work, -.98, 1.53, 1.39, .62, '#517580');
    for (const x of [-3.89, 3.77]) shelf('study-shelving', x, -4.94, 2.70, 3.36, p => {
      for (const y of [.25, 1.53, 2.56]) for (let i = 0; i < 8; i++) box(p, ['#96757a', '#a39160', '#668186', '#b9a48b'][i % 4], (i - 3.5) * .275, y + .29 + (i % 3) * .045, .045, .20 + (i % 3) * .017, .57 + (i % 3) * .085, .42);
    });
    const archive = furniture('card-catalogue', -4.94, -2.56);
    box(archive, spec.wood, 0, .95, 0, 1, 1.9, 1.48); occupy(archive, 0, 0, 1, 1.48);
    for (let i = 0; i < 5; i++) { box(archive, spec.floor, 0, .32 + i * .32, .75, .86, .27, .04); box(archive, brass, 0, .32 + i * .32, .79, .19, .05, .07); }
    const reading = furniture('spare-reading-chair', 4.35, 1.30); reading.rotation.y = .32; chair(reading, 0, 0, .76);
    const desk = furniture('folio-stand', 4.34, -1.01); table(desk, 0, 0, 1.19, 1.09, .97); book(desk, 0, 1.02, 0, .73, '#8b674b');
  } else if (site === 'greenhouse') {
    table(work, 0, 1.25, 2.52, 1.21, 1.55);
    potPlant(work, -.37, 1.55, .97, .66); potPlant(work, .55, 1.55, 1.41, .73);
    for (const x of [-3.90, .05, 4.00]) {
      const nursery = shelf('nursery-rack', x, -4.86, x === .05 ? 2.25 : 2.68, 2.24);
      for (let i = 0; i < 4; i++) potPlant(nursery, (i - 1.5) * .54, i % 2 ? 2.29 : 1.04, .04, .65 + (i % 3) * .13, i % 2 ? '#988270' : '#a96550');
    }
    const soil = furniture('soil-bin', -4.55, -1.18); crate(soil, 0, 0, 0, 1.55, .96, 1.05); box(soil, '#4c493b', 0, .96, 0, 1.39, .075, .95); occupy(soil, 0, 0, 1.55, 1.05);
    const herbs = furniture('floor-planters', 4.55, 1.72); for (const z of [-.5, .55]) potPlant(herbs, 0, 0, z, 1.65); occupy(herbs, 0, 0, 1.20, 2.17);
    const grow = furniture('grow-light-standing', 4.57, -2.67); lamp(grow, 0, 0, 0, 2.20); occupy(grow, 0, 0, .72, .72);
  } else if (site === 'tower') {
    chair(work, 0, -.085, .76); table(work, 0, 1.24, 2.93, 1.47, 1.36, metal);
    box(work, '#686c69', 0, 1.40, .72, 1.22, .07, .35);
    for (let i = 0; i < 27; i++) box(work, black, (i % 9 - 4) * .117, 1.45, .60 + Math.floor(i / 9) * .10, .079, .036, .065);
    for (const x of [-.65, .65]) {
      box(work, metal, x, 1.52, 1.50, .34, .33, .29);
      box(work, black, x, 1.94, 1.53, 1.07, .72, .19);
      box(work, '#53b7bf', x, 1.95, 1.42, .92, .57, .021, true);
      for (let i = 0; i < 5; i++) box(work, '#c5efd7', x - .11, 1.78 + i * .081, 1.40, .41 + (i % 3) * .13, .015, .014, true);
    }
    for (const x of [-4.57, 2.64, 4.37]) {
      const rack = furniture('network-rack', x, -4.80);
      box(rack, metal, 0, 1.63, 0, 1.48, 3.26, 1.01); occupy(rack, 0, 0, 1.48, 1.01);
      for (let j = 0; j < 13; j++) {
        const y = .42 + j * .18;
        box(rack, black, 0, y, .524, 1.29, .13, .05);
        for (const [i, c] of ['#7edbc5', '#5898b2', j % 3 ? '#89b890' : '#db9270'].entries()) box(rack, c, -.50 + i * .13, y, .555, .045, .027, .03, true);
      }
    }
    const tools = shelf('workbench-and-tools', -4.73, -1.52, 1.75, 2.44, p => { for (const a of [-1, 1]) crate(p, a * .45, .26, 0, .67, .35, .45); });
    for (let i = 0; i < 5; i++) tube(tools, steel, (i - 2) * .23, 1.46, .29, .075, .38, .075).rotation.z = .18 * (i - 2);
    const spare = furniture('spare-terminal', 4.39, 2.07); crate(spare, 0, 0, 0, 1.27, .87, .98); occupy(spare, 0, 0, 1.27, .98);
  } else if (site === 'kitchen') {
    box(work, metal, 0, .69, 1.29, 2.42, 1.38, 1.42); occupy(work, 0, 1.29, 2.42, 1.42);
    box(work, steel, 0, 1.37, 1.29, 2.53, .16, 1.48);
    for (const x of [-.35, .71]) tube(work, black, x, 1.46, .79, .65, .08, .64);
    tube(work, black, -.35, 1.57, .77, .68, .24, .68); tube(work, '#967756', -.35, 1.67, .77, .57, .045, .57);
    add(work, torus, steel, -.35, 1.71, .77, .73, .73, .42).rotation.x = Math.PI / 2;
    for (const x of [-.74, .04]) box(work, metal, x, 1.63, .77, .18, .077, .13);
    box(work, black, 0, .68, 2.01, 1.77, .71, .045); box(work, '#93a3a9', 0, .93, 2.051, 1.19, .066, .09);
    for (let i = 0; i < 5; i++) tube(work, black, (i - 2) * .37, 1.23, 2.022, .155, .11, .155).rotation.x = Math.PI / 2;
    const counter = furniture('cupboards-and-sink', -3.86, -4.80);
    box(counter, spec.wood, 0, .70, 0, 2.82, 1.40, 1.28); box(counter, linen, 0, 1.39, 0, 2.92, .18, 1.36);
    box(counter, steel, -.53, 1.489, .04, .96, .046, .79); box(counter, black, -.53, 1.515, .04, .71, .035, .53);
    tube(counter, steel, -.52, 1.72, -.29, .092, .43, .092); box(counter, steel, -.52, 1.94, -.19, .09, .077, .26);
    for (const x of [-1, -.34, .34, 1]) { box(counter, spec.floor, x, .70, .661, .56, .90, .07); box(counter, brass, x, .96, .72, .22, .074, .054); }
    occupy(counter, 0, 0, 2.92, 1.36);
    shelf('jar-shelf', 3.72, -5.00, 2.75, 2.68, p => { for (let i = 0; i < 6; i++) bottle(p, (i % 3 - 1) * .63, i < 3 ? .26 : 1.23, .02, i % 2 ? '#8b7248' : '#8d5b41'); });
    const tableSet = furniture('dining-table', 3.67, 2.19); table(tableSet, 0, 0, 2.44, 1.08, 1.17);
    for (const x of [-.53, .53]) tube(tableSet, linen, x, 1.19, 0, .46, .035, .46);
    const seat = furniture('dining-chair', 4.14, 3.55); seat.rotation.y = Math.PI; chair(seat, 0, 0, .71);
    const bins = furniture('pantry-crates', -4.91, 1.44); crate(bins, 0, 0, 0, 1.16, .82, .86); occupy(bins, 0, 0, 1.16, .86);
  } else {
    chair(work, 0, -.08, .80); table(work, 0, 1.27, 2.41, 1.31, 1.41);
    bottle(work, .58, 1.41, 1.38); box(work, linen, -.60, 1.43, 1.36, .56, .049, .44).rotation.y = .16;
    lamp(work, .84, 1.41, 1.68, .65);
    const crates = furniture('shipping-crates', 3.91, -4.21);
    for (const x of [-.72, .74]) crate(crates, x, 0, 0, 1.26, .93, 1.25);
    crate(crates, .51, .93, -.12, 1.01, .77, .91); occupy(crates, 0, 0, 2.72, 1.25);
    shelf('dry-storage-shelf', -4.08, -4.93, 2.66, 2.90, p => { for (let i = 0; i < 5; i++) bottle(p, (i - 2) * .48, .25 + (i % 2) * 1.07, .01); });
    const casks = furniture('barrels', -4.79, -.75);
    for (const z of [-.66, .60]) { tube(casks, '#72543b', 0, .58, z, .91, 1.16, .91); for (const y of [.24, .92]) tube(casks, metal, 0, y, z, .95, .075, .95); }
    occupy(casks, 0, 0, 1.03, 2.31);
    const bench = furniture('old-bench', 4.59, 2.57); table(bench, 0, 0, 1.03, 2.17, .68); crate(bench, 0, .68, -.34, .68, .43, .75);
    const spare = furniture('folded-chair', 4.57, -.33); chair(spare, 0, 0, .68);
  }

  root.updateMatrixWorld(true);
  // Store a local-space floor footprint per furnishing; the camera never traverses the closed walls.
  const collision = solids.map(({ p, x, z, w, d }) => ({ matrix: p.matrixWorld.clone().invert(), x, z, w, d }));
  const hit = new THREE.Vector3();
  const blocked = (x, z) => {
    if (Math.abs(x) > ROOM_BOUNDS.x - .36 || Math.abs(z) > ROOM_BOUNDS.z - .47) return true;
    if (Math.hypot(x - actor.position.x, z - actor.position.z) < .83) return true;
    return collision.some(s => {
      hit.set(x, 0, z).applyMatrix4(s.matrix);
      return Math.abs(hit.x - s.x) < s.w / 2 + .29 && Math.abs(hit.z - s.z) < s.d / 2 + .29;
    });
  };
  return { scene, player, spawn, exit, actor, blocked, zoom: ROOM_CAMERA.initial, pose: spec.pose ?? site, spec };
}
