import { CONFIG } from './data/config.js';
import { CHARACTERS } from './data/case.js';
import { createState, addClue, preloadAllClues, askTopic, dialogueStatus, debunkFake, managerTerminalUnlocked, determineEnding } from './engine.js';
import { candidateClues, checkPair, resolveAll, submitPairAnswer } from './pairing.js?v=6';
import { readDifficulty, saveDifficulty } from './settings.js?v=6';
import { LodgeScene } from './sceneV3.js?v=8';
import { EvidenceWall } from './evidenceWall.js?v=6';
import { OpeningSequence } from './intro.js?v=7';
import { drawEvidenceCard } from './evidenceCards.js';
import { getLanguage, localizeStatic, onLanguageChange, setLanguage, t, toggleLanguage } from './i18n/index.js';

const $ = s => document.querySelector(s);
const state = createState();
const clues = new Map(CONFIG.clues.map(c => [c.id, c]));
const toast = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const copy = (key, params) => esc(t(key, params));
const resolve = params => typeof params === 'function' ? params() : params;
const localized = ({ key, params }) => t(key, resolve(params));
let scene, wall, intro, timerHandle, toastHandle, toastMessage, activePanel, ending, pairFeedback, pendingQuiz, selectedPair = [];
let currentSite = CONFIG.locations.find(site => site.id === 'dock'), started = false;
let difficulty = readDifficulty(), caseLaunched = false;
let allCluesAtStart = false;
const demo = new URLSearchParams(location.search).get('demo') === '1';
window.__managerUnlocked = false; window.__blackout = false;

function note(key, params) {
  toastMessage = { key, params }; toast.textContent = localized(toastMessage); toast.classList.add('show');
  clearTimeout(toastHandle); toastHandle = setTimeout(() => { toast.classList.remove('show'); toastMessage = null; toast.textContent = ''; }, 2900);
}
function updateCounts() {
  $('#clueCount').textContent = state.clues.size;
  $('#contradictionProgress').textContent = t('wall.verified', { count: state.solved.size });
  window.__managerUnlocked = managerTerminalUnlocked(state); updateQuest();
}
function add(id) {
  const result = addClue(state, id); if (!result.added) return result;
  const item = clues.get(id);
  if (item) note('inspect.noted', () => ({ title: item.title }));
  if (id === 'E6') state.managerLogRead = true;
  updateCounts(); wall?.refresh(); return result;
}
function drawCards(root) {
  for (const canvas of root.querySelectorAll('canvas[data-evidence]')) {
    const item = clues.get(canvas.dataset.evidence); if (item) drawEvidenceCard(canvas, item);
  }
}
const closeBtn = () => `<button class="icon-button" data-close aria-label="${copy('ui.close')}">×</button>`;
const art = id => `<canvas class="evidence-art" width="520" height="260" data-evidence="${esc(id)}" aria-label="${esc(clues.get(id)?.title || t('ui.art'))}"></canvas>`;
const caption = (eyebrow, title, summary) => `<div class="panel-head"><div><span class="eyebrow">${eyebrow}</span><h2>${title}</h2><p>${summary}</p></div>${closeBtn()}</div>`;
const isWallOpen = () => !$('#evidenceMode').classList.contains('hidden');
const syncWorld = () => scene?.setEnabled(started && !state.ended && !activePanel && !isWallOpen());

