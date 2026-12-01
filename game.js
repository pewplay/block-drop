// ================================================================
//  BLOCK DROP — PewPlay
//  @bg #0b1020
//  @accent #5ad1ff
//  @files art.js
//  Blocchi che cadono: completa le righe. Rotazione con "wall kick",
//  pezzo di riserva, anteprima di tre pezzi, ombra, tre modalità.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store } = PP;
  const A = PP.art;

  const GAME_ID = 'block-drop';
  const MODES = [
    { label: 'Marathon', desc: 'Endless, speed rises every 10 lines' },
    { label: 'Sprint', desc: 'Clear 40 lines as fast as you can' },
    { label: 'Ultra', desc: 'Best score in two minutes' },
  ];
  const COLS = 10, ROWS = 20;
  const SHAPES = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
  };
  const COLOR = { I: '#3fd0e8', O: '#f2c43a', T: '#a65ee0', S: '#4cc95a', Z: '#e8484a', J: '#3f74e8', L: '#f08a2e' };
  const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [0, 1]];

  let mode = 0;
  let grid, cur, queue, bag, hold, canHold, score, lines, level, timer, lockT, dropT, over, clearing, combo, b2b, best, startT, touch;
  let geo = {}, btns = {};

  function rot(cells, n, size) {
    let c = cells;
    for (let k = 0; k < n; k++) c = c.map(([x, y]) => [size - 1 - y, x]);
    return c;
  }
  function piece(t) {
    const size = t === 'I' ? 4 : t === 'O' ? 4 : 3;
    return { t, r: 0, x: t === 'O' ? 3 : 3, y: t === 'I' ? -1 : 0, size };
  }
  const cellsOf = p => rot(SHAPES[p.t], p.r, p.t === 'O' ? 4 : p.size).map(([x, y]) => (p.t === 'O' ? [x, y] : [x, y])).map(([x, y]) => [x + p.x, y + p.y]);
  function fits(p) { return cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !grid[y][x])); }
  function nextType() { if (!bag.length) bag = PP.shuffle(Object.keys(SHAPES)); return bag.pop(); }

  function start() {
    grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
    bag = []; queue = [nextType(), nextType(), nextType()];
    hold = null; canHold = true; score = 0; lines = 0; level = 1; timer = 0; over = false; clearing = null; combo = -1; b2b = false;
    spawn();
    store.set('played', store.get('played', 0) + 1);
  }
  function spawn() {
    cur = piece(queue.shift()); queue.push(nextType());
    dropT = 0; lockT = 0; canHold = true;
    if (!fits(cur)) gameOver(false);
  }
  const speed = () => Math.max(0.05, Math.pow(0.8 - (level - 1) * 0.007, level - 1));

  function move(dx, dy) {
    const p = { ...cur, x: cur.x + dx, y: cur.y + dy };
    if (fits(p)) { cur = p; if (dy === 0) lockT = Math.min(lockT, 0.25); return true; }
    return false;
  }
  function rotate(d) {
    if (cur.t === 'O') return;
    const r = (cur.r + d + 4) % 4;
    for (const [kx, ky] of KICKS) { const p = { ...cur, r, x: cur.x + kx, y: cur.y + ky }; if (fits(p)) { cur = p; lockT = Math.min(lockT, 0.25); sfx.tone(560, 0.03, 'sine', 0.05); return; } }
  }
  function hardDrop() {
    let n = 0; while (move(0, 1)) n++;
    score += n * 2;
    sfx.noise(0.06, 0.08, 1200);
    PP.shake = 3;
    lock();
  }
  function doHold() {
    if (!canHold) return;
    const t = cur.t;
    if (hold) { cur = piece(hold); } else { cur = piece(queue.shift()); queue.push(nextType()); }
    hold = t; canHold = false;
    sfx.tone(420, 0.05, 'triangle', 0.06);
  }
  function lock() {
    let top = false;
    for (const [x, y] of cellsOf(cur)) { if (y < 0) top = true; else grid[y][x] = cur.t; }
    if (top) return gameOver(false);
    sfx.tone(180, 0.04, 'square', 0.05);
    const full = [];
    for (let y = 0; y < ROWS; y++) if (grid[y].every(Boolean)) full.push(y);
    if (full.length) {
      const pts = [0, 100, 300, 500, 800][full.length] * level;
      const tetra = full.length === 4;
      const bonus = tetra && b2b ? pts / 2 : 0;
      b2b = tetra;
      combo++;
      score += pts + bonus + Math.max(0, combo) * 50 * level;
      lines += full.length;
      clearing = { rows: full, t: 0 };
      const label = ['', 'Single', 'Double', 'Triple', 'Quad!'][full.length];
      PP.floatText(`${label}${combo > 0 ? `  combo ${combo}` : ''}`, geo.fx + geo.fw / 2, geo.fy + full[0] * geo.c, tetra ? '#ffd166' : '#fff', tetra ? 26 : 18);
      sfx.tone(tetra ? 880 : 640, 0.12, 'triangle', 0.1);
      for (const y of full) PP.burst(geo.fx + geo.fw / 2, geo.fy + (y + 0.5) * geo.c, ['#fff', '#5ad1ff', '#ffd166'], 14, 260, 3, 0.6, 0);
      const nl = Math.floor(lines / 10) + 1;
      if (mode === 0 && nl > level) { level = nl; PP.floatText(`Level ${level}`, geo.fx + geo.fw / 2, geo.fy + geo.fh / 2, '#5ad1ff', 28); sfx.tone(990, 0.15, 'sine', 0.08); }
      if (mode === 1 && lines >= 40) { lines = 40; return gameOver(true); }
      return;                                   // il prossimo pezzo arriva dopo l'animazione
    }
    combo = -1;
    spawn();
  }
  function finishClear() {
    for (const y of clearing.rows) { grid.splice(y, 1); grid.unshift(new Array(COLS).fill(null)); }
    clearing = null;
  }
  function gameOver(win) {
    over = true;
    const key = `best-${mode}`, prev = store.get(key, null);
    let rec;
    if (mode === 1) { rec = win && (prev === null || timer < prev); if (rec) store.set(key, +timer.toFixed(2)); }
    else { rec = prev === null || score > prev; if (rec) store.set(key, score); }
    if (rec && (win || mode !== 1)) sfx.win(); else sfx.lose();
    PP.game.overDelay = 900;
    if (mode === 1) PP.result({ title: win ? (rec ? 'New best time!' : 'Sprint complete') : 'Topped out', score: win ? fmt(timer) : lines, label: win ? 'time' : 'lines', record: rec && prev !== null,
      stats: [{ label: 'Best', value: store.get(key, null) === null ? '–' : fmt(store.get(key)) }, { label: 'Score', value: score }] });
    else PP.result({ title: mode === 2 && timer >= 120 ? 'Time!' : 'Game over', score, record: rec && prev !== null, best: Math.max(prev || 0, score), stats: [{ label: 'Lines', value: lines }, { label: 'Level', value: level }] });
  }
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

  // ── GEOMETRIA ───────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, top = 50;
    const touchUI = touch && W < 700;
    const padB = touchUI ? 120 : 16;
    const c = Math.floor(Math.min((H - top - padB) / ROWS, (W - (W < 600 ? 150 : 360)) / COLS, 40));
    const fw = c * COLS, fh = c * ROWS;
    const fx = Math.round(W / 2 - fw / 2 + (W < 600 ? -36 : 0)), fy = top + Math.max(0, (H - top - padB - fh) / 2);
    geo = { W, H, c, fw, fh, fx, fy, touchUI, side: W >= 600 };
  }

  function block(ctx, x, y, s, col, alpha = 1) {
    ctx.save(); ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(x, y, x + s, y + s);
    g.addColorStop(0, A.shade(col, 0.25)); g.addColorStop(1, A.shade(col, -0.25));
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, s - 2, s - 2, s * 0.14); ctx.fill();
    // smusso: luce in alto a sinistra, ombra in basso a destra
    const b = Math.max(2, s * 0.13);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x + 2, y + 2); ctx.lineTo(x + s - 2, y + 2); ctx.lineTo(x + s - 2 - b, y + 2 + b); ctx.lineTo(x + 2 + b, y + 2 + b); ctx.lineTo(x + 2 + b, y + s - 2 - b); ctx.lineTo(x + 2, y + s - 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.moveTo(x + s - 2, y + 2); ctx.lineTo(x + s - 2, y + s - 2); ctx.lineTo(x + 2, y + s - 2); ctx.lineTo(x + 2 + b, y + s - 2 - b); ctx.lineTo(x + s - 2 - b, y + s - 2 - b); ctx.lineTo(x + s - 2 - b, y + 2 + b); ctx.closePath(); ctx.fill();
    // riflesso
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.ellipse(x + s * 0.38, y + s * 0.36, s * 0.18, s * 0.09, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function mini(ctx, t, cx, cy, s) {
    const cells = SHAPES[t];
    const minX = Math.min(...cells.map(c => c[0])), maxX = Math.max(...cells.map(c => c[0])), minY = Math.min(...cells.map(c => c[1])), maxY = Math.max(...cells.map(c => c[1]));
    const ox = cx - ((maxX - minX + 1) * s) / 2, oy = cy - ((maxY - minY + 1) * s) / 2;
    for (const [x, y] of cells) block(ctx, ox + (x - minX) * s, oy + (y - minY) * s, s, COLOR[t]);
  }
  function panel(ctx, x, y, w, h, title) {
    ctx.fillStyle = 'rgba(10,16,34,.75)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,255,.22)'; ctx.lineWidth = 1; ctx.stroke();
    PP.text(title, x + w / 2, y + 14, 10.5, 'rgba(160,200,255,.7)', 'center', 800);
  }

  function draw(ctx, W, H) {
    layout();
    // sfondo: notte profonda con nebbia luminosa
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0a1230'); bg.addColorStop(1, '#05070f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = A.pat(ctx, 'clouds', { seed: 3, scale: 2.5 }); ctx.translate(-PP.time * 6, 0); ctx.fillRect(PP.time * 6, 0, W, H); ctx.restore();
    A.glow(ctx, W * 0.2, H * 0.15, Math.max(W, H) * 0.5, '#2a5bff', 0.18);
    A.glow(ctx, W * 0.85, H * 0.9, Math.max(W, H) * 0.5, '#b03aff', 0.12);
    const { fx, fy, fw, fh, c } = geo;
    // campo: vetro scuro
    A.drop(ctx, 30, 10, 0.6, () => { ctx.fillStyle = 'rgba(8,12,28,.92)'; ctx.beginPath(); ctx.roundRect(fx - 6, fy - 6, fw + 12, fh + 12, 10); ctx.fill(); });
    ctx.strokeStyle = 'rgba(90,209,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(fx - 6, fy - 6, fw + 12, fh + 12, 10); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.04)'; ctx.lineWidth = 1;
    ctx.beginPath(); for (let x = 1; x < COLS; x++) { ctx.moveTo(fx + x * c + 0.5, fy); ctx.lineTo(fx + x * c + 0.5, fy + fh); } for (let y = 1; y < ROWS; y++) { ctx.moveTo(fx, fy + y * c + 0.5); ctx.lineTo(fx + fw, fy + y * c + 0.5); } ctx.stroke();
    if (grid) {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const t = grid[y][x]; if (!t) continue;
        const fade = clearing && clearing.rows.includes(y);
        block(ctx, fx + x * c, fy + y * c, c, fade ? '#ffffff' : COLOR[t], fade ? 1 - clearing.t * 2 : 1);
      }
      if (cur && !over && !clearing) {
        // ombra
        let g = { ...cur }; while (fits({ ...g, y: g.y + 1 })) g.y++;
        for (const [x, y] of cellsOf(g)) if (y >= 0) { ctx.strokeStyle = A.alpha(COLOR[cur.t], 0.55); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(fx + x * c + 3, fy + y * c + 3, c - 6, c - 6, 4); ctx.stroke(); }
        for (const [x, y] of cellsOf(cur)) if (y >= 0) block(ctx, fx + x * c, fy + y * c, c, COLOR[cur.t]);
      }
    }
    // pannelli
    const pw = geo.side ? Math.min(130, (W - fw) / 2 - 30) : 74, s = geo.side ? Math.min(22, pw / 5) : 13;
    const rx = fx + fw + 16, lx = geo.side ? fx - 16 - pw : rx;
    panel(ctx, rx, fy, pw, geo.side ? pw * 2.4 : 170, 'NEXT');
    if (queue) queue.forEach((t, i) => mini(ctx, t, rx + pw / 2, fy + 40 + i * (geo.side ? pw * 0.7 : 46), i ? s * 0.8 : s));
    const hy = geo.side ? fy : fy + 182;
    panel(ctx, lx, hy, pw, geo.side ? pw * 0.9 : 70, 'HOLD');
    if (hold) { ctx.save(); if (!canHold) ctx.globalAlpha = 0.4; mini(ctx, hold, lx + pw / 2, hy + (geo.side ? pw * 0.5 : 42), s); ctx.restore(); }
    btns.hold = { x: lx, y: hy, w: pw, h: geo.side ? pw * 0.9 : 70 };
    // statistiche
    const sy = geo.side ? fy + pw * 0.9 + 14 : hy + 82;
    const stats = mode === 1 ? [['TIME', fmt(timer || 0)], ['LINES', `${lines || 0}/40`], ['SCORE', score || 0]]
      : mode === 2 ? [['TIME', fmt(Math.max(0, 120 - (timer || 0)))], ['SCORE', score || 0], ['LINES', lines || 0]]
      : [['SCORE', score || 0], ['LEVEL', level || 1], ['LINES', lines || 0]];
    stats.forEach(([k, v], i) => {
      const y = sy + i * 50;
      panel(ctx, lx, y, pw, 44, k);
      PP.text(`${v}`, lx + pw / 2, y + 30, geo.side ? 17 : 13, '#fff', 'center', 850);
    });
    // comandi touch
    btns.touch = [];
    if (geo.touchUI && grid) {
      const by = H - 100, bw = (W - 50) / 5;
      [['⟲', 'rotL'], ['◀', 'left'], ['▼', 'down'], ['▶', 'right'], ['⟳', 'rot']].forEach(([lab, id], i) => {
        const b = A.button(ctx, 10 + i * (bw + 7.5), by, bw, 52, lab, { size: 22 });
        btns.touch.push({ ...b, id });
      });
      btns.touch.push({ ...A.button(ctx, 10, by + 58, W - 20, 36, 'Hard drop', { primary: true, color: '#5ad1ff', size: 14 }), id: 'hard' });
    }
    PP.drawFx();
    A.grain(ctx, W, H, 0.035);
  }

  // ── INPUT ───────────────────────────────────────
  let held = {}, das = 0, arr = 0, dir = 0;
  function keyDown(code, e) {
    if (!grid || over || clearing) return;
    if (e && e.repeat && code !== 'ArrowDown') return;
    if (code === 'ArrowLeft') { move(-1, 0); dir = -1; das = 0.16; }
    else if (code === 'ArrowRight') { move(1, 0); dir = 1; das = 0.16; }
    else if (code === 'ArrowDown') { if (move(0, 1)) score += 1; }
    else if (code === 'ArrowUp' || code === 'KeyX') rotate(1);
    else if (code === 'KeyZ' || code === 'ControlLeft') rotate(-1);
    else if (code === 'Space') hardDrop();
    else if (code === 'KeyC' || code === 'ShiftLeft') doHold();
    held[code] = true;
  }
  function keyUp(code) { held[code] = false; if ((code === 'ArrowLeft' && dir < 0) || (code === 'ArrowRight' && dir > 0)) dir = 0; }
  let sw = null;
  function pointerDown(p) {
    if (!grid || over) return;
    if (p.type === 'touch') touch = true;
    for (const b of btns.touch || []) if (A.hit(p, b)) {
      if (b.id === 'left') move(-1, 0); else if (b.id === 'right') move(1, 0); else if (b.id === 'down') { if (move(0, 1)) score++; } else if (b.id === 'rot') rotate(1); else if (b.id === 'rotL') rotate(-1); else if (b.id === 'hard') hardDrop();
      holdBtn = b.id; holdT = 0.25; return;
    }
    if (A.hit(p, btns.hold)) return doHold();
    sw = { x: p.x, y: p.y, cx: 0, t: PP.time, moved: false };
  }
  let holdBtn = null, holdT = 0;
  function pointerMove(p) {
    if (!sw || over || clearing) return;
    const dx = p.x - sw.x - sw.cx;
    if (Math.abs(dx) > geo.c * 0.9) { const s = Math.sign(dx); move(s, 0); sw.cx += s * geo.c * 0.9; sw.moved = true; }
    if (p.y - sw.y > geo.c * 2.5 && !sw.drop) { sw.drop = true; }
  }
  function pointerUp(p) {
    holdBtn = null;
    if (!sw) return;
    const s = sw; sw = null;
    if (over || clearing) return;
    if (s.drop && PP.time - s.t < 0.35) return hardDrop();
    if (s.drop) return;
    if (p.y - s.y < -geo.c * 2) return doHold();
    if (!s.moved && Math.hypot(p.x - s.x, p.y - s.y) < 12) rotate(p.x < PP.W / 3 ? -1 : 1);
  }

  function update(dt) {
    if (!grid || over) return;
    timer += dt;
    if (mode === 2 && timer >= 120) { timer = 120; return gameOver(true); }
    if (clearing) { clearing.t += dt; if (clearing.t >= 0.32) { finishClear(); spawn(); } return; }
    // ripetizione dei tasti e dei pulsanti tenuti premuti
    if (dir) { das -= dt; if (das <= 0) { das = 0.045; move(dir, 0); } }
    if (held.ArrowDown) { arr -= dt; if (arr <= 0) { arr = 0.04; if (move(0, 1)) score += 1; } }
    if (holdBtn && ['left', 'right', 'down'].includes(holdBtn)) { holdT -= dt; if (holdT <= 0) { holdT = 0.06; if (holdBtn === 'left') move(-1, 0); else if (holdBtn === 'right') move(1, 0); else if (move(0, 1)) score++; } }
    dropT += dt;
    if (dropT >= speed()) { dropT = 0; move(0, 1); }
    if (!fits({ ...cur, y: cur.y + 1 })) { lockT += dt; if (lockT > 0.5) lock(); } else lockT = 0;
  }

  // per gli screenshot: una piccola IA impila pezzi veri (niente griglie casuali)
  function bestPlacement() {
    let best = null, bv = -Infinity;
    for (let r = 0; r < 4; r++) for (let x = -2; x < COLS; x++) {
      let p = { ...cur, r, x, y: cur.y };
      if (!fits(p)) continue;
      while (fits({ ...p, y: p.y + 1 })) p.y++;
      const g = grid.map(row => row.slice());
      for (const [cx, cy] of cellsOf(p)) if (cy >= 0) g[cy][cx] = cur.t;
      let holes = 0, agg = 0, bump = 0, prev = -1, full = 0;
      for (let y = 0; y < ROWS; y++) if (g[y].every(Boolean)) full++;
      for (let cx = 0; cx < COLS; cx++) {
        let h = 0, seen = false;
        for (let y = 0; y < ROWS; y++) { if (g[y][cx]) { if (!seen) { h = ROWS - y; seen = true; } } else if (seen) holes++; }
        agg += h; if (prev >= 0) bump += Math.abs(h - prev); prev = h;
      }
      const v = -0.51 * agg + 0.76 * full - 0.36 * holes * 10 - 0.18 * bump + Math.random() * 0.3;
      if (v > bv) { bv = v; best = p; }
    }
    return best;
  }
  function demo(n) {
    start();
    const count = [0, 34, 70, 10][n];
    for (let k = 0; k < count && !over; k++) {
      const p = bestPlacement(); if (!p) break;
      cur = p; hardDrop();
      if (clearing) { finishClear(); spawn(); }
    }
    PP.clearFx(); PP.shake = 0;
    score = [0, 4200, 18650, 900][n] || score; lines = Math.max(lines, [0, 23, 61, 8][n]); level = Math.floor(lines / 10) + 1; timer = [0, 95, 240, 20][n];
    hold = n ? 'T' : null; cur.y = n === 2 ? 3 : 2;
  }

  function icon(c, S) {
    const bg = c.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, '#0a1230'); bg.addColorStop(1, '#05070f');
    c.fillStyle = bg; c.fillRect(0, 0, S, S);
    A.glow(c, S * 0.3, S * 0.2, S * 0.7, '#2a5bff', 0.3);
    const s = S / 6.5;
    const cells = [[0, 4, 'J'], [1, 4, 'J'], [2, 4, 'J'], [0, 3, 'J'], [3, 4, 'S'], [4, 4, 'S'], [4, 3, 'S'], [5, 3, 'S'], [3, 3, 'O'], [3, 2, 'O'], [2, 3, 'O'], [2, 2, 'O'], [5, 4, 'L'], [1, 1, 'T'], [2, 1, 'T'], [3, 1, 'T'], [2, 0, 'T']];
    for (const [x, y, t] of cells) block(c, S * 0.06 + x * s, S * 0.12 + y * s, s, COLOR[t]);
  }

  PP.run({
    id: GAME_ID,
    title: 'Block Drop',
    intro: 'Rotate and drop the falling blocks to complete full rows.\nClear four rows at once for the biggest bonus.',
    stats: () => {
      const b = store.get(`best-${mode}`, null);
      return [{ label: mode === 1 ? 'Best time' : 'Best', value: b === null ? '–' : mode === 1 ? fmt(b) : b, hi: true }, { label: 'Games', value: store.get('played', 0) }];
    },
    choices: () => [{ label: 'Mode', style: 'cards', value: mode, options: MODES, onChange: i => { mode = i; store.set('mode', i); PP.showMain(); } }],
    pauseText: () => `${score} points · ${lines} lines`,
    init() { mode = store.get('mode', 0); touch = 'ontouchstart' in window; },
    start, update, draw, keyDown, keyUp, pointerDown, pointerMove, pointerUp, demo, icon,
  });
})();
