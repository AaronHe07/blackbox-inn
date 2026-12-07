import { t } from './i18n/index.js';

export const INTRO_LINE_KEYS = Array.from({ length: 6 }, (_, i) => `intro.line.${i}`);
export const INTRO_TIMING = Object.freeze({ char: 48, fade: 260, pause: 1150, skip: 800, reveal: 540 });

function playSnow() {
  let context;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return () => {};
    context = new Audio(); context.resume().catch(() => {});
    const size = context.sampleRate * 4, noise = context.createBuffer(1, size, context.sampleRate);
    const data = noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < size; i++) {
      const white = Math.random() * 2 - 1;
      low = 0.994 * low + 0.006 * white;
      data[i] = 0.20 * white + 2.0 * low;
    }
    const source = context.createBufferSource(); source.buffer = noise; source.loop = true;
    const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 360;
    const gain = context.createGain(), now = context.currentTime;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.15, now + 0.45);
    source.connect(filter).connect(gain).connect(context.destination); source.start();
    return duration => {
      const time = context.currentTime;
      if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(time);
      else { const current = gain.gain.value; gain.gain.cancelScheduledValues(time); gain.gain.setValueAtTime(current, time); }
      gain.gain.linearRampToValueAtTime(0, time + duration / 1000);
      source.stop(time + duration / 1000 + .02);
      setTimeout(() => context.close().catch(() => {}), duration + 100);
    };
  } catch { context?.close().catch(() => {}); return () => {}; }
}

export class OpeningSequence {
  constructor(root, { onPrepare = () => {}, onStart = () => {} } = {}) {
    Object.assign(this, { root, onPrepare, onStart, index: 0, count: 0, phase: 'idle', skipTimer: null, holdSource: null });
    this.line = root.querySelector('#introLine'); this.skip = root.querySelector('#introSkipHold');
    this.progress = root.querySelector('#introProgress');
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('keydown', e => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'b') this.holdStart('b');
      if (e.target === this.skip && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.holdStart(e.key); }
    });
    document.addEventListener('keyup', e => this.holdEnd(e.key.toLowerCase() === 'b' ? 'b' : e.key));
    this.skip.addEventListener('pointerdown', e => { if (e.button === 0) this.holdStart('pointer'); });
    for (const event of ['pointerup', 'pointerleave', 'pointercancel']) this.skip.addEventListener(event, () => this.holdEnd('pointer'));
    this.skip.addEventListener('blur', () => { if (this.holdSource !== 'b') this.holdEnd(); });
    window.addEventListener('blur', () => this.holdEnd());
  }
  show() {
    if (this.phase !== 'idle') return;
    this.root.classList.remove('hidden'); this.skip.focus({ preventScroll: true });
    this.endSnow = playSnow(); this.paint();
  }
  localize() {
    const oldLength = this.text?.length || 1;
    this.text = Array.from(t(INTRO_LINE_KEYS[this.index]));
    if (this.phase === 'typing') this.count = Math.floor(this.count / oldLength * this.text.length);
    else if (['pause', 'fade', 'leaving'].includes(this.phase)) this.count = this.text.length;
    this.line.textContent = this.text.slice(0, this.count).join('');
    this.line.setAttribute('aria-label', this.text.join(''));
  }
  paint() {
    this.phase = 'typing'; this.count = 0; this.localize();
    this.progress.textContent = `${String(this.index + 1).padStart(2, '0')} / ${String(INTRO_LINE_KEYS.length).padStart(2, '0')}`;
    this.line.classList.remove('fade');
    if (this.motion.matches) { this.count = this.text.length; this.pause(); return; }
    this.type = setInterval(() => {
      this.line.textContent = this.text.slice(0, ++this.count).join('');
      if (this.count >= this.text.length) this.pause();
    }, INTRO_TIMING.char);
  }
  pause() {
    clearInterval(this.type); this.phase = 'pause'; this.line.textContent = this.text.join('');
    this.next = setTimeout(() => {
      this.phase = 'fade'; this.line.classList.add('fade');
      this.next = setTimeout(() => {
        if (this.index === INTRO_LINE_KEYS.length - 1) this.finish();
        else { this.index++; this.paint(); }
      }, this.motion.matches ? 0 : INTRO_TIMING.fade);
    }, INTRO_TIMING.pause);
  }
  holdStart(source) {
    if (!['typing', 'pause', 'fade'].includes(this.phase) || this.skipTimer !== null) return;
    this.holdSource = source; this.skip.classList.add('holding');
    this.skipTimer = setTimeout(() => this.finish(), INTRO_TIMING.skip);
  }
  holdEnd(source = this.holdSource) {
    if (source !== this.holdSource) return;
    clearTimeout(this.skipTimer); this.skipTimer = this.holdSource = null;
    this.skip.classList.remove('holding');
  }
  finish() {
    if (this.phase === 'leaving' || this.phase === 'done') return;
    clearInterval(this.type); clearTimeout(this.next); this.holdEnd(); this.phase = 'leaving';
    const duration = this.motion.matches ? 0 : INTRO_TIMING.reveal;
    this.endSnow?.(duration); this.onPrepare();
    // Give WebGL a frame behind the still-opaque overlay before revealing it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      this.root.classList.add('leaving');
      setTimeout(() => { this.root.classList.add('hidden'); this.phase = 'done'; this.onStart(); }, duration);
    }));
  }
}
