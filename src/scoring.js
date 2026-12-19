/* Peak Reflex: pure scoring and leaderboard rules. No DOM, so Node can test it. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PR = root.PR || {};
  root.PR.scoring = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TIERS = [
    { min: 0, name: 'Ground Level' },
    { min: 6000, name: 'Control Tower' },
    { min: 11000, name: 'Cloudline' },
    { min: 16000, name: 'Stratosphere' },
    { min: 22000, name: 'Orbit' }
  ];
  const BLOCKED = ['ASS', 'FAG', 'FUK', 'FUC', 'KKK', 'NIG', 'SEX', 'CUM', 'TIT', 'DIK', 'DIC', 'COK', 'JEW', 'NAZ', 'PUS', 'FCK', 'CNT', 'WTF'];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);

  /** Combo multiplier: +10 % per consecutive hit, capped at x2. */
  function comboMult(combo) { return 1 + Math.min(Math.max(combo, 0), 10) * 0.1; }

  /** Flick: 100 base, up to 100 for speed, 50 for a bullseye, times combo. */
  function flickPoints(rtMs, lifeMs, distRatio, combo) {
    const speed = 100 * clamp(1 - rtMs / lifeMs, 0, 1);
    const bull = distRatio <= 0.35 ? 50 : 0;
    return Math.round((100 + speed + bull) * comboMult(combo));
  }

  /** Snap call: 120 base, up to 80 for a fast decision, times combo. */
  function snapPoints(rtMs, lifeMs, combo) {
    return Math.round((120 + 80 * clamp(1 - rtMs / lifeMs, 0, 1)) * comboMult(combo));
  }

  /** Track: points per second on target. Doubles after 4 s of unbroken lock. */
  function trackRate(streakSec) { return 260 * (1 + Math.min(Math.max(streakSec, 0), 4) / 4); }

  function tierFor(score) {
    let tier = TIERS[0], index = 0;
    TIERS.forEach((t, i) => { if (score >= t.min) { tier = t; index = i; } });
    const next = TIERS[index + 1] || null;
    return { name: tier.name, index, next: next ? { name: next.name, need: next.min - score } : null };
  }

  /** Three characters, A-Z and 0-9. Offensive combinations become "???". */
  function sanitizeTag(raw) {
    const s = String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    if (!s) return 'AAA';
    const tag = s.padEnd(3, '_');
    return BLOCKED.includes(tag) ? '???' : tag;
  }

  /** Local calendar day, so "today" matches the booth's clock. */
  function dayKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** Highest score first; the earlier run wins a tie. */
  function ranked(entries, day) {
    return entries.filter(e => !day || dayKey(e.ts) === day).slice().sort((a, b) => b.score - a.score || a.ts - b.ts);
  }

  /** 1-based position a new score would take among the given entries. */
  function rankOf(entries, score, day) {
    return ranked(entries, day).filter(e => e.score >= score).length + 1;
  }

  function toCSV(entries) {
    const head = 'tag,score,tier,flick,track,snap,played_at';
    const rows = ranked(entries).map(e => [e.tag, e.score, e.tier, e.flick, e.track, e.snap, new Date(e.ts).toISOString()].join(','));
    return [head].concat(rows).join('\n');
  }

  /** Deterministic generator (mulberry32), so a run can be replayed from its seed. */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { TIERS, clamp, lerp, comboMult, flickPoints, snapPoints, trackRate, tierFor, sanitizeTag, dayKey, ranked, rankOf, toCSV, rng };
});