function showPanel(kind, model = {}) {
  activePanel = { kind, ...model };
  scene.setSpeaking(kind === 'talk' ? model.character.id : null);
  $('#journal').classList.remove('hidden'); syncWorld(); renderPanel();
}
function closePanel() {
  activePanel = null; scene?.setSpeaking(null); const root = $('#journal');
  root.classList.add('hidden'); root.replaceChildren(); syncWorld();
}
function renderPanel() {
  if (!activePanel) return;
  const root = $('#journal'), { kind } = activePanel;
  const savedScroll = root.querySelector('.panel')?.scrollTop ?? 0;
  const renders = { body: bodyPanel, clue: cluePanel, talk: talkingPanel, terminal: terminalPanel, journal: journalPanel, accuse: accusationPanel };
  const [html, bind] = renders[kind](activePanel);
  root.innerHTML = `<section class="panel">${html}</section>`;
  root.firstElementChild.scrollTop = savedScroll;
  for (const button of root.querySelectorAll('[data-close]')) button.onclick = closePanel;
  drawCards(root); bind?.(root);
}
function openInspect(item) {
  if (item.kind === 'terminal') return openTerminal();
  if (item.kind === 'body') {
    if (!item.interacted) { item.interacted = true; showPanel('body'); }
    return;
  }
  if (item.kind === 'clue' && !state.clues.has(item.item.id)) return showPanel('clue', { clue: item.item });
  if (item.kind === 'character') showPanel('talk', { character: item.character, replyKey: item.character.id === 'manager' ? 'talk.openManager' : 'talk.openWitness' });
}
function bodyPanel() {
  return [
    `${caption(copy('inspect.study'), esc(CHARACTERS.find(c => c.id === 'victor').name), copy('inspect.body'))}<div class="artifact-frame">${art('C_victor_notes')}</div><p class="evidence-copy">${copy('inspect.notes')}</p><button class="primary" id="takeNote">${copy('inspect.takeNotes')}</button>`,
    root => { root.querySelector('#takeNote').onclick = () => { add('C_victor_notes'); closePanel(); }; },
  ];
}
function cluePanel({ clue }) {
  return [
    `${caption(copy('inspect.field', { place: clue.place }), esc(clue.title), copy('inspect.type', { type: clue.type, id: clue.id }))}<div class="artifact-frame">${art(clue.id)}</div><p class="evidence-copy">${esc(clue.text)}</p><div class="inspection-foot"><span>${copy('inspect.hint')}</span><button class="primary" id="collectClue">${copy('inspect.collect')}</button></div>`,
    root => { root.querySelector('#collectClue').onclick = () => { add(clue.id); closePanel(); }; },
  ];
}
function talkingPanel(model) {
  const { character, replyKey } = model;
  const status = dialogueStatus(state, character.id);
  const dots = [0, 1, 2].map(i => `<i class="${i < status.patience ? 'on' : ''}"></i>`).join('');
  const options = status.topics.map(topic => {
    const answered = state.answered.has(`${character.id}:${topic.id}`);
    return `<button class="topic ${answered ? 'asked' : ''}" data-topic="${esc(topic.id)}" ${answered || status.refused ? 'disabled' : ''}><span>${esc(topic.label)}</span>${answered ? `<small>${copy('talk.asked')}</small>` : ''}</button>`;
  }).join('');
  const hint = status.refused ? 'talk.refused' : status.stage >= status.topics.length ? 'talk.complete' : 'talk.hint';
  return [
    `${caption(copy('talk.record', { place: character.place }), esc(character.name), esc(character.role))}<div class="witness-strip"><span>${copy('talk.patience')}</span><div class="patience" aria-label="${copy('talk.patienceLeft')}">${dots}</div><span>${status.patience} / 3</span></div><div id="replyLine" class="dialogue-reply">${copy(replyKey)}</div><div class="topic-list">${options}</div><p class="${hint === 'talk.hint' ? 'soft-hint' : 'cold-line'}">${copy(hint)}</p>`,
    root => root.querySelectorAll('[data-topic]').forEach(button => { button.onclick = () => {
      const result = askTopic(state, character.id, button.dataset.topic);
      if (result.kind === 'correct') { state.interviewed.add(character.id); add(result.clue); }
      if (result.kind === 'wrong') note('talk.lost', { name: character.name });
      if (result.kind === 'refused') note('talk.done', { name: character.name });
      if (result.replyKey) model.replyKey = result.replyKey;
      renderPanel();
    }; }),
  ];
}
function openTerminal() {
  if (!managerTerminalUnlocked(state)) return note('terminal.locked', { count: CONFIG.managerUnlockContradictions - state.solved.size });
  showPanel('terminal');
}
function terminalPanel() {
  return [
    `${caption(copy('terminal.eyebrow'), copy('terminal.title'), copy('terminal.open'))}<div class="artifact-frame">${art('E6')}</div><blockquote class="terminal-quote">${esc(clues.get('E6').text)}</blockquote><p class="evidence-copy">${copy('terminal.comment')}</p><div class="inspection-foot"><button class="secondary" id="takeLog">${copy('terminal.copy')}</button><button class="primary" id="startAccusation">${copy('ui.submit')}</button></div>`,
    root => {
      root.querySelector('#takeLog').onclick = () => { add('E6'); state.managerLogRead = true; note('terminal.copied'); };
      root.querySelector('#startAccusation').onclick = () => showPanel('accuse');
    },
  ];
}
function updateReadings(focusId) {
  const rows = CONFIG.contradictions.filter(c => state.solved.has(c.id));
  const list = $('#readingList'), scroll = list.scrollTop;
  $('#resolvedCount').textContent = t('wall.resolvedCount', { count: rows.length, total: CONFIG.contradictions.length });
  list.innerHTML = rows.map(c => `<article class="reading-entry" data-resolved="${c.id}"><h4><span>0${c.id}</span>${esc(c.title)}</h4><div class="reading-pair"><span>${esc(clues.get(c.a).title)}</span><i class="solved-line" aria-hidden="true"></i><span>${esc(clues.get(c.b).title)}</span></div><p>${esc(c.reading)}</p></article>`).join('') || `<p class="readings-empty">${copy('wall.readingsEmpty')}</p>`;
  list.scrollTop = scroll;
  if (focusId) list.querySelector(`[data-resolved="${focusId}"]`)?.scrollIntoView({ block: 'nearest' });
}
function renderQuiz() {
  const root = $('#pairQuiz'), choice = document.activeElement?.dataset.answer;
  root.classList.toggle('hidden', !pendingQuiz);
  root.innerHTML = pendingQuiz ? `<fieldset><legend>${copy('wall.quiz')}</legend>${pendingQuiz.optionKeys.map((key, i) => `<button type="button" class="quiz-choice" data-answer="${i}">${copy(key)}</button>`).join('')}</fieldset><button id="cancelQuiz" class="quiz-back" type="button">${copy('wall.cancelQuiz')}</button>` : '';
  if (!pendingQuiz) return;
  root.querySelectorAll('[data-answer]').forEach(button => { button.onclick = () => applyPairResult(submitPairAnswer(state, selectedPair, Number(button.dataset.answer))); });
  root.querySelector('#cancelQuiz').onclick = () => { pendingQuiz = null; pairFeedback = null; updatePairing(); $('#identifyPair').focus(); };
  if (choice !== undefined) root.querySelector(`[data-answer="${choice}"]`)?.focus({ preventScroll: true });
}
function updatePairing() {
  const easy = difficulty === 'easy', root = $('#pairClues'), y = root.scrollTop;
  const focusClue = document.activeElement?.dataset.clue;
  const candidates = easy ? candidateClues(state, selectedPair[0]) : [];
  root.replaceChildren();
  for (const id of state.clues) {
    const clue = clues.get(id); if (!clue) continue;
    const isCandidate = candidates.includes(id), button = document.createElement('button');
    button.type = 'button'; button.className = 'pair-clue'; button.dataset.clue = id;
    button.innerHTML = `${esc(clue.title)}${isCandidate ? ` <strong>${copy('wall.candidate')}</strong>` : ''}<small>${esc(clue.place)} · ${esc(clue.type)}</small>`;
    button.classList.toggle('selected', selectedPair.includes(id));
    button.classList.toggle('candidate', isCandidate);
    button.setAttribute('aria-pressed', selectedPair.includes(id));
    button.onclick = () => {
      selectedPair = selectedPair.includes(id) ? selectedPair.filter(x => x !== id) : easy ? [id] : [...selectedPair, id].slice(-2);
      pairFeedback = null; pendingQuiz = null; updatePairing();
    };
    root.append(button);
  }
  if (!root.children.length) root.innerHTML = `<p class="readings-empty">${copy('wall.emptyClues')}</p>`;
  root.scrollTop = y;
  if (focusClue) [...root.querySelectorAll('[data-clue]')].find(node => node.dataset.clue === focusClue)?.focus({ preventScroll: true });
  const slots = easy ? [['wall.easySlot', selectedPair[0]], ['wall.autoSlot', candidates[0]]] : [['wall.slotOne', selectedPair[0]], ['wall.slotTwo', selectedPair[1]]];
  $('#pairSelection').innerHTML = slots.map(([key, id]) => `<span>${copy(key, { title: clues.get(id)?.title || '—' })}</span>`).join('');
  $('#identifyPair').disabled = Boolean(pendingQuiz) || (easy ? !candidates.length : selectedPair.length !== 2);
  $('#pairSlotsLabel').textContent = t(easy ? 'menu.easy' : 'menu.hard');
  $('#pairInstructions').textContent = t(easy ? 'wall.easyHint' : 'wall.hardHint');
  $('#pairFeedback').textContent = pairFeedback ? localized(pairFeedback) : '';
  renderQuiz();
}
function applyPairResult(result) {
  if (!result.ok) { pairFeedback = { key: result.reasonKey, params: result.reasonParams }; updatePairing(); return; }
  if (result.quiz) {
    pendingQuiz = result.quiz; pairFeedback = null; updatePairing();
    $('#pairQuiz [data-answer]')?.focus(); return;
  }
  selectedPair = []; pendingQuiz = null;
  pairFeedback = result.already ? { key: 'wall.repeat' } : { key: 'wall.batchDone', params: { count: 1 } };
  updatePairing(); updateCounts(); updateReadings(result.contradiction.id);
  if (result.unlocked) note('terminal.lit');
  else if (result.fake) note('wall.extra', () => ({ title: result.fake.title }));
}
function autoResolve() {
  if (!isWallOpen() || activePanel || state.ended) return;
  setWallTab('pairs'); selectedPair = []; pendingQuiz = null;
  const { resolved, fakes, unlocked } = resolveAll(state);
  pairFeedback = { key: resolved.length ? 'wall.batchDone' : 'wall.batchNone', params: { count: resolved.length } };
  updatePairing(); updateCounts(); updateReadings();
  if (resolved.length) $('#readingList').scrollTop = 0;
  if (unlocked) note('terminal.lit');
  else if (fakes.length) note('wall.fakeNotice', { count: fakes.length });
}
function openWall() {
  if (!started || state.ended) return;
  closePanel(); selectedPair = []; pendingQuiz = null; pairFeedback = null;
  $('#evidenceMode').classList.remove('hidden'); setWallTab('pairs'); syncWorld(); updatePairing(); updateReadings();
  $('#resolveAll').focus({ preventScroll: true });
}
function closeWall() {
  const wasOpen = isWallOpen(); $('#evidenceMode').classList.add('hidden'); syncWorld();
  if (wasOpen && !state.ended) $('#wallBtn').focus({ preventScroll: true });
}
function setWallTab(tab) {
  $('#pairingView').classList.toggle('hidden', tab !== 'pairs');
  $('#chainPanel').classList.toggle('hidden', tab !== 'chain');
  $('#evidenceCanvasWrap').classList.toggle('hidden', tab !== 'chain');
  $('#showPairs').setAttribute('aria-pressed', tab === 'pairs');
  $('#showChain').setAttribute('aria-pressed', tab === 'chain');
  if (tab === 'chain') { wall.resize(); wall.refresh(); }
}
const coreLinkCount = () => CONFIG.evidence.filter(e => state.links.has(e.id)).length;
function updateLinkCount() {
  const count = coreLinkCount(); $('#linkProgress').textContent = `${count} / 6`;
  $('#linkProgressFooter').textContent = t('wall.links', { count });
}
function journalPanel() {
  const owned = [...state.clues].map(id => clues.get(id)).filter(Boolean);
  const solved = CONFIG.contradictions.filter(c => state.solved.has(c.id));
  const fake = CONFIG.fakeClues.filter(f => state.fake.has(f.id));
  const empty = key => `<p class="empty-note">${copy(key)}</p>`;
  const solvedList = solved.map(c => `<div class="contradiction"><b>${c.id} · ${esc(c.title)}</b><p>${esc(c.unlock)}</p></div>`).join('') || empty('journal.noPairs');
  const evidence = owned.map(c => `<article class="clue-card"><div class="artifact-frame small">${art(c.id)}</div><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p><small>${esc(c.place)} · ${esc(c.type)}</small></article>`).join('') || empty('journal.noClues');
  const extras = fake.length ? `<h3>${copy('journal.extra')}</h3><div class="clue-grid">${fake.map(f => {
    const debunked = state.debunked.has(f.id);
    return `<article class="clue-card ${debunked ? 'owned' : ''}"><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p><small>${copy('journal.compare', { title: clues.get(f.contradicts)?.title || f.contradicts })}</small>${debunked ? `<span class="tag">${copy('journal.debunked')}</span>` : `<button data-debunk="${esc(f.id)}">${copy('journal.debunk')}</button>`}</article>`;
  }).join('')}</div>` : '';
  return [
    `${caption(copy('journal.eyebrow', { count: owned.length }), copy('ui.journal'), copy('journal.intro'))}<div class="journal-summary"><b>${state.solved.size} / 8</b><span>${copy('journal.solved')}</span><b>${state.links.size} / 6</b><span>${copy('journal.links')}</span></div><h3>${copy('journal.solvedTitle')}</h3>${solvedList}<h3>${copy('journal.cluesTitle')}</h3><div class="clue-grid">${evidence}</div>${extras}`,
    root => root.querySelectorAll('[data-debunk]').forEach(button => { button.onclick = () => {
      if (debunkFake(state, button.dataset.debunk)) { note('journal.debunkNote'); renderPanel(); }
    }; }),
  ];
}
function accusationPanel() {
  const suspects = CHARACTERS.filter(c => c.id !== 'victor');
  return [
    `${caption(copy('accuse.eyebrow'), copy('accuse.title'), copy('accuse.hint', { count: coreLinkCount() }))}<div class="suspect-list">${suspects.map(c => `<button class="suspect-row" data-accuse="${esc(c.id)}"><span class="suspect-mark">${esc(c.name.slice(0, 1))}</span><span><b>${esc(c.name)}</b><small>${esc(c.role)}</small></span><i>→</i></button>`).join('')}</div>`,
    root => root.querySelectorAll('[data-accuse]').forEach(button => { button.onclick = () => finish(determineEnding(state, button.dataset.accuse)); }),
  ];
}
function updateQuest() {
  const solved = state.solved.size, found = state.clues.size;
  const stage = solved >= 6 ? 'dock' : solved > 0 ? 'compare' : found >= 5 ? 'wall' : state.interviewed.size ? 'more' : state.visited.size > 2 ? 'witness' : 'study';
  $('#questStage').textContent = t(`quest.${stage}`); $('#questHint').textContent = t(`quest.${stage}Hint`);
  const index = solved >= 6 ? 4 : solved > 0 ? 2 : state.interviewed.size ? 1 : 0;
  $('#questSteps').innerHTML = ['Scene', 'Ask', 'Compare', 'Chain', 'Accuse'].map((key, i) => `<span class="${i === index ? 'current' : i < index ? 'done' : ''}">${copy(`quest.step${key}`)}</span>`).join('');
}
function showLocation() {
  const room = $('#scene').dataset.room;
  const indoors = room && room !== 'outdoors';
  $('#locationName').textContent = indoors ? t(`room.${room}`) : currentSite.name;
  $('#locationTier').textContent = indoors ? t('room.indoors') : currentSite.tier;
  $('#world').classList.toggle('indoors', Boolean(indoors));
}
function moveTo(site) { state.visited.add(site.id); currentSite = site; showLocation(); updateQuest(); }
function renderEnding() {
  if (!ending) return;
  const key = `ending.${ending}`;
  $('#result').innerHTML = `<section class="result-card"><span class="ending-stamp">${copy('ui.case')} / ${esc(ending.toUpperCase())}</span><h1>${copy(`${key}.title`)}</h1><p>${copy(`${key}.body`)}</p><p>${copy(`${key}.tail`)}</p><div class="contradiction"><b>${copy('ending.last')}</b><p>${copy('ending.chain')}</p><p>${copy('ending.truth')}</p></div><button class="primary" id="restart">${copy('ending.restart')}</button></section>`;
  $('#restart').onclick = () => location.reload();
}
function finish(kind) {
  if (state.ended) return;
  state.ended = true; ending = kind; clearInterval(timerHandle); window.__blackout = true;
  closePanel(); closeWall(); renderEnding(); $('#result').classList.remove('hidden'); syncWorld();
}
function tick() {
  const left = Math.max(0, CONFIG.timeLimitSeconds - Math.floor((Date.now() - state.startedAt) / 1000));
  $('#timer').textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  if (!left) finish('erasure');
}
function startWind() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
    const ctx = new Audio(), length = ctx.sampleRate * 2, buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * .16;
    const source = ctx.createBufferSource(); source.buffer = buffer; source.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 330;
    const volume = ctx.createGain(); volume.gain.value = .045;
    source.connect(filter).connect(volume).connect(ctx.destination); source.start();
  } catch { /* Audio is optional. */ }
}
function localize() {
  document.documentElement.lang = getLanguage() === 'en' ? 'en' : 'zh-CN'; document.title = t('ui.title');
  localizeStatic();
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', button.dataset.lang === getLanguage());
  for (const button of document.querySelectorAll('[data-difficulty]')) button.setAttribute('aria-pressed', button.dataset.difficulty === difficulty);
  updateAllCluesControl();
  updateCounts(); showLocation(); updatePairing(); updateReadings(); updateLinkCount();
  scene?.localize(); intro?.localize(); renderPanel(); renderEnding();
  if (toastMessage) toast.textContent = localized(toastMessage);
}

