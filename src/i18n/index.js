import zh from './zh.js';
import en from './en.js';
import zhStory from './zhStory.js';
import enStory from './enStory.js';
import zhCards from './zhCards.js';
import enCards from './enCards.js';
import { zh as zhPairing, en as enPairing } from './pairingCopy.js?v=6';

export const LANGUAGE_KEY = 'blackbox-inn.language';
export const DICTIONARIES = Object.freeze({
  zh: Object.freeze({ ...zh, ...zhStory, ...zhCards, ...zhPairing }),
  en: Object.freeze({ ...en, ...enStory, ...enCards, ...enPairing }),
});

function initialLanguage() {
  try { return globalThis.localStorage?.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'zh'; }
  catch { return 'zh'; }
}

let language = initialLanguage();
const listeners = new Set();
export const getLanguage = () => language;

export function t(key, params = {}) {
  const template = DICTIONARIES[language][key] ?? DICTIONARIES.zh[key];
  return template === undefined ? `[${key}]` : template.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(params, name) ? String(params[name]) : match);
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setLanguage(next) {
  if (!Object.hasOwn(DICTIONARIES, next) || next === language) return false;
  language = next;
  try { globalThis.localStorage?.setItem(LANGUAGE_KEY, next); } catch { /* Private or blocked storage. */ }
  for (const listener of [...listeners]) listener(next);
  return true;
}

export const toggleLanguage = () => setLanguage(language === 'zh' ? 'en' : 'zh');

export function localizeStatic(root = document) {
  for (const [selector, apply] of [
    ['data-i18n', (node, value) => { node.textContent = value; }],
    ['data-i18n-aria', (node, value) => node.setAttribute('aria-label', value)],
    ['data-i18n-title', (node, value) => { node.title = value; }],
  ]) {
    for (const node of root.querySelectorAll(`[${selector}]`)) apply(node, t(node.getAttribute(selector)));
  }
}
