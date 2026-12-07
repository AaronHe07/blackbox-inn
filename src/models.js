import {
  AnimationClip, AnimationMixer, Bone, Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3,
  CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  OctahedronGeometry, Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, SphereGeometry,
  TorusGeometry, TubeGeometry, Uint16BufferAttribute, Vector3, VectorKeyframeTrack,
} from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

export const WORLD_UNITS_PER_METER = 3 / 1.7;

// 依次为服装、身高（米）、躯干宽度、发色、面部横向比例；头部网格来源见 THIRD-PARTY.txt。
export const CHARACTER_MODELS = Object.freeze({
  elena:  { style: 'beret',     coat: 0x42566b, trim: 0x79808d, skin: 0xc3947b, hair: 0x392e2c, height: 1.69, build: 0.91, face: 0.78 },
  vale:   { style: 'glasses',   coat: 0x466364, trim: 0x9bacab, skin: 0xc3a387, hair: 0x6f7072, height: 1.73, build: 0.98, face: 0.84 },
  mira:   { style: 'satchel',   coat: 0x666078, trim: 0x9c646d, skin: 0xa77860, hair: 0x342527, height: 1.66, build: 0.91, face: 0.82 },
  kade:   { style: 'headset',   coat: 0x34586d, trim: 0x80abb1, skin: 0x95644e, hair: 0x29232a, height: 1.75, build: 1.01, face: 0.88 },
  ash:    { style: 'beanie',    coat: 0x52758a, trim: 0xa6bed0, skin: 0xbd8b73, hair: 0x776153, height: 1.69, build: 0.94, face: 0.87 },
  rusk:   { style: 'ushanka',   coat: 0x555965, trim: 0x82858c, skin: 0xad826f, hair: 0xacaaad, height: 1.78, build: 1.09, face: 0.96 },
  yuki:   { style: 'apron',     coat: 0x657477, trim: 0x8d8792, skin: 0xc29173, hair: 0x272328, height: 1.62, build: 0.86, face: 0.80 },
  sable:  { style: 'hood',      coat: 0x333f46, trim: 0x5e726e, skin: 0x926e60, hair: 0x2b2830, height: 1.72, build: 0.93, face: 0.85 },
  orin:   { style: 'workwear',  coat: 0x555d53, trim: 0x7d8879, skin: 0xad7c64, hair: 0x625549, height: 1.79, build: 1.11, face: 0.95 },
  petra:  { style: 'earwarmer', coat: 0x6b657b, trim: 0xa69aae, skin: 0xc19484, hair: 0x563c32, height: 1.67, build: 0.91, face: 0.81 },
  victor: { style: 'overcoat',  coat: 0x514c56, trim: 0x90919b, skin: 0x9d786b, hair: 0x565058, height: 1.76, build: 1.03, face: 0.93 },
  player: { style: 'detective', coat: 0x35485c, trim: 0x80969b, skin: 0xb98d77, hair: 0x373330, height: 1.75, build: 1.04, face: 0.90 },
});
const MANAGER_HEIGHT = 1.65;

const SCENERY = {
  trees: ['quaternius-snow-pine', 'tree_single_A', 'tree_single_B', 'trees_A_small'],
  rocks: ['rock_single_A', 'rock_single_C', 'rock_single_E'],
  buildings: ['building_home_A_blue', 'building_home_B_blue', 'building_lumbermill_blue', 'building_tavern_blue', 'building_tower_A_blue'],
};
const loader = new GLTFLoader();
const assets = new Map();

function loadModel(name) {
  if (!assets.has(name)) {
    const url = new URL(`./vendor/models/${name}.glb`, import.meta.url).href;
    assets.set(name, loader.loadAsync(url).then(gltf => {
      const meshes = gltf.scene.getObjectsByProperty('isMesh', true);
      if (!meshes.length) throw new Error('模型内没有网格');
      if (gltf.parser.json.textures?.length && !meshes.some(mesh => mesh.material.map?.image)) {
        throw new Error('嵌入的模型贴图解码失败');
      }
      return gltf;
    }).catch(cause => {
      assets.delete(name);
      throw new Error(`无法读取本地 GLB 资产 ${name}.glb`, { cause });
    }));
  }
  return assets.get(name);
}