$('#world').classList.add('world-hud-inactive');
scene = new LodgeScene($('#scene'), { getClues: () => state.clues, getVisited: () => state.visited, onVisit: moveTo, onMove: moveTo, onInteract: openInspect, onRoom: showLocation });
wall = new EvidenceWall($('#evidenceCanvas'), {
  onSelect: id => { state.links.has(id) ? state.links.delete(id) : state.links.add(id); updateLinkCount(); },
  getClues: () => [...state.clues].map(id => clues.get(id)).filter(Boolean), getLinks: () => state.links,
});
intro = new OpeningSequence($('#introOverlay'), {
  onPrepare: () => scene.setRendering(true),
  onStart: () => {
    startWind(); state.startedAt = Date.now(); started = true; state.visited.add('dock');
    if (allCluesAtStart) preloadAllClues(state);
    else if (demo) for (const clue of CONFIG.clues) if (clue.id !== 'E6') addClue(state, clue.id);
    $('#world').classList.remove('world-hud-inactive'); $('#world').classList.add('case-active');
    syncWorld(); tick(); timerHandle = setInterval(tick, 1000); updateCounts();
  },
});
function updateAllCluesControl() {
  $('#allCluesBtn').setAttribute('aria-pressed', String(allCluesAtStart));
  $('#demoNotice').classList.toggle('hidden', !demo || allCluesAtStart);
}
$('#allCluesBtn').onclick = () => {
  if (caseLaunched) return;
  allCluesAtStart = !allCluesAtStart;
  updateAllCluesControl();
};
$('#startCase').onclick = () => { caseLaunched = true; scene.setRendering(false); $('#mainMenu').classList.add('hidden'); intro.show(); };
for (const button of document.querySelectorAll('[data-difficulty]')) button.onclick = () => {
  if (caseLaunched || !saveDifficulty(button.dataset.difficulty)) return;
  difficulty = button.dataset.difficulty; localize();
};
for (const button of document.querySelectorAll('[data-lang]')) button.onclick = () => setLanguage(button.dataset.lang);
$('#languageToggle').onclick = toggleLanguage;
$('#journalBtn').onclick = () => showPanel('journal'); $('#wallBtn').onclick = openWall;
$('#resolveAll').onclick = autoResolve;
$('#identifyPair').onclick = () => { if (!pendingQuiz) applyPairResult(checkPair(state, difficulty, selectedPair)); };
$('#showPairs').onclick = () => setWallTab('pairs');
$('#showChain').onclick = () => setWallTab('chain'); $('#closeEvidence').onclick = closeWall;
$('#submitEvidence').onclick = () => showPanel('accuse');
document.addEventListener('keydown', e => {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if (key === 'l') { e.preventDefault(); toggleLanguage(); return; }
  if (!started || state.ended || scene.transition) return;
  if (key === 'r' && isWallOpen() && !activePanel) { e.preventDefault(); autoResolve(); return; }
  if (key === 'f' && !activePanel) {
    if (isWallOpen()) { e.preventDefault(); e.stopPropagation(); closeWall(); return; }
    if (!scene.nearby) {
      e.preventDefault(); e.stopPropagation();
      if (!scene.room) openWall();
      return;
    }
  }
  if (key === 'tab' && !activePanel && !isWallOpen()) { e.preventDefault(); openWall(); return; }
  if (key === 'j') showPanel('journal');
  if (key === 'escape') { if (activePanel) closePanel(); else if (isWallOpen()) closeWall(); }
});
onLanguageChange(localize); localize(); window.__gameReady = true;
