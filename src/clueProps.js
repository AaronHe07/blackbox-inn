import * as THREE from './vendor/three.module.js';

const cube = new THREE.BoxGeometry(1, 1, 1);
const palette = new Map();
const accents = new WeakMap();
const glowControllers = new WeakMap();
const glowTint = new THREE.Color('#b6d5ba');
const paper = '#ded1ae';
const ink = '#686255';

function mesh(g, geometry, color, x, y, z) {
  if (!palette.has(color)) palette.set(color, new THREE.MeshStandardMaterial({ color, roughness: .79 }));
  const part = new THREE.Mesh(geometry, palette.get(color));
  part.position.set(x, y, z);
  g.add(part);
  return part;
}

function box(g, x, y, z, w, h, d, color) {
  const part = mesh(g, cube, color, x, y, z);
  part.scale.set(w, h, d);
  return part;
}

function round(g, x, y, z, radius, height, color, bottom = radius, sides = 16) {
  return mesh(g, new THREE.CylinderGeometry(radius, bottom, height, sides), color, x, y, z);
}

function profile(g, points, depth, color, x = 0, y = 0, z = 0, holes = []) {
  const draw = (path, [[a, b], ...rest]) => {
    path.moveTo(a, -b);
    for (const [u, v] of rest) path.lineTo(u, -v);
    path.closePath();
    return path;
  };
  const shape = draw(new THREE.Shape(), points);
  shape.holes = holes.map(loop => draw(new THREE.Path(), loop));
  const part = mesh(g, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), color, x, y, z);
  part.rotation.x = -Math.PI / 2;
  return part;
}

function rows(g, x, y, z, widths, step = .095, color = ink) {
  widths.forEach((w, i) => box(g, x + w / 2, y, z + step * i, w, .006, .018, color));
}

function document(g, w, d, cover, { clips = false, count = 5, sheet = paper } = {}) {
  box(g, 0, .025, 0, w, .05, d, cover);
  box(g, .015, .061, .025, w - .13, .022, d - .14, sheet);
  const label = box(g, -.09, .077, -d * .29, w * .47, .013, .07, cover);
  const step = (d * .67 - .095) / Math.max(count - 1, 1);
  rows(g, -w * .32, .075, -d * .17,
    Array.from({ length: count }, (_, i) => w * [.55, .38, .49][i % 3]), step);
  return clips ? box(g, 0, .093, -d * .44, w * .39, .06, .105, '#a1a299') : label;
}

