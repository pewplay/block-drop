// ================================================================
//  BLOCK DROP — PewPlay
//  Blocchi che cadono: completa le righe. Rotazione con spinta dai
//  bordi, pezzo di riserva, anteprima di tre pezzi, ombra, tre modi.
//  Campo piatto e pulito, tema chiaro/scuro del sito.
// ================================================================
(function () {
  'use strict';
  const { sfx, store } = PP;

  const GAME_ID = 'block-drop';
  PP.id = GAME_ID;   // prefisso dei salvataggi già prima di PP.run
  const MODES = ['Marathon', 'Sprint', 'Ultra'];
  const COLS = 10, ROWS = 20;
  const SHAPES = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
  };
  const COLOR = { I: '#16b3c9', O: '#f2b632', T: '#8b5cf6', S: '#22a95b', Z: '#e5484d', J: '#2f6fe4', L: '#f08a2e' };
  const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [0, 1]];

  // colori che cambiano con il tema del sito (chiaro / scuro)
  const THEMES = {
    dark: {
      bg: '#0a0a0f', well: '#14141d', wellEdge: '#2c2c3b', grid: 'rgba(255,255,255,.045)', panel: '#14141d', panelEdge: '#252532',
      label: '#8e8ea3', value: '#f2f2f7', btn: '#1c1c27', btnEdge: '#2c2c3b', btnText: '#f2f2f7', gap: '#14141d', flash: '#ffffff', big: '#f2b632',
    },
    light: {
      bg: '#f7f7fa', well: '#ffffff', wellEdge: '#d6d5df', grid: 'rgba(22,22,34,.055)', panel: '#ffffff', panelEdge: '#e2e1e8',
      label: '#6e6e82', value: '#161622', btn: '#ffffff', btnEdge: '#d6d5df', btnText: '#161622', gap: '#ffffff', flash: '#d9d2fb', big: '#6a4af0',
    },
  };
  let COL = THEMES.dark;
  function applyTheme() {
    const t = (window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark';
    COL = THEMES[t] || THEMES.dark;
  }

  let mode = 0;
  let grid, cur, queue, bag, hold, canHold, score, lines, level, timer, lockT, dropT, over, clearing, combo, b2b, touch;
  let geo = {}, btns = { pad: [], hold: null };

  function rot(cells, n, size) {
    let c = cells;
    for (let k = 0; k < n; k++) c = c.map(([x, y]) => [size - 1 - y, x]);
    return c;
  }
  function piece(t) { return { t, r: 0, x: 3, y: t === 'I' ? -1 : 0, size: t === 'I' || t === 'O' ? 4 : 3 }; }
  const cellsOf = p => rot(SHAPES[p.t], p.r, p.size).map(([x, y]) => [x + p.x, y + p.y]);
  function fits(p) { return cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !grid[y][x])); }
  function nextType() { if (!bag.length) bag = PP.shuffle(Object.keys(SHAPES)); return bag.pop(); }

  function start() {
    grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
    bag = []; queue = [nextType(), nextType(), nextType()];
    hold = null; canHold = true; score = 0; lines = 0; level = 1; timer = 0; over = false; clearing = null; combo = -1; b2b = false;
    held = {}; dir = 0; padHeld = null;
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
  function softDrop() { if (move(0, 1)) { score += 1; dropT = 0; } }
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
    hold = t; canHold = false; dropT = 0; lockT = 0;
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
      const quad = full.length === 4;
      const bonus = quad && b2b ? pts / 2 : 0;
      b2b = quad;
      combo++;
      score += pts + bonus + Math.max(0, combo) * 50 * level;
      lines += full.length;
      clearing = { rows: full, t: 0 };
      const label = ['', 'Single', 'Double', 'Triple', 'Quad!'][full.length];
      PP.floatText(`${label}${combo > 0 ? `  combo ${combo}` : ''}`, geo.fx + geo.fw / 2, geo.fy + full[0] * geo.c, quad ? COL.big : COL.value, quad ? 26 : 18);
      sfx.tone(quad ? 880 : 640, 0.12, 'triangle', 0.1);
      for (const y of full) PP.burst(geo.fx + geo.fw / 2, geo.fy + (y + 0.5) * geo.c, ['#16b3c9', '#f2b632', '#8b5cf6'], 12, 240, 3, 0.55, 0);
      const nl = Math.floor(lines / 10) + 1;
      if (mode === 0 && nl > level) { level = nl; PP.floatText(`Level ${level}`, geo.fx + geo.fw / 2, geo.fy + geo.fh / 2, COL.big, 28); sfx.tone(990, 0.15, 'sine', 0.08); }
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
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const num = n => Number(n).toLocaleString('en-US');
  function gameOver(win) {
    over = true; padHeld = null;
    const key = `best-${mode}`, prev = store.get(key, null);
    let rec = false;
    if (mode === 1) { rec = win && (prev === null || timer < prev); if (rec) store.set(key, +timer.toFixed(2)); }
    else { rec = score > 0 && (prev === null || score > prev); if (rec) store.set(key, score); }
    if (win || (rec && prev !== null)) sfx.win(); else sfx.lose();
    if (mode === 1) {
      const best = store.get(key, null);
      if (win) PP.over(rec && prev !== null ? 'New best time' : 'Sprint complete', `40 lines in ${fmt(timer)}\nBest ${fmt(best)} · ${num(score)} points`, 900);
      else PP.over('Topped out', `${lines} of 40 lines in ${fmt(timer)}${best !== null ? `\nBest time ${fmt(best)}` : ''}`, 900);
    } else {
      const best = Math.max(prev || 0, score);
      const eyebrow = rec && prev !== null ? 'New record' : mode === 2 && win ? 'Time is up' : 'Game over';
      PP.over(eyebrow, `${MODES[mode]} · ${num(score)} points\n${lines} lines · level ${level} · best ${num(best)}`, 900);
    }
  }

  // ── GEOMETRIA ───────────────────────────────────
  // wide: riserva + punti a sinistra, prossimi a destra
  // tall: telefono in verticale, colonna a destra e pulsanti sotto
  // flat: telefono in orizzontale, pulsanti a sinistra e pannelli a destra
  function layout() {
    const W = PP.W, H = PP.H;
    const pad = touch && W < 1000;
    let kind = W >= 600 && !(pad && W < H) ? (pad ? 'flat' : 'wide') : 'tall';
    if (kind === 'flat' && W < 700) kind = 'tall';
    let c, fx, fy;
    if (kind === 'tall') {
      const top = 62, bot = pad ? 128 : 16;
      c = Math.floor(Math.min((H - top - bot) / ROWS, (W - 24 - 104) / COLS, 40));
      fx = Math.round(Math.max(12, (W - (c * COLS + 104)) / 2)); fy = top + Math.max(0, Math.floor((H - top - bot - c * ROWS) / 2));
    } else {
      const top = 16, bot = 16;
      c = Math.floor(Math.min((H - top - bot) / ROWS, (W - (kind === 'flat' ? 520 : 360)) / COLS, 40));
      fx = Math.round(W / 2 - c * COLS / 2 + (kind === 'flat' ? 20 : 0)); fy = top + Math.max(0, Math.floor((H - top - bot - c * ROWS) / 2));
    }
    geo = { W, H, c, fw: c * COLS, fh: c * ROWS, fx, fy, kind, pad };
  }

  function block(ctx, x, y, s, col, alpha) {
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    const g = Math.max(1, Math.round(s * 0.06));
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x + g, y + g, s - 2 * g, s - 2 * g, s * 0.16); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.roundRect(x + g, y + g, s - 2 * g, Math.max(2, s * 0.18), [s * 0.16, s * 0.16, 0, 0]); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function mini(ctx, t, cx, cy, s, alpha) {
    const cells = SHAPES[t];
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const ox = cx - ((maxX - minX + 1) * s) / 2, oy = cy - ((maxY - minY + 1) * s) / 2;
    for (const [x, y] of cells) block(ctx, ox + (x - minX) * s, oy + (y - minY) * s, s, COLOR[t], alpha);
  }
  function box(ctx, x, y, w, h, title) {
    ctx.fillStyle = COL.panel; ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = COL.panelEdge; ctx.lineWidth = 1; ctx.stroke();
    if (title) PP.text(title, x + w / 2, y + 14, 11, COL.label, 'center', 700);
  }
  function glyph(ctx, id, cx, cy, r) {
    ctx.fillStyle = COL.btnText; ctx.strokeStyle = COL.btnText; ctx.lineWidth = Math.max(2, r * 0.22); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (id === 'left') { ctx.moveTo(cx + r * 0.5, cy - r * 0.7); ctx.lineTo(cx - r * 0.6, cy); ctx.lineTo(cx + r * 0.5, cy + r * 0.7); ctx.closePath(); ctx.fill(); }
    else if (id === 'right') { ctx.moveTo(cx - r * 0.5, cy - r * 0.7); ctx.lineTo(cx + r * 0.6, cy); ctx.lineTo(cx - r * 0.5, cy + r * 0.7); ctx.closePath(); ctx.fill(); }
    else if (id === 'down') { ctx.moveTo(cx - r * 0.7, cy - r * 0.5); ctx.lineTo(cx, cy + r * 0.6); ctx.lineTo(cx + r * 0.7, cy - r * 0.5); ctx.closePath(); ctx.fill(); }
    else if (id === 'rot' || id === 'rotL') {
      const k = id === 'rot' ? -1 : 1;
      ctx.arc(cx, cy, r * 0.62, k > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15, k > 0 ? Math.PI * 0.6 : Math.PI * 0.4 , k < 0); ctx.stroke();
      const a = k > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15, ex = cx + Math.cos(a) * r * 0.62, ey = cy + Math.sin(a) * r * 0.62;
      ctx.beginPath(); ctx.moveTo(ex - k * r * 0.42, ey - r * 0.02); ctx.lineTo(ex + k * r * 0.12, ey + r * 0.42); ctx.lineTo(ex + k * r * 0.3, ey - r * 0.2); ctx.closePath(); ctx.fill();
    }
  }
  function padBtn(ctx, b) {
    const on = padHeld === b.id;
    ctx.fillStyle = b.id === 'hard' ? '#6a4af0' : on ? COL.btnEdge : COL.btn; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
    if (b.id !== 'hard') { ctx.strokeStyle = COL.btnEdge; ctx.lineWidth = 1; ctx.stroke(); }
    if (b.id === 'hard') PP.text('Drop', b.x + b.w / 2, b.y + b.h / 2, 15, '#ffffff', 'center', 700);
    else if (b.id === 'hold') PP.text('Hold', b.x + b.w / 2, b.y + b.h / 2, 15, COL.btnText, 'center', 700);
    else glyph(ctx, b.id, b.x + b.w / 2, b.y + b.h / 2, Math.min(b.w, b.h) * 0.28);
  }

  function stats() {
    return mode === 1 ? [['Time', fmt(timer || 0)], ['Lines', `${lines || 0}/40`], ['Score', num(score || 0)]]
      : mode === 2 ? [['Time left', fmt(Math.max(0, 120 - (timer || 0)))], ['Score', num(score || 0)], ['Lines', lines || 0]]
      : [['Score', num(score || 0)], ['Level', level || 1], ['Lines', lines || 0]];
  }

  function draw(ctx, W, H) {
    layout();
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    const { fx, fy, fw, fh, c, kind } = geo;
    ctx.fillStyle = COL.well; ctx.beginPath(); ctx.roundRect(fx - 4, fy - 4, fw + 8, fh + 8, 10); ctx.fill();
    ctx.strokeStyle = COL.wellEdge; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1;
    ctx.beginPath(); for (let x = 1; x < COLS; x++) { ctx.moveTo(fx + x * c + 0.5, fy); ctx.lineTo(fx + x * c + 0.5, fy + fh); } for (let y = 1; y < ROWS; y++) { ctx.moveTo(fx, fy + y * c + 0.5); ctx.lineTo(fx + fw, fy + y * c + 0.5); } ctx.stroke();
    if (grid) {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const t = grid[y][x]; if (!t) continue;
        const fade = clearing && clearing.rows.includes(y);
        block(ctx, fx + x * c, fy + y * c, c, fade ? COL.flash : COLOR[t], fade ? Math.max(0, 1 - clearing.t * 3) : 1);
      }
      if (cur && !over && !clearing) {
        let g = { ...cur }; while (fits({ ...g, y: g.y + 1 })) g.y++;
        ctx.strokeStyle = COLOR[cur.t]; ctx.lineWidth = 2; ctx.globalAlpha = 0.6;
        for (const [x, y] of cellsOf(g)) if (y >= 0) { ctx.beginPath(); ctx.roundRect(fx + x * c + 3, fy + y * c + 3, c - 6, c - 6, c * 0.14); ctx.stroke(); }
        ctx.globalAlpha = 1;
        for (const [x, y] of cellsOf(cur)) if (y >= 0) block(ctx, fx + x * c, fy + y * c, c, COLOR[cur.t]);
      }
    }

    // pannelli: prossimi, riserva, punti
    const st = stats();
    if (kind === 'wide') {
      const pw = Math.min(130, (W - fw) / 2 - 30), s = Math.min(22, pw / 5.2);
      const rx = fx + fw + 18, lx = fx - 18 - pw;
      box(ctx, rx, fy, pw, pw * 2.3, 'Next');
      if (queue) queue.forEach((t, i) => mini(ctx, t, rx + pw / 2, fy + 50 + i * pw * 0.68, i ? s * 0.8 : s));
      const hh = pw * 0.85;
      box(ctx, lx, fy, pw, hh, 'Hold');
      if (hold) mini(ctx, hold, lx + pw / 2, fy + hh / 2 + 8, s, canHold ? 1 : 0.4);
      btns.hold = { x: lx, y: fy, w: pw, h: hh };
      st.forEach(([k, v], i) => { const y = fy + hh + 14 + i * 64; box(ctx, lx, y, pw, 56, k); PP.text(`${v}`, lx + pw / 2, y + 36, 19, COL.value, 'center', 800); });
    } else {
      // colonna compatta a destra del campo (tall) o due colonne a destra (flat)
      const pw = kind === 'tall' ? 92 : Math.min(120, (W - fx - fw - 40) / 2), s = kind === 'tall' ? 13 : Math.min(18, pw / 5.5);
      const rx = fx + fw + 12;
      const nh = kind === 'tall' ? 150 : Math.min(fh, pw * 2.2);
      box(ctx, rx, fy, pw, nh, 'Next');
      if (queue) queue.forEach((t, i) => mini(ctx, t, rx + pw / 2, fy + 44 + i * (nh - 50) / 3, i ? s * 0.8 : s));
      const hx = kind === 'tall' ? rx : rx + pw + 10, hy = kind === 'tall' ? fy + nh + 10 : (hx + pw > W - 112 ? Math.max(fy, 62) : fy), hh = kind === 'tall' ? 74 : pw * 0.85;
      box(ctx, hx, hy, pw, hh, 'Hold');
      if (hold) mini(ctx, hold, hx + pw / 2, hy + hh / 2 + 8, s, canHold ? 1 : 0.4);
      btns.hold = { x: hx, y: hy, w: pw, h: hh };
      st.forEach(([k, v], i) => { const y = hy + hh + 10 + i * 52; box(ctx, hx, y, pw, 46, k); PP.text(`${v}`, hx + pw / 2, y + 30, kind === 'tall' ? 15 : 16, COL.value, 'center', 800); });
    }

    // pulsanti per il touch
    btns.pad = [];
    if (geo.pad && grid) {
      if (kind === 'tall') {
        const by = H - 120 - Math.max(0, (H - fy - fh - 128) / 2) * 0, bw = (W - 24 - 4 * 8) / 5;
        ['rotL', 'left', 'down', 'right', 'rot'].forEach((id, i) => btns.pad.push({ id, x: 12 + i * (bw + 8), y: by, w: bw, h: 54 }));
        const hw = (W - 24 - 8) / 2;
        btns.pad.push({ id: 'hold', x: 12, y: by + 62, w: hw * 0.6, h: 46 });
        btns.pad.push({ id: 'hard', x: 12 + hw * 0.6 + 8, y: by + 62, w: W - 24 - hw * 0.6 - 8, h: 46 });
      } else {
        const L = fx - 24, bw = Math.min(76, (L - 24 - 16) / 3), x0 = Math.max(12, (fx - 4 - (bw * 3 + 16)) / 2), bh = Math.min(64, (H - 40) / 4);
        const y0 = H - 16 - bh * 3 - 16 - 0;
        ['rotL', 'hold', 'rot'].forEach((id, i) => btns.pad.push({ id, x: x0 + i * (bw + 8), y: y0, w: bw, h: bh }));
        ['left', 'down', 'right'].forEach((id, i) => btns.pad.push({ id, x: x0 + i * (bw + 8), y: y0 + bh + 8, w: bw, h: bh }));
        btns.pad.push({ id: 'hard', x: x0, y: y0 + 2 * (bh + 8), w: bw * 3 + 16, h: bh });
      }
      for (const b of btns.pad) padBtn(ctx, b);
    }
    PP.drawFx();
  }

  // ── INPUT ───────────────────────────────────────
  let held = {}, das = 0, arr = 0, dir = 0, padHeld = null, padT = 0, sw = null;
  const busy = () => !grid || over || clearing;
  function keyDown(code, e) {
    if (busy()) return;
    if (e && e.repeat && code !== 'ArrowDown') return;
    if (code === 'ArrowLeft' || code === 'KeyA') { move(-1, 0); dir = -1; das = 0.16; }
    else if (code === 'ArrowRight' || code === 'KeyD') { move(1, 0); dir = 1; das = 0.16; }
    else if (code === 'ArrowDown' || code === 'KeyS') { softDrop(); arr = 0.12; }
    else if (code === 'ArrowUp' || code === 'KeyX' || code === 'KeyW') rotate(1);
    else if (code === 'KeyZ' || code === 'ControlLeft') rotate(-1);
    else if (code === 'Space') hardDrop();
    else if (code === 'KeyC' || code === 'ShiftLeft' || code === 'ShiftRight') doHold();
    held[code] = true;
  }
  function keyUp(code) {
    held[code] = false;
    if (((code === 'ArrowLeft' || code === 'KeyA') && dir < 0) || ((code === 'ArrowRight' || code === 'KeyD') && dir > 0)) dir = 0;
  }
  const hit = (p, b) => b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  function pressPad(id) {
    if (id === 'left') move(-1, 0); else if (id === 'right') move(1, 0); else if (id === 'down') softDrop();
    else if (id === 'rot') rotate(1); else if (id === 'rotL') rotate(-1); else if (id === 'hard') hardDrop(); else if (id === 'hold') doHold();
  }
  function pointerDown(p) {
    if (p.type === 'touch' && !touch) touch = true;
    if (busy()) return;
    for (const b of btns.pad) if (hit(p, b)) { pressPad(b.id); padHeld = b.id; padT = 0.22; return; }
    if (hit(p, btns.hold)) return doHold();
    sw = { x: p.x, y: p.y, cx: 0, t: PP.time, moved: false, drop: false };
  }
  function pointerMove(p) {
    if (!sw || busy()) return;
    const dx = p.x - sw.x - sw.cx, step = Math.max(18, geo.c * 0.9);
    if (Math.abs(dx) > step) { const s = Math.sign(dx); move(s, 0); sw.cx += s * step; sw.moved = true; }
    if (p.y - sw.y > geo.c * 2.5) sw.drop = true;
  }
  function pointerUp(p) {
    padHeld = null;
    if (!sw) return;
    const s = sw; sw = null;
    if (busy()) return;
    if (s.drop && PP.time - s.t < 0.4) return hardDrop();
    if (s.drop) return;
    if (!s.moved && p.y - s.y < -geo.c * 2) return doHold();
    if (!s.moved && Math.hypot(p.x - s.x, p.y - s.y) < 14) rotate(p.x < geo.fx + geo.fw * 0.3 ? -1 : 1);
  }

  function update(dt) {
    if (!grid || over) return;
    timer += dt;
    if (mode === 2 && timer >= 120) { timer = 120; return gameOver(true); }
    if (clearing) { clearing.t += dt; if (clearing.t >= 0.32) { finishClear(); spawn(); } return; }
    // ripetizione dei tasti e dei pulsanti tenuti premuti
    if (dir) { das -= dt; if (das <= 0) { das = 0.045; move(dir, 0); } }
    if (held.ArrowDown || held.KeyS) { arr -= dt; if (arr <= 0) { arr = 0.04; softDrop(); } }
    if (padHeld === 'left' || padHeld === 'right' || padHeld === 'down') { padT -= dt; if (padT <= 0) { padT = 0.06; pressPad(padHeld); } }
    dropT += dt;
    if (dropT >= speed()) { dropT = 0; move(0, 1); }
    if (!fits({ ...cur, y: cur.y + 1 })) { lockT += dt; if (lockT > 0.5) lock(); } else lockT = 0;
  }

  // per gli screenshot: una piccola IA impila pezzi veri (niente griglie casuali)
  function bestPlacement() {
    let best = null, bv = -Infinity;
    for (let r = 0; r < 4; r++) for (let x = -2; x < COLS; x++) {
      const p = { ...cur, r, x, y: cur.y };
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
      const v = -0.51 * agg + 0.76 * full - 3.6 * holes - 0.18 * bump + Math.random() * 0.3;
      if (v > bv) { bv = v; best = p; }
    }
    return best;
  }
  function demo(n) {
    const count = [0, 34, 70, 10][n] || 0;
    for (let k = 0; k < count && !over; k++) {
      const p = bestPlacement(); if (!p) break;
      cur = p; hardDrop();
      if (clearing) { finishClear(); spawn(); }
    }
    PP.clearFx(); PP.shake = 0;
    score = [0, 4200, 18650, 900][n] || score; lines = Math.max(lines, [0, 23, 61, 8][n] || 0); if (mode === 1) lines = Math.min(lines, 34); level = mode === 0 ? Math.floor(lines / 10) + 1 : 1; timer = [0, 95, 240, 20][n] || 0;
    hold = n ? 'T' : null; cur.y = n === 2 ? 3 : 2;
  }

  // ── SCHERMATA INIZIALE ───────────────────────────
  const recordEl = document.getElementById('record');
  function paintMenu() {
    const parts = [];
    const m = store.get('best-0', null), s = store.get('best-1', null), u = store.get('best-2', null);
    if (m) parts.push(`Marathon best ${num(m)}`);
    if (s) parts.push(`Sprint best ${fmt(s)}`);
    if (u) parts.push(`Ultra best ${num(u)}`);
    recordEl.textContent = parts.join(' · ');
  }
  [['btn-marathon', 0], ['btn-sprint', 1], ['btn-ultra', 2]].forEach(([id, m]) => {
    document.getElementById(id).addEventListener('click', e => { e.currentTarget.blur(); PP.start({ mode: m }); });
  });

  window.addEventListener('pewplay-theme', applyTheme);
  applyTheme();

  const game = {
    id: GAME_ID,
    lastOpts: { mode: 0 },
    menu() { grid = null; paintMenu(); },
    pauseText: () => `${MODES[mode]} · ${num(score)} points · ${lines} lines`,
    init() { touch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches); },
    start(opts) { if (opts && opts.mode !== undefined) { mode = opts.mode; game.lastOpts = opts; store.set('mode', mode); } start(); },
    update, draw, keyDown, keyUp, pointerDown, pointerMove, pointerUp, demo,
  };
  PP.run(game);
})();