function groundedModel(model, scale) {
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model, true);
  const size = bounds.getSize(new Vector3());
  if (![size.x, size.y, size.z].every(n => Number.isFinite(n) && n > 0)) {
    throw new Error(`模型包围盒无效：${model.name}`);
  }
  model.position.x -= (bounds.min.x + bounds.max.x) / 2;
  model.position.y -= bounds.min.y;
  model.position.z -= (bounds.min.z + bounds.max.z) / 2;
  return size;
}

const sphere = new SphereGeometry(1, 18, 12);
const cube = new BoxGeometry(1, 1, 1);
const material = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.02, ...extra });

function mesh(parent, geometry, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const part = new Mesh(geometry, mat);
  part.position.set(x, y, z);
  part.scale.set(sx, sy, sz);
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}

// 从下到上构造截面；椭圆截面间插出肩线、收腰、裤腿及分片缝线。
// 行数据：[高度，半宽，半厚，中心 z，线性亮度，末端骨骼权重]。
function garment(rows, sides = 24) {
  const pos = [], colors = [], index = [], joints = [], weights = [];
  for (const [y, rw, rd, z = 0, value = 1, influence = 0] of rows) {
    for (let i = 0; i < sides; i++) {
      const t = i * Math.PI * 2 / sides;
      pos.push(Math.sin(t) * rw, y, z + Math.cos(t) * rd);
      const fleck = value * (0.98 + 0.02 * Math.sin(13 * i + 137 * y));
      colors.push(fleck, fleck, fleck);
      joints.push(0, 1, 0, 0);
      weights.push(1 - influence, influence, 0, 0);
    }
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < sides; i++) {
    const a = j * sides + i, b = j * sides + (i + 1) % sides;
    index.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const geo = new BufferGeometry().setIndex(index)
    .setAttribute('position', new Float32BufferAttribute(pos, 3))
    .setAttribute('color', new Float32BufferAttribute(colors, 3))
    .setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4))
    .setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  geo.computeVertexNormals();
  return geo;
}

function stitched(parent, mat, points, radius = 0.003) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
  const seam = mesh(parent, new TubeGeometry(curve, Math.max(6, points.length * 3), radius, 5), mat);
  seam.castShadow = false;
  return seam;
}