const props = new Map(Object.entries({
  E1(g) {
    round(g, 0, .055, 0, .46, .11, '#3f4947');
    round(g, 0, .3, 0, .47, .42, '#b4b3a0', .45);
    round(g, 0, .745, 0, .37, .48, '#819ea1', .467);
    round(g, 0, 1.015, 0, .33, .07, '#cdc9b4');
    box(g, .06, 1.053, 0, .24, .009, .088, '#404d4c');
    box(g, 0, .3, .445, .32, .18, .062, '#4b5551');
    return box(g, 0, .32, .479, .13, .034, .012, '#739995');
  },
  E2(g) {
    box(g, .38, .026, -.28, .38, .052, .23, '#6b9184');
    document(g, 1.2, .93, '#587c72', { count: 4 });
    box(g, .36, .077, -.22, .23, .009, .074, '#9d5f50');
    return box(g, .36, .083, -.22, .022, .006, .053, '#e5d8bf');
  },
  E3(g) {
    box(g, 0, .08, .05, 1.22, .16, .76, '#373f42');
    box(g, 0, .37, -.18, .39, .44, .28, '#515d61');
    box(g, 0, .91, -.22, 1.1, .67, .29, '#313f46');
    box(g, 0, .95, -.067, .93, .47, .022, '#314e53');
    for (let i = 0; i < 4; i++) box(g, -.19 + i * .058, 1.08 - i * .076, -.052, .43 - i * .023, .018, .009, '#74a49a');
    for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) box(g, -.34 + c * .136, .172, .16 + r * .115, .1, .025, .08, '#73827e');
    return box(g, .39, .654, -.066, .085, .025, .027, '#a49862');
  },
  E5(g) {
    box(g, 0, .069, 0, .38, .138, 1.08, '#394044');
    box(g, 0, .148, .027, .33, .02, .79, '#626967');
    box(g, 0, .163, -.13, .24, .016, .235, '#537171');
    for (let i = 0; i < 4; i++) box(g, 0, .152, -.48 + i * .038, .25, .019, .016, '#272d30');
    box(g, -.068, .169, .325, .086, .025, .092, '#c4bba6');
    return round(g, .071, .172, .193, .05, .034, '#9e5d4f');
  },
  C_ash_alibi(g) {
    const tag = [[-.23,-.52],[.23,-.52],[.32,-.36],[.32,.5],[-.32,.5],[-.32,-.36]];
    profile(g, tag, .057, '#687c8c', 0, 0, 0, [[[-.105,-.39],[.105,-.39],[.105,-.18],[-.105,-.18]]]);
    box(g, 0, .062, .12, .49, .012, .34, paper);
    rows(g, -.18, .071, .058, [.35, .22], .09);
    return box(g, 0, .062, .383, .44, .012, .07, '#b78c59');
  },
  C_doorlog(g) {
    box(g, -.24, .37, 0, .5, .74, .32, '#4b5559');
    box(g, -.24, .53, .17, .37, .22, .029, '#425d64');
    box(g, -.24, .29, .169, .32, .033, .026, '#263338');
    box(g, .36, .028, .24, .45, .056, .32, '#a5a491').rotation.y = -.22;
    box(g, .36, .058, .22, .26, .009, .06, '#5f7271').rotation.y = -.22;
    return box(g, -.24, .52, .189, .21, .025, .012, '#8ab2a3');
  },
  C_elena_alibi(g) {
    const label = document(g, .72, .87, '#aa8e69');
    for (let i = 0; i < 5; i++) box(g, -.24 + i * .12, .095, -.4, .03, .07, .09, '#514e47');
    return label;
  },
  C_mira_recording(g) {
    box(g, 0, .07, 0, 1.05, .14, .64, '#514449');
    box(g, 0, .146, -.04, .89, .018, .33, '#c6b39e');
    box(g, 0, .159, -.02, .69, .018, .147, '#434145');
    for (const x of [-.23, .23]) round(g, x, .176, -.02, .072, .022, '#9b9383', .072, 8);
    return box(g, 0, .153, .22, .39, .023, .073, '#896878');
  },
  C_kade_permissions(g) {
    box(g, .47, .03, -.23, .25, .06, .14, '#a58b68');
    box(g, .47, .03, .05, .25, .06, .14, '#758d8a');
    return document(g, .96, 1.07, '#536473', { clips: true });
  },
  C_vale_6(g) { return document(g, .89, 1.22, '#73634d', { clips: true, count: 6 }); },
  C_yuki_list(g) {
    profile(g, [[-.32,-.68],[.36,-.72],[.42,-.52],[.35,.69],[-.35,.67]], .028, '#d5be93');
    rows(g, -.22, .032, -.48, [.43,.47,.35,.46,.41,.38,.45,.33,.47,.36,.43], .094);
    return box(g, 0, .033, .54, .58, .012, .034, '#a7977d');
  },
  C_rusk_once(g) {
    box(g, 0, .076, 0, .61, .152, .89, '#65524c');
    box(g, .045, .072, .024, .56, .081, .85, '#cbb994');
    box(g, .18, .157, 0, .046, .014, .88, '#463d36');
    return box(g, -.08, .158, -.153, .22, .017, .086, '#ad935f');
  },
  C_elena_call(g) {
    box(g, 0, .131, 0, 1.15, .262, .84, '#5e514a');
    box(g, 0, .268, -.19, .93, .064, .26, '#463f3e');
    box(g, 0, .35, -.2, .93, .155, .14, '#343233');
    for (const x of [-.39, .39]) box(g, x, .356, -.197, .22, .17, .31, '#343233');
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) box(g, -.16 + c * .16, .272, .105 + r * .11, .105, .025, .07, '#ac9d89');
    return box(g, .36, .269, .14, .12, .026, .065, '#98835b');
  },
  C_sable_first(g) {
    profile(g, [[-.5,-.16],[-.33,-.31],[.48,-.29],[.5,.27],[-.32,.31],[-.5,.15]], .054, '#7b6650');
    box(g, .08, .057, 0, .57, .01, .33, '#cdb789');
    box(g, -.52, .035, 0, .28, .05, .085, '#55473b');
    return round(g, -.34, .061, 0, .058, .025, '#a58b57', .058, 8);
  },
  C_guestlog(g) {
    box(g, 0, .055, 0, 1.22, .11, .79, '#556760');
    box(g, 0, .124, -.04, 1.03, .039, .53, '#344e4a');
    rows(g, -.41, .15, -.215, [.36, .61, .48, .54], .113, '#80a292');
    rows(g, .31, .15, -.215, [.11, .1, .09, .11], .113, '#a69974');
    return box(g, .31, .119, .303, .19, .025, .061, '#b6a57d');
  },
  C_petra_no_tell(g) {
    box(g, 0, .03, 0, 1.09, .06, .7, '#ac9d83');
    profile(g, [[-.52,-.32],[.52,-.32],[.02,.105]], .012, '#c5b49b', 0, .06);
    return box(g, .018, .078, .097, .13, .028, .127, '#956863').rotateY(.18);
  },
  C_sable_details(g) {
    box(g, -.09, .02, 0, 1.02, .04, .68, '#8e7f63').rotateY(.29);
    profile(g, [[-.45,-.35],[.49,-.36],[.49,.29],[.37,.26],[.25,.34],[.04,.3],[-.11,.36],[-.44,.31]], .024, paper, 0, .04);
    rows(g, -.34, .069, -.16, [.58, .69, .42, .62]);
    return box(g, .29, .072, -.234, .19, .012, .055, '#8b785d');
  },
  C_manager_normal(g) {
    box(g, 0, .22, 0, 1.04, .44, .66, '#3b5357');
    box(g, 0, .451, 0, .87, .029, .52, '#485f5a');
    rows(g, -.32, .472, -.14, [.55, .34, .45], .12, '#92ab93');
    return box(g, .25, .258, .338, .2, .05, .025, '#859980');
  },
  C_rusk_fee(g) {
    profile(g, [[-.26,-.64],[.28,-.65],[.27,.51],[.18,.47],[.08,.54],[-.03,.49],[-.15,.54],[-.25,.47]], .027, '#d9c59f');
    rows(g, -.19, .032, -.44, [.33, .24, .36, .29]);
    box(g, .035, .031, .09, .35, .005, .024, '#a48765');
    return box(g, .09, .033, .33, .23, .011, .031, '#806967').rotateY(-.24);
  },
  C_orin_files(g) {
    box(g, 0, .21, 0, 1.22, .42, .81, '#76644e');
    box(g, 0, .45, 0, 1.29, .085, .88, '#948064');
    box(g, 0, .236, .413, .52, .115, .029, '#bbad8d');
    box(g, 0, .492, 0, .17, .028, .67, '#ac9572');
    return box(g, 0, .239, .432, .28, .021, .009, '#686657');
  },
  C_victor_notes(g) {
    box(g, 0, .029, 0, 1.44, .058, .92, '#4c4643');
    let ribbon;
    for (const x of [-.34, .34]) {
      const leaf = new THREE.Group();
      leaf.position.set(x, .117, 0);
      leaf.rotation.z = -Math.sign(x) * .09;
      g.add(leaf);
      box(leaf, 0, -.02, 0, .652, .08, .83, '#d6c5a2');
      rows(leaf, -.22, .023, -.22, [.42, .35, .43, .31, .41]);
      if (x > 0) ribbon = box(leaf, .18, .026, .405, .116, .012, .24, '#9b5e51');
    }
    box(g, 0, .146, 0, .039, .032, .82, '#776550');
    return ribbon;
  },
  C_petra_session(g) {
    box(g, .39, .038, -.37, .42, .076, .27, '#8d7d8e');
    document(g, 1.17, .93, '#706174', { count: 4, sheet: '#d5caba' });
    box(g, .28, .081, 0, .092, .029, .9, '#554950');
    return box(g, .28, .102, .137, .17, .026, .13, '#ac9996');
  },
  C_lake_footprints(g) {
    profile(g, [[-.62,-.94],[-.28,-1.35],[.23,-1.41],[.67,-1.02],[.59,-.47],[.72,.18],[.56,.94],[.18,1.35],[-.3,1.32],[-.63,1.02],[-.57,.52],[-.69,.05]], .022, '#b6c5c9');
    let tread;
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? .2 : -.23, z = -.95 + i * .58;
      const sole = new THREE.Group();
      sole.position.set(x, .023, z);
      sole.rotation.y = i % 2 ? -.17 : .12;
      g.add(sole);
      profile(sole, [[-.09,-.19],[.055,-.2],[.11,-.11],[.087,-.015],[.065,.065],[-.072,.065],[-.109,-.06]], .009, '#71878d');
      box(sole, 0, .005, .146, .144, .01, .112, '#778d93');
      for (let j = 0; j < 3; j++) tread = box(sole, 0, .013, -.12 + j * .053, .115, .006, .021, '#a2b6ba');
    }
    return tread;
  },
  C_orin_blood(g) {
    box(g, 0, .18, -.06, 1.27, .36, .64, '#8c6b51');
    box(g, 0, .366, -.06, 1.17, .03, .54, '#ad8762');
    for (const z of [-.259, -.14, .083]) box(g, -.14, .384, z, .86, .009, .021, '#8b684d').rotateY(.045);
    return profile(g, [[.29,.115],[.37,.069],[.42,.106],[.52,.121],[.5,.175],[.39,.199],[.35,.157]], .008, '#77463d', 0, .384);
  },
  C_avalanche(g) {
    document(g, 1.14, .87, '#667884', { clips: true });
    box(g, .34, .083, .152, .235, .014, .31, '#b49051');
    for (let i = 0; i < 3; i++) box(g, .34, .094, .065 + i * .085, .21, .012, .023, '#645949').rotateY(.24);
    return box(g, .34, .094, .27, .135, .012, .024, '#d6ba81');
  },
  C_elena_records(g) {
    box(g, 0, .027, 0, 1.22, .054, .87, '#6f6258');
    for (const x of [-.27, .27]) {
      box(g, x, .07, .025, .51, .032, .74, paper);
      rows(g, x - .198, .092, -.22, [.35, .385, .29, .38, .31]);
      box(g, x, .098, -.023, .43, .01, .076, '#ac7666').rotateY(x > 0 ? -.105 : .13);
    }
    return box(g, .32, .096, .274, .21, .02, .04, '#8a665b').rotateY(-.24);
  },
  C_master_key(g) {
    return profile(g, [[-.63,-.14],[-.48,-.26],[-.25,-.26],[-.12,-.155],[-.05,-.07],[.69,-.07],[.76,.016],[.7,.09],[.56,.09],[.56,.233],[.43,.233],[.43,.133],[.32,.133],[.32,.204],[.195,.204],[.195,.08],[-.05,.08],[-.13,.17],[-.27,.266],[-.5,.236],[-.63,.125]],
      .071, '#b79750', 0, 0, 0, [[[-.49,-.088],[-.3,-.112],[-.2,0],[-.304,.109],[-.485,.086],[-.54,0]]]);
  },
}));

