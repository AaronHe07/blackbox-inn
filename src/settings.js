export const DIFFICULTY_KEY = 'blackbox-inn.difficulty';
const valid = value => value === 'easy' || value === 'hard';

export function readDifficulty() {
  try {
    const value = globalThis.localStorage?.getItem(DIFFICULTY_KEY);
    return valid(value) ? value : 'easy';
  } catch { return 'easy'; }
}

export function saveDifficulty(value) {
  if (!valid(value)) return false;
  try { globalThis.localStorage?.setItem(DIFFICULTY_KEY, value); } catch { /* Session choice still works. */ }
  return true;
}
