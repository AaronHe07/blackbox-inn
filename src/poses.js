import * as THREE from './vendor/three.module.js';

const box = new THREE.BoxGeometry(1, 1, 1);
const cylinder = new THREE.CylinderGeometry(.5, .5, 1, 18);
const ring = new THREE.TorusGeometry(.035, .008, 6, 18);
const ball = new THREE.SphereGeometry(.5, 12, 8);
const mat = (color, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness: .68, metalness });
const ceramic = mat('#b8e0d9'), coffee = mat('#31201b'), amber = mat('#eda054'), glass = mat('#acbabb', .36);
const paper = mat('#f2e6be'), print = mat('#62616a'), cover = mat('#a34c38');
const steel = mat('#7f9b90', .42), copper = mat('#bc825a', .45), wood = mat('#cfac80'), rubber = mat('#3e434c');

function mesh(root, geometry, material, [x, y, z], [w, h, d]) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.scale.set(w, h, d); m.castShadow = true; root.add(m);
  return m;
}

function heldProp(name) {
  const root = new THREE.Group(); root.name = `held-${name}`;
  const part = (geometry, material, position, size) => mesh(root, geometry, material, position, size);
  let page;
  switch (name) {
    case 'cup':
    case 'glass': {
      const cup = name === 'cup';
      part(cylinder, cup ? ceramic : glass, [.061, .014, .014], [.083, .088, .083]);
      part(cylinder, cup ? coffee : amber, [.061, .059, .014], [.067, .005, .067]);
      if (cup) part(ring, ceramic, [.012, .018, .014], [.68, .76, .94]);
      break;
    }
    case 'book': {
      // A spread extends toward the other hand. The thin page has its own spine pivot.
      root.rotation.x = .22;
      for (const s of [-1, 1]) {
        const x = .103 + s * .065;
        part(box, cover, [x, -.013, .055], [.134, .014, .189]).rotation.z = s * .13;
        part(box, paper, [x, -.004, .055], [.119, .013, .172]).rotation.z = s * .13;
        for (let i = 0; i < 6; i++) part(box, print, [x - .007, .007, .005 + i * .020], [.078 - (i % 3) * .009, .001, .003]).rotation.z = s * .05;
      }
      page = new THREE.Group(); page.position.set(.103, .009, .055); root.add(page);
      mesh(page, box, paper, [.054, 0, 0], [.104, .003, .167]);
      for (let i = 0; i < 6; i++) mesh(page, box, print, [.052, .002, -.057 + i * .020], [.071, .001, .003]);
      break;
    }
    case 'water':
      part(cylinder, steel, [0, -.064, .029], [.114, .139, .125]);
      part(ring, copper, [0, -.005, .015], [.93, .98, .94]).rotation.y = Math.PI / 2;
      part(cylinder, copper, [0, -.068, .154], [.024, .178, .024]).rotation.x = 1.23;
      part(cylinder, steel, [0, -.039, .236], [.052, .031, .052]).rotation.x = 1.03;
      root.rotation.x = .19;
      break;
    case 'spoon':
      part(cylinder, wood, [0, -.099, .022], [.022, .286, .022]).rotation.x = -.20;
      part(ball, wood, [0, -.250, .055], [.063, .083, .029]).rotation.x = -.26;
      break;
    case 'driver':
      part(cylinder, rubber, [0, -.004, -.043], [.037, .083, .037]).rotation.x = Math.PI / 2;
      part(cylinder, steel, [0, -.004, .033], [.010, .112, .010]).rotation.x = Math.PI / 2;
      break;
  }
  return { root, page };
}

// The bundled winter rig uses custom bones (not Mixamo) and faces +Z.
const profiles = {
  lounge: { sit: [-1.55, 1.58], lean: .015, head: .08, arms: [[-.34, -1.43, .31], [-.45, -1.12, .12]], prop: 'cup', hand: 'R' },
  study: { sit: [-1.54, 1.50], lean: .09, head: .34, arms: [[-.52, -1.31, .10], [-.65, -1.16, .08]], prop: 'book', hand: 'R' },
  greenhouse: { lean: .105, head: .27, arms: [[-.46, -1.35, .07], [-.66, -1.02, .36]], prop: 'water', hand: 'R' },
  server: { sit: [-1.49, 1.52], lean: .16, head: .19, arms: [[-.50, -1.27, .10], [-.48, -1.30, .08]], prop: 'driver', hand: 'R' },
  kitchen: { lean: .085, head: .24, arms: [[-.47, -1.22, .08], [-.58, -1.08, .31]], prop: 'spoon', hand: 'R' },
  store: { sit: [-1.46, 1.60], lean: .06, head: .09, arms: [[-.30, -1.57, .19], [-.61, -1.01, .31]], prop: 'glass', hand: 'R' },
};