export function makeClueProp(id) {
  const group = new THREE.Group();
  group.userData.clueId = id;
  const build = props.get(id);
  if (build) {
    accents.set(group, build(group));
    markClueGlow(group);
  }
  return group;
}

export function markClueGlow(group) {
  const existing = glowControllers.get(group);
  if (existing) return existing;

  let target = accents.get(group);
  if (!target) {
    // 外部场景优先选较小的实体部件，避免整件家具泛光。
    const size = new THREE.Vector3();
    let smallest = Infinity;
    group.traverseVisible(part => {
      if (!part.isMesh || !part.material?.emissive?.isColor) return;
      if (!part.geometry.boundingSphere) part.geometry.computeBoundingSphere();
      const radius = part.geometry.boundingSphere.radius * part.getWorldScale(size).length();
      if (radius > 0 && radius < smallest) {
        smallest = radius;
        target = part;
      }
    });
  }
  const added = !target;
  if (added) {
    target = box(group, 0, .045, 0, .16, .035, .063, '#718176');
    target.visible = false;
    target.raycast = () => {};
  }

  const material = target.material.clone();
  target.material = material;
  const base = material.emissive.clone();
  const intensity = material.emissiveIntensity;
  const update = (distance, seconds = 0) => {
    const fade = THREE.MathUtils.smoothstep(7 - distance, 0, 4);
    const level = fade * (.115 + .045 * Math.sin(seconds * 2.1));
    if (added) target.visible = level > 0;
    if (level > 0) {
      material.emissive.setRGB(
        base.r * intensity + glowTint.r * level,
        base.g * intensity + glowTint.g * level,
        base.b * intensity + glowTint.b * level,
      );
      material.emissiveIntensity = 1;
    } else {
      material.emissive.copy(base);
      material.emissiveIntensity = intensity;
    }
  };
  const controller = { update };
  group.userData.clueGlow = true;
  glowControllers.set(group, controller);
  return controller;
}
