/* Peak Reflex: game loop, the three drills, and the booth screens. */
(function () {
  'use strict';
  const PR = window.PR, S = PR.scoring, Store = PR.store, Snd = PR.audio;
  const W = 1600, H = 900, TOP = 130;            // logical arena; TOP is the HUD band
  const C = { sky: '#39b8ff', hot: '#ff9a2e', ok: '#5ee6a8', bad: '#ff5d6c', ink: '#eaf4ff', dim: '#8ea4c4', line: '#1f3a66' };
  const $ = id => document.getElementById(id);
  const cv = $('arena'), ctx = cv.getContext('2d');
  const params = new URLSearchParams(location.search);
  const bot = params.get('qa') === 'bot' ? S.clamp(parseFloat(params.get('skill') || '0.7'), 0, 1) : null;

  const cfg = Object.assign({ stageSec: 20, sound: true }, Store.loadConfig());
  Snd.setEnabled(cfg.sound);

  const INTRO = 3.2;          // seconds of briefing before each drill
  const IDLE_PLAY = 10;       // abandon a run when the player walks away
  const IDLE_RESULTS = 30, IDLE_TAG = 30, SAVED_HOLD = 4.5;

  let view = { scale: 1, ox: 0, oy: 0, dpr: 1 };
  const ptr = { x: W / 2, y: H / 2 };
  let mode = 'attract';       // attract | play | results | tag | saved | operator
  let run = null, result = null, idle = 0, clock = 0, tag = '';
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  /* ---------- drills ---------- */
  function progress(r) { return S.clamp(r.stageT / r.len, 0, 1); }
  function pop(r, x, y, text, color) { r.pops.push({ x, y, text, color, age: 0 }); }
  function burst(r, x, y, color) {   // visual only, so it does not touch the seeded generator
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 260;
      r.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, color });
    }
  }
  function award(r, id, pts, x, y, color) {
    r.score += pts; r.parts[id] += pts; r.combo++; r.bestCombo = Math.max(r.bestCombo, r.combo);
    pop(r, x, y, '+' + pts, color || C.ok); burst(r, x, y, color || C.ok);
  }
  function penalty(r, id, pts, x, y, label) {
    const lost = Math.min(pts, r.score);
    r.score -= lost; r.parts[id] -= lost; r.combo = 0;
    pop(r, x, y, label || ('-' + pts), C.bad);
  }

  const FLICK = {
    id: 'flick', name: 'FLICK', hint: 'Click each target as fast as you can.',
    init(r) { r.f = { target: null, wait: 0.25, last: { x: W / 2, y: H / 2 } }; },
    spawn(r) {
      const p = progress(r), f = r.f;
      let x, y, tries = 0;
      do { x = 150 + r.rand() * (W - 300); y = TOP + 80 + r.rand() * (H - TOP - 170); tries++; }
      while (dist(x, y, f.last.x, f.last.y) < 380 && tries < 40);
      f.target = { x, y, rad: S.lerp(48, 28, p), life: S.lerp(1500, 950, p), age: 0 };
      r.stats.flick.shown++;
    },
    update(r, dt) {
      const f = r.f;
      if (!f.target) { f.wait -= dt; if (f.wait <= 0) this.spawn(r); return; }
      f.target.age += dt * 1000;
      if (f.target.age >= f.target.life) {
        r.stats.flick.miss++; r.combo = 0; pop(r, f.target.x, f.target.y, 'LATE', C.bad); Snd.miss();
        f.last = { x: f.target.x, y: f.target.y }; f.target = null; f.wait = 0.12;
      }
    },
    click(r, x, y) {
      const t = r.f.target;
      if (!t) return;
      const d = dist(x, y, t.x, t.y);
      if (d <= t.rad) {
        const bull = d / t.rad <= 0.35;
        award(r, 'flick', S.flickPoints(t.age, t.life, d / t.rad, r.combo), t.x, t.y, bull ? C.hot : C.ok);
        r.stats.flick.hits++; r.stats.flick.rtSum += t.age; if (bull) r.stats.flick.bulls++;
        bull ? Snd.bull() : Snd.hit(r.combo);
        r.f.last = { x: t.x, y: t.y }; r.f.target = null; r.f.wait = 0.12;
      } else { penalty(r, 'flick', 25, x, y); r.stats.flick.stray++; Snd.miss(); }
    },
    draw(r) {
      const t = r.f.target; if (!t) return;
      const left = 1 - t.age / t.life;
      ring(t.x, t.y, t.rad + 14, left, C.hot, 5);
      disc(t.x, t.y, t.rad, C.hot);
      disc(t.x, t.y, t.rad * 0.35, '#fff3df');
    }
  };

  const TRACK = {
    id: 'track', name: 'TRACK', hint: 'Keep your crosshair on the target. No clicking.',
    init(r) { r.k = { x: W / 2, y: (H + TOP) / 2, vx: 0, vy: 0, wx: W / 2, wy: (H + TOP) / 2, streak: 0, on: false, rad: 62 }; this.waypoint(r); },
    waypoint(r) { r.k.wx = 170 + r.rand() * (W - 340); r.k.wy = TOP + 90 + r.rand() * (H - TOP - 190); },
    update(r, dt) {
      const k = r.k, p = progress(r), speed = S.lerp(250, 500, p);
      k.rad = S.lerp(64, 40, p);
      const dx = k.wx - k.x, dy = k.wy - k.y, d = Math.hypot(dx, dy) || 1;
      if (d < 70) this.waypoint(r);
      const ease = Math.min(1, dt * 3.2);
      k.vx += (dx / d * speed - k.vx) * ease; k.vy += (dy / d * speed - k.vy) * ease;
      k.x += k.vx * dt; k.y += k.vy * dt;
      const on = dist(r.ptr.x, r.ptr.y, k.x, k.y) <= k.rad;
      if (on && !k.on) Snd.lock();
      k.on = on;
      r.stats.track.total += dt;
      if (on) {
        k.streak += dt; r.stats.track.on += dt; r.stats.track.bestStreak = Math.max(r.stats.track.bestStreak, k.streak);
        const gain = S.trackRate(k.streak) * dt; r.score += gain; r.parts.track += gain;
        r.combo = Math.min(10, Math.floor(k.streak / 0.4)); r.bestCombo = Math.max(r.bestCombo, r.combo);
      } else { k.streak = 0; r.combo = 0; }
    },
    click() { /* this drill is about holding, not clicking */ },
    draw(r) {
      const k = r.k;
      ring(k.x, k.y, k.rad + 14, Math.min(k.streak, 4) / 4, k.on ? C.ok : C.line, 6);
      disc(k.x, k.y, k.rad, k.on ? C.ok : C.sky);
      disc(k.x, k.y, k.rad * 0.22, '#06203a');
    }
  };

  const SNAP = {
    id: 'snap', name: 'SNAP CALL', hint: 'Hit the orange diamonds. Never the blue shields.',
    init(r) { r.n = { items: [], next: 0.35, friendlyRun: 0 }; },
    spawn(r) {
      const n = r.n, p = progress(r);
      let x, y, tries = 0, ok;
      do {
        x = 160 + r.rand() * (W - 320); y = TOP + 90 + r.rand() * (H - TOP - 190); tries++;
        ok = n.items.every(i => dist(x, y, i.x, i.y) > 190);
      } while (!ok && tries < 40);
      let hostile = r.rand() >= 0.3;
      if (!hostile && n.friendlyRun >= 2) hostile = true;      // never three allies in a row
      n.friendlyRun = hostile ? 0 : n.friendlyRun + 1;
      n.items.push({ x, y, hostile, rad: 50, life: S.lerp(1250, 850, p), age: 0 });
      if (hostile) r.stats.snap.shown++;
    },
    update(r, dt) {
      const n = r.n, p = progress(r);
      n.next -= dt;
      if (n.next <= 0 && n.items.length < 3) { this.spawn(r); n.next = S.lerp(0.68, 0.42, p); }
      for (let i = n.items.length - 1; i >= 0; i--) {
        const it = n.items[i]; it.age += dt * 1000;
        if (it.age < it.life) continue;
        if (it.hostile) { r.stats.snap.missed++; r.combo = 0; pop(r, it.x, it.y, 'MISSED', C.bad); Snd.miss(); }
        else { r.score += 30; r.parts.snap += 30; r.stats.snap.held++; pop(r, it.x, it.y, '+30 HELD', C.sky); }
        n.items.splice(i, 1);
      }
    },
    click(r, x, y) {
      const n = r.n;
      let best = -1, bd = Infinity;
      n.items.forEach((it, i) => { const d = dist(x, y, it.x, it.y); if (d <= it.rad + 6 && d < bd) { bd = d; best = i; } });
      if (best < 0) { penalty(r, 'snap', 20, x, y); Snd.miss(); return; }
      const it = n.items[best];
      if (it.hostile) {
        award(r, 'snap', S.snapPoints(it.age, it.life, r.combo), it.x, it.y, C.ok);
        r.stats.snap.hits++; r.stats.snap.rtSum += it.age; Snd.hit(r.combo);
      } else { penalty(r, 'snap', 150, it.x, it.y, '-150 ALLY'); r.stats.snap.wrong++; Snd.wrong(); }
      n.items.splice(best, 1);
    },
    draw(r) {
      r.n.items.forEach(it => {
        const left = 1 - it.age / it.life;
        ring(it.x, it.y, it.rad + 14, left, it.hostile ? C.hot : C.sky, 5);
        if (it.hostile) {            // diamond: shape and colour both say "threat"
          ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(Math.PI / 4);
          ctx.fillStyle = C.hot; ctx.fillRect(-it.rad * 0.72, -it.rad * 0.72, it.rad * 1.44, it.rad * 1.44);
          ctx.fillStyle = '#2a1400'; ctx.fillRect(-it.rad * 0.2, -it.rad * 0.2, it.rad * 0.4, it.rad * 0.4);
          ctx.restore();
        } else {                     // round shield with a cross: "ally"
          disc(it.x, it.y, it.rad, C.sky);
          ctx.fillStyle = '#04233f';
          ctx.fillRect(it.x - it.rad * 0.12, it.y - it.rad * 0.55, it.rad * 0.24, it.rad * 1.1);
          ctx.fillRect(it.x - it.rad * 0.55, it.y - it.rad * 0.12, it.rad * 1.1, it.rad * 0.24);
        }
      });
    }
  };
  const STAGES = [FLICK, TRACK, SNAP];

  /* ---------- run lifecycle ---------- */
  function newRun() {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    return {
      seed, rand: S.rng(seed), stage: 0, phase: 'intro', introT: INTRO, lastTick: 4, stageT: 0,
      score: 0, combo: 0, bestCombo: 0, pops: [], fx: [], len: cfg.stageSec, ptr, parts: { flick: 0, track: 0, snap: 0 },
      stats: {
        flick: { shown: 0, hits: 0, miss: 0, stray: 0, bulls: 0, rtSum: 0 },
        track: { on: 0, total: 0, bestStreak: 0 },
        snap: { shown: 0, hits: 0, wrong: 0, missed: 0, held: 0, rtSum: 0 }
      }
    };
  }
  function show(name) {
    ['attract', 'results', 'tagscreen', 'saved', 'operator'].forEach(id => { $(id).hidden = id !== name; });
    document.body.classList.toggle('playing', name === null);
  }
  function setMode(m) { mode = m; idle = 0; }
  function start() {
    Snd.unlock(); run = newRun(); result = null; setMode('play'); show(null);
  }
  function toAttract() { run = null; setMode('attract'); show('attract'); renderTop5(); }
  function finish() {
    const r = run, score = Math.round(r.score), tier = S.tierFor(score);
    result = {
      score, tier: tier.name, next: tier.next, seed: r.seed, ts: Date.now(), bestCombo: r.bestCombo, stats: r.stats,
      flick: Math.max(0, Math.round(r.parts.flick)), track: Math.max(0, Math.round(r.parts.track)), snap: Math.max(0, Math.round(r.parts.snap))
    };
    run = null; Snd.finish(); setMode('results'); show('results'); renderResults();
    if (bot !== null) window.PR.lastResult = result;
  }

  /* ---------- screens ---------- */
  const fmt = n => Math.round(n).toLocaleString('en-US');
  function rowHTML(e, i) { return `<li><span class="pos">${i + 1}</span><span class="tagname">${e.tag}</span><span>${fmt(e.score)}</span></li>`; }
  function renderTop5() {
    const top = S.ranked(Store.read(), S.dayKey(Date.now())).slice(0, 5);
    $('top5').innerHTML = top.length ? top.map(rowHTML).join('') : '<li class="empty">No runs yet today. Set the bar.</li>';
  }
  function renderResults() {
    const r = result, st = r.stats;
    $('r-score').textContent = fmt(r.score);
    $('r-tier').textContent = r.tier;
    $('r-next').textContent = r.next ? `${fmt(r.next.need)} more for ${r.next.name}` : 'Top tier reached.';
    $('r-flick').textContent = fmt(r.flick);
    $('r-flick-d').textContent = st.flick.hits ? `${st.flick.hits}/${st.flick.shown} hit, ${Math.round(st.flick.rtSum / st.flick.hits)} ms avg` : `0/${st.flick.shown} hit`;
    $('r-track').textContent = fmt(r.track);
    $('r-track-d').textContent = `${st.track.total ? Math.round(100 * st.track.on / st.track.total) : 0}% on target`;
    $('r-snap').textContent = fmt(r.snap);
    $('r-snap-d').textContent = `${st.snap.hits}/${st.snap.shown} threats, ${st.snap.wrong} ${st.snap.wrong === 1 ? 'ally' : 'allies'} hit`;
    const pos = S.rankOf(Store.read(), r.score, S.dayKey(r.ts));
    $('r-rank').textContent = pos === 1 ? 'New best of the day.' : `That is #${pos} today.`;
  }
  function renderTag() {
    const slots = $('slots').children;
    for (let i = 0; i < 3; i++) slots[i].textContent = tag[i] || '';
    $('tag-ok').disabled = tag.length < 3;
  }
  function typeTag(ch) { if (mode !== 'tag') return; idle = 0; if (tag.length < 3) { tag += ch; Snd.tick(); renderTag(); } }
  function eraseTag() { if (mode !== 'tag') return; idle = 0; tag = tag.slice(0, -1); renderTag(); }
  function saveTag() {
    if (mode !== 'tag' || tag.length < 3 || !result) return;
    const entry = { tag: S.sanitizeTag(tag), score: result.score, tier: result.tier, flick: result.flick, track: result.track, snap: result.snap, ts: result.ts };
    Store.add(entry);
    const pos = S.ranked(Store.read(), S.dayKey(entry.ts)).findIndex(e => e.ts === entry.ts && e.tag === entry.tag) + 1;
    $('s-line').textContent = `${entry.tag}  ${fmt(entry.score)}`;
    $('s-rank').textContent = `#${pos} today`;
    setMode('saved'); show('saved'); Snd.go();
  }
  function buildKeys() {
    $('keys').innerHTML = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(ch => `<button type="button" data-k="${ch}">${ch}</button>`).join('');
    $('keys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) typeTag(b.dataset.k); });
  }

  /* ---------- operator menu ---------- */
  let armed = null;
  function renderOperator() {
    const all = Store.read(), today = all.filter(e => S.dayKey(e.ts) === S.dayKey(Date.now())).length;
    $('op-counts').textContent = `${today} runs today, ${all.length} stored in this browser.`;
    $('op-sound').textContent = `Sound: ${cfg.sound ? 'on' : 'off'}`;
    $('op-len').textContent = `Drill length: ${cfg.stageSec} s (run of ${cfg.stageSec * 3} s)`;
    $('op-day').textContent = armed === 'day' ? 'Click again to clear today' : "Clear today's scores";
    $('op-all').textContent = armed === 'all' ? 'Click again to clear everything' : 'Clear all scores';
  }
  function openOperator() { if (mode !== 'attract') return; armed = null; $('op-out').hidden = true; setMode('operator'); show('operator'); renderOperator(); }
  function bindOperator() {
    let clicks = [];
    $('corner').addEventListener('click', e => {
      e.stopPropagation();
      const t = performance.now(); clicks = clicks.filter(x => t - x < 3000); clicks.push(t);
      if (clicks.length >= 5) { clicks = []; openOperator(); }
    });
    window.addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); mode === 'operator' ? toAttract() : openOperator(); } });
    $('op-full').addEventListener('click', () => {
      try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* fullscreen is optional */ }
    });
    $('op-sound').addEventListener('click', () => { cfg.sound = !cfg.sound; Snd.setEnabled(cfg.sound); Snd.unlock(); Store.saveConfig(cfg); renderOperator(); });
    $('op-len').addEventListener('click', () => { cfg.stageSec = cfg.stageSec === 15 ? 20 : cfg.stageSec === 20 ? 30 : 15; Store.saveConfig(cfg); renderOperator(); });
    $('op-board').addEventListener('click', () => { try { window.open('board.html', 'peakreflex-board'); } catch (e) { /* open board.html by hand */ } });
    $('op-csv').addEventListener('click', () => {
      const csv = S.toCSV(Store.read()), out = $('op-out');
      out.value = csv; out.hidden = false; out.focus(); out.select();
      try {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `peak-reflex-${S.dayKey(Date.now())}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { /* the text box above still holds the data */ }
    });
    $('op-day').addEventListener('click', () => { if (armed === 'day') { Store.clearDay(S.dayKey(Date.now())); armed = null; } else armed = 'day'; renderOperator(); });
    $('op-all').addEventListener('click', () => { if (armed === 'all') { Store.clearAll(); armed = null; } else armed = 'all'; renderOperator(); });
    $('op-close').addEventListener('click', toAttract);
  }

  /* ---------- update ---------- */
  function botStep(r, dt, skill) {
    const id = STAGES[r.stage].id, follow = Math.min(1, dt * (4 + 12 * skill)), p = r.ptr;
    let aim = null;
    if (id === 'flick') aim = r.f.target;
    else if (id === 'track') aim = r.k;
    else aim = r.n.items.find(i => i.hostile) || null;
    if (!aim) return;
    p.x += (aim.x - p.x) * follow; p.y += (aim.y - p.y) * follow;
    if (id !== 'track' && aim.age > 620 - 380 * skill && dist(p.x, p.y, aim.x, aim.y) < aim.rad * 0.7) STAGES[r.stage].click(r, p.x, p.y);
  }
  function tickFx(r, dt) {
    for (let i = r.pops.length - 1; i >= 0; i--) { r.pops[i].age += dt; if (r.pops[i].age > 0.8) r.pops.splice(i, 1); }
    for (let i = r.fx.length - 1; i >= 0; i--) {
      const f = r.fx[i]; f.age += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92;
      if (f.age > 0.45) r.fx.splice(i, 1);
    }
  }
  /* Start-screen demo: a scripted player loops through the drills, silently, behind the menu. */
  let demo = null;
  function demoStep(dt) {
    if (!demo) { demo = newRun(); demo.len = 8; demo.ptr = { x: W / 2, y: H / 2 }; demo.phase = 'play'; STAGES[0].init(demo); }
    const r = demo;
    Snd.quiet(true);
    r.stageT += dt; botStep(r, dt, 0.5); STAGES[r.stage].update(r, dt);
    if (r.stageT >= r.len) { r.stage = (r.stage + 1) % STAGES.length; r.stageT = 0; r.combo = 0; r.pops.length = 0; STAGES[r.stage].init(r); }
    tickFx(r, dt);
    Snd.quiet(false);
  }
  function update(dt) {
    clock += dt; idle += dt;
    if (mode === 'play') {
      const r = run;
      if (bot === null && idle > IDLE_PLAY) { toAttract(); return; }
      if (r.phase === 'intro') {
        r.introT -= dt;
        const tick = Math.ceil(r.introT);
        if (tick !== r.lastTick && tick >= 1 && tick <= 3) { r.lastTick = tick; Snd.tick(); }
        if (r.introT <= 0) { r.phase = 'play'; r.stageT = 0; r.combo = 0; STAGES[r.stage].init(r); Snd.go(); }
      } else {
        r.stageT += dt;
        if (bot !== null) botStep(r, dt, bot);
        STAGES[r.stage].update(r, dt);
        const leftNow = Math.ceil(r.len - r.stageT);
        if (leftNow !== r.lastLeft) { r.lastLeft = leftNow; if (leftNow >= 1 && leftNow <= 3) Snd.tick(); }
        if (r.stageT >= r.len) {
          if (r.stage < STAGES.length - 1) { r.stage++; r.phase = 'intro'; r.introT = INTRO; r.lastTick = 4; r.combo = 0; }
          else { finish(); return; }
        }
      }
      tickFx(r, dt);
    } else if (mode === 'attract') demoStep(dt);
    else if (mode === 'results' && idle > IDLE_RESULTS) toAttract();
    else if (mode === 'tag' && idle > IDLE_TAG) toAttract();
    else if (mode === 'saved' && idle > SAVED_HOLD) toAttract();
  }

  /* ---------- drawing ---------- */
  function disc(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function ring(x, y, r, frac, color, width) {
    ctx.strokeStyle = C.line; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    if (frac <= 0) return;
    ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.clamp(frac, 0, 1)); ctx.stroke();
  }
  function text(str, x, y, size, color, align, weight) {
    ctx.font = `${weight || 700} ${size}px "Segoe UI", system-ui, Arial, sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
  }
  const drift = Array.from({ length: 16 }, (_, i) => ({ x: (i * 397) % W, y: 140 + (i * 211) % (H - 200), r: 60 + (i * 53) % 150, v: 6 + (i * 7) % 16 }));
  function backdrop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, cv.height);
    g.addColorStop(0, '#0d2142'); g.addColorStop(1, '#071225');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
    ctx.globalAlpha = 0.045;
    drift.forEach(d => { const x = (d.x + clock * d.v) % (W + 400) - 200; disc(x, d.y, d.r, C.sky); });
    ctx.globalAlpha = 1;
  }
  function hud(r) {
    const stage = STAGES[r.stage];
    ctx.fillStyle = 'rgba(7,18,37,.78)'; ctx.fillRect(0, 0, W, TOP - 20);
    ctx.fillStyle = C.line; ctx.fillRect(0, TOP - 20, W, 2);
    text(`DRILL ${r.stage + 1}/3`, 40, 36, 22, C.sky);
    text(stage.name, 40, 76, 40, C.ink, 'left', 800);
    const left = r.phase === 'play' ? 1 - progress(r) : 1, bw = 560, bx = (W - bw) / 2;
    ctx.fillStyle = C.line; ctx.fillRect(bx, 48, bw, 14);
    ctx.fillStyle = left < 0.25 ? C.hot : C.sky; ctx.fillRect(bx, 48, bw * left, 14);
    text(r.phase === 'play' ? `${Math.ceil(r.len - r.stageT)} s` : 'GET READY', W / 2, 88, 22, C.dim, 'center', 600);
    text(fmt(r.score), W - 40, 60, 60, C.ink, 'right', 800);
    if (r.combo > 1 && r.phase === 'play') text(`COMBO x${S.comboMult(r.combo).toFixed(1)}`, W - 40, 100, 20, C.hot, 'right');
  }
  function intro(r) {
    const stage = STAGES[r.stage], n = Math.ceil(r.introT);
    ctx.fillStyle = 'rgba(7,18,37,.55)'; ctx.fillRect(0, TOP - 18, W, H - TOP + 18);
    text(stage.name, W / 2, 360, 120, C.ink, 'center', 800);
    text(stage.hint, W / 2, 460, 36, C.dim, 'center', 600);
    if (n >= 1 && n <= 3) text(String(n), W / 2, 620, 150, C.hot, 'center', 800);
  }
  function crosshair(p) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 20, p.y); ctx.lineTo(p.x - 6, p.y); ctx.moveTo(p.x + 6, p.y); ctx.lineTo(p.x + 20, p.y);
    ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x, p.y - 6); ctx.moveTo(p.x, p.y + 6); ctx.lineTo(p.x, p.y + 20);
    ctx.stroke();
    disc(p.x, p.y, 2.5, '#ffffff');
  }
  function drawFx(r, base) {
    r.fx.forEach(f => { ctx.globalAlpha = base * (1 - f.age / 0.45); ctx.fillStyle = f.color; ctx.fillRect(f.x - 4, f.y - 4, 8, 8); });
    ctx.globalAlpha = base;
  }
  function draw() {
    backdrop();
    if (mode === 'attract' && demo) {            // dimmed so the menu stays readable
      ctx.globalAlpha = 0.3; STAGES[demo.stage].draw(demo); drawFx(demo, 0.3); crosshair(demo.ptr); ctx.globalAlpha = 1;
      return;
    }
    if (mode !== 'play') return;
    const r = run;
    if (r.phase === 'play') STAGES[r.stage].draw(r);
    drawFx(r, 1);
    r.pops.forEach(p => { ctx.globalAlpha = 1 - p.age / 0.8; text(p.text, p.x, p.y - 60 - p.age * 70, 34, p.color, 'center', 800); });
    ctx.globalAlpha = 1;
    hud(r);
    if (r.phase === 'intro') intro(r);
    crosshair(r.ptr);
  }

  /* ---------- wiring ---------- */
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const scale = Math.min(w / W, h / H);
    view = { scale, ox: (w - W * scale) / 2, oy: (h - H * scale) / 2, dpr };
  }
  function place(e) { ptr.x = (e.clientX - view.ox) / view.scale; ptr.y = (e.clientY - view.oy) / view.scale; }
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', e => { idle = 0; if (bot === null) place(e); });
  window.addEventListener('pointerdown', e => {
    idle = 0; Snd.unlock();
    if (mode !== 'play' || bot !== null) return;
    place(e);
    if (run.phase === 'play') STAGES[run.stage].click(run, ptr.x, ptr.y);
  });
  window.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    if (mode !== 'tag' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-zA-Z]$/.test(e.key)) typeTag(e.key.toUpperCase());
    else if (e.key === 'Backspace') { e.preventDefault(); eraseTag(); }
    else if (e.key === 'Enter') saveTag();
  });
  $('attract').addEventListener('click', () => { if (mode === 'attract') start(); });
  $('save').addEventListener('click', () => { tag = ''; setMode('tag'); show('tagscreen'); renderTag(); });
  $('skip').addEventListener('click', toAttract);
  $('tag-del').addEventListener('click', eraseTag);
  $('tag-ok').addEventListener('click', saveTag);
  buildKeys(); bindOperator();
  Store.subscribe(() => { if (mode === 'attract') renderTop5(); });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    update(dt); draw();
    window.requestAnimationFrame(frame);
  }
  resize(); toAttract(); window.requestAnimationFrame(frame);
  if (bot !== null) setTimeout(start, 300);

  PR.game = { start, toAttract, state: () => ({ mode, stage: run ? run.stage : null, phase: run ? run.phase : null, score: run ? Math.round(run.score) : null, result }), step: (dt) => { update(dt); draw(); } };
})();
