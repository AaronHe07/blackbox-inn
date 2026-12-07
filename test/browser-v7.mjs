// Run with a local server and Playwright with Chromium installed. No runtime dependency.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const url = 'http://127.0.0.1:8000/';
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(12000);
  const errors = [], external = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) external.push(r.url()); });
  await page.addInitScript(() => {
    window.audioOpened = 0; window.audioClosed = 0;
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) { super(...args); window.audioOpened++; }
      close() { window.audioClosed++; return super.close(); }
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__gameReady);
  await page.evaluate(async () => {
    const { LodgeScene } = await import('/src/sceneV3.js?v=8');
    const update = LodgeScene.prototype.updateCamera;
    LodgeScene.prototype.updateCamera = function(dt) {
      update.call(this, dt);
      window.cameraProbe = { yaw: this.cameraYaw, zoom: this.cameraDistance, arm: this.cameraCollision, frames: (window.cameraProbe?.frames ?? 0) + 1 };
    };
  });
  const $ = s => page.locator(s), click = s => $(s).click(), text = s => $(s).innerText();
  const key = k => page.keyboard.press(k), map = id => `#minimap [data-site=${id}]`;
  const probe = () => page.evaluate(() => window.cameraProbe);
  const tick = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => window.cameraProbe);
  const menuYaw = (await probe()).yaw;
  await key('e'); await key('f'); await tick(); assert.equal((await probe()).yaw, menuYaw);
  await click('[data-lang=en]'); await click('#startCase');
  assert.equal(await $('#scene').getAttribute('data-rendering'), 'false');
  const expected = 'Three years ago, something went wrong at the Nexus lab down in the valley.';
  assert.deepEqual(await $('#introOverlay').evaluate(n => [getComputedStyle(n).backgroundColor, getComputedStyle(n.querySelector('h1')).color]), ['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
  await page.waitForFunction(() => document.querySelector('#introLine').textContent.length >= 3);
  const partial = await text('#introLine'); assert.ok(expected.startsWith(partial) && partial.length < expected.length);
  const paused = (await probe()).frames;
  await key('l'); assert.match(await $('#introLine').getAttribute('aria-label'), /三年前/);
  await key('e'); await key('f'); assert.equal((await probe()).frames, paused);
  assert.equal(await $('#evidenceMode').isVisible(), false);
  await page.keyboard.down('b'); await page.waitForTimeout(220); await page.keyboard.up('b');
  await page.waitForTimeout(630); assert.equal(await $('#introOverlay').isVisible(), true, 'early release must cancel skip');
  const beforeHold = Date.now();
  await page.keyboard.down('b'); await page.waitForSelector('#introOverlay', { state: 'hidden' }); await page.keyboard.up('b');
  const holdElapsed = Date.now() - beforeHold; assert.ok(holdElapsed >= 750 && holdElapsed < 4500, holdElapsed);
  assert.equal(await $('#scene').getAttribute('data-rendering'), 'true');
  await page.waitForFunction(() => window.audioOpened >= 2 && window.audioClosed >= 1);
  console.log('Cinematic: opaque black, white partial glyphs, localized mid-line, no 3D updates, early release cancels, skip fades to scene in', holdElapsed, 'ms; intro audio context closed.');

  assert.equal(await $('#siteNav').count(), 0); assert.equal(await $('.minimap-marker').count(), 12);
  assert.equal(await text('#minimapTitle'), '小地图'); await key('l'); assert.equal(await text('#minimapTitle'), 'MINIMAP');
  const towerName = await $(map('tower')).getAttribute('title'); assert.match(towerName, /Summit/);
  await $(map('tower')).hover(); assert.equal(await text('#minimapTooltip'), towerName);
  await key('l'); assert.match(await text('#minimapTooltip'), /山顶/); await key('l');
  const initialTime = await text('#timer'); const initialPosition = await $('#miniPlayer').getAttribute('style');
  await click(map('tower')); assert.equal(await text('#locationName'), towerName);
  assert.equal(await $(map('tower')).getAttribute('aria-current'), 'location');
  assert.notEqual(await $('#miniPlayer').getAttribute('style'), initialPosition);
  assert.equal(await text('#clueCount'), '0');
  const seconds = value => value.split(':').reduce((total, part) => total * 60 + +part, 0);
  assert.ok(seconds(await text('#timer')) <= seconds(initialTime));
  await click('#minimapToggle'); assert.equal(await $('#minimapToggle').getAttribute('aria-expanded'), 'false');
  assert.equal(await $(map('tower')).isVisible(), false); await click('#minimapToggle');
  assert.equal(await $(map('tower')).isVisible(), true); assert.match(await $(map('dock')).getAttribute('class'), /visited/);
  const hudRight = await $('.hud').boundingBox(); const mini = await $('#minimap').boundingBox();
  assert.ok(hudRight.x + hudRight.width <= mini.x, 'HUD does not overlap the map');

  await click(map('dock'));
  const initial = await probe();
  await page.keyboard.down('q'); await page.waitForFunction(y => window.cameraProbe.yaw > y + .14, initial.yaw); await page.keyboard.up('q');
  await tick(); const left = await probe(); await tick(); assert.equal((await probe()).yaw, left.yaw);
  await page.keyboard.down('e'); await page.waitForFunction(y => window.cameraProbe.yaw < y - .14, left.yaw); await page.keyboard.up('e');
  assert.equal(await $('#journal').isVisible(), false);
  await page.evaluate(() => {
    const canvas = document.querySelector('#scene');
    for (let i=0; i<40; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 }));
  });
  await page.waitForFunction(() => window.cameraProbe.zoom === 28);
  await page.evaluate(() => {
    const canvas = document.querySelector('#scene');
    for (let i=0; i<40; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120 }));
  });
  await page.waitForFunction(() => window.cameraProbe.zoom === 2);
  // At the dock approach the original first clue. E still does not inspect it.
  await click(map('dock')); await page.keyboard.down('s');
  try {
    await page.waitForFunction(() => {
      const p = document.querySelector('#interactionPrompt');
      return p.classList.contains('shown') && p.textContent.includes('Take a closer look');
    });
  } finally { await page.keyboard.up('s'); }
  const near = await probe(); await page.keyboard.down('e');
  await page.waitForFunction(y => window.cameraProbe.yaw < y - .13, near.yaw); await page.keyboard.up('e');
  assert.equal(await $('#journal').isVisible(), false); await key('f');
  await $('#collectClue').waitFor(); await click('#collectClue'); assert.equal(await text('#clueCount'), '1');
  await click(map('tower')); assert.equal(await text('#clueCount'), '1');
  console.log('Minimap: 12 registered sites, visits and player marker, localized tooltip, folded and expanded; Q/E hold/release, wheel clamp, F-only inspection, inventory and timer preserved.');

  const reduced = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 620, height: 720 } });
  reduced.on('pageerror', e => errors.push(String(e))); await reduced.goto(url); await reduced.waitForFunction(() => window.__gameReady);
  await reduced.locator('[data-lang=en]').click(); await reduced.locator('#startCase').click();
  assert.equal(await reduced.locator('#introLine').innerText(), expected);
  await reduced.waitForFunction(() => document.querySelector('#introProgress').textContent === '02 / 06');
  await reduced.waitForSelector('#introOverlay', { state: 'hidden', timeout: 16000 });
  assert.equal(await reduced.locator('#scene').getAttribute('data-rendering'), 'true');
  const mobileHud = await reduced.locator('.hud').boundingBox(), mobileMap = await reduced.locator('#minimap').boundingBox();
  assert.ok(mobileHud.x + mobileHud.width <= mobileMap.x);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log('Reduced motion: whole line immediately, advances automatically and completes naturally; narrow layout has no HUD overlap. No runtime errors or external requests.');
} finally { await browser.close(); }