export function applyPose(model, name) {
  const pose = profiles[name];
  if (!pose) throw new RangeError(`Unknown indoor pose: ${name}`);
  model.mixer.stopAllAction();
  const bones = Object.fromEntries(['Hips', 'Torso', 'Head', ...['L', 'R'].flatMap(s => ['Leg', 'Knee', 'Foot', 'Arm', 'Elbow', 'Hand'].map(n => n + s))]
    .map(key => [key, model.root.getObjectByName(key)]));
  if (Object.values(bones).some(b => !b?.isBone)) throw new Error('Indoor pose requires the winter character rig');
  const set = (key, x = 0, y = 0, z = 0) => bones[key].rotation.set(x, y, z);
  set('Torso', pose.lean); set('Head', pose.head);
  ['R', 'L'].forEach((s, i) => {
    const sign = i === 0 ? -1 : 1, [arm, elbow, inward] = pose.arms[i];
    const [thigh, knee] = pose.sit ?? [-.076, .15];
    set(`Leg${s}`, thigh, 0, sign * (pose.sit ? .045 : .032));
    set(`Knee${s}`, knee); set(`Foot${s}`, -thigh - knee, sign * .10, -sign * .024);
    set(`Arm${s}`, arm, sign * .052, sign * .075);
    set(`Elbow${s}`, elbow, -sign * inward * .46, -sign * inward);
    set(`Hand${s}`, name === 'server' ? .24 : .06, 0, sign * .075);
  });
  // Ground the soles after flexing the knees instead of guessing a mesh offset.
  model.root.updateWorldMatrix(true, true);
  const heel = new THREE.Box3().setFromObject(bones.FootL, true).union(new THREE.Box3().setFromObject(bones.FootR, true));
  const ground = model.root.getWorldPosition(new THREE.Vector3()).y;
  const scale = bones.Hips.parent.getWorldScale(new THREE.Vector3()).y;
  bones.Hips.position.y += (ground - heel.min.y) / scale;
  model.root.updateWorldMatrix(true, true);
  const hand = bones[`Hand${pose.hand}`];
  const { root: prop, page } = heldProp(pose.prop);
  const grip = hand.localToWorld(new THREE.Vector3(0, -.027, .031));
  prop.position.copy(bones.Hips.parent.worldToLocal(grip));
  bones.Hips.parent.add(prop);
  hand.attach(prop);
  const propPitch = prop.rotation.x;

  function update(seconds) {
    const breath = Math.sin(seconds * 1.72);
    const gesture = Math.sin(seconds * 2.3), lift = Math.max(0, Math.sin(seconds * .93 - .9)) ** 5;
    set('Torso', pose.lean + .014 * breath);
    set('Head', pose.head + .013 * breath, name === 'study' ? .035 * Math.sin(seconds * 1.31) : 0);
    // Absolute offsets from the profile; a long session never accumulates rotations.
    const elbow = bones.ElbowR, other = bones.ElbowL;
    elbow.rotation.x = pose.arms[0][1]; other.rotation.x = pose.arms[1][1];
    elbow.rotation.z = pose.arms[0][2];
    if (name === 'study') {
      const phase = seconds % 5.6, flip = phase < 4.6 ? 0 : Math.sin(Math.PI * (phase - 4.6));
      other.rotation.x -= .13 * flip; page.rotation.z = 2.7 * flip;
    } else if (name === 'kitchen') {
      elbow.rotation.x += .10 * gesture; elbow.rotation.z += .12 * Math.cos(seconds * 2.3);
    } else if (name === 'greenhouse') {
      elbow.rotation.x -= .10 * lift; prop.rotation.x = propPitch + .48 * lift;
    } else if (name === 'server') {
      elbow.rotation.x += .03 * Math.sin(seconds * 8.4); other.rotation.x += .036 * Math.cos(seconds * 9.2);
    } else {
      elbow.rotation.x -= (name === 'store' ? .46 : .18) * lift;
    }
  }
  update(0);
  return { bones, prop, update, seated: Boolean(pose.sit) };
}
