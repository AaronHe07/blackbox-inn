// Optional browser integration test; requires an already running local server and Playwright.
// PLAYWRIGHT_MODULE can point at an installed Playwright index.mjs (outside this project).
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const url = 'http://127.0.0.1:8000/';
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(9000);
  const errors = [], external = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) external.push(r.url()); });
  const $ = s => page.locator(s), text = s => $(s).innerText(), click = s => $(s).click(), key = k => page.keyboard.press(k);
  const ready = async () => {
    try { await page.waitForFunction(() => window.__gameReady, null, { timeout: 24000 }); }
    catch (error) { throw new Error(`Game did not start: ${JSON.stringify(await page.evaluate(() => window.__bootErrors))}`, { cause: error }); }
  };
  const start = async () => {
    await click('#startCase'); await page.keyboard.down('b');
    await page.waitForSelector('#introOverlay', { state: 'hidden' }); await page.keyboard.up('b');
  };
  const clue = id => `[data-clue=${id}]`;
  await page.goto(url); await ready();
  assert.equal(await $('[data-difficulty=easy]').getAttribute('aria-pressed'), 'true');
  assert.equal(await $('#demoNotice').isVisible(), false);
  await click('[data-lang=en]'); await start(); await key('r'); assert.equal(await text('#clueCount'), '0');
  await click('#wallBtn'); await key('r'); assert.equal(await text('#resolvedCount'), 'Verified 0 / 8');
  console.log('Normal start: zero clues, zero resolutions, empty auto-resolve safe.');

  await page.goto(`${url}?demo=1`); await ready();
  await click('[data-lang=en]'); await click('[data-difficulty=easy]'); await start();
  assert.equal(await text('#clueCount'), '28'); assert.equal(await page.evaluate(() => window.__managerUnlocked), false);
  await click('#wallBtn'); await click(clue('C_ash_alibi'));
  assert.equal(await $('.pair-clue.candidate').count(), 1);
  assert.equal(await $('.pair-clue.candidate').getAttribute('data-clue'), 'C_doorlog');
  await click('#identifyPair'); assert.equal(await text('#resolvedCount'), 'Verified 1 / 8');
  assert.equal(await $('#pairQuiz').isVisible(), false);
  await key('l'); assert.match(await text('#readingList'), /Ash.*书房/); await key('l');
  // Reopen at a clean demo start to measure the full batch from 0 to 8.
  await page.reload(); await ready(); const begin = Date.now(); await start(); await click('#wallBtn');
  await click(clue('C_ash_alibi')); assert.equal(await text('#resolvedCount'), 'Verified 0 / 8');
  await page.evaluate(() => {
    document.addEventListener('keydown', () => { window.rTime = performance.now(); }, { capture: true, once: true });
    const root = document.querySelector('#readingList');
    const observer = new MutationObserver(() => {
      if (root.querySelectorAll('[data-resolved]').length !== 8) return;
      observer.disconnect(); requestAnimationFrame(() => { window.rMs = performance.now() - window.rTime; });
    });
    observer.observe(root, { childList: true });
  });
  await key('r'); await page.waitForFunction(() => Number.isFinite(window.rMs));
  const rMs = await page.evaluate(() => Math.round(window.rMs));
  assert.ok(rMs < 5000, `batch elapsed ${rMs} ms`); assert.equal(await $('.solved-line').count(), 8);
  assert.equal(await text('#resolvedCount'), 'Verified 8 / 8');
  console.log('Easy auto-match and bilingual reading; press R to 8 readings at the next frame:', rMs, 'ms.');
  await key('r'); assert.equal(await text('#resolvedCount'), 'Verified 8 / 8');
  await key('Escape'); await click('#minimap [data-site=dock]');
  await page.keyboard.down('s');
  try {
    await page.waitForFunction(() => {
      const node = document.querySelector('#interactionPrompt');
      return node.classList.contains('shown') && node.textContent.includes('Inspect the dock terminal');
    }, {}, { timeout: 14000 });
  } finally { await page.keyboard.up('s'); }
  await key('f'); await click('#takeLog'); assert.equal(await text('#clueCount'), '29'); await key('Escape');
  await key('j'); await click('[data-debunk=F1]'); await key('Escape');
  await click('#wallBtn'); await click('#showChain'); assert.equal(await $('#resolveAll').isVisible(), true);
  for (let i = 1; i <= 6; i++) {
    await click(`[data-exhibit=E${i}]`);
    assert.equal(await text('#linkProgressFooter'), `On the table: ${i}`);
  }
  await key('f'); await key('f'); await click('#startAccusation'); await click('[data-accuse=manager]');
  assert.equal(await text('#result h1'), 'Protection Is Erasure');
  const demoMs = Date.now() - begin; assert.ok(demoMs < 240000);
  console.log('Demo from menu through actual terminal and true ending:', demoMs, 'ms.');

  await page.goto(`${url}?demo=1`); await ready(); await click('[data-difficulty=hard]'); await page.reload(); await ready();
  assert.equal(await $('[data-difficulty=hard]').getAttribute('aria-pressed'), 'true');
  await start(); await click('#wallBtn'); await click(clue('E1')); await click(clue('E2')); await click('#identifyPair');
  assert.match(await text('#pairFeedback'), /directly contradict/); assert.equal(await text('#resolvedCount'), 'Verified 0 / 8');
  await click(clue('C_ash_alibi')); await click(clue('C_doorlog')); await click('#identifyPair');
  assert.equal(await $('#pairQuiz [data-answer]').count(), 3); await click('[data-answer="0"]');
  assert.match(await text('#pairFeedback'), /Try again/); assert.equal(await text('#resolvedCount'), 'Verified 0 / 8');
  await key('l'); assert.match(await text('#resolveAll'), /自动核对全部/); assert.match(await text('#pairQuiz'), /这说明什么/);
  assert.match(await text('[data-answer="1"]'), /门禁/); await key('l'); await click('[data-answer="1"]');
  assert.equal(await text('#resolvedCount'), 'Verified 1 / 8'); await click('#resolveAll');
  assert.equal(await text('#resolvedCount'), 'Verified 8 / 8'); assert.equal(await $('.solved-line').count(), 8);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log('Hard: stored preference, wrong pair and answer, bilingual quiz, correct retry, button verifies the remaining seven. No page errors or external resources.');
} finally {
  await browser.close();
}