function joint(parent, name, x, y, z) {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function skinLimb(model, proximal, distal, mat, rows, stretch) {
  const geometry = garment(rows, 16);
  // 网格与骨架共用模型空间，袖口和膝位跨关节平滑过渡。
  const pivot = proximal.getWorldPosition(new Vector3());
  geometry.scale(stretch, 1, 1).translate(pivot.x, pivot.y, pivot.z);
  const limb = new SkinnedMesh(geometry, mat);
  model.add(limb);
  model.updateMatrixWorld(true);
  limb.bind(new Skeleton([proximal, distal]));
  limb.castShadow = limb.receiveShadow = true;
  limb.frustumCulled = false;
}

function makeHair(head, mat, bob) {
  const positions = [], indices = [], segments = 32, rings = 12;
  for (let j = 0; j <= rings; j++) for (let i = 0; i < segments; i++) {
    const phi = i / segments * Math.PI * 2, front = Math.cos(phi);
    const limit = 1.49 - 0.67 * front + (bob ? 0.26 : 0) * (1 - front) + 0.10 * Math.sin(2 * phi);
    const t = 0.006 + limit * j / rings;
    const waves = 1 + 0.022 * Math.sin(11 * phi + 6 * t);
    positions.push(0.093 * Math.sin(t) * Math.sin(phi) * waves,
      0.101 + (bob ? 0.100 : 0.097) * Math.cos(t), 0.035 + (front > 0 ? 0.113 : 0.104) * Math.cos(phi) * Math.sin(t) * waves);
    if (j < rings) {
      const a = j * segments + i, b = j * segments + (i + 1) % segments;
      indices.push(a, a + segments, b, b, a + segments, b + segments);
    }
  }
  const geo = new BufferGeometry().setIndex(indices).setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  mesh(head, geo, mat);
}

function makeHead(head, geometry, spec, mats) {
  const { coat, dyed, accent, trim, dark, light } = mats;
  const face = new Group();
  face.scale.set(spec.face, 0.78, 0.91);
  head.add(face);
  mesh(face, geometry, material(spec.skin, { vertexColors: true, roughness: 0.73 }));
  const hair = material(spec.hair, { side: DoubleSide });
  if (!['hood', 'ushanka', 'beanie'].includes(spec.style)) makeHair(head, hair, ['satchel', 'earwarmer', 'apron'].includes(spec.style));

  const eyeWhite = material(0xb8ada3, { roughness: 0.45 });
  const iris = material(['mira', 'kade', 'yuki'].includes(head.userData.character) ? 0x44322d : 0x465553);
  for (const side of [-1, 1]) {
    const x = side * 0.0315;
    mesh(face, sphere, eyeWhite, x, 0.116, 0.1325, 0.011, 0.0073, 0.0064).castShadow = false;
    mesh(face, sphere, iris, x, 0.116, 0.138, 0.0041, 0.0051, 0.0019).castShadow = false;
    stitched(face, hair, [[x - 0.012, 0.136, 0.136], [x, 0.141, 0.135], [x + 0.012, 0.136, 0.136]], 0.0016);
  }

  const hat = (rows, mat = dyed) => mesh(head, garment(rows), mat);
  switch (spec.style) {
    case 'detective':
      mesh(head, new CylinderGeometry(0.104, 0.111, 0.012, 28), coat, 0, 0.155, 0.025, 1.12, 1, 1.25).rotation.z = -0.045;
      hat([[0.157, 0.079, 0.094, 0.033], [0.169, 0.080, 0.092, 0.033], [0.218, 0.067, 0.079, 0.029], [0.226, 0.056, 0.065, 0.027], [0.226, 0.001, 0.001, 0.027]]);
      hat([[0.161, 0.081, 0.094, 0.033], [0.176, 0.080, 0.091, 0.033]], dark);
      break;
    case 'beret':
      hat([[0.153, 0.067, 0.083, 0.034], [0.163, 0.084, 0.090, 0.035], [0.186, 0.101, 0.095, 0.031], [0.208, 0.088, 0.084, 0.027], [0.216, 0.055, 0.060, 0.023], [0.217, 0.001, 0.001, 0.023]]).rotation.z = -0.14;
      break;
    case 'beanie':
    case 'ushanka':
      hat([[0.111, 0.080, 0.088, 0.031, 0.80], [0.145, 0.086, 0.096, 0.032], [0.180, 0.083, 0.095, 0.031], [0.212, 0.063, 0.075, 0.028], [0.228, 0.014, 0.018, 0.027], [0.230, 0.001, 0.001, 0.027]]);
      hat([[0.116, 0.084, 0.090, 0.032], [0.121, 0.088, 0.097, 0.032], [0.147, 0.090, 0.103, 0.032]], accent);
      if (spec.style === 'ushanka') for (const s of [-1, 1]) mesh(head, sphere, trim, s * 0.076, 0.089, 0.023, 0.024, 0.060, 0.053);
      break;
    case 'hood': {
      const positions = [], indices = [], edge = [];
      // 连续帽壳沿面部外缘开口，不盖住眼睛。
      for (let j = 0; j <= 12; j++) for (let i = 0; i < 32; i++) {
        const theta = i / 32 * Math.PI * 2, polar = 1.07 + j / 12 * (Math.PI - 1.075);
        const x = 0.116 * Math.sin(theta) * Math.sin(polar), y = 0.082 + 0.149 * Math.cos(theta) * Math.sin(polar);
        const z = 0.033 + 0.130 * Math.cos(polar) - 0.024 * Math.cos(theta);
        positions.push(x, y, z);
        if (j === 0) edge.push([x, y, z]);
        else {
          const a = (j - 1) * 32 + i, b = (j - 1) * 32 + (i + 1) % 32;
          indices.push(a, b, a + 32, b, b + 32, a + 32);
        }
      }
      const geo = new BufferGeometry().setIndex(indices).setAttribute('position', new Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      mesh(head, geo, material(spec.coat, { side: DoubleSide }));
      stitched(head, trim, [...edge, edge[0]], 0.006);
      break;
    }
    case 'glasses': {
      const rim = new TorusGeometry(0.022, 0.0028, 6, 18);
      for (const s of [-1, 1]) {
        mesh(head, rim, dark, s * 0.032, 0.091, 0.130, 1.03, 0.68, 1).rotation.y = s * 0.20;
        stitched(head, dark, [[s * 0.052, 0.097, 0.129], [s * 0.068, 0.093, 0.091], [s * 0.079, 0.084, 0.054]], 0.0019);
      }
      mesh(head, cube, dark, 0, 0.099, 0.135, 0.022, 0.004, 0.006);
      break;
    }
    case 'headset':
    case 'earwarmer': {
      const band = new TorusGeometry(0.090, spec.style === 'headset' ? 0.0065 : 0.014, 7, 24, Math.PI);
      mesh(head, band, trim, 0, 0.099, 0.047, 0.97, 1.12, 1);
      for (const s of [-1, 1]) {
        mesh(head, sphere, trim, s * 0.078, 0.084, 0.048, 0.021, 0.039, 0.031);
        if (spec.style === 'headset') mesh(head, sphere, light, s * 0.098, 0.084, 0.048, 0.002, 0.012, 0.012);
      }
      if (spec.style === 'headset') stitched(head, dark, [[0.086, 0.073, 0.054], [0.078, 0.050, 0.107], [0.017, 0.056, 0.153]]);
      break;
    }
    default: break;
  }
}

const HIP = 0.902, THIGH = 0.405, SHIN = 0.386, ANKLE = HIP - THIGH - SHIN;

function makeHuman(model, headGeometry, spec, id) {
  const torsoWidth = spec.build, legWidth = 0.85 + 0.15 * torsoWidth;
  const { style } = spec;
  const coat = material(spec.coat);
  const dyed = material(spec.coat, { vertexColors: true });
  const accent = material(spec.trim, { vertexColors: true });
  const trim = material(spec.trim);
  const dark = material(0x28313b);
  const pants = material(style === 'apron' ? 0x36444a : 0x303b49, { vertexColors: true });
  const glove = material(style === 'workwear' ? 0x67665a : 0x404754);
  const boot = material(0x3b444d);
  const sole = material(0x252c32);
  const light = material(0x95a3ac, { roughness: 0.61, metalness: 0.22 });
  const hips = joint(model, 'Hips', 0, HIP, 0);
  const torso = joint(hips, 'Torso', 0, 0.155, 0);
  const head = joint(torso, 'Head', 0, 0.459, -0.027);
  head.userData.character = id;
  makeHead(head, headGeometry, spec, { coat, dyed, accent, trim, dark, light });
  mesh(torso, sphere, material(spec.skin), 0, 0.433, -0.006, 0.056, 0.073, 0.055);

  const long = ['overcoat', 'detective', 'hood', 'beret'].includes(style);
  const quilt = ['beanie', 'headset', 'ushanka'].includes(style);
  const hem = long ? -0.222 : -0.147;
  const w = x => x * torsoWidth;
  const hemW = w(long ? 0.213 : 0.190), hemD = long ? 0.151 : 0.118;
  mesh(torso, garment([
    [hem - 0.006, hemW - 0.004, hemD - 0.004, 0, 0.68], [hem, hemW, hemD, 0, 0.90],
    [hem + 0.018, hemW, hemD], [-0.077, w(0.189), 0.123, 0.004], [0.004, w(0.165), 0.111, 0.005],
    [0.095, w(0.164), 0.115], [0.193, w(0.178), 0.120, 0.002],
    [0.249, w(0.193), 0.124, 0.002], [0.304, w(0.204), 0.104, -0.005], [0.349, w(0.206), 0.085, -0.006],
    [0.378, w(0.177), 0.072, -0.005], [0.399, w(0.091), 0.057, -0.009], [0.402, 0.053, 0.050, -0.009, 0.80],
  ]), dyed);
  mesh(torso, garment([[0.352, 0.098, 0.085, 0.009, 0.72], [0.373, 0.094, 0.085, 0.011], [0.408, 0.085, 0.074, 0.011], [0.433, 0.081, 0.070, 0.011, 0.86]]), accent);
  if (!['apron', 'hood', 'overcoat', 'workwear'].includes(style)) {
    mesh(torso, garment([[0.150, 0.044, 0.006, 0.129, 0.85], [0.282, 0.049, 0.009, 0.123], [0.382, 0.047, 0.009, 0.092]], 12), accent).position.x = -0.040;
  }
  stitched(torso, dark, [[0.007, hem + 0.016, hemD + 0.003], [0.007, -0.078, 0.132], [0.007, 0.034, 0.120], [0.007, 0.213, 0.128], [0.007, 0.371, 0.088]], 0.0035);
  mesh(torso, cube, light, 0.008, 0.281, 0.130, 0.010, 0.025, 0.004);

  for (const side of [-1, 1]) {
    const s = side > 0 ? 'L' : 'R';
    const pocket = mesh(torso, cube, coat, side * w(0.117), 0.063, 0.105, 0.073, 0.089, 0.021);
    pocket.rotation.y = side * 0.44;
    const welt = mesh(torso, cube, trim, side * w(0.117), 0.108, 0.113, 0.074, 0.009, 0.009);
    welt.rotation.set(0, side * 0.44, side * 0.21);
    if (long) for (const y of [0.041, 0.133, 0.217]) mesh(torso, sphere, dark, side * 0.052, y, 0.122, 0.010, 0.011, 0.006);
    if (quilt) for (const [y, z] of [[0.186, 0.123], [0.240, 0.126]]) {
      stitched(torso, coat, [[side * 0.069, y, z - 0.004], [side * 0.126, y + 0.010, z - 0.028], [side * w(0.173), y + 0.023, z - 0.058]], 0.0024);
    }

    const arm = joint(torso, `Arm${s}`, side * w(0.202), 0.319, -0.011);
    const elbow = joint(arm, `Elbow${s}`, side * 0.033, -0.235, -0.009);
    const hand = joint(elbow, `Hand${s}`, -side * 0.005, -0.194, 0.010);
    skinLimb(model, arm, elbow, dyed, [
      [-0.431, 0.049, 0.047, 0, 0.79, 1], [-0.410, 0.055, 0.052, 0, 0.86, 1],
      [-0.378, 0.056, 0.053, 0.001, 1, 1], [-0.287, 0.062, 0.057, -0.008, 0.96, 0.93], [-0.232, 0.066, 0.059, -0.010, 0.90, 0.5],
      [-0.180, 0.065, 0.061, -0.005, 0.95, 0.06], [-0.102, 0.071, 0.067, -0.003], [-0.020, 0.078, 0.072],
      [0.025, 0.060, 0.052], [0.041, 0.001, 0.001],
    ], legWidth);
    mesh(hand, sphere, glove, 0, -0.031, 0.004, 0.038, 0.058, 0.033);
    mesh(hand, sphere, glove, -side * 0.026, -0.024, 0.017, 0.018, 0.030, 0.017).rotation.z = -side * 0.29;

    const leg = joint(hips, `Leg${s}`, side * w(0.095), 0, 0);
    const knee = joint(leg, `Knee${s}`, 0, -THIGH, 0);
    const foot = joint(knee, `Foot${s}`, 0, -SHIN, 0);
    skinLimb(model, leg, knee, pants, [
      [-0.724, 0.065, 0.063, 0, 0.76, 1], [-0.624, 0.063, 0.061, -0.004, 1, 1],
      [-0.503, 0.074, 0.074, -0.004, 0.98, 1], [-0.424, 0.075, 0.078, 0.002, 0.86, 0.72],
      [-0.387, 0.077, 0.081, 0.005, 0.95, 0.31], [-0.344, 0.084, 0.081, 0.008, 1, 0.08], [-0.240, 0.091, 0.088],
      [-0.129, 0.098, 0.106], [-0.020, 0.100, 0.112], [0.022, 0.074, 0.090], [0.029, 0.001, 0.001],
    ], legWidth);
    mesh(foot, garment([
      [-ANKLE, 0.063, 0.123, 0.045], [-ANKLE + 0.008, 0.071, 0.132, 0.046], [-ANKLE + 0.024, 0.074, 0.130, 0.045],
      [-ANKLE + 0.036, 0.070, 0.126, 0.043],
    ], 20), sole);
    mesh(foot, garment([
      [-ANKLE + 0.026, 0.071, 0.127, 0.044], [-0.052, 0.069, 0.122, 0.043], [-0.033, 0.061, 0.108, 0.037],
      [0.007, 0.060, 0.083, 0.019], [0.056, 0.063, 0.065], [0.087, 0.066, 0.063], [0.094, 0.063, 0.061],
    ], 20), boot);
    for (const [y, z] of [[0.013, 0.095], [0.030, 0.082], [0.046, 0.071]]) {
      mesh(foot, cube, light, 0, y, z, 0.045, 0.003, 0.005).castShadow = false;
    }
  }

  if (style === 'satchel' || style === 'detective') {
    const strap = [[-w(0.140), 0.367, -0.020], [-w(0.145), 0.338, 0.072], [-w(0.073), 0.241, 0.123], [w(0.027), 0.112, 0.130], [w(0.108), 0.006, 0.109], [w(0.19), -0.082, 0.045]];
    stitched(torso, trim, strap, 0.012);
    stitched(torso, trim, [[-w(0.140), 0.367, -0.020], [-w(0.113), 0.313, -0.083], [w(0.048), 0.110, -0.110], [w(0.19), -0.082, 0.045]], 0.012);
    mesh(torso, sphere, dark, w(0.185), -0.141, 0.036, 0.066, 0.126, 0.104);
    mesh(torso, cube, trim, w(0.181), -0.099, 0.122, 0.108, 0.034, 0.024).rotation.y = 0.34;
  }
  if (style === 'apron') {
    const bib = mesh(torso, cube, trim, 0, 0.015, 0.125, w(0.268), 0.280, 0.025);
    bib.rotation.x = 0.036;
    mesh(torso, cube, dark, 0.030, -0.056, 0.143, 0.122, 0.068, 0.012);
    for (const s of [-1, 1]) stitched(torso, trim, [[s * 0.058, 0.116, 0.138], [s * 0.066, 0.281, 0.102], [s * 0.060, 0.388, 0.031]], 0.010);
  }
  if (style === 'workwear') {
    mesh(torso, cube, trim, 0, -0.085, 0.122, w(0.306), 0.044, 0.030);
    mesh(torso, cube, dark, -w(0.176), -0.136, 0.085, 0.090, 0.122, 0.075);
    mesh(torso, cube, light, -w(0.204), -0.093, 0.107, 0.048, 0.016, 0.020);
  }
}

const euler = new Euler(), quat = new Quaternion();
const tau = Math.PI * 2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function motionClip(name, duration) {
  const times = [], positions = [], tracks = {};
  const walk = name === 'walk', talk = name === 'talk';
  const turn = (bone, x = 0, y = 0, z = 0) => {
    (tracks[bone] ??= []).push(...quat.setFromEuler(euler.set(x, y, z)).toArray());
  };
  for (let i = 0; i <= 48; i++) {
    const t = i === 48 ? 0 : i / 48, phase = t * tau;
    const hipY = walk ? 0.854 + 0.014 * (1 - Math.cos(2 * phase)) : 0.896;
    times.push(i / 48 * duration);
    positions.push(0, hipY, 0);
    const nod = talk ? 0.088 * Math.sin(3 * phase) + 0.044 * (1 - Math.cos(2 * phase)) : 0;
    const gesture = talk ? Math.sin(phase * 0.5) ** 2 : 0;
    turn('Torso', walk ? 0.060 : -0.008 * Math.cos(phase), walk ? -0.091 * Math.cos(phase) : 0.057 * gesture, walk ? 0.025 * Math.cos(phase) : 0.015 * Math.sin(phase));
    turn('Head', nod + 0.014 * Math.sin(phase), (walk ? 0.035 : 0.060) * Math.sin(phase), -0.055 * gesture);
    for (const [s, offset, side] of [['L', 0, 1], ['R', 0.5, -1]]) {
      // 支撑脚贴地向后划，摆动脚抬起后向前落回。
      const q = (t + offset) % 1;
      const swing = Math.max(0, (q - 0.58) / 0.42);
      const z = walk ? 0.244 * (swing > 0 ? -Math.cos(Math.PI * swing) : 1 - 2 * q / 0.58) : 0;
      const lift = walk ? 0.103 * Math.sin(Math.PI * swing) ** 1.44 : 0;
      const drop = hipY - ANKLE - lift, len = Math.min(Math.hypot(drop, z), THIGH + SHIN - 0.0001);
      const upper = -Math.atan2(z, drop) - Math.acos(clamp((THIGH ** 2 + len ** 2 - SHIN ** 2) / (2 * THIGH * len), -1, 1));
      const lower = Math.PI - Math.acos(clamp((THIGH ** 2 + SHIN ** 2 - len ** 2) / (2 * THIGH * SHIN), -1, 1));
      turn(`Leg${s}`, upper);
      turn(`Knee${s}`, lower);
      turn(`Foot${s}`, -upper - lower);
      const stride = walk ? side * 0.33 * Math.cos(phase - 0.15) : 0.017 * Math.sin(phase);
      const handGesture = side > 0 ? gesture : 0;
      turn(`Arm${s}`, stride - 0.21 * handGesture, side * 0.10 * handGesture, side * (0.090 + 0.14 * handGesture));
      turn(`Elbow${s}`, -0.13 - 0.10 * Math.max(0, -stride) - 0.66 * handGesture);
      turn(`Hand${s}`, 0.05 * handGesture, 0.20 * handGesture);
    }
  }
  return new AnimationClip(name, duration, [new VectorKeyframeTrack('Hips.position', times, positions),
    ...Object.entries(tracks).map(([bone, values]) => new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values))]);
}

function makeTerminal(model) {
  const steel = material(0x475b67), black = material(0x222d35), screen = material(0x426f76, { emissive: 0x3acde0, emissiveIntensity: 0.50 });
  mesh(model, cube, steel, 0, 0.061, 0, 0.73, 0.122, 0.54);
  mesh(model, cube, black, 0, 0.442, -0.053, 0.41, 0.64, 0.34);
  mesh(model, cube, steel, 0, 0.853, -0.018, 0.65, 0.38, 0.42);
  mesh(model, cube, black, 0, 0.878, 0.201, 0.56, 0.25, 0.031);
  mesh(model, cube, screen, 0, 0.878, 0.221, 0.51, 0.205, 0.012);
  for (const x of [-0.20, -0.14, -0.08]) mesh(model, cube, screen, x, 0.697, 0.208, 0.035, 0.012, 0.024);
  mesh(model, new CylinderGeometry(0.15, 0.18, 0.043, 24), black, 0, 1.062, 0);
  const hologram = new Group();
  hologram.name = 'Hologram';
  hologram.position.y = 1.34;
  model.add(hologram);
  const projection = material(0x78bac2, { wireframe: true, emissive: 0x42dbea, emissiveIntensity: 0.9, transparent: true, opacity: 0.66, depthWrite: false });
  const signal = mesh(hologram, new OctahedronGeometry(0.166), projection, 0, 0, 0, 1, 1.24, 1);
  const halo = mesh(hologram, new TorusGeometry(0.205, 0.007, 6, 34), projection);
  halo.rotation.x = Math.PI / 2.5;
  signal.castShadow = halo.castShadow = false;
  return ['idle', 'walk', 'talk'].map(name => {
    const duration = name === 'talk' ? 1.45 : 4.8;
    const values = Array.from({ length: 9 }, (_, i) => {
      const angle = i * Math.PI / 4;
      return new Quaternion().setFromEuler(new Euler(name === 'talk' ? 0.11 * Math.sin(2 * angle) : 0, angle, 0)).toArray();
    }).flat();
    return new AnimationClip(name, duration, [new QuaternionKeyframeTrack('Hologram.quaternion', Array.from({ length: 9 }, (_, i) => duration * i / 8), values)]);
  });
}

function animateModel(model, clips, frozen) {
  const mixer = new AnimationMixer(model);
  const actions = clips.map((clip, i) => mixer.clipAction(clip).setEffectiveWeight(i === 0 ? 1 : 0).play());
  const weights = [1, 0, 0], start = [...weights];
  let target = 0, elapsed = 0.18;
  const step = mixer.update.bind(mixer);
  mixer.update = dt => {
    if (elapsed < 0.18 && mixer.timeScale > 0) {
      elapsed = Math.min(elapsed + dt, 0.18);
      const f = elapsed / 0.18;
      for (let i = 0; i < actions.length; i++) {
        weights[i] = start[i] * (1 - f) + (i === target ? f : 0);
        actions[i].setEffectiveWeight(weights[i]);
      }
    }
    return step(dt);
  };
  if (frozen) mixer.timeScale = 0;
  return { mixer, play(name) {
    if (name === 'still') { mixer.timeScale = 0; return; }
    const next = clips.findIndex(clip => clip.name === name);
    if (next === -1 || frozen) return;
    mixer.timeScale = 1;
    if (next === target) return;
    start.splice(0, start.length, ...weights);
    if (weights[next] === 0) actions[next].time = 0;
    target = next;
    elapsed = 0;
  } };
}

export async function loadCharacter(id) {
  const manager = id === 'manager';
  if (!manager && !Object.hasOwn(CHARACTER_MODELS, id)) throw new Error(`没有角色模型：${id}`);
  const spec = CHARACTER_MODELS[id];
  const height = manager ? MANAGER_HEIGHT : spec.height;
  const root = new Group(), model = new Group();
  root.name = `character-${id}`;
  model.name = `metric-${id}`;
  let clips;
  if (manager) {
    clips = makeTerminal(model);
  } else {
    const { scene } = await loadModel('WinterHead');
    makeHuman(model, scene.getObjectByName('WinterHead').geometry, spec, id);
    clips = [motionClip('idle', 3.8), motionClip('walk', id === 'player' ? 0.93 : 1.15), motionClip('talk', 2.9)];
  }
  const rig = animateModel(model, clips, id === 'victor');
  rig.mixer.update(0);
  // 按待机姿势归一到米制身高；外层只负责兼容旧世界比例和 +Z 前向。
  model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model, true);
  const fit = height / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(fit);
  model.position.y = -bounds.min.y * fit;
  root.scale.setScalar(WORLD_UNITS_PER_METER);
  root.userData.heightMeters = height;
  root.userData.heightWorld = height * WORLD_UNITS_PER_METER;
  root.add(model);
  root.updateMatrixWorld(true);
  return { root, ...rig };
}

export async function loadScenery() {
  const entries = await Promise.all(Object.entries(SCENERY).map(async ([kind, names]) => {
    const templates = await Promise.all(names.map(async name => {
      const { scene } = await loadModel(name);
      const model = scene.clone(true);
      const template = new Group();
      template.name = name;
      template.add(model);
      // 雪松来自另一坐标尺度；校准到同一组树木，其他资产沿用原始比例。
      const size = groundedModel(model, name === 'quaternius-snow-pine' ? 0.40 : 1);
      template.userData.bounds = size.toArray();
      template.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      return template;
    }));
    return [kind, templates];
  }));
  return Object.fromEntries(entries);
}
