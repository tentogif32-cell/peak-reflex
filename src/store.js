/* Peak Reflex: local leaderboard. Everything stays in this browser, so it works with no network. */
(function (root) {
  'use strict';
  const PR = root.PR = root.PR || {};
  const KEY = 'peakreflex.scores.v1';
  const CFG = 'peakreflex.config.v1';
  const MAX = 2000;
  let memory = [];        // fallback when storage is unavailable
  let channel = null;
  const listeners = [];

  try { channel = new BroadcastChannel('peakreflex'); } catch (e) { channel = null; }

  function read() {
    try {
      const raw = root.localStorage.getItem(KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return memory.slice(); }
  }
  function write(list) {
    memory = list.slice();
    try { root.localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* keep the in-memory copy */ }
    if (channel) { try { channel.postMessage({ type: 'scores' }); } catch (e) { /* other screens also poll */ } }
    listeners.forEach(fn => fn());
  }

  function add(entry) {
    const list = read();
    list.push(entry);
    write(list.length > MAX ? list.slice(list.length - MAX) : list);
    return entry;
  }
  function clearDay(day) { write(read().filter(e => PR.scoring.dayKey(e.ts) !== day)); }
  function clearAll() { write([]); }

  /** Calls fn whenever the scores change, in this window or in another one. */
  function subscribe(fn) {
    listeners.push(fn);
    if (channel) channel.addEventListener('message', fn);
    root.addEventListener('storage', e => { if (e.key === KEY) fn(); });
  }

  function loadConfig() {
    try { return JSON.parse(root.localStorage.getItem(CFG)) || {}; } catch (e) { return {}; }
  }
  function saveConfig(cfg) {
    try { root.localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (e) { /* settings last for this session only */ }
  }

  PR.store = { read, add, clearDay, clearAll, subscribe, loadConfig, saveConfig };
})(typeof globalThis !== 'undefined' ? globalThis : this);
