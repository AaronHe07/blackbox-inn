import { CONFIG } from './data/config.js';
import { addCountermeasure, identifyContradiction, inspectContradiction, managerTerminalUnlocked } from './engine.js';

// Keep option order stable across language changes; vary the correct slot by case.
const correctSlots = [1, 2, 0, 1, 2, 0, 2, 1];
export const QUIZZES = Object.freeze(Object.fromEntries(CONFIG.contradictions.map(({ id }) => [id, Object.freeze({
  correct: correctSlots[id - 1],
  optionKeys: Object.freeze([0, 1, 2].map(i => `quiz.${id}.${i}`)),
})])));

export function candidateClues(state, selected) {
  if (!state.clues.has(selected)) return [];
  return CONFIG.contradictions.flatMap(c => {
    if (state.solved.has(c.id)) return [];
    const other = c.a === selected ? c.b : c.b === selected ? c.a : null;
    return other && inspectContradiction(state, selected, other).ok ? [other] : [];
  });
}

function commit(state, a, b) {
  const wasUnlocked = managerTerminalUnlocked(state);
  const result = identifyContradiction(state, a, b);
  if (!result.ok || result.already) return result;
  return { ...result, fake: addCountermeasure(state), unlocked: !wasUnlocked && managerTerminalUnlocked(state) };
}

export function checkPair(state, difficulty, selection) {
  const [a, manual] = selection;
  if (difficulty === 'easy') {
    // The current set has one partner per clue. Never ask the user to select it.
    const [b] = candidateClues(state, a);
    return b ? commit(state, a, b) : { ok: false, reasonKey: 'wall.noCandidate' };
  }
  const result = inspectContradiction(state, a, manual);
  return result.ok && !result.already ? { ...result, quiz: QUIZZES[result.contradiction.id] } : result;
}

export function submitPairAnswer(state, selection, index) {
  const [a, b] = selection;
  const result = inspectContradiction(state, a, b);
  if (!result.ok || result.already) return result;
  if (QUIZZES[result.contradiction.id].correct !== index) return { ok: false, reasonKey: 'wall.wrongAnswer' };
  return commit(state, a, b);
}

export function resolveAll(state) {
  const resolved = [], fakes = [];
  let unlocked = false;
  for (const { id, a, b, requires } of CONFIG.contradictions) {
    if (state.solved.has(id) || !state.clues.has(a) || !state.clues.has(b) || (requires && !state.clues.has(requires))) continue;
    const result = commit(state, a, b);
    if (!result.ok || result.already) continue;
    resolved.push(result.contradiction);
    if (result.fake) fakes.push(result.fake);
    unlocked ||= result.unlocked;
  }
  return { resolved, fakes, unlocked };
}
