/* Peak Reflex: synthesized sound effects. No audio files, so nothing to load. */
(function (root) {
  'use strict';
  const PR = root.PR = root.PR || {};
  let ctx = null;
  let enabled = true;
  let quiet = false;       // the start-screen demo plays without sound

  /** Browsers only allow audio after a user gesture, so this runs on the first click. */
  function unlock() {
    if (ctx || !enabled) return;
    try {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch (e) { ctx = null; }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ctx || !enabled || quiet) return;
    try {
      const t0 = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gain.gain.setValueAtTime(vol || 0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* a missed sound never stops the game */ }
  }

  PR.audio = {
    unlock,
    setEnabled(v) { enabled = !!v; },
    quiet(v) { quiet = !!v; },
    hit(combo) { tone(520 + Math.min(combo, 10) * 45, 0.09, 'triangle', 0.14); },
    bull() { tone(880, 0.07, 'triangle', 0.13); tone(1320, 0.12, 'sine', 0.09); },
    miss() { tone(170, 0.14, 'sawtooth', 0.07, 110); },
    wrong() { tone(140, 0.28, 'square', 0.09, 70); },
    tick() { tone(660, 0.07, 'square', 0.06); },
    go() { tone(990, 0.22, 'square', 0.09); },
    lock() { tone(440, 0.05, 'sine', 0.05); },
    finish() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.11), i * 90)); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
