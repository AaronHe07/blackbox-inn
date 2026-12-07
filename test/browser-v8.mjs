// Run against npm run serve with Playwright/Chromium installed separately.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [], external = [], url = 'http://127.0.0.1:8000/';
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) external.push(r.url()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__gameReady);
  await page.evaluate(async () => {
    const { LodgeScene } = await import('/src/sceneV3.js?v=8');
    const original = LodgeScene.prototype.updateCamera;
    LodgeScene.prototype.updateCamera = function(dt) { window.lodge = this; return original.call(this, dt); };
  });
  const $ = s => page.locator(s), key = k => page.keyboard.press(k);
  const prompt = () => $('#interactionPrompt span').innerText();
  const walk = async (k, kind) => {
    await page.keyboard.down(k);
    try { await page.waitForFunction(type => window.lodge.nearby?.kind === type && window.lodge.canExplore, kind, { timeout: 9000 }); }
    catch (error) {
      const debug = await page.evaluate(() => { const s = window.lodge; return { site: s.currentSite, pos: (s.room?.player ?? s.player).position.toArray(), target: s.nearby?.kind, keys: [...s.keys], enabled: s.enabled, transitions: !!s.transition }; });
      throw new Error(`Walk ${k} to ${kind}: ${JSON.stringify(debug)}; errors: ${JSON.stringify(errors)}`, { cause: error });
    } finally { await page.keyboard.up(k); }
  };
  const roomIs = id => page.waitForFunction(value => window.lodge.canvas.dataset.room === value && !window.lodge.transition, id);
  const snapshot = () => page.evaluate(() => {
    const s = window.lodge;
    return { position: s.player.position.toArray(), camera: [s.cameraYaw, s.cameraPitch, s.cameraDistance], snow: s.snowFlakes[0].y,
      arms: s.actor.parent.rotation.y, time: s.worldTime, clues: Number(document.querySelector('#clueCount').textContent) };
  });
  await $('[data-lang=en]').click(); await $('#startCase').click();
  await page.keyboard.down('b'); await $('#introOverlay').waitFor({ state: 'hidden' }); await page.keyboard.up('b');
  await page.waitForFunction(() => window.lodge?.assetStatus.actors === 12);
  const footprint = await page.evaluate(async () => {
    const s = window.lodge;
    const { ROOM_CLUES } = await import('/src/data/case.js');
    const actual = s.clueObjects.filter(c => c.kind === 'clue').map(c => `${c.site.id}:${c.id}`).sort();
    const expected = Object.entries(ROOM_CLUES).flatMap(([site, ids]) => ids.map(id => `${site}:${id}`)).sort();
    return { outdoors: s.clueObjects.filter(c => c.kind === 'character').map(c => c.character.id).sort(),
      actual, expected, exits: s.entrances.length, body: s.clueObjects.some(c => c.kind === 'body') };
  });
  assert.deepEqual(footprint.outdoors, ['manager', 'orin', 'petra', 'sable', 'yuki']);
  assert.deepEqual(footprint.actual, footprint.expected); assert.equal(footprint.exits, 6); assert.ok(footprint.body);
  for (const [site, npc, en, zh] of [
    ['study', 'vale', 'Main Lodge Study', '主楼书房'], ['lounge', 'elena', 'Main Lodge Lounge', '主楼客厅'],
    ['greenhouse', 'mira', 'Converted Greenhouse', '改造温室'], ['tower', 'kade', 'Radio Equipment Room', '通信机房'],
    ['kitchen', 'ash', 'Kitchen', '厨房'], ['cabin', 'rusk', 'Storehouse Cabin', '储物小屋'],
  ]) {
    await $(`#minimap [data-site=${site}]`).click(); await walk('w', 'enter');
    assert.equal(await prompt(), `Enter: ${en}`);
    if (site === 'study') { await key('l'); assert.equal(await prompt(), `进入：${zh}`); await key('l'); }
    const before = await snapshot(); const started = performance.now();
    await key('f'); await roomIs(site);
    const elapsed = performance.now() - started;
    assert.ok(elapsed >= 250 && elapsed < 3000, `${site}: ${elapsed}`);
    assert.equal(await $('#locationName').innerText(), en);
    assert.equal(await prompt(), 'Go back outside');
    assert.ok(await $('#minimap [data-site=dock]').isDisabled());
    assert.equal(await $('#minimap #roomMapNotice').isVisible(), true);
    const entry = await snapshot();
    assert.deepEqual(entry.position, before.position); assert.deepEqual(entry.camera, before.camera);
    assert.equal(entry.clues, before.clues);
    const inventory = await $('#clueCount').innerText();
    if (site === 'study') {
      await key('l'); assert.equal(await $('#locationName').innerText(), zh); assert.equal(await prompt(), '出门，回到山谷'); await key('l');
      const zoom = async direction => {
        await page.evaluate(d => { for (let i = 0; i < 20; i++) document.querySelector('#scene').dispatchEvent(new WheelEvent('wheel', { deltaY: d })); }, direction);
        return page.evaluate(() => window.lodge.room.zoom);
      };
      assert.equal(await zoom(120), 8); assert.equal(await zoom(-120), 2);
      await page.evaluate(() => { const canvas = document.querySelector('#scene'); for (let i = 0; i < 4; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 })); });
      if (process.env.ROOM_SCREENSHOT) await page.screenshot({ path: process.env.ROOM_SCREENSHOT });
      // Let the reading pose and prop be visible before the approach.
    }
    await walk('w', 'character');
    assert.match(await prompt(), /^Talk to /);
    if (site === 'study') { await key('l'); assert.match(await prompt(), /和 .+ 说话/); await key('l'); }
    await key('f'); await $('#replyLine').waitFor();
    const pose = () => page.evaluate(() => {
      const s = window.lodge, a = s.room.activity;
      return { phase: s.room.elapsed, time: s.worldTime, snow: s.snowFlakes[0].y,
        hip: a.bones.Hips.position.y, knee: a.bones.KneeR.rotation.x, torso: a.bones.Torso.rotation.x,
        parent: a.prop.parent.name, speaker: s.speaker, rendered: s.renderer.info.render.calls };
    });
    const pa = await pose();
    assert.equal(pa.speaker, npc); assert.equal(pa.parent, 'HandR');
    assert.ok(pa.rendered > 30);
    if (site === 'study') {
      await page.waitForFunction(phase => window.lodge.room.elapsed > phase + .2, pa.phase);
      const pb = await pose();
      assert.equal(pa.hip, pb.hip); assert.equal(pa.knee, pb.knee); assert.notEqual(pa.torso, pb.torso);
      assert.equal(await $('.witness-strip span').last().innerText(), '3 / 3');
      await $('[data-topic=report]').click(); assert.equal(await $('.witness-strip span').last().innerText(), '2 / 3');
      assert.equal(await $('#clueCount').innerText(), inventory);
    }
    assert.equal(await $('#clueCount').innerText(), inventory);
    const frozen = await snapshot();
    assert.equal(frozen.snow, entry.snow); assert.equal(frozen.time, entry.time);
    await key('Escape'); await walk('s', 'exit'); await key('f'); await roomIs('outdoors');
    const after = await snapshot();
    assert.deepEqual(after.position, before.position); assert.deepEqual(after.camera, before.camera); assert.equal(after.arms, before.arms);
    assert.equal(after.clues, before.clues); assert.ok(await $('#minimap [data-site=dock]').isEnabled());
    assert.equal(await $('#roomFade').evaluate(el => Number(getComputedStyle(el).opacity)), 0);
    if (site === 'study') {
      await key('f'); await roomIs('study'); await walk('w', 'character'); await key('f');
      assert.equal(await $('.witness-strip span').last().innerText(), '2 / 3');
      await $('[data-topic=exam]').click(); assert.equal(Number(await $('#clueCount').innerText()), Number(inventory) + 1);
      await key('Escape'); await walk('s', 'exit'); await key('f'); await roomIs('outdoors');
      assert.equal(Number(await $('#clueCount').innerText()), Number(inventory) + 1);
    }
    console.log(`${site}: ${npc}, F entry → dialogue → exit, outdoor state restored (${Math.round(elapsed)} ms entry).`);
  }
  assert.ok(await $('#timer').innerText() < '30:00');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
} finally { await browser.close(); }
