import * as THREE from './vendor/three.module.js';
import { CONFIG } from './data/config.js';
import { CHARACTERS, ROOM_CLUES } from './data/case.js';
import { makeTextures } from './textures.js';
import { LAKE, SPAWN, dockHeight, lakeRadius, makeIce, makeRidges, makeTerrain, rng, surfaceHeight, walkHeight } from './terrain.js';
import { movementFromForward } from './player.js';
import { buildPaths, populateNature } from './scenery.js';
import { buildStructure } from './structures.js';
import { makeClueProp, markClueGlow } from './clueProps.js';
import { t } from './i18n/index.js';
import { CAMERA, WORLD_UNITS_PER_METER, cameraClearance, cameraObstacles, clamp, orbitYaw, sceneAction, zoomDistance } from './camera.js';
import { Minimap } from './minimap.js';
import { buildInterior, INDOOR_NPCS, ROOMS, ROOM_TRANSITION_MS, roomCamera, roomTarget, roomZoom } from './interiors.js';
import { applyPose } from './poses.js';
const assets = () => import('./models.js');
const moveKeys = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift']);
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, ...extra });
const tempPos = new THREE.Vector3();

export class LodgeScene {
  constructor(canvas, { onInteract = () => {}, getVisited = () => new Set(), getClues = () => new Set(), onMove = () => {}, onVisit = () => {}, onRoom = () => {} } = {}) {
    Object.assign(this, { canvas, onInteract, getVisited, getClues, onMove, onVisit, onRoom });
    this.rooms = new Map(); this.entrances = []; this.room = null; this.transition = null; this.worldTime = 0;
    this.indoorCamera = new THREE.PerspectiveCamera(46, 1, .12, 70);
    this.fade = document.querySelector('#roomFade');
    this.canvas.dataset.room = 'outdoors';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#293e52');
    this.scene.fog = new THREE.FogExp2('#455a6d', 0.0062);
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.14, 440);
    this.cameraYaw = 2.89; this.cameraPitch = 0.46; this.cameraDistance = 20 / WORLD_UNITS_PER_METER;
    this.cameraEnd = new THREE.Vector3(); this.cameraCollision = Infinity; this.renderPaused = false;
    this.cameraTarget = new THREE.Vector3(SPAWN.x, walkHeight(SPAWN.x, SPAWN.z) + 1.6, SPAWN.z);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.add(new THREE.HemisphereLight('#c2d8ec', '#59616d', 1.46), new THREE.AmbientLight('#91a5bb', 0.23));
    this.moon = new THREE.DirectionalLight('#d8e6fc', 1.85);
    this.moon.castShadow = true; this.moon.shadow.mapSize.set(1024, 1024);
    Object.assign(this.moon.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 0.5, far: 155 });
    this.moon.shadow.normalBias = 0.14; this.moon.shadow.bias = -0.0001; this.moon.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.moon, this.moon.target);
    this.windowLight = new THREE.PointLight('#ffc080', 0, 19, 1.8);
    this.scene.add(this.windowLight);
    Object.assign(this, { sites: new Map(), people: new Map(), clueObjects: [], siteLights: [], names: [], smoke: [], visitedNow: new Set(), keys: new Set(), enabled: false, currentSite: 'dock', nearbySite: 'dock', nearby: null, lastFrame: performance.now() });
    this.pinRoot = document.querySelector('#locationPins'); this.prompt = document.querySelector('#interactionPrompt');
    this.minimap = new Minimap(document.querySelector('#minimap'), site => { if (this.canExplore && !this.room) this.teleport(site); });
    const texture = makeTextures();
    this.mats = { snow: standard('#d5e1e8', { map: texture.snow }), wood: standard('#a58262', { map: texture.wood }), stone: standard('#9a9da4', { map: texture.stone }), metal: standard('#4a5864', { metalness: 0.35 }) };
    this.scene.add(makeTerrain(texture.snow), makeIce(texture.ice), makeRidges());
    buildPaths(this.scene, this.mats);
    this.nature = new THREE.Group(); this.scene.add(this.nature); populateNature(this.nature, this.mats);
    this.makeSites(); this.makeTerminal(); this.makePlayer(); this.makeWeather(); this.resize();
    this.scene.updateMatrixWorld(true);
    this.cameraBoxes = cameraObstacles(this.sites.values(), this.clueObjects.find(o => o.kind === 'terminal').object);
    this.updateCamera(1); this.updateMinimap();
    this.loadAssets();
    addEventListener('resize', () => this.resize());
    addEventListener('blur', () => { this.keys.clear(); this.drag = null; });
    addEventListener('keydown', e => this.keyDown(e));
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointerdown', e => {
      if (!this.canExplore || this.room || e.button !== 0) return;
      this.drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!this.drag) return;
      this.cameraYaw -= (e.clientX - this.drag.x) * 0.0055;
      this.cameraPitch = clamp(this.cameraPitch + (e.clientY - this.drag.y) * 0.004, 0.18, 1.31);
      this.drag = { x: e.clientX, y: e.clientY };
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, () => { this.drag = null; });
    canvas.addEventListener('wheel', e => {
      if (!this.canExplore) return;
      if (this.room) this.room.zoom = roomZoom(this.room.zoom, e.deltaY);
      else this.cameraDistance = zoomDistance(this.cameraDistance, e.deltaY);
    }, { passive: true });
    this.animate();
  }

  box(parent, material, x, y, z, sx, sy, sz) {
    const m = new THREE.Mesh(boxGeometry, material);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; parent.add(m);
    return m;
  }
  // Tiny articulated placeholder stays usable until the local model finishes loading.
  fallbackAvatar(id) {
    const root = new THREE.Group(), c = CHARACTERS.find(p => p.id === id)?.color ?? '#adb5c1';
    const jacket = standard(c), wool = standard('#404957'), skin = standard('#cba78c'), sole = standard('#272e37');
    this.box(root, jacket, 0, 1.82, 0, 0.89, 0.93, 0.57);
    for (const sign of [-1, 1]) {
      this.box(root, jacket, sign * 0.54, 1.75, 0.02, 0.24, 0.83, 0.25).rotation.z = sign * 0.15;
      this.box(root, skin, sign * 0.60, 1.29, 0.05, 0.2, 0.24, 0.23);
      this.box(root, wool, sign * 0.25, 0.76, 0, 0.31, 1.18, 0.35);
      this.box(root, sole, sign * 0.25, 0.19, 0.11, 0.37, 0.35, 0.58);
    }
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.41, 1), skin); head.scale.set(0.86, 1.06, 0.94); head.position.y = 2.68; root.add(head);
    this.box(root, wool, 0, 2.96, -0.025, 0.66, 0.27, 0.63);
    this.box(root, wool, 0, 2.23, 0.05, 0.72, 0.18, 0.60);
    return root;
  }
  makeAvatar(id, parent) {
    const fallback = this.fallbackAvatar(id); parent.add(fallback);
    const actor = { id, parent, fallback, rig: null, motion: id === 'victor' ? 'still' : 'idle' };
    this.people.set(id, actor);
    return actor;
  }
  loadAssets() {
    const scene = this;
    this.assetStatus = { actors: 0, trees: 0, rocks: 0, buildings: 0, failed: [] };
    const report = () => { this.canvas.dataset.assets = JSON.stringify(this.assetStatus); };
    const setError = (key, error) => { this.assetStatus.failed.push(key); report(); console.warn(`Local asset could not load: ${key}`, error); };
    this.assetsReady = assets().then(async ({ loadCharacter, loadScenery }) => {
      await Promise.all([
        ...Array.from(this.people, ([id, actor]) => loadCharacter(id).then(rig => {
          if (actor.room) actor.room.activity = applyPose(rig, actor.room.pose);
          else rig.play(actor.motion);
          actor.rig = rig; actor.parent.remove(actor.fallback); actor.parent.add(rig.root);
          scene.assetStatus.actors++; report();
        }).catch(err => setError(id, err))),
        loadScenery().then(models => {
          if (models.trees?.length || models.rocks?.length) {
            const cold = new THREE.Color().setRGB(0.80, 0.48, 0.62);
            for (const tree of models.trees ?? []) {
              if (tree.name.includes('snow-pine')) continue;
              // The CC0 foliage palette is much brighter than the winter terrain.
              // Clone each material before grading it; leave the shared textures intact.
              const tint = new Map();
              tree.traverse(mesh => {
                if (!mesh.isMesh || !mesh.material.color) return;
                if (!tint.has(mesh.material)) {
                  const material = mesh.material.clone(); material.color.multiply(cold); tint.set(mesh.material, material);
                }
                mesh.material = tint.get(mesh.material);
              });
            }
            for (const child of this.nature.children) child.dispose?.();
            populateNature(this.nature, this.mats, models);
          }
          this.assetStatus.trees = models.trees?.length ?? 0; this.assetStatus.rocks = models.rocks?.length ?? 0;
          this.assetStatus.buildings = models.buildings?.length ?? 0;
          // V5 uses the detailed site geometry; the original templates remain as local reference assets.
          report();
        }).catch(err => setError('scenery', err)),
      ]);
      report();
    }).catch(err => setError('models', err));
  }
  setMotion(actor, name) {
    if (!actor || actor.room || actor.motion === name) return;
    actor.motion = name; actor.rig?.play(name);
  }
  setSpeaking(id) {
    if (this.speaker === id) return;
    if (this.speaker) this.setMotion(this.people.get(this.speaker), 'idle');
    this.speaker = id;
    if (id) this.setMotion(this.people.get(id), 'talk');
  }

  label(name, className, parent, height, cutoff, room = null) {
    const el = document.createElement('span'); el.className = className; el.hidden = true;
    const getName = typeof name === 'function' ? name : () => name;
    el.textContent = getName(); this.pinRoot?.append(el); this.names.push({ el, getName, parent, height, cutoff, room }); return el;
  }
  localize() {
    this.minimap.localize();
    for (const { el, getName } of this.names) el.textContent = getName();
    this.localizePrompt(this.nearby);
  }
  localizePrompt(item) {
    if (!this.prompt) return;
    const key = { clue: 'scene.inspect', character: 'scene.talk', terminal: 'scene.terminal', body: 'scene.victor', enter: 'room.enter', exit: 'room.exit' }[item?.kind] || 'scene.prompt';
    this.prompt.querySelector('span').textContent = t(key, { name: item?.character?.name ?? (item?.kind === 'enter' ? t(`room.${item.site.id}`) : '') });
  }
  makeSites() {
    for (const site of CONFIG.locations) {
      const anchor = new THREE.Group(); anchor.position.set(site.x, surfaceHeight(site.x, site.z), site.z); this.scene.add(anchor);
      const structure = buildStructure(site, this.mats); anchor.add(structure);
      this.sites.set(site.id, { site, anchor, structure });
      if (Object.hasOwn(ROOMS, site.id)) {
        const [dx, dz] = structure.userData.entrance;
        const x = site.x + dx, z = site.z + dz;
        const door = new THREE.Group(); door.position.set(x, walkHeight(x, z), z); this.scene.add(door);
        this.entrances.push({ kind: 'enter', object: door, site });
        this.label(() => t(`room.${site.id}`), 'npc-name room-sign', door, 3.92, 17);
        const room = buildInterior(site.id);
        const character = CHARACTERS.find(c => c.id === room.spec.npc);
        const actor = this.makeAvatar(character.id, room.actor); actor.room = room;
        room.targets = [{ kind: 'exit', object: room.exit }, { kind: 'character', character, object: room.actor, site }];
        this.rooms.set(site.id, room);
        this.label(() => character.name, 'npc-name', room.actor, ['greenhouse', 'kitchen'].includes(site.id) ? 3.35 : 2.65, 12, room);
      }
      const person = CHARACTERS.find(c => c.id === site.npc);
      if (person.id === 'victor') {
        const victim = new THREE.Group(), x = site.x - 2.8, z = site.z + 8.9;
        victim.position.set(x, walkHeight(x, z) + 0.48, z); victim.rotation.set(-Math.PI / 2, 0, -0.92); this.scene.add(victim); this.makeAvatar(person.id, victim);
        this.clueObjects.push({ kind: 'body', object: victim, glow: markClueGlow(victim), site, interacted: false });
        // Anchor stays upright even though the body is laid across the snow.
        this.label(() => person.name, 'npc-name', victim, 1.4, 14);
      } else if (person.id !== 'manager' && !INDOOR_NPCS.has(person.id)) {
        const actor = new THREE.Group(), x = site.x + 6.8, z = site.z + 6.2;
        actor.position.set(x, walkHeight(x, z), z); actor.rotation.y = -0.37; this.scene.add(actor); this.makeAvatar(person.id, actor);
        this.clueObjects.push({ kind: 'character', character: person, object: actor, site });
        this.label(() => person.name, 'npc-name', actor, 3.75, 24);
      }
      (ROOM_CLUES[site.id] ?? []).forEach((id, i, list) => this.makeClue(site, id, i, list.length));
      if (!['dock', 'greenhouse', 'tower'].includes(site.kind)) {
        this.siteLights.push(anchor.position.clone().add(new THREE.Vector3(0, 3.3, 5)));
      }
      if (structure.userData.smokeAnchor) this.smoke.push(anchor.position.clone().add(structure.userData.smokeAnchor));
    }
  }
  makeTerminal() {
    const site = CONFIG.locations[0], z = 44.6, x = LAKE.x + 1.57;
    const base = new THREE.Group(); base.position.set(x, walkHeight(x, z), z); this.scene.add(base);
    this.box(base, this.mats.stone, 0, 0.11, 0, 1.55, 0.22, 0.92);
    this.box(base, this.mats.metal, 0, 0.91, 0, 1.08, 1.8, 0.65);
    this.box(base, this.mats.metal, 0, 2.16, -0.06, 1.75, 1.15, 0.79);
    this.screenMaterial = standard('#397f8d', { emissive: '#409ab3', emissiveIntensity: 0.13 });
    this.box(base, this.screenMaterial, 0, 2.23, -0.47, 1.47, 0.78, 0.11);
    for (const tx of [-0.5, -0.31, -0.12]) this.box(base, standard('#93b4ba'), tx, 1.77, -0.48, 0.08, 0.055, 0.07);
    const signal = new THREE.Group(); signal.position.set(0, 3.02, -0.41); base.add(signal);
    const glass = new THREE.MeshBasicMaterial({ color: '#8edcee', transparent: true, opacity: 0.22, depthWrite: false, wireframe: true });
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), glass); signal.add(beacon);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.84, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#7be4ff', opacity: 0.10, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    beam.rotation.z = Math.PI; beam.position.y = -0.36; signal.add(beam);
    this.terminalSignal = { signal, beacon, glass };
    this.label(() => t('scene.managerLog'), 'npc-name terminal-name', base, 3.65, 21);
    this.clueObjects.push({ kind: 'terminal', object: base, site });
    // Status questions stay available before unlocking E6, as in v3.
    const intercom = new THREE.Group(), ix = LAKE.x - 4.35, iz = 35.7;
    intercom.position.set(ix, walkHeight(ix, iz), iz); this.scene.add(intercom);
    this.box(intercom, this.mats.wood, 0, 1.0, 0, 0.29, 2, 0.28);
    this.box(intercom, this.mats.metal, 0, 2.12, 0, 1.36, 0.8, 0.46);
    for (let i = 0; i < 4; i++) this.box(intercom, standard('#7e949d'), 0, 1.96 + i * 0.12, 0.25, 0.97, 0.038, 0.03);
    this.label(() => t('scene.managerIntercom'), 'npc-name terminal-name', intercom, 2.8, 21);
    this.clueObjects.push({ kind: 'character', character: CHARACTERS.find(p => p.id === 'manager'), object: intercom, site });
    this.intercom = intercom;
  }
  makeClue(site, id, index, count) {
    const item = CONFIG.clues.find(c => c.id === id); if (!item) return;
    let x = site.x + (count > 1 ? -7.05 + index * 3.55 : -4.15), z = site.z + (index % 2 ? 7.05 : 6.4);
    if (id === 'C_lake_footprints') { x = LAKE.x - 0.55; z = 55.8; }
    if (id === 'C_manager_normal') { x = LAKE.x + 3.42; z = 34.35; }
    if (id === 'C_victor_notes') { x = site.x + 2.0; z = site.z + 7.45; }
    const root = makeClueProp(id); root.position.set(x, walkHeight(x, z) + 0.055, z); this.scene.add(root);
    this.clueObjects.push({ kind: 'clue', id, item, object: root, glow: markClueGlow(root), site });
  }
  makePlayer() {
    this.player = new THREE.Group(); this.player.position.set(SPAWN.x, walkHeight(SPAWN.x, SPAWN.z), SPAWN.z); this.scene.add(this.player);
    this.body = new THREE.Group(); this.body.rotation.y = 2.8; this.player.add(this.body);
    this.actor = this.makeAvatar('player', this.body);
    const lantern = new THREE.SpotLight('#e6edfb', 46, 26, Math.PI / 5, 0.55, 1.35);
    lantern.position.set(0, 2.15, 0.46); lantern.target.position.set(0, -0.3, 9);
    this.body.add(lantern, lantern.target);
  }
  makeWeather() {
    const point = (count, material) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const p = new THREE.Points(g, material); p.frustumCulled = false; this.scene.add(p); return p;
    };
    const rand = rng(52524); this.snowParticles = point(540, new THREE.PointsMaterial({ color: '#f1f8fe', size: 0.16, transparent: true, opacity: 0.62, depthWrite: false }));
    this.snowFlakes = Array.from({ length: 540 }, () => ({ x: (rand() - 0.5) * 78, y: rand() * 28, z: (rand() - 0.5) * 78, speed: 2 + rand() * 5 }));
    this.smokeParticles = point(this.smoke.length * 13, new THREE.PointsMaterial({ color: '#a8bacb', size: 0.74, transparent: true, opacity: 0.23, depthWrite: false }));
  }
  weather(dt, now) {
    const snow = this.snowParticles.geometry.attributes.position, smoke = this.smokeParticles.geometry.attributes.position;
    const camera = this.cameraTarget;
    this.snowFlakes.forEach((f, i) => {
      f.y -= f.speed * dt; f.x += dt * (1.5 + Math.sin(now + i) * 0.9);
      if (f.y < -5) f.y += 33; if (f.x > 39) f.x -= 78;
      snow.setXYZ(i, camera.x + f.x, camera.y + f.y, camera.z + f.z);
    });
    this.smoke.forEach((v, j) => { for (let i = 0; i < 13; i++) {
      const age = (now * 0.61 + i * 0.21 + j * 0.4) % 2.75;
      smoke.setXYZ(j * 13 + i, v.x + age * 0.75 + Math.sin(i * 1.4) * age * 0.23, v.y + age * 1.05, v.z + Math.cos(now + i) * age * 0.27);
    } });
    snow.needsUpdate = smoke.needsUpdate = true;
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.camera.aspect = this.indoorCamera.aspect = w / h;
    this.camera.updateProjectionMatrix(); this.indoorCamera.updateProjectionMatrix(); this.renderer.setSize(w, h, false);
  }
  get canExplore() { return this.enabled && !this.transition; }
  useTarget(item) {
    if (item.kind === 'enter') this.startRoomTransition(this.rooms.get(item.site.id), item.site.id);
    else if (item.kind === 'exit') this.startRoomTransition(null, 'outdoors');
    else this.onInteract(item);
  }
  startRoomTransition(next, id) {
    if (!this.canExplore) return;
    this.keys.clear(); this.drag = null;
    this.transition = { next, id, start: performance.now(), swapped: false };
    this.minimap.setRoom(true);
    this.showPrompt(null, false);
  }
  stepRoomTransition(now) {
    const fade = this.transition;
    if (!fade) return;
    if (!fade.swapped && now - fade.start >= ROOM_TRANSITION_MS / 2) {
      // Keep one fully black frame before the reveal, even at low frame rates.
      fade.swapped = true; fade.reveal = now;
      if (fade.next) {
        this.outdoorHeading = this.body.rotation.y;
        fade.next.player.position.copy(fade.next.spawn);
        fade.next.player.add(this.body); this.body.rotation.y = Math.PI;
      } else {
        this.player.add(this.body); this.body.rotation.y = this.outdoorHeading;
      }
      this.room = fade.next; this.canvas.dataset.room = fade.id; this.onRoom(fade.next ? fade.id : null);
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.fade) this.fade.style.opacity = fade.swapped
      ? (reduced ? 0 : Math.max(0, 1 - (now - fade.reveal) / (ROOM_TRANSITION_MS / 2)))
      : (reduced ? 0 : Math.min(1, (now - fade.start) / (ROOM_TRANSITION_MS / 2)));
    if (fade.swapped && now - fade.reveal >= ROOM_TRANSITION_MS / 2) {
      this.transition = null; this.minimap.setRoom(Boolean(this.room));
    }
  }
  setRendering(value) { this.renderPaused = !value; this.canvas.dataset.rendering = String(value); }
  setEnabled(value) { this.enabled = value; if (!value) { this.keys.clear(); this.drag = null; } }
  teleport(site) {
    const x = site.id === 'dock' ? SPAWN.x : site.x, z = site.id === 'dock' ? SPAWN.z : site.z + (site.kind === 'tower' ? 9.4 : 11.75);
    this.player.position.set(x, walkHeight(x, z), z); this.cameraDistance = (site.kind === 'tower' ? 25 : 17) / WORLD_UNITS_PER_METER;
    this.cameraTarget.set(x, this.player.position.y + 1.6, z); this.cameraCollision = Infinity;
    this.cameraYaw = Math.PI; this.cameraPitch = site.kind === 'tower' ? 0.27 : 0.47;
    this.keys.clear(); this.currentSite = site.id; this.onMove(site);
    this.updateCamera(0); this.updateNearby(performance.now() / 1000); this.updateMinimap();
  }
  keyDown(e) {
    if (!this.canExplore || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase(), action = sceneAction(key);
    if (moveKeys.has(key) || action === 'orbit') {
      if (moveKeys.has(key) || !this.room) this.keys.add(key);
      e.preventDefault();
    }
    if (action === 'interact' && !e.repeat && this.nearby) { e.preventDefault(); this.useTarget(this.nearby); }
  }
  isBlocked(x, z) {
    if (Math.abs(x) >= 104 || Math.abs(z) >= 104 || (lakeRadius(x, z) < 1.01 && dockHeight(x, z) === undefined)) return true;
    return CONFIG.locations.some(s => s.id !== 'dock' && Math.abs(x - s.x) < 5.68 && Math.abs(z - s.z) < 4.9);
  }
  move(dt) {
    if (!this.canExplore) { this.setMotion(this.actor, 'idle'); return; }
    const dir = (a, b) => +(this.keys.has(a) || this.keys.has(b));
    const forward = dir('w', 'arrowup') - dir('s', 'arrowdown'), side = dir('d', 'arrowright') - dir('a', 'arrowleft');
    if (!forward && !side) { this.setMotion(this.actor, 'idle'); return; }
    const room = this.room;
    (room ? this.indoorCamera : this.camera).getWorldDirection(tempPos);
    const v = movementFromForward(tempPos.x, tempPos.z, forward, side);
    const sprint = !room && this.keys.has('shift'), speed = room ? 4.45 : sprint ? 12 : 7.25;
    const p = (room?.player ?? this.player).position, blocked = (x, z) => room ? room.blocked(x, z) : this.isBlocked(x, z);
    const dx = v.x * speed * dt, dz = v.z * speed * dt, px = p.x, pz = p.z;
    if (!blocked(p.x + dx, p.z)) p.x += dx;
    if (!blocked(p.x, p.z + dz)) p.z += dz;
    const moving = Math.abs(p.x - px) + Math.abs(p.z - pz) > 1e-4;
    if (!room) p.y = walkHeight(p.x, p.z);
    if (moving) this.body.rotation.y = Math.atan2(p.x - px, p.z - pz);
    this.setMotion(this.actor, moving ? 'walk' : 'idle');
    if (this.actor.rig) this.actor.rig.mixer.timeScale = sprint && moving ? 1.42 : 1;
  }
  showPrompt(nearest, enabled = this.canExplore) {
    this.nearby = nearest;
    if (this.prompt) {
      this.prompt.classList.toggle('shown', Boolean(nearest) && enabled);
      if (nearest !== this.lastPrompt) this.localizePrompt(nearest);
    }
    this.lastPrompt = nearest;
  }
  updateNearby(now) {
    const p = this.player.position, foot = this.getClues(); let nearest = null, distance = 5.4;
    for (const o of this.clueObjects) {
      const collected = o.kind === 'clue' && foot.has(o.id), pos = o.object.position;
      const d = Math.hypot(pos.x - p.x, (pos.y - p.y) * 1.45, pos.z - p.z);
      o.glow?.update(collected || o.interacted ? Infinity : d, now);
      if (!collected && !o.interacted && d < distance) { distance = d; nearest = o; }
    }
    // Existing evidence remains reachable even if it sits on the approach to a door.
    const door = roomTarget(p, this.entrances);
    const doorDistance = door ? Math.hypot(p.x - door.object.position.x, p.z - door.object.position.z) : Infinity;
    this.showPrompt(doorDistance < distance ? door : nearest);
    if (this.canExplore) {
      let closest, dmin = 18;
      for (const s of CONFIG.locations) { const d = Math.hypot(s.x - p.x, (s.h - p.y) * 1.25, s.z - p.z); if (d < dmin) { closest = s; dmin = d; } }
      this.nearbySite = closest?.id ?? null;
      if (closest && this.currentSite !== closest.id) { this.currentSite = closest.id; this.onMove(closest); }
      if (closest && dmin < 13 && !this.visitedNow.has(closest.id)) { this.visitedNow.add(closest.id); this.onVisit(closest); }
    }
  }
  project(el, p, margin = 48) {
    p.project(this.room ? this.indoorCamera : this.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, x = (p.x + 1) * 0.5 * w, y = (1 - p.y) * 0.5 * h;
    const show = p.z > -1 && p.z < 1 && x > margin && x < w - margin && y > 62 && y < h - 90;
    el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.opacity = show ? '1' : '0'; el.style.pointerEvents = show && el.tagName === 'BUTTON' ? 'auto' : 'none';
  }
  updateMinimap() {
    this.minimap.update(this.player.position, this.body.rotation.y, this.getVisited(), this.nearbySite);
  }
  renderLabels() {
    const player = (this.room?.player ?? this.player).position;
    for (const { el, parent, height, cutoff, room } of this.names) {
      el.hidden = !this.canExplore || room !== this.room || parent.position.distanceTo(player) > cutoff;
      if (!el.hidden) { tempPos.copy(parent.position); tempPos.y += height; this.project(el, tempPos, 42); }
    }
  }
  updateCamera(dt) {
    if (this.enabled) this.cameraYaw = orbitYaw(this.cameraYaw, this.keys, dt);
    const target = tempPos.copy(this.player.position); target.y += 1.6;
    this.cameraTarget.lerp(target, 1 - Math.exp(-5.0 * dt));
    this.cameraTarget.y = Math.max(this.cameraTarget.y, walkHeight(this.cameraTarget.x, this.cameraTarget.z) + 0.6);
    const length = this.cameraDistance * WORLD_UNITS_PER_METER;
    const h = length * Math.cos(this.cameraPitch), v = length * Math.sin(this.cameraPitch);
    this.cameraEnd.set(this.cameraTarget.x - Math.sin(this.cameraYaw) * h, this.cameraTarget.y + v, this.cameraTarget.z - Math.cos(this.cameraYaw) * h);
    const safe = cameraClearance(this.cameraTarget, this.cameraEnd, this.cameraBoxes, walkHeight);
    this.cameraCollision = Math.min(safe, this.cameraCollision + (dt ? 28 * dt : length));
    this.camera.position.copy(this.cameraTarget).lerp(this.cameraEnd, Math.max(0.001, this.cameraCollision / length));
    this.camera.lookAt(this.cameraTarget); this.camera.updateMatrixWorld();
    this.scene.fog.density = 0.0062 + 0.0053 * THREE.MathUtils.smoothstep(this.cameraDistance, 13, CAMERA.max);
    this.moon.target.position.copy(this.cameraTarget); this.moon.position.copy(this.cameraTarget).add(new THREE.Vector3(-35, 52, 14));
  }
  animate = () => {
    requestAnimationFrame(this.animate);
    const now = performance.now(), dt = Math.min(0.075, (now - this.lastFrame) / 1000); this.lastFrame = now;
    if (this.renderPaused) return;
    this.stepRoomTransition(now);
    if (this.room) {
      const room = this.room;
      roomCamera(this.indoorCamera, room.player.position, room.zoom);
      this.move(dt);
      this.showPrompt(roomTarget(room.player.position, room.targets));
      room.elapsed = (room.elapsed ?? 0) + dt; room.activity?.update(room.elapsed);
      this.actor.rig?.mixer.update(dt);
      this.renderLabels(); this.renderer.render(room.scene, this.indoorCamera);
      return;
    }
    // The outdoor clock, particles, player anchor and camera are left where we entered.
    if (!this.transition) {
      this.worldTime += dt;
      this.updateCamera(dt); this.move(dt); this.weather(dt, this.worldTime);
    }
    this.updateNearby(this.worldTime); this.updateMinimap();
    for (const actor of this.people.values()) {
      if (actor.room) continue;
      actor.parent.visible = actor === this.actor || actor.parent.position.distanceToSquared(this.cameraTarget) < 74 ** 2;
      if (!actor.parent.visible) continue;
      if (actor.motion !== 'still') actor.rig?.mixer.update(dt);
      if (actor.motion === 'talk') {
        const p = this.player.position, q = actor.parent.position;
        actor.parent.rotation.y = Math.atan2(p.x - q.x, p.z - q.z);
      }
    }
    let nearestLamp = null, lampDistance = 36;
    for (const light of this.siteLights) {
      const d = light.distanceTo(this.cameraTarget);
      if (d < lampDistance) { nearestLamp = light; lampDistance = d; }
    }
    if (nearestLamp) this.windowLight.position.copy(nearestLamp);
    this.windowLight.intensity = window.__blackout ? 0 : 32 * (1 - THREE.MathUtils.smoothstep(lampDistance, 19, 36));
    if (this.screenMaterial) this.screenMaterial.emissiveIntensity = window.__blackout ? 0.03 : window.__managerUnlocked ? 1.05 : 0.14;
    if (this.terminalSignal) {
      const { signal, beacon, glass } = this.terminalSignal;
      signal.visible = !window.__blackout && Boolean(window.__managerUnlocked);
      if (signal.visible) { beacon.rotation.y += dt * 0.9; glass.opacity = 0.26 + Math.sin(now * 0.003) * 0.07; }
    }
    this.renderLabels(); this.renderer.render(this.scene, this.camera);
  };
}
