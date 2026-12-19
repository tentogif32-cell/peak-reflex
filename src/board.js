/* Peak Reflex: second-screen leaderboard. Reads the same local scores as the game window. */
(function () {
  'use strict';
  const S = window.PR.scoring, Store = window.PR.store;
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const FRESH_MS = 12000;      // how long the newest run stays highlighted
  let signature = '';

  function render() {
    const all = Store.read(), day = S.dayKey(Date.now());
    const today = S.ranked(all, day), now = Date.now();
    const sig = all.length + ':' + (all.length ? all[all.length - 1].ts : 0) + ':' + day + ':' + Math.floor(now / FRESH_MS);
    if (sig === signature) return;
    signature = sig;

    $('b-count').textContent = today.length === 1 ? '1 run today' : `${today.length} runs today`;
    $('b-rows').innerHTML = today.length
      ? today.slice(0, 10).map((e, i) => `<li class="${now - e.ts < FRESH_MS ? 'fresh' : ''}"><span class="pos">${i + 1}</span><span class="tagname">${e.tag}</span><span class="tierchip">${e.tier}</span><span>${fmt(e.score)}</span></li>`).join('')
      : '<li class="empty">No runs yet today. Be the first on the board.</li>';

    const latest = all.slice().sort((a, b) => b.ts - a.ts)[0];
    $('b-last').textContent = latest ? `${latest.tag} ${fmt(latest.score)}` : '-';
    $('b-last-d').textContent = latest ? latest.tier : 'Waiting for the first player.';
    const best = S.ranked(all)[0];
    $('b-best').textContent = best ? `${best.tag} ${fmt(best.score)}` : '-';
    $('b-best-d').textContent = best ? `${best.tier}, ${new Date(best.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : '';
  }

  Store.subscribe(render);
  setInterval(render, 1500);   // covers browsers that do not deliver cross-window events
  render();
})();
