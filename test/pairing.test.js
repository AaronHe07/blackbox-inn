import assert from 'node:assert/strict';
import { CONFIG } from '../src/data/config.js';
import { addClue, askTopic, createState, debunkFake, determineEnding, evidenceChainValid, managerTerminalUnlocked } from '../src/engine.js';
import { candidateClues, checkPair, QUIZZES, resolveAll, submitPairAnswer } from '../src/pairing.js';
import { DICTIONARIES } from '../src/i18n/index.js';
import { DIFFICULTY_KEY, readDifficulty, saveDifficulty } from '../src/settings.js';

const test = (label, body) => { body(); console.log(`✓ ${label}`); };
const [first,,,,,,, last] = CONFIG.contradictions;
const pair = c => [c.a, c.b];
const add = (s, ...ids) => ids.forEach(id => addClue(s, id));
const addAll = s => add(s, ...CONFIG.clues.map(c => c.id));

test('默认简单，偏好可持久化，非法数据和不可用存储安全回退', () => {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) } });
  assert.equal(readDifficulty(), 'easy'); assert.equal(saveDifficulty('hard'), true);
  assert.equal(store.get(DIFFICULTY_KEY), 'hard'); assert.equal(readDifficulty(), 'hard');
  assert.equal(saveDifficulty('medium'), false); assert.equal(readDifficulty(), 'hard');
  store.set(DIFFICULTY_KEY, 'medium'); assert.equal(readDifficulty(), 'easy');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('unavailable'); } });
  assert.equal(readDifficulty(), 'easy'); assert.equal(saveDifficulty('hard'), true);
  delete globalThis.localStorage;
});
test('简单档候选只含已收集的正确配对，并受 E3 前置限制', () => {
  const s = createState(); add(s, first.a, 'E2', ...pair(last));
  assert.deepEqual(candidateClues(s, first.a), []); assert.deepEqual(candidateClues(s, last.b), []);
  add(s, first.b, 'E3');
  assert.deepEqual(candidateClues(s, first.b), [first.a]); assert.deepEqual(candidateClues(s, last.b), [last.a]);
  assert.deepEqual(candidateClues(s, 'E2'), []);
});
test('简单档选一张即核对，全部原解读及三选项均有双语', () => {
  const s = createState(); addAll(s);
  for (const c of CONFIG.contradictions) {
    const r = checkPair(s, 'easy', [c.a]);
    assert.equal(r.ok, true); assert.equal(r.quiz, undefined); assert.ok(s.solved.has(c.id));
    assert.deepEqual(candidateClues(s, c.a), []);
    const quiz = QUIZZES[c.id]; assert.equal(quiz.optionKeys.length, 3); assert.ok([0,1,2].includes(quiz.correct));
    for (const dict of Object.values(DICTIONARIES)) for (const key of [c.readingKey, ...quiz.optionKeys]) assert.ok(dict[key].trim());
  }
});
test('困难档误配、前置不齐、答错均不消耗耐心和线索，答对才核对', () => {
  const s = createState(0); add(s, ...pair(first), ...pair(last), 'E2');
  askTopic(s, 'elena', 'records'); const before = structuredClone(s);
  assert.equal(checkPair(s, 'hard', [first.a, 'E2']).reasonKey, 'pair.noMatch');
  assert.equal(checkPair(s, 'hard', pair(last)).reasonKey, 'pair.requires');
  const r = checkPair(s, 'hard', pair(first).reverse());
  assert.equal(r.quiz.optionKeys.length, 3); assert.equal(s.solved.size, 0);
  assert.equal(submitPairAnswer(s, pair(first), (r.quiz.correct + 1) % 3).reasonKey, 'wall.wrongAnswer');
  assert.deepEqual(s, before);
  assert.equal(submitPairAnswer(s, pair(first), r.quiz.correct).ok, true);
  assert.deepEqual([...s.solved], [first.id]);
});
test('批量只解当前可解组，不收集物证、不连结、不指认；重复核对幂等', () => {
  const s = createState(); add(s, ...pair(first), ...pair(last)); const clues = [...s.clues];
  const result = resolveAll(s); assert.deepEqual(result.resolved.map(c => c.id), [first.id]);
  assert.equal(result.fakes[0]?.id, 'F1'); assert.equal(result.unlocked, false);
  assert.equal(s.ended, false); assert.equal(s.managerLogRead, false); assert.equal(s.links.size, 0); assert.deepEqual([...s.clues], clues);
  const before = structuredClone(s); assert.deepEqual(resolveAll(s), { resolved: [], fakes: [], unlocked: false }); assert.deepEqual(s, before);
  add(s, 'E3'); assert.deepEqual(resolveAll(s).resolved.map(c => c.id), [last.id]);
});
test('批量反制与手动逐组一致，达到六组门槛只通知一次', () => {
  const s = createState(), manual = createState(); addAll(s); addAll(manual);
  assert.equal(resolveAll(s).unlocked, true); assert.equal(resolveAll(s).unlocked, false);
  for (const c of CONFIG.contradictions) checkPair(manual, 'easy', [c.a]);
  assert.deepEqual(s.solved, manual.solved); assert.deepEqual(s.fake, manual.fake); assert.ok(managerTerminalUnlocked(s));
});
test('同一案情用任一难度或批量都能走原有真结局，不改问话、线索和计时', () => {
  for (const path of ['easy', 'hard', 'all']) {
    const s = createState(1000); addAll(s); askTopic(s, 'elena', 'records');
    const before = structuredClone(s);
    if (path === 'all') resolveAll(s);
    else for (const c of CONFIG.contradictions) {
      const r = checkPair(s, path, path === 'easy' ? [c.a] : pair(c));
      assert.ok(r.ok); if (r.quiz) assert.ok(submitPairAnswer(s, pair(c), r.quiz.correct).ok);
    }
    assert.equal(s.solved.size, 8); assert.deepEqual({ ...s, solved: before.solved, fake: before.fake }, before);
    assert.equal(determineEnding(s, 'manager', 1100), 'narrow');
    CONFIG.evidence.forEach(e => s.links.add(e.id)); s.managerLogRead = true; assert.ok(debunkFake(s, 'F1'));
    assert.ok(evidenceChainValid(s)); assert.equal(determineEnding(s, 'manager', 1100), 'true');
  }
});
