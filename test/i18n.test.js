import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const storage = new Map([['blackbox-inn.language', 'en']]);
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
} });
const { DICTIONARIES, getLanguage, setLanguage, toggleLanguage, t, onLanguageChange, LANGUAGE_KEY } = await import('../src/i18n/index.js');
const { CONFIG } = await import('../src/data/config.js');
const { CHARACTERS } = await import('../src/data/case.js');
const { DIALOGUE_TREES, COLD_KEYS, REFUSAL_KEYS } = await import('../src/data/dialogueTrees.js');
const { createState, addClue, askTopic, dialogueStatus, identifyContradiction } = await import('../src/engine.js');
const { INTRO_LINE_KEYS } = await import('../src/intro.js');
const han = /\p{Script=Han}/u;
const keys = Object.keys(DICTIONARIES.zh).sort();
assert.deepEqual(Object.keys(DICTIONARIES.en).sort(), keys);
for (const key of keys) {
  for (const language of ['zh', 'en']) assert.ok(DICTIONARIES[language][key]?.trim(), `${language}: ${key}`);
  assert.doesNotMatch(DICTIONARIES.en[key], han, key);
  const params = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  assert.deepEqual(params(DICTIONARIES.en[key]), params(DICTIONARIES.zh[key]), key);
}
console.log(`✓ ${keys.length} 个键中英齐全，英文无中文，模板变量一致`);

const requireKeys = list => list.forEach(key => assert.ok(Object.hasOwn(DICTIONARIES.en, key), String(key)));
const source = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const fieldKeys = object => Object.entries(object).filter(([field]) => field.endsWith('Key')).map(([, key]) => key);
const records = [...CONFIG.locations, ...CONFIG.clues, ...CONFIG.contradictions, ...CONFIG.fakeClues, ...CHARACTERS, ...CHARACTERS.flatMap(c => c.topics), ...Object.values(DIALOGUE_TREES).flat()];
requireKeys([...records.flatMap(fieldKeys), ...Object.values(COLD_KEYS), ...Object.values(REFUSAL_KEYS), ...INTRO_LINE_KEYS]);
const html = source('../index.html');
requireKeys([...html.matchAll(/data-i18n(?:-aria|-title)?="([\w.]+)"/g)].map(([, key]) => key));
for (const path of ['../src/mainV3.js', '../src/sceneV3.js', '../src/engine.js', '../src/intro.js']) {
  const text = source(path);
  assert.doesNotMatch(text, han, path);
  requireKeys([...text.matchAll(/['"]((?:ui|scene|inspect|talk|wall|pair|journal|terminal|accuse|intro|quest|ending)\.[\w.]+)['"]/g)].map(([, key]) => key));
}
for (const kind of ['misjudgment', 'narrow', 'perfect', 'true', 'erasure']) requireKeys(['title', 'body', 'tail'].map(part => `ending.${kind}.${part}`));
console.log('✓ 静态界面、场景、档案、全部话题与结局引用的翻译存在');

assert.equal(getLanguage(), 'en', 'initial language read from local storage');
let events = [];
const off = onLanguageChange(value => events.push(value));
assert.equal(setLanguage('invalid'), false);
assert.equal(setLanguage('en'), false);
assert.equal(toggleLanguage(), true);
assert.equal(storage.get(LANGUAGE_KEY), 'zh');
assert.equal(t('terminal.locked', { count: 3 }).includes('3'), true);
assert.deepEqual(events, ['zh']); off(); toggleLanguage();
assert.deepEqual(events, ['zh']); assert.equal(storage.get(LANGUAGE_KEY), 'en');
console.log('✓ 语言可持久化，切换事件只在有效变更时触发');

const state = createState(6000);
const first = askTopic(state, 'mira', 'work');
assert.equal(first.kind, 'correct'); addClue(state, first.clue);
const wrong = askTopic(state, 'mira', 'voice');
assert.equal(wrong.kind, 'wrong'); assert.equal(wrong.patience, 2);
const fail = identifyContradiction(state, first.clue, first.clue);
const english = [t(first.replyKey), t(wrong.replyKey), t(fail.reasonKey, fail.reasonParams), CONFIG.locations[0].name];
assert.equal(first.reply, english[0]);
toggleLanguage();
const chinese = [t(first.replyKey), t(wrong.replyKey), t(fail.reasonKey, fail.reasonParams), CONFIG.locations[0].name];
assert.ok(chinese.every(s => han.test(s))); assert.ok(english.every(s => !han.test(s)));
assert.equal(dialogueStatus(state, 'mira').stage, 1); assert.equal(dialogueStatus(state, 'mira').patience, 2);
assert.deepEqual([...state.clues], [first.clue]); assert.equal(state.startedAt, 6000);
console.log('✓ 翻译同一条答复与配对反馈时，问话阶段、耐心、证物和倒计时起点不变');

const samples = ['dialogue.elena.shift.reply', 'dialogue.vale.exam.reply', 'dialogue.mira.voice.reply', 'dialogue.orin.refusal', 'ending.narrow.body'];
const buckets = [0, 0, 0];
for (const key of samples) for (const sentence of DICTIONARIES.en[key].split(/[.!?…]+/)) {
  const words = sentence.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length || 0;
  if (words) buckets[words <= 6 ? 0 : words <= 14 ? 1 : 2]++;
}
assert.ok(Math.max(...buckets) / buckets.reduce((a, b) => a + b, 0) < .8, buckets.join('/'));
console.log(`✓ 五段英文抽样：短 / 中 / 长句 ${buckets.join(' / ')}`);
