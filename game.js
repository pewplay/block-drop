// ================================================================
//  BLOCK DROP — PewPlay
//  Blocchi che cadono: completa le righe. Rotazione con spinta dai
//  bordi, pezzo di riserva, anteprima, ombra.
//  Da soli: Marathon, Sprint, Ultra.
//  Versus: due pozzi affiancati, le righe fatte (2+ insieme) mandano
//  righe-spazzatura all'avversario; contro il computer, in due sullo
//  stesso dispositivo oppure online (modulo comune multiplayer/: ognuno
//  simula il proprio pozzo, l'host decide inizio e fine dei round).
//  Zero-bar HUD: mode panel top-left, big scoreboard top-centre, red
//  fullscreen + pause/sound top-right (also in the menu), mini ping
//  bottom-left (online only). Warm cream + teal/coral identity, deep
//  teal in the dark theme. Touch pad ghost-semitransparent at rest.
// ================================================================
(function () {
  'use strict';
  const { clamp, randInt, sfx, store } = PP;

  const GAME_ID = 'block-drop';
  PP.id = GAME_ID;   // prefisso dei salvataggi già prima di PP.run
  const MODES = ['Marathon', 'Sprint', 'Ultra'];
  const LEVELS = ['Easy', 'Normal', 'Hard'];
  const COLS = 10, ROWS = 20;
  const SHAPES = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
  };
  const TYPES = Object.keys(SHAPES);
  const COLOR = { I: '#16b3c9', O: '#f2b632', T: '#e05299', S: '#22a95b', Z: '#e5484d', J: '#2f6fe4', L: '#f08a2e' };
  const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [0, 1]];

  // colori che cambiano con il tema del sito (chiaro / scuro)
  const THEMES = {
    dark: {
      bg: '#0d2b33', bg2: '#10363f', well: '#123a44', wellEdge: '#2a5a66', grid: 'rgba(255,255,255,.05)', panel: '#123a44', panelEdge: '#2a5a66',
      label: '#a8c8c4', value: '#f4fbfa', btn: '#174854', btnEdge: '#2a5a66', btnOn: '#1f6070', btnText: '#f4fbfa', flash: '#fff3c4', big: '#ffb340',
      text: '#f4fbfa', muted: '#a8c8c4', chip: '#174854', chipLine: '#2a5a66', garbage: '#6f8a8d', warn: '#ff6b6f', dim: 'rgba(13,43,51,.62)',
      dot: ['#3ccf7e', '#5aa6ff'], dotFill: ['#3ccf7e', '#5aa6ff'], onDot: '#0d2b33', pingG: '#3ccf8e', pingY: '#e6b422', pingR: '#ff6b6f',
      deco: 'rgba(255,255,255,.05)',
    },
    light: {
      bg: '#fdf3df', bg2: '#fbe8c8', well: '#fffaf0', wellEdge: '#d8c9a8', grid: 'rgba(33,50,58,.06)', panel: '#fffaf0', panelEdge: '#e3d5b8',
      label: '#7a6a4f', value: '#21323a', btn: '#fffaf0', btnEdge: '#d8c9a8', btnOn: '#f3e2bc', btnText: '#21323a', flash: '#ffe9a8', big: '#d94f30',
      text: '#21323a', muted: '#7a6a4f', chip: '#fffaf0', chipLine: '#d8c9a8', garbage: '#9a8f7a', warn: '#c22f33', dim: 'rgba(253,243,223,.62)',
      dot: ['#1d8a4c', '#1f63c7'], dotFill: ['#17733f', '#1f63c7'], onDot: '#ffffff', pingG: '#16794f', pingY: '#8a6100', pingR: '#c22f33',
      deco: 'rgba(14,124,134,.07)',
    },
  };
  let COL = THEMES.dark;
  function applyTheme() {
    const t = (window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark';
    COL = THEMES[t] || THEMES.dark;
  }

  // che cosa si sta giocando: 'solo' | 'cpu' | 'duo' | 'online'
  let play = 'solo';
  let mode = 0;              // da soli: 0 Marathon, 1 Sprint, 2 Ultra
  let level = 1;             // computer: 0 Easy, 1 Normal, 2 Hard
  let solo = null;           // il pozzo da soli
  let timer = 0;             // da soli: tempo della partita

  // ════════════════════════════════════════════════
  //  POZZO (uno da soli, due nel versus)
  // ════════════════════════════════════════════════
  const emptyRow = () => new Array(COLS).fill(null);
  function rot(cells, n, size) {
    let c = cells;
    for (let k = 0; k < n; k++) c = c.map(([x, y]) => [size - 1 - y, x]);
    return c;
  }
  function piece(t) { return { t, r: 0, x: 3, y: t === 'I' ? -1 : 0, size: t === 'I' || t === 'O' ? 4 : 3 }; }
  const cellsOf = p => rot(SHAPES[p.t], p.r, p.size).map(([x, y]) => [x + p.x, y + p.y]);
  function fits(b, p) { return cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !b.grid[y][x])); }
  function nextType(b) { if (!b.bag.length) b.bag = PP.shuffle(TYPES.slice()); return b.bag.pop(); }

  function newBoard(idx) {
    const b = {
      idx, grid: Array.from({ length: ROWS }, emptyRow), bag: [], queue: [], hold: null, canHold: true, cur: null, pid: 0,
      score: 0, lines: 0, level: 1, dropT: 0, lockT: 0, clearing: null, combo: -1, b2b: false,
      dead: false, deadT: 0, sent: 0, pending: [], inp: { dir: 0, das: 0, soft: false, arr: 0 }, ai: null, hitT: 0,
    };
    b.queue = [nextType(b), nextType(b), nextType(b)];
    return b;
  }
  // pozzo dell'avversario online: si disegna dallo stato che arriva
  function mirrorBoard() { const b = newBoard(1); b.queue = []; b.remote = true; return b; }

  function spawn(b) {
    b.cur = piece(b.queue.shift()); b.queue.push(nextType(b));
    b.dropT = 0; b.lockT = 0; b.canHold = true; b.pid++;
    if (!fits(b, b.cur)) topOut(b);
  }
  const speedOf = lv => Math.max(0.05, Math.pow(0.8 - (lv - 1) * 0.007, lv - 1));

  function move(b, dx, dy) {
    const p = { ...b.cur, x: b.cur.x + dx, y: b.cur.y + dy };
    if (fits(b, p)) { b.cur = p; if (dy === 0) b.lockT = Math.min(b.lockT, 0.25); return true; }
    return false;
  }
  function rotate(b, d) {
    if (b.cur.t === 'O') return;
    const r = (b.cur.r + d + 4) % 4;
    for (const [kx, ky] of KICKS) {
      const p = { ...b.cur, r, x: b.cur.x + kx, y: b.cur.y + ky };
      if (fits(b, p)) { b.cur = p; b.lockT = Math.min(b.lockT, 0.25); if (audible(b)) sfx.tone(560, 0.03, 'sine', 0.05); return; }
    }
  }
  function softDrop(b) { if (move(b, 0, 1)) { b.score += 1; b.dropT = 0; } }
  function hardDrop(b) {
    let n = 0; while (move(b, 0, 1)) n++;
    b.score += n * 2;
    if (audible(b)) { sfx.noise(0.06, 0.08, 1200); PP.shake = Math.max(PP.shake, 3); }
    lock(b);
  }
  function doHold(b) {
    if (!b.canHold) return;
    const t = b.cur.t;
    if (b.hold) b.cur = piece(b.hold); else { b.cur = piece(b.queue.shift()); b.queue.push(nextType(b)); }
    b.hold = t; b.canHold = false; b.dropT = 0; b.lockT = 0; b.pid++;
    if (audible(b)) sfx.tone(420, 0.05, 'triangle', 0.06);
    if (!fits(b, b.cur)) topOut(b);
  }
  // suoni: del mio pozzo (contro il computer e online) o di tutti e due (in due sullo stesso dispositivo)
  const audible = b => play === 'solo' || play === 'duo' || b.idx === 0;

  function lock(b) {
    let top = false;
    for (const [x, y] of cellsOf(b.cur)) { if (y < 0) top = true; else b.grid[y][x] = b.cur.t; }
    if (top) return topOut(b);
    if (audible(b)) sfx.tone(180, 0.04, 'square', 0.05);
    const full = [];
    for (let y = 0; y < ROWS; y++) if (b.grid[y].every(Boolean)) full.push(y);
    const g = bgeo(b.idx);
    if (full.length) {
      const n = full.length, quad = n === 4;
      const pts = [0, 100, 300, 500, 800][n] * b.level;
      const backToBack = quad && b.b2b;
      b.b2b = quad;
      b.combo++;
      b.score += pts + (backToBack ? pts / 2 : 0) + Math.max(0, b.combo) * 50 * b.level;
      b.lines += n;
      b.clearing = { rows: full, t: 0 };
      const label = ['', 'Single', 'Double', 'Triple', 'Quad!'][n];
      if (g) {
        PP.floatText(`${label}${b.combo > 0 ? `  combo ${b.combo}` : ''}`, g.fx + g.fw / 2, g.fy + full[0] * g.c, quad ? COL.big : COL.value, Math.round((quad ? 26 : 18) * Math.min(1, g.c / 24) + 4));
        for (const y of full) PP.burst(g.fx + g.fw / 2, g.fy + (y + 0.5) * g.c, ['#16b3c9', '#f2b632', '#e05299'], 12, 240 * Math.min(1, g.c / 26), 3, 0.55, 0);
      }
      if (audible(b)) sfx.tone(quad ? 880 : 640, 0.12, 'triangle', 0.1);
      if (play === 'solo') {
        const nl = Math.floor(b.lines / 10) + 1;
        if (mode === 0 && nl > b.level) { b.level = nl; if (g) PP.floatText(`Level ${b.level}`, g.fx + g.fw / 2, g.fy + g.fh / 2, COL.big, 28); sfx.tone(990, 0.15, 'sine', 0.08); }
        if (mode === 1 && b.lines >= 40) { b.lines = 40; return soloOver(true); }
      } else attack(b, n, backToBack);
      return;                                   // il prossimo pezzo arriva dopo l'animazione
    }
    b.combo = -1;
    if (play !== 'solo') applyPending(b);
    if (!b.dead) spawn(b);
  }
  function finishClear(b) {
    for (const y of b.clearing.rows) { b.grid.splice(y, 1); b.grid.unshift(emptyRow()); }
    b.clearing = null;
  }
  function topOut(b) {
    if (b.dead) return;
    b.dead = true; b.deadT = 0; b.cur = null; b.clearing = null;
    if (play === 'solo') return soloOver(false);
    onTopOut(b.idx);
  }

  // ── righe-spazzatura ──
  // 2 righe insieme → 1, 3 → 2, 4 → 4 (+1 con due "Quad" di fila, +1 dalla terza pulizia di fila).
  // Prima si annullano le righe in arrivo, il resto va all'avversario.
  function attack(b, n, backToBack) {
    let a = [0, 0, 1, 2, 4][n] + (backToBack ? 1 : 0) + (b.combo >= 2 ? 1 : 0);
    while (a > 0 && b.pending.length) {
      const p = b.pending[0], k = Math.min(a, p.n);
      p.n -= k; a -= k;
      if (!p.n) b.pending.shift();
    }
    if (a > 0) sendGarbage(b, a);
  }
  function sendGarbage(b, n) {
    b.sent += n;
    const g = bgeo(b.idx);
    if (g) PP.floatText(`+${n} sent`, g.fx + g.fw / 2, g.fy + g.fh * 0.35, COL.big, Math.round(16 + Math.min(8, g.c / 4)));
    const h = randInt(0, COLS - 1);
    if (play === 'online') { if (b.idx === 0) netGarbage(n, h); return; }
    const o = D.boards[1 - b.idx];
    if (!o.dead) o.pending.push({ n, h });
  }
  function receiveGarbage(b, n, h) {
    if (b.dead) return;
    b.pending.push({ n: clamp(n | 0, 1, 10), h: clamp(h | 0, 0, COLS - 1) });
  }
  function pendingTotal(b) { return b.pending.reduce((s, p) => s + p.n, 0); }
  function applyPending(b) {
    if (!b.pending.length) return;
    let total = 0;
    for (const p of b.pending) {
      for (let k = 0; k < p.n; k++) {
        const pushed = b.grid.shift();
        if (pushed.some(Boolean)) { b.pending = []; return topOut(b); }
        const row = new Array(COLS).fill('G'); row[p.h] = null;
        b.grid.push(row);
      }
      total += p.n;
    }
    b.pending = [];
    b.hitT = 0.35;
    if (audible(b)) { sfx.noise(0.16, 0.14, 500); PP.shake = Math.max(PP.shake, 5); }
    return total;
  }

  // gravità, ripetizione dei tasti tenuti premuti, blocco del pezzo
  function updateBoard(b, dt) {
    if (b.dead) { b.deadT += dt; return; }
    if (b.hitT > 0) b.hitT -= dt;
    if (b.clearing) { b.clearing.t += dt; if (b.clearing.t >= 0.32) { finishClear(b); if (play !== 'solo') applyPending(b); if (!b.dead) spawn(b); } return; }
    if (!b.cur) return;
    const i = b.inp;
    if (i.dir) { i.das -= dt; if (i.das <= 0) { i.das = 0.045; move(b, i.dir, 0); } }
    if (i.soft) { i.arr -= dt; if (i.arr <= 0) { i.arr = 0.04; softDrop(b); } }
    b.dropT += dt;
    if (b.dropT >= speedOf(b.level)) { b.dropT = 0; move(b, 0, 1); }
    if (!fits(b, { ...b.cur, y: b.cur.y + 1 })) { b.lockT += dt; if (b.lockT > 0.5) lock(b); } else b.lockT = 0;
  }

  // ════════════════════════════════════════════════
  //  DA SOLI
  // ════════════════════════════════════════════════
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const num = n => Number(n).toLocaleString('en-US');
  function startSolo() {
    D = null;
    solo = newBoard(0); timer = 0;
    spawn(solo);
    store.set('played', store.get('played', 0) + 1);
  }
  function soloOver(win) {
    const b = solo;
    b.dead = true;
    const key = `best-${mode}`, prev = store.get(key, null);
    let rec = false;
    if (mode === 1) { rec = win && (prev === null || timer < prev); if (rec) store.set(key, +timer.toFixed(2)); }
    else { rec = b.score > 0 && (prev === null || b.score > prev); if (rec) store.set(key, b.score); }
    if (win || (rec && prev !== null)) sfx.win(); else sfx.lose();
    if (mode === 1) {
      const best = store.get(key, null);
      if (win) PP.over(rec && prev !== null ? 'New best time' : 'Sprint complete', `40 lines in ${fmt(timer)}\nBest ${fmt(best)} · ${num(b.score)} points`, 900);
      else PP.over('Topped out', `${b.lines} of 40 lines in ${fmt(timer)}${best !== null ? `\nBest time ${fmt(best)}` : ''}`, 900);
    } else {
      const best = Math.max(prev || 0, b.score);
      const eyebrow = rec && prev !== null ? 'New record' : mode === 2 && win ? 'Time is up' : 'Game over';
      PP.over(eyebrow, `${MODES[mode]} · ${num(b.score)} points\n${b.lines} lines · level ${b.level} · best ${num(best)}`, 900);
    }
  }
  function updateSolo(dt) {
    if (!solo || solo.dead) return;
    timer += dt;
    if (mode === 2 && timer >= 120) { timer = 120; return soloOver(true); }
    updateBoard(solo, dt);
  }

  // ════════════════════════════════════════════════
  //  VERSUS (vs computer, 2 giocatori, online)
  // ════════════════════════════════════════════════
  const ROUND_TIME = 90;        // secondi; allo scadere vince chi ha mandato più righe (poi chi ha la pila più bassa)
  const WIN_ROUNDS = 2;         // al meglio di 3 round
  const COUNTDOWN = 3;          // "Round N", poi 3 · 2 · 1
  const cdNum = () => (D.cd > 0 && D.cd <= 2.1 ? Math.ceil(D.cd / 0.7) : 0);   // numero del conto alla rovescia (0 = "Round N")
  let D = null;

  function newMatch() {
    D = { wins: [0, 0], round: 0, rid: (D ? D.rid : 0) + 1, over: -2 };
    newRound();
  }
  function newRound() {
    D.round++;
    D.rid = (D.rid || 0) + 1;
    D.boards = [newBoard(0), play === 'online' ? mirrorBoard() : newBoard(1)];
    D.cd = COUNTDOWN; D.left = ROUND_TIME; D.end = null; D.go = 0; D.beep = 4;
    keysDown.clear();
  }
  function startRoundBoards() {
    for (const b of D.boards) if (!b.remote && !b.cur && !b.dead) spawn(b);
  }
  // la gravità cresce durante il round
  const vsLevel = () => 1 + Math.floor((ROUND_TIME - D.left) / 15);
  const stackHeight = b => { for (let y = 0; y < ROWS; y++) if (b.grid[y].some(Boolean)) return ROWS - y; return 0; };

  function onTopOut(i) {
    if (!D || D.end) return;
    if (play === 'online') {
      if (i !== 0) return;
      if (net && net.host) endRound(1);
      else netTop();
      return;
    }
    endRound(1 - i);
  }
  function endRound(w, time) {
    if (D.end) return;
    if (w >= 0) D.wins[w]++;
    D.end = { w, t: 0, time: !!time };
    roundFx();
    if (play === 'online' && net && net.host) hostMeta(true);
  }
  function roundFx() {
    const w = D.end.w;
    D.boards.forEach((b, i) => {
      const g = bgeo(i);
      if (b.dead && g) PP.burst(g.fx + g.fw / 2, g.fy + g.fh * 0.3, [COL.dot[i], '#8e8ea3'], 26, 220, 4, 0.8, 0);
    });
    PP.shake = Math.max(PP.shake, 6);
    if (w < 0) sfx.noise(0.3, 0.2, 900);
    else if (play === 'duo' || w === 0) sfx.chord([523, 659, 784], 0.18, 'triangle', 0.14, 0.06);
    else { sfx.noise(0.3, 0.2, 900); sfx.lose(); }
  }
  function timeUp() {
    const [a, b] = D.boards;
    let w = a.sent === b.sent ? -1 : a.sent > b.sent ? 0 : 1;
    if (w < 0) { const ha = stackHeight(a), hb = stackHeight(b); w = ha === hb ? -1 : ha < hb ? 0 : 1; }
    D.left = 0;
    endRound(w, true);
  }

  // un round: conto alla rovescia → gioco → fine (pausa breve) → round successivo o fine partita.
  // Online solo l'host decide fine round, round successivo e fine partita.
  function updateVersus(dt) {
    if (!D) return;
    const judge = play !== 'online' || (net && net.host);
    for (const b of D.boards) if (b.dead) b.deadT += dt;
    if (D.over > -2) return;
    if (D.end) {
      D.end.t += dt;
      if (judge && D.end.t > 2.2) {
        if (D.wins[0] >= WIN_ROUNDS || D.wins[1] >= WIN_ROUNDS) { D.over = D.wins[0] > D.wins[1] ? 0 : 1; if (play === 'online') hostMeta(true); matchOver(); }
        else { newRound(); if (play === 'online') hostMeta(true); }
      }
      return;
    }
    if (D.cd > 0) {
      D.cd -= dt;
      const k = cdNum();
      if (D.cd <= 0) { D.cd = 0; D.go = 0.7; startRoundBoards(); sfx.tone(880, 0.12, 'triangle', 0.12); }
      else if (k && k < D.beep) { D.beep = k; sfx.tone(520, 0.07, 'triangle', 0.08); }
      return;
    }
    if (D.go > 0) D.go -= dt;
    D.left = Math.max(0, D.left - dt);
    if (judge && D.left <= 0) return timeUp();
    const lv = vsLevel();
    for (const b of D.boards) {
      if (b.remote) continue;
      b.level = lv;
      if (play === 'cpu' && b.idx === 1) aiTick(b, dt);
      updateBoard(b, dt);
      if (D.end) return;
    }
  }

  // ── chi è chi ──
  // Online il mio pozzo è sempre il primo (a sinistra) e del colore del giocatore 1.
  function pname(i, short) {
    if (play === 'duo') return short ? `P${i + 1}` : `Player ${i + 1}`;
    if (play === 'cpu') return i === 0 ? 'You' : 'CPU';
    return i === 0 ? 'You' : 'Rival';
  }
  const scoreLine = () => [0, 1].map(i => `${pname(i)} ${D.wins[i]}`).join(' · ');

  function matchOver() {
    PP.state = 'over';
    keysDown.clear(); fingers.clear();
    const w = D.over;
    let title;
    if (play === 'duo') title = `${pname(w)} wins the match!`;
    else title = w === 0 ? 'You win the match!' : play === 'cpu' ? 'The computer wins' : 'Your rival wins';
    let txt = scoreLine();
    if (play === 'cpu') {
      const st = store.get('duel-' + level, { w: 0, l: 0 });
      if (w === 0) st.w++; else st.l++;
      store.set('duel-' + level, st);
      txt += `\n${LEVELS[level]}: ${st.w} won · ${st.l} lost`;
    }
    if (play === 'duo' || w === 0) sfx.win(); else sfx.lose();
    if (play === 'online' && net) net.ended = true;
    setTimeout(() => {
      if (PP.state !== 'over' || !D || D.over === -2) return;
      if (play === 'online') {
        if (!net) return;
        PP.panel('Match over', `${title}\n${txt}`, [
          { label: 'Rematch', primary: true, onClick: askRematch },
          { label: 'Leave', onClick: () => { leaveOnline(); PP.showMain(); } },
        ]);
      } else {
        PP.panel('Match over', `${title}\n${txt}`, [
          { label: 'Play again', primary: true, onClick: PP.restart },
          { label: 'Main menu', onClick: PP.showMain },
        ]);
      }
    }, 600);
  }

  // ── IA: prova tutte le posizioni del pezzo (e del pezzo di riserva) e valuta
  //    altezza della pila, buchi, irregolarità e righe complete ──
  const AI = {
    think: [0.6, 0.3, 0.1],     // pausa prima di muovere un pezzo nuovo
    step: [0.17, 0.085, 0.04],  // tempo tra un'azione e l'altra
    err: [0.3, 0.1, 0.02],      // probabilità di scegliere una posizione peggiore
    noise: [2.2, 0.6, 0.08],    // incertezza nella valutazione
  };
  function evaluate(grid) {
    let holes = 0, agg = 0, bump = 0, prev = -1, full = 0, maxH = 0;
    for (let y = 0; y < ROWS; y++) if (grid[y].every(Boolean)) full++;
    for (let x = 0; x < COLS; x++) {
      let h = 0, seen = false;
      for (let y = 0; y < ROWS; y++) { if (grid[y][x]) { if (!seen) { h = ROWS - y; seen = true; } } else if (seen) holes++; }
      agg += h; maxH = Math.max(maxH, h); if (prev >= 0) bump += Math.abs(h - prev); prev = h;
    }
    return -0.51 * agg + 0.76 * full - 3.6 * holes - 0.18 * bump - (maxH > 14 ? (maxH - 14) * 2 : 0);
  }
  function placements(b, t, noise) {
    const out = [];
    const base = piece(t);
    const rots = t === 'O' ? 1 : (t === 'I' || t === 'S' || t === 'Z') ? 2 : 4;
    for (let r = 0; r < rots; r++) for (let x = -2; x < COLS; x++) {
      const p = { ...base, r, x, y: b.cur ? Math.min(b.cur.y, base.y) : base.y };
      if (!fits(b, p)) continue;
      while (fits(b, { ...p, y: p.y + 1 })) p.y++;
      const g = b.grid.map(row => row.slice());
      let above = false;
      for (const [cx, cy] of cellsOf(p)) { if (cy < 0) above = true; else g[cy][cx] = t; }
      out.push({ r, x, v: (above ? -500 : evaluate(g)) + Math.random() * noise });
    }
    return out.sort((a, c) => c.v - a.v);
  }
  function aiPlan(b) {
    const lv = level;
    let list = placements(b, b.cur.t, AI.noise[lv]);
    let hold = false;
    if (lv === 2 && b.canHold) {
      const alt = placements(b, b.hold || b.queue[0], AI.noise[lv]);
      if (alt.length && (!list.length || alt[0].v > list[0].v + 0.5)) { list = alt; hold = true; }
    }
    if (!list.length) return { r: b.cur.r, x: b.cur.x, hold: false };
    const pick = Math.random() < AI.err[lv] ? list[randInt(0, Math.min(list.length - 1, 5))] : list[0];
    return { r: pick.r, x: pick.x, hold };
  }
  function aiTick(b, dt) {
    if (!b.cur || b.clearing || b.dead) return;
    if (!b.ai || b.ai.pid !== b.pid) b.ai = { pid: b.pid, t: AI.think[level], plan: null };
    const a = b.ai;
    a.t -= dt;
    if (a.t > 0) return;
    a.t = AI.step[level];
    if (!a.plan) a.plan = aiPlan(b);
    const P = a.plan;
    if (P.hold) { P.hold = false; doHold(b); a.pid = b.pid; return; }
    if (b.cur.r !== P.r) { const before = b.cur.r; rotate(b, 1); if (b.cur.r === before) hardDrop(b); return; }
    if (b.cur.x !== P.x) { if (!move(b, Math.sign(P.x - b.cur.x), 0)) hardDrop(b); return; }
    hardDrop(b);
  }

  // ════════════════════════════════════════════════
  //  ONLINE
  //  Ognuno simula il proprio pozzo e manda all'altro lo stato (griglia
  //  compressa in una stringa + pezzo attuale) 10–20 volte al secondo.
  //  Le righe-spazzatura sono messaggi affidabili. L'host decide inizio e
  //  fine dei round e manda punteggio, tempo e conto alla rovescia.
  // ════════════════════════════════════════════════
  let room = null, net = null;
  const NET_HZ_DIRECT = 20, NET_HZ = 10, WAIT_AFTER = 4000, GIVE_UP_AFTER = 15000;

  function startOnline(r) {
    room = r;
    play = 'online';
    net = {
      host: r.isHost, seq: 0, peerSeq: 0, sentAt: {}, rtt: 0, lastSeen: performance.now(), waiting: false,
      again: new Set(), direct: !!r.direct, ended: false, hiddenAt: 0, sentT: 0,
    };
    PP.clearFx();
    PP.hidePanel();
    document.getElementById('start').classList.add('hidden');
    PP.state = 'playing';
    keysDown.clear(); fingers.clear();
    solo = null; D = null; newMatch();
    if (!net.host) { D.rid = -1; D.cd = 99; }      // l'ospite aspetta l'host
    if (net.host) r.markPlaying().catch(() => {});
    padPlan = null; layout();

    const onDirect = m => {
      if (!net || !m) return;
      if (m.k === 's') onPeer(m.s);
      else if (m.k === 'g') onGarbage(m.d);
      else if (m.k === 'top') onPeerTop(m.d);
    };
    r.on('direct-message', onDirect);
    r.on('state', s => { if (net && !net.host && s) onPeer(s); });
    r.on('players-data', all => { if (!net || !net.host) return; for (const uid in all) if (uid !== r.uid && all[uid]) onPeer(all[uid]); });
    r.on('direct', open => { if (net) net.direct = open; });
    r.on('event', e => {
      if (!net || e.mine) return;
      if (e.type === 'garb') onGarbage(e.d);
      else if (e.type === 'top') onPeerTop(e.d);
      else if (e.type === 'again' && net.host) {
        net.again.add(e.from);
        tryRematch();
      }
    });
    r.on('player-left', () => leftAlone('Your rival left the match.'));
    r.on('closed', ev => { if (ev && ev.reason !== 'left') leftAlone('The match was closed.'); });
  }
  function tryRematch() {
    if (!net || !net.host || net.again.size < 2) return;
    net.again.clear(); net.ended = false;
    PP.hidePanel(); PP.state = 'playing';
    newMatch(); hostMeta(true);
  }

  // griglia → stringa: '.' vuoto, lettera del pezzo, 'G' spazzatura; le ripetizioni diventano "12."
  function packGrid(g) {
    let s = '';
    for (const row of g) for (const c of row) s += c || '.';
    return s.replace(/(.)\1+/g, (m, ch) => m.length + ch);
  }
  function unpackGrid(str) {
    if (typeof str !== 'string') return null;
    let flat = '';
    str.replace(/(\d*)([.A-Z])/g, (m, n, ch) => { flat += ch.repeat(n ? Math.min(200, +n) : 1); return ''; });
    if (flat.length !== COLS * ROWS) return null;
    const g = [];
    for (let y = 0; y < ROWS; y++) {
      const row = [];
      for (let x = 0; x < COLS; x++) { const ch = flat[y * COLS + x]; row.push(ch === '.' ? null : (COLOR[ch] || ch === 'G') ? ch : 'G'); }
      g.push(row);
    }
    return g;
  }
  function packMine() {
    const b = D.boards[0];
    const s = {
      n: net.seq, e: net.peerSeq, r: D.rid, g: packGrid(b.grid),
      c: b.cur ? [b.cur.t, b.cur.r, b.cur.x, b.cur.y] : 0, h: b.hold || '', q: b.queue.slice(0, 3).join(''),
      sc: b.sent, l: b.lines, p: pendingTotal(b), d: b.dead ? 1 : 0, cl: b.clearing ? b.clearing.rows : 0,
    };
    if (net.host) {
      s.rd = D.round; s.w = D.wins.slice(); s.en = D.end ? D.end.w : -9; s.et = D.end && D.end.time ? 1 : 0;
      s.o = D.over; s.cd = Math.round(Math.max(0, D.cd) * 10); s.lf = Math.round(D.left * 10);
    }
    return s;
  }
  function sendMine(force) {
    if (!net || !room || !D) return;
    const gap = 1000 / (net.direct ? NET_HZ_DIRECT : NET_HZ);
    if (!force && performance.now() - net.sentT < gap) return;
    net.sentT = performance.now();
    net.seq++;
    net.sentAt[net.seq % 128] = { n: net.seq, t: performance.now() };
    const s = packMine();
    const viaFb = () => (net.host ? room.replaceState(s) : room.setMine(s)).catch(() => {});
    if (!room.sendDirect({ k: 's', s })) viaFb();
    else if (net.seq % 30 === 0) viaFb();      // copia di sicurezza ogni tanto anche su Firebase
  }
  const hostMeta = force => sendMine(force);

  const arr = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : []);
  function onPeer(s) {
    if (!net || !D || !s || typeof s.r !== 'number') return;
    if (typeof s.n === 'number') { if (s.n <= net.peerSeq && s.n > net.peerSeq - 1000) return; net.peerSeq = s.n; }
    heard();
    if (typeof s.e === 'number') rttSample(s.e);
    if (!net.host && typeof s.rd === 'number') guestMeta(s);
    if (s.r !== D.rid) return;                  // pozzo di un altro round
    const o = D.boards[1];
    const g = unpackGrid(s.g);
    if (g) o.grid = g;
    const c = arr(s.c);
    o.cur = c.length === 4 && SHAPES[c[0]] ? { ...piece(c[0]), r: clamp(c[1] | 0, 0, 3), x: c[2] | 0, y: c[3] | 0 } : null;
    o.hold = SHAPES[s.h] ? s.h : null;
    o.queue = String(s.q || '').split('').filter(t => SHAPES[t]);
    const sent = s.sc | 0;
    if (sent > o.sent) { const gg = bgeo(1); if (gg) PP.floatText(`+${sent - o.sent} sent`, gg.fx + gg.fw / 2, gg.fy + gg.fh * 0.35, COL.big, Math.round(16 + Math.min(8, gg.c / 4))); }
    o.sent = sent; o.lines = s.l | 0; o.pend = s.p | 0;
    o.flash = arr(s.cl);
    if (s.d === 1 && !o.dead) { o.dead = true; o.deadT = 0; o.cur = null; if (net.host) onPeerTop({ r: s.r }); }
    if (s.d !== 1) o.dead = false;
  }
  // l'ospite segue l'host: round, punteggio, conto alla rovescia, fine
  function guestMeta(s) {
    const prevOver = D.over;
    if (s.r !== D.rid) {
      D.rid = s.r; D.round = s.rd | 0;
      D.boards = [newBoard(0), mirrorBoard()];
      D.cd = (s.cd | 0) / 10; D.go = 0; D.beep = 4; D.end = null;
      if (D.cd <= 0) { D.go = 0.5; startRoundBoards(); }
      keysDown.clear();
    }
    const w = arr(s.w); D.wins = [w[1] | 0, w[0] | 0];          // io (ospite) sono sempre il primo
    D.left = (s.lf | 0) / 10;
    const cd = (s.cd | 0) / 10;
    if (D.cd > 0 && Math.abs(cd - D.cd) > 0.3) D.cd = cd;
    if (D.cd > 0 && cd <= 0) { D.cd = 0; D.go = 0.5; startRoundBoards(); }
    const en = typeof s.en === 'number' ? s.en : -9;
    if (en !== -9) {
      if (!D.end) {
        D.end = { w: en < 0 ? -1 : 1 - en, t: 0, time: s.et === 1 };
        roundFx();
      }
    } else D.end = null;
    const o = typeof s.o === 'number' ? s.o : -2;
    D.over = o > -2 ? 1 - o : -2;
    if (D.over > -2 && prevOver === -2 && !net.ended) matchOver();
    if (D.over === -2 && net.ended) { net.ended = false; PP.hidePanel(); PP.state = 'playing'; }
  }
  function netGarbage(n, h) {
    if (!room || !net || !D) return;
    const d = { r: D.rid, n, h };
    if (!room.sendDirect({ k: 'g', d }, { reliable: true })) room.send('garb', d).catch(() => {});
  }
  function onGarbage(d) {
    if (!D || !d || d.r !== D.rid || D.end || D.over > -2) return;
    heard();
    receiveGarbage(D.boards[0], d.n, d.h);
  }
  function netTop() {
    if (!room || !net || !D) return;
    const d = { r: D.rid };
    if (!room.sendDirect({ k: 'top', d }, { reliable: true })) room.send('top', d).catch(() => {});
    sendMine(true);
  }
  function onPeerTop(d) {
    if (!net || !net.host || !D || !d || d.r !== D.rid || D.end || D.over > -2) return;
    D.boards[1].dead = true; D.boards[1].cur = null;
    endRound(0);
  }

  function askRematch() {
    if (!room || !net) return;
    room.send('again', null).catch(() => {});
    if (net.host) { net.again.add(room.uid); tryRematch(); }
    if (net && net.ended) PP.panel('Match over', 'Waiting for your rival…', [
      { label: 'Leave', onClick: () => { leaveOnline(); PP.showMain(); } },
    ]);
  }
  function rttSample(seq) {
    const rec = net.sentAt[seq % 128];
    if (!rec || rec.n !== seq || rec.used) return;
    rec.used = true;
    const ms = performance.now() - rec.t;
    if (ms > 0 && ms < 3000) net.rtt = net.rtt ? net.rtt * 0.85 + ms * 0.15 : ms;
  }
  function heard() {
    if (!net) return;
    net.lastSeen = performance.now();
    if (net.waiting) {
      net.waiting = false;
      if (net.restore) net.restore(); else PP.hidePanel();
    }
  }
  function watchdog() {
    if (!net) return;
    const silent = performance.now() - net.lastSeen;
    if (silent > GIVE_UP_AFTER) { leftAlone('Your rival lost the connection or closed the game.'); return; }
    if (silent > WAIT_AFTER && !net.waiting) {
      net.waiting = true;
      const wasOpen = PP.overlayOpen;
      const eyebrow = document.getElementById('ov-title').textContent, txt = document.getElementById('ov-text').textContent;
      net.restore = wasOpen && PP.state === 'over' ? () => matchOverPanelAgain(eyebrow, txt) : null;
      keysDown.clear(); fingers.clear();
      PP.panel('Connection', 'Waiting for your rival…\nThe match ends if they do not come back.', [
        { label: 'Leave match', primary: true, onClick: () => { leaveOnline(); PP.showMain(); } },
      ]);
    }
  }
  function matchOverPanelAgain(eyebrow, txt) {
    PP.panel(eyebrow, txt, [
      { label: 'Rematch', primary: true, onClick: askRematch },
      { label: 'Leave', onClick: () => { leaveOnline(); PP.showMain(); } },
    ]);
  }
  function leftAlone(msg) {
    if (!net) return;
    leaveOnline();
    PP.state = 'over';
    PP.panel('Match over', msg, [{ label: 'Main menu', primary: true, onClick: PP.showMain }]);
  }
  function leaveOnline() {
    const r = room;
    net = null; room = null;
    if (r) r.leave().catch(() => {});
  }
  function onlinePause() {
    keysDown.clear(); fingers.clear();
    PP.panel('Online match', 'The match keeps running while this is open.', [
      { label: 'Back to the game', primary: true, onClick: () => PP.hidePanel() },
      { label: 'Leave match', onClick: () => { leaveOnline(); PP.showMain(); } },
    ]);
  }

  // ════════════════════════════════════════════════
  //  GEOMETRIA
  //  Margini dal bordo: campo e scritte a 16 px, comandi a 24 px dai lati e
  //  26 px dal fondo, 14 px tra comandi e campo, più la zona sicura del
  //  telefono. Barra in alto (punti a sinistra, pausa/audio a destra) a 24 px
  //  dai lati e 16 px dall'alto. Sul telefono si provano più disposizioni
  //  dei comandi e si tiene quella che lascia il pozzo più grande.
  // ════════════════════════════════════════════════
  const EDGE = 16, CTRL_SIDE = 24, CTRL_BOTTOM = 26, GAP = 14, HEAD_X = 24, LAB = 22;
  // spazio in alto per modo/scoreboard/pulsanti (in verticale lo scoreboard è in seconda riga)
  const topReserve = () => (PP.W <= 640 ? 150 : 94);
  let SAFE = { t: 0, r: 0, b: 0, l: 0 };
  function readSafe() {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    const cs = getComputedStyle(d);
    SAFE = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    d.remove();
  }
  let touchUI = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const versus = () => play !== 'solo';
  function padCount() {
    if (!touchUI || PP.state === 'menu') return 0;
    return play === 'duo' ? 2 : 1;
  }

  // misure di un pozzo da soli (pozzo + colonna con prossimi e riserva) per una cella c
  const soloDims = c => ({ w: 10 * c + 8 + 10 + Math.round(3.8 * c), h: 20 * c + 8 });
  // due pozzi affiancati: 'side' = riserva e prossimi accanto ai pozzi, 'top' = sopra
  function vsDims(c, kind) {
    const m = Math.max(6, Math.round(c * 0.5)), sw = Math.round(3.4 * c), G = Math.max(18, c);
    if (kind === 'side') return { w: 2 * (sw + 8 + m + 4 + 10 * c + 8) + G, h: LAB + 20 * c + 8, m, sw, G };
    const sh = Math.round(3.2 * c);
    return { w: 2 * (m + 4 + 10 * c + 8) + G, h: LAB + sh + 6 + 20 * c + 8, m, sh, G };
  }
  // cella più grande che sta nel rettangolo A
  function bestFit(A) {
    if (!versus()) {
      let c = Math.floor(Math.min((A.w - 18) / 13.8, (A.h - 8) / 20, 40));
      while (c > 6) { const d = soloDims(c); if (d.w <= A.w && d.h <= A.h) break; c--; }
      return { c, kind: 'solo' };
    }
    let best = { c: 0, kind: 'side' };
    for (const kind of ['side', 'top']) {
      let c = 34;
      while (c > 5) { const d = vsDims(c, kind); if (d.w <= A.w && d.h <= A.h) break; c--; }
      if (c > best.c) best = { c, kind };
    }
    return best;
  }

  let padPlan = null, planKey = '';
  function plan() {
    const n = padCount();
    const key = `${n}|${PP.W}|${PP.H}|${play}`;
    if (padPlan && key === planKey) return padPlan;
    planKey = key;
    readSafe();
    const W = PP.W, H = PP.H, S = SAFE;
    const bottomY = H - S.b - EDGE;
    const full = { x: S.l + EDGE, y: S.t + topReserve(), w: W - S.l - S.r - EDGE * 2, h: bottomY - S.t - topReserve() };
    const cands = [];
    const add = (A, ctrls) => {
      if (A.w < 60 || A.h < 60) return;
      const f = bestFit(A);
      const d = f.kind === 'solo' ? soloDims(f.c) : vsDims(f.c, f.kind);
      cands.push({ area: A, ctrls, fit: f, d });
    };
    if (!n) add(full, []);
    else {
      const left = rr => S.l + CTRL_SIDE + rr, right = rr => W - S.r - CTRL_SIDE - rr;
      const bottom = rr => H - S.b - CTRL_BOTTOM - rr;
      const above = top => ({ ...full, h: top - GAP - full.y });
      if (n === 1) {
        const r = clamp(Math.round(Math.min(W, H) * 0.115), 40, 54), rd = clamp(Math.round(r * 0.76), 32, 42), ra = clamp(Math.round(r * 0.56), 26, 32);
        // croce a sinistra; a destra "Drop" grande, "Hold" accanto, rotazione a sinistra sopra
        const cluster = (cx, by) => {
          const drop = { k: 'drop', who: 0, x: cx - rd, y: by - rd, r: rd };
          const hold = { k: 'hold', who: 0, x: drop.x - rd - 12 - ra, y: by - ra, r: ra };
          const rotl = { k: 'rotl', who: 0, x: hold.x, y: hold.y - ra * 2 - 12, r: ra };
          return [drop, hold, rotl];
        };
        const by = H - S.b - CTRL_BOTTOM, cw = 2 * rd + 12 + 2 * ra, ch = Math.max(2 * rd, 4 * ra + 12);
        const pad = { k: 'pad', who: 0, x: left(r), y: by - Math.max(r, ch / 2), r };
        const acts = cluster(W - S.r - CTRL_SIDE, by);
        const topY = Math.min(pad.y - r, by - ch);
        if (left(r) + r + 16 + cw <= W - S.r - CTRL_SIDE) add(above(topY), [pad, ...acts]);
        // ai lati, in basso sotto i pollici
        const x0 = left(r) + r + GAP, x1 = W - S.r - CTRL_SIDE - cw - GAP;
        add({ ...full, x: x0, w: x1 - x0 }, [pad, ...acts]);
      } else {
        // due giocatori: ognuno croce + Drop + Hold, P1 a sinistra e P2 a destra (mai uno sopra e uno sotto)
        const r = clamp(Math.round(Math.min(W, H) * 0.11), 40, 52), rd = 28, ra = 26;
        const by = H - S.b - CTRL_BOTTOM;
        const sideSet = (who, beside) => {
          const sgn = who === 0 ? 1 : -1, edgeX = who === 0 ? S.l + CTRL_SIDE : W - S.r - CTRL_SIDE;
          if (beside) {
            // azioni accanto alla croce, verso il centro: Hold sopra, Drop sotto
            const ch = Math.max(2 * r, 2 * ra + 10 + 2 * rd);
            const pad = { k: 'pad', who, x: edgeX + sgn * r, y: by - ch / 2, r };
            const ax = edgeX + sgn * (2 * r + 12 + rd);
            return { h: ch, w: 2 * r + 12 + 2 * rd, list: [pad, { k: 'drop', who, x: ax, y: by - rd, r: rd }, { k: 'hold', who, x: ax, y: by - 2 * rd - 10 - ra, r: ra }] };
          }
          // telefono stretto: azioni sopra la croce
          const w0 = Math.max(2 * r, 2 * ra + 10 + 2 * rd);
          const pad = { k: 'pad', who, x: edgeX + sgn * w0 / 2, y: by - r, r };
          const ay = by - 2 * r - 12 - rd;
          const w = Math.max(2 * r, 2 * ra + 10 + 2 * rd);
          const dropX = edgeX + sgn * (w - rd), holdX = edgeX + sgn * ra;
          return { h: 2 * r + 12 + 2 * rd, w, list: [pad, { k: 'drop', who, x: dropX, y: ay, r: rd }, { k: 'hold', who, x: holdX, y: ay + (rd - ra), r: ra }] };
        };
        for (const beside of [true, false]) {
          const a = sideSet(0, beside), b = sideSet(1, beside);
          const room = W - S.l - S.r - 2 * CTRL_SIDE;
          if (a.w + b.w + 16 <= room) add(above(by - Math.max(a.h, b.h)), [...a.list, ...b.list]);
          // ai due lati del campo (in orizzontale)
          const x0 = S.l + CTRL_SIDE + a.w + GAP, x1 = W - S.r - CTRL_SIDE - b.w - GAP;
          add({ ...full, x: x0, w: x1 - x0 }, [...a.list, ...b.list]);
        }
      }
    }
    let best = cands[0];
    for (const c of cands) if (c.fit.c > best.fit.c) best = c;
    if (!best) best = { area: full, ctrls: [], fit: bestFit(full), d: null };
    padPlan = best;
    return best;
  }

  // posizione dei pozzi: geo.boards[i] = { fx, fy, c, fw, fh, ... }
  let geo = { boards: [] };
  function layout() {
    const W = PP.W, H = PP.H;
    if (!versus() && !touchUI && W >= 820 && H >= 400) {
      // desktop: riserva e punti a sinistra, prossimi a destra
      readSafe();
      const top = SAFE.t + topReserve(), bot = SAFE.b + EDGE + 4;
      const c = Math.floor(Math.min((H - top - bot) / ROWS, (W - 380) / COLS, 40));
      const fx = Math.round(W / 2 - c * COLS / 2), fy = top + Math.max(0, Math.floor((H - top - bot - c * ROWS) / 2));
      geo = { kind: 'wide', ctrls: [], boards: [{ fx, fy, c, fw: c * COLS, fh: c * ROWS }] };
      return;
    }
    const P = plan();
    const { c, kind } = P.fit, A = P.area;
    if (kind === 'solo') {
      const d = soloDims(c);
      const x0 = Math.round(A.x + (A.w - d.w) / 2), y0 = Math.round(A.y + (A.h - d.h) / 2);
      geo = { kind, ctrls: P.ctrls, boards: [{ fx: x0 + 4, fy: y0 + 4, c, fw: c * COLS, fh: c * ROWS, sx: x0 + 10 * c + 18, sw: Math.round(3.8 * c) }] };
      return;
    }
    const d = vsDims(c, kind);
    const x0 = Math.round(A.x + (A.w - d.w) / 2), y0 = Math.round(A.y + (A.h - d.h) / 2);
    const boards = [];
    for (let i = 0; i < 2; i++) {
      const b = { c, fw: c * COLS, fh: c * ROWS, kind };
      if (kind === 'side') {
        const unit = d.sw + 8 + d.m + 4 + 10 * c + 8;
        const ux = i === 0 ? x0 : x0 + unit + d.G;
        if (i === 0) { b.sx = ux; b.mx = ux + d.sw + 8; b.fx = b.mx + d.m + 4 + 4; }
        else { b.fx = ux + 4; b.mx = b.fx + 10 * c + 4 + 4; b.sx = b.mx + d.m + 8; }
        b.sw = d.sw; b.sy = y0 + LAB;
        b.fy = y0 + LAB + 4;
      } else {
        const unit = d.m + 4 + 10 * c + 8;
        const ux = i === 0 ? x0 : x0 + unit + d.G;
        if (i === 0) { b.mx = ux; b.fx = ux + d.m + 4 + 4; } else { b.fx = ux + 4; b.mx = b.fx + 10 * c + 4 + 4; }
        b.sy = y0 + LAB; b.sh = d.sh;
        b.fy = y0 + LAB + d.sh + 6 + 4;
      }
      b.m = d.m; b.ly = y0 + LAB / 2 - 2;
      boards.push(b);
    }
    geo = { kind, ctrls: P.ctrls, boards, mid: { x: (boards[0].fx + boards[1].fx + boards[1].fw) / 2, y: boards[0].fy + boards[0].fh / 2, w: boards[1].fx + boards[1].fw - boards[0].fx } };
  }
  const bgeo = i => geo.boards[i];

  // ════════════════════════════════════════════════
  //  DISEGNO
  // ════════════════════════════════════════════════
  function block(ctx, x, y, s, col, alpha) {
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    const g = Math.max(1, Math.round(s * 0.06));
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x + g, y + g, s - 2 * g, s - 2 * g, s * 0.16); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.roundRect(x + g, y + g, s - 2 * g, Math.max(2, s * 0.18), [s * 0.16, s * 0.16, 0, 0]); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const colorOfCell = t => (t === 'G' ? COL.garbage : COLOR[t]);
  function mini(ctx, t, cx, cy, s, alpha) {
    const cells = SHAPES[t];
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const ox = cx - ((maxX - minX + 1) * s) / 2, oy = cy - ((maxY - minY + 1) * s) / 2;
    for (const [x, y] of cells) block(ctx, ox + (x - minX) * s, oy + (y - minY) * s, s, COLOR[t], alpha);
  }
  function box(ctx, x, y, w, h, title, size) {
    ctx.fillStyle = COL.panel; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(12, w / 5)); ctx.fill();
    ctx.strokeStyle = COL.panelEdge; ctx.lineWidth = 1; ctx.stroke();
    if (title) PP.text(title, x + w / 2, y + (size ? size : 11) + 3, size || 11, COL.label, 'center', 700);
  }

  function drawWell(ctx, b, g, accent) {
    const { fx, fy, fw, fh, c } = g;
    ctx.fillStyle = COL.well; ctx.beginPath(); ctx.roundRect(fx - 4, fy - 4, fw + 8, fh + 8, 10); ctx.fill();
    ctx.strokeStyle = accent || COL.wellEdge; ctx.lineWidth = accent ? 2 : 1.5; ctx.stroke();
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1;
    ctx.beginPath(); for (let x = 1; x < COLS; x++) { ctx.moveTo(fx + x * c + 0.5, fy); ctx.lineTo(fx + x * c + 0.5, fy + fh); } for (let y = 1; y < ROWS; y++) { ctx.moveTo(fx, fy + y * c + 0.5); ctx.lineTo(fx + fw, fy + y * c + 0.5); } ctx.stroke();
    if (!b) return;
    const flash = b.clearing ? b.clearing.rows : (b.flash || []);
    const ft = b.clearing ? b.clearing.t : 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const t = b.grid[y][x]; if (!t) continue;
      const fade = flash.includes(y);
      block(ctx, fx + x * c, fy + y * c, c, fade ? COL.flash : colorOfCell(t), b.dead ? 0.45 : fade ? Math.max(0.2, 1 - ft * 3) : 1);
    }
    if (b.cur && !b.dead && !b.clearing) {
      const gh = { ...b.cur }; while (fits(b, { ...gh, y: gh.y + 1 })) gh.y++;
      ctx.strokeStyle = COLOR[b.cur.t]; ctx.lineWidth = c < 16 ? 1.5 : 2; ctx.globalAlpha = 0.6;
      const k = Math.max(2, Math.round(c * 0.12));
      for (const [x, y] of cellsOf(gh)) if (y >= 0) { ctx.beginPath(); ctx.roundRect(fx + x * c + k, fy + y * c + k, c - 2 * k, c - 2 * k, c * 0.14); ctx.stroke(); }
      ctx.globalAlpha = 1;
      for (const [x, y] of cellsOf(b.cur)) if (y >= 0) block(ctx, fx + x * c, fy + y * c, c, COLOR[b.cur.t]);
    }
  }

  function drawSoloSide(ctx, b, g) {
    // colonna a destra del pozzo: prossimi tre e riserva
    const x = g.sx, w = g.sw, s = clamp(Math.round(g.c * 0.5), 8, 18);
    const nh = Math.round(22 + 3 * s * 2.9);
    box(ctx, x, g.fy - 4, w, nh, 'Next');
    b.queue.slice(0, 3).forEach((t, i) => mini(ctx, t, x + w / 2, g.fy - 4 + 24 + s * 1.2 + i * s * 2.9, i ? s * 0.8 : s));
    const hy = g.fy - 4 + nh + 10, hh = Math.round(22 + s * 2.8);
    box(ctx, x, hy, w, hh, 'Hold');
    if (b.hold) mini(ctx, b.hold, x + w / 2, hy + 22 + s * 1.2, s, b.canHold ? 1 : 0.4);
    holdHit = { x, y: hy, w, h: hh };
  }
  function soloStats(b) {
    return mode === 1 ? [['Time', fmt(timer)], ['Lines', `${b.lines}/40`], ['Score', num(b.score)]]
      : mode === 2 ? [['Time left', fmt(Math.max(0, 120 - timer))], ['Score', num(b.score)], ['Lines', b.lines]]
        : [['Score', num(b.score)], ['Level', b.level], ['Lines', b.lines]];
  }
  function drawSoloWide(ctx, b, g) {
    const W = PP.W;
    const pw = Math.min(130, (W - g.fw) / 2 - 40), s = Math.min(22, pw / 5.2);
    const rx = g.fx + g.fw + 22, lx = g.fx - 22 - pw;
    const nh = Math.round(pw * 2.9);
    box(ctx, rx, g.fy - 4, pw, nh, 'Next');
    b.queue.forEach((t, i) => mini(ctx, t, rx + pw / 2, g.fy + 52 + i * pw * 0.86, i ? s * 0.85 : s));
    // sotto Next: quanto valgono le righe (per livello)
    const sy = g.fy - 4 + nh + 14, sh = g.fy + g.fh + 4 - sy;
    if (sh > 90) {
      box(ctx, rx, sy, pw, sh, 'Rows');
      [['Single', '100'], ['Double', '300'], ['Triple', '500'], ['Quad!', '800']].forEach(([k, v], i) => {
        const y = sy + 44 + i * Math.min(30, (sh - 58) / 4);
        PP.text(k, rx + 14, y, 12.5, COL.value, 'left', 700);
        PP.text(v, rx + pw - 14, y, 12.5, COL.muted, 'right', 700);
      });
      PP.text('× level', rx + pw / 2, sy + sh - 16, 11.5, COL.muted, 'center', 600);
    }
    const hh = pw * 0.95;
    box(ctx, lx, g.fy - 4, pw, hh, 'Hold');
    if (b.hold) mini(ctx, b.hold, lx + pw / 2, g.fy - 4 + hh / 2 + 8, s, b.canHold ? 1 : 0.4);
    holdHit = { x: lx, y: g.fy - 4, w: pw, h: hh };
    // i numeri stanno nello scoreboard in alto al centro; sotto Hold, un promemoria dei tasti
    const ty = g.fy - 4 + hh + 14, kh = 142;
    box(ctx, lx, ty, pw, kh, 'Keys');
    [['← →', 'move'], ['↑ / Z', 'rotate'], ['Space', 'drop'], ['C', 'hold']].forEach(([k, v], i) => {
      PP.text(k, lx + 14, ty + 42 + i * 25, 12.5, COL.value, 'left', 800);
      PP.text(v, lx + pw - 14, ty + 42 + i * 25, 12.5, COL.muted, 'right', 600);
    });
    // sotto Keys: come funziona il versus, riempie la colonna
    const vy = ty + kh + 14, vh = g.fy + g.fh + 4 - vy;
    if (vh > 90) {
      box(ctx, lx, vy, pw, vh, 'Versus');
      ['Clear 2+ rows', 'to send garbage', 'rows to your', 'rival. Clearing', 'also cancels', 'garbage coming', 'your way.'].forEach((line, i) => {
        PP.text(line, lx + pw / 2, vy + 42 + i * 21, 12.5, COL.muted, 'center', 600);
      });
    }
  }

  function drawVsSide(ctx, b, g, i) {
    const s = clamp(Math.round(g.c * 0.55), 6, 16), small = g.c < 18;
    const tsz = small ? 9 : 11, head = tsz + 8;
    if (g.kind === 'side') {
      const x = g.sx, w = g.sw;
      const hh = Math.round(head + s * 2.6);
      box(ctx, x, g.sy, w, hh, 'Hold', tsz);
      if (b.hold) mini(ctx, b.hold, x + w / 2, g.sy + head + s * 1.2, s, b.canHold ? 1 : 0.4);
      const ny = g.sy + hh + 8, nh = Math.round(head + 2 * s * 2.7);
      box(ctx, x, ny, w, nh, 'Next', tsz);
      b.queue.slice(0, 2).forEach((t, k) => mini(ctx, t, x + w / 2, ny + head + s * 1.1 + k * s * 2.7, k ? s * 0.85 : s));
    } else {
      // striscia sopra il pozzo: riserva a sinistra, prossimi a destra
      const y = g.sy, h = g.sh, hw = Math.round(g.fw * 0.36) + 4;
      box(ctx, g.fx - 4, y, hw, h, '', tsz);
      PP.text('Hold', g.fx + 4, y + 9, 9, COL.label, 'left', 700);
      if (b.hold) mini(ctx, b.hold, g.fx - 4 + hw / 2 + 6, y + h / 2 + 3, s * 0.9, b.canHold ? 1 : 0.4);
      const nx = g.fx - 4 + hw + 6, nw = g.fw + 8 - hw - 6;
      box(ctx, nx, y, nw, h, '', tsz);
      PP.text('Next', nx + 8, y + 9, 9, COL.label, 'left', 700);
      b.queue.slice(0, 2).forEach((t, k) => mini(ctx, t, nx + nw * (k ? 0.76 : 0.36) + 6, y + h / 2 + 3, k ? s * 0.75 : s * 0.9));
    }
    // righe in arrivo: barra rossa accanto al pozzo
    const pend = b.remote ? (b.pend || 0) : pendingTotal(b);
    ctx.fillStyle = COL.panel; ctx.beginPath(); ctx.roundRect(g.mx, g.fy - 4, g.m, g.fh + 8, Math.min(6, g.m / 3)); ctx.fill();
    ctx.strokeStyle = COL.panelEdge; ctx.lineWidth = 1; ctx.stroke();
    if (pend) {
      const h = Math.min(g.fh, pend * g.c);
      ctx.fillStyle = COL.warn; ctx.beginPath(); ctx.roundRect(g.mx + 1.5, g.fy + g.fh - h, g.m - 3, h, Math.min(5, (g.m - 3) / 3)); ctx.fill();
    }
    // nome e righe mandate sopra il pozzo
    const name = pname(i, g.fw < 150 && play === 'duo');
    PP.circle(g.fx + 2, g.ly, 5, COL.dot[i]);
    PP.text(name, g.fx + 12, g.ly + 1, 13, COL.text, 'left', 800);
    PP.text(g.fw < 130 ? `${b.sent}` : `Sent ${b.sent}`, g.fx + g.fw, g.ly + 1, 12, COL.muted, 'right', 700);
  }

  function chip(ctx, label, x, y, color, size) {
    const sz = size || 12;
    ctx.font = `800 ${sz}px ${PP.FONT}`;
    const w = ctx.measureText(label).width + 18, h = sz + 12;
    PP.rr(x - w / 2, y - h / 2, w, h, 8); ctx.fillStyle = COL.chip; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = color || COL.chipLine; ctx.stroke();
    PP.text(label, x, y + 1, sz, COL.text, 'center', 800);
  }

  function drawBanner(ctx) {
    if (!D || D.over > -2) return;
    let msg = null;
    if (D.end) {
      const w = D.end.w;
      if (w < 0) msg = D.end.time ? 'Time is up: draw' : 'Draw!';
      else if (play === 'duo') msg = `${pname(w)} wins the round`;
      else msg = w === 0 ? 'You win the round!' : play === 'cpu' ? 'The computer wins the round' : 'Your rival wins the round';
      if (D.end.time && w >= 0) msg = 'Time is up: ' + msg.charAt(0).toLowerCase() + msg.slice(1);
    } else if (D.cd > 0) {
      if (D.rid < 0 || D.cd > 50) msg = 'Get ready…';
      else msg = cdNum() ? `${cdNum()}` : `Round ${D.round}`;
    } else if (D.go > 0) msg = 'Go!';
    if (!msg) return;
    const M = geo.mid;
    let sz = 18;
    ctx.font = `800 ${sz}px ${PP.FONT}`;
    while (sz > 12 && ctx.measureText(msg).width + 36 > M.w - 8) { sz--; ctx.font = `800 ${sz}px ${PP.FONT}`; }
    const w = Math.min(M.w - 8, ctx.measureText(msg).width + 40);
    PP.rr(M.x - w / 2, M.y - 24, w, 48, 10); ctx.fillStyle = COL.chip; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = COL.chipLine; ctx.stroke();
    PP.text(msg, M.x, M.y + 1, sz, COL.text, 'center', 800);
  }

  function drawVersus(ctx) {
    const live = D.boards;
    live.forEach((b, i) => {
      const g = bgeo(i);
      drawWell(ctx, b, g, null);
      if (b.hitT > 0) { ctx.globalAlpha = b.hitT; ctx.strokeStyle = COL.warn; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(g.fx - 4, g.fy - 4, g.fw + 8, g.fh + 8, 10); ctx.stroke(); ctx.globalAlpha = 1; }
      drawVsSide(ctx, b, g, i);
      if (b.dead) {
        ctx.fillStyle = COL.dim; ctx.beginPath(); ctx.roundRect(g.fx - 4, g.fy - 4, g.fw + 8, g.fh + 8, 10); ctx.fill();
        chip(ctx, 'Topped out', g.fx + g.fw / 2, g.fy + g.fh * 0.28, COL.warn, g.fw < 130 ? 11 : 13);
      }
    });
    PP.drawFx();
    drawBanner(ctx);
  }

  // ── comandi a schermo ──
  function glyph(ctx, id, cx, cy, r, color) {
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, r * 0.22); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (id === 'left') { ctx.moveTo(cx + r * 0.5, cy - r * 0.7); ctx.lineTo(cx - r * 0.6, cy); ctx.lineTo(cx + r * 0.5, cy + r * 0.7); ctx.closePath(); ctx.fill(); }
    else if (id === 'right') { ctx.moveTo(cx - r * 0.5, cy - r * 0.7); ctx.lineTo(cx + r * 0.6, cy); ctx.lineTo(cx - r * 0.5, cy + r * 0.7); ctx.closePath(); ctx.fill(); }
    else if (id === 'down') { ctx.moveTo(cx - r * 0.7, cy - r * 0.5); ctx.lineTo(cx, cy + r * 0.6); ctx.lineTo(cx + r * 0.7, cy - r * 0.5); ctx.closePath(); ctx.fill(); }
    else if (id === 'rot' || id === 'rotl') {
      const k = id === 'rot' ? -1 : 1;
      ctx.arc(cx, cy, r * 0.62, k > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15, k > 0 ? Math.PI * 0.6 : Math.PI * 0.4, k < 0); ctx.stroke();
      const a = k > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15, ex = cx + Math.cos(a) * r * 0.62, ey = cy + Math.sin(a) * r * 0.62;
      ctx.beginPath(); ctx.moveTo(ex - k * r * 0.42, ey - r * 0.02); ctx.lineTo(ex + k * r * 0.12, ey + r * 0.42); ctx.lineTo(ex + k * r * 0.3, ey - r * 0.2); ctx.closePath(); ctx.fill();
    }
  }
  const PAD_DIRS = [['rot', 0, -1], ['right', 1, 0], ['down', 0, 1], ['left', -1, 0]];
  function drawCtrls(ctx) {
    if (PP.state !== 'playing' && fingers.size) releaseAll();     // pausa: niente pulsanti rimasti premuti
    if (!geo.ctrls || !geo.ctrls.length || PP.state === 'menu') return;
    for (const k of geo.ctrls) {
      const accent = play === 'solo' ? '#0e7c86' : COL.dotFill[k.who];
      const onAccent = play === 'solo' ? '#ffffff' : COL.onDot;
      const on = held(k.who, k.k);
      // poco invasivi: fantasma semitrasparente a riposo, pieni solo premuti
      const active = on || (k.k === 'pad' && padState.has(k.who));
      ctx.globalAlpha = active ? 0.96 : 0.34;
      if (k.k === 'pad') {
        PP.circle(k.x, k.y, k.r, COL.btn);
        ctx.lineWidth = 2; ctx.strokeStyle = COL.chipLine; ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2); ctx.stroke();
        const cur = padState.get(k.who);
        for (const [id, dx, dy] of PAD_DIRS) {
          const cx = k.x + dx * k.r * 0.6, cy = k.y + dy * k.r * 0.6;
          const isOn = cur === id;
          if (isOn) PP.circle(cx, cy, k.r * 0.36, accent);
          glyph(ctx, id, cx, cy, k.r * (id === 'rot' ? 0.3 : 0.24), isOn ? onAccent : COL.muted);
        }
        if (play === 'duo') {
          PP.circle(k.x, k.y, k.r * 0.24, accent);
          PP.text(`${k.who + 1}`, k.x, k.y + 1, Math.round(k.r * 0.26), onAccent, 'center', 800);
        } else PP.circle(k.x, k.y, k.r * 0.13, accent);
        ctx.globalAlpha = 1;
        continue;
      }
      const isDrop = k.k === 'drop';
      PP.circle(k.x, k.y, k.r, isDrop ? (on ? COL.btnOn : accent) : on ? COL.btnOn : COL.btn);
      ctx.lineWidth = 2; ctx.strokeStyle = isDrop ? accent : COL.chipLine; ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2); ctx.stroke();
      if (k.k === 'rotl') glyph(ctx, 'rotl', k.x, k.y, k.r * 0.55, COL.btnText);
      else {
        const label = isDrop ? 'DROP' : 'HOLD';
        const col = isDrop ? (on ? COL.btnText : onAccent) : COL.btnText;
        PP.text(label, k.x, k.y + 1, Math.round(clamp(k.r * 0.32, 10, 14)), col, 'center', 800);
      }
      ctx.globalAlpha = 1;
    }
  }

  let holdHit = null;
  // sfondo: gradiente caldo + blocchi fantasma che cadono ai lati (deterministici)
  const DECO = [[0.06,0.22,34,'#16b3c9'],[0.1,0.55,24,'#f2b632'],[0.05,0.8,28,'#e05299'],[0.16,0.36,18,'#22a95b'],
    [0.93,0.26,30,'#f08a2e'],[0.89,0.6,22,'#2f6fe4'],[0.95,0.82,26,'#e5484d'],[0.84,0.42,16,'#16b3c9'],
    [0.24,0.12,16,'#f2b632'],[0.76,0.1,18,'#e05299']];
  function drawBg(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, COL.bg); g.addColorStop(1, COL.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const [fx, fy, s, col] of DECO) {
      ctx.globalAlpha = 0.13; ctx.fillStyle = col;
      ctx.beginPath(); ctx.roundRect(fx * W - s / 2, fy * H - s / 2, s, s, s * 0.18); ctx.fill();
      ctx.globalAlpha = 0.08;
      ctx.beginPath(); ctx.roundRect(fx * W - s / 2, fy * H + s * 0.9, s, s, s * 0.18); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function draw(ctx, W, H) {
    drawBg(ctx, W, H);
    syncHud();
    if (PP.state === 'menu') return;
    layout();
    if (versus() && D) { drawVersus(ctx); drawCtrls(ctx); return; }
    if (!solo) return;
    const g = bgeo(0);
    drawWell(ctx, solo, g, null);
    if (geo.kind === 'wide') drawSoloWide(ctx, solo, g);
    else drawSoloSide(ctx, solo, g);
    PP.drawFx();
    drawCtrls(ctx);
  }

  // ════════════════════════════════════════════════
  //  INPUT
  // ════════════════════════════════════════════════
  // tasti: da soli/contro il computer/online tutti sul mio pozzo; in due tastiere separate
  const ONE = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down',
    ArrowUp: 'rot', KeyX: 'rot', KeyW: 'rot', KeyZ: 'rotl', ControlLeft: 'rotl', Space: 'drop',
    KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
  };
  const P1 = { KeyA: 'left', KeyD: 'right', KeyS: 'down', KeyW: 'rot', KeyQ: 'rotl', Space: 'drop', KeyE: 'hold', ShiftLeft: 'hold' };
  const P2 = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'rot', Period: 'rotl', Enter: 'drop', NumpadEnter: 'drop', Numpad0: 'drop', Slash: 'hold', ShiftRight: 'hold' };
  const keysDown = new Map();          // codice → [chi, azione]

  function boardOf(who) {
    if (!versus()) return solo;
    return D ? D.boards[who] : null;
  }
  function canAct(b) {
    if (!b || b.dead || b.clearing || !b.cur || b.remote) return false;
    if (!versus()) return true;
    return !D.end && D.cd <= 0 && D.over === -2 && !(net && net.waiting);
  }
  // azione premuta (tasto o pulsante): sposta subito e prepara la ripetizione
  function press(who, a) {
    const b = boardOf(who);
    if (!canAct(b)) return;
    if (a === 'left' || a === 'right') { const d = a === 'left' ? -1 : 1; move(b, d, 0); b.inp.dir = d; b.inp.das = 0.16; }
    else if (a === 'down') { softDrop(b); b.inp.soft = true; b.inp.arr = 0.12; }
    else if (a === 'rot') rotate(b, 1);
    else if (a === 'rotl') rotate(b, -1);
    else if (a === 'drop') hardDrop(b);
    else if (a === 'hold') doHold(b);
  }
  function release(who, a) {
    const b = boardOf(who);
    if (!b) return;
    if ((a === 'left' && b.inp.dir < 0) || (a === 'right' && b.inp.dir > 0)) b.inp.dir = 0;
    if (a === 'down') b.inp.soft = false;
  }
  function keyDown(code, e) {
    const map = play === 'duo' ? (P1[code] ? P1 : P2[code] ? P2 : null) : ONE[code] ? ONE : null;
    if (!map) return;
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.repeat) return;
    const who = play === 'duo' ? (map === P1 ? 0 : 1) : 0;
    keysDown.set(code, [who, map[code]]);
    press(who, map[code]);
  }
  function keyUp(code) {
    const k = keysDown.get(code);
    if (!k) return;
    keysDown.delete(code);
    release(k[0], k[1]);
  }

  // touch: un dito per comando (pointerId), la croce si può trascinare da una freccia all'altra
  const fingers = new Map();           // pointerId → { who, k, dir } | { swipe }
  const padState = new Map();          // chi → direzione della croce premuta (per disegnarla)
  function held(who, k) { for (const f of fingers.values()) if (f.who === who && f.k === k) return true; return false; }
  function releaseAll() {
    for (const f of fingers.values()) if (f.k === 'pad' && f.dir) release(f.who, f.dir);
    fingers.clear(); padState.clear();
    for (const b of (D ? D.boards : solo ? [solo] : [])) { b.inp.dir = 0; b.inp.soft = false; }
  }
  function padDir(k, p) {
    const dx = p.x - k.x, dy = p.y - k.y;
    if (Math.hypot(dx, dy) < k.r * 0.2) return null;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'rot' : 'down';
  }
  function ctrlAt(p) {
    let best = null, bd = Infinity;
    for (const k of geo.ctrls || []) {
      const d = Math.hypot(p.x - k.x, p.y - k.y);
      if (d <= k.r * (k.k === 'pad' ? 1.25 : 1.2) && d / k.r < bd) { best = k; bd = d / k.r; }
    }
    return best;
  }
  function setPad(f, dir) {
    if (f.dir === dir) return;
    if (f.dir) release(f.who, f.dir);
    f.dir = dir;
    if (dir) { padState.set(f.who, dir); press(f.who, dir); } else padState.delete(f.who);
  }
  function pointerDown(p) {
    if (p.type === 'touch' && !touchUI) { touchUI = true; padPlan = null; }
    const k = ctrlAt(p);
    if (k) {
      const f = { who: k.who, k: k.k, ctrl: k, dir: null };
      fingers.set(p.id, f);
      if (k.k === 'pad') setPad(f, padDir(k, p));
      else press(k.who, k.k);
      return;
    }
    // da soli (e sul mio pozzo): trascina per muovere, tocca per ruotare, giù veloce per far cadere, su per la riserva
    if (play === 'duo') return;
    if (holdHit && p.x >= holdHit.x && p.x <= holdHit.x + holdHit.w && p.y >= holdHit.y && p.y <= holdHit.y + holdHit.h && !versus()) { press(0, 'hold'); return; }
    fingers.set(p.id, { swipe: true, x: p.x, y: p.y, cx: 0, t: PP.time, moved: false, drop: false });
  }
  function pointerMove(p) {
    const f = fingers.get(p.id);
    if (!f) return;
    if (f.k === 'pad') { setPad(f, padDir(f.ctrl, p)); return; }
    if (!f.swipe) return;
    const b = boardOf(0), g = bgeo(0);
    if (!canAct(b) || !g) return;
    const dx = p.x - f.x - f.cx, step = Math.max(18, g.c * 0.9);
    if (Math.abs(dx) > step) { const s = Math.sign(dx); move(b, s, 0); f.cx += s * step; f.moved = true; }
    if (p.y - f.y > g.c * 2.5) f.drop = true;
  }
  function pointerUp(p) {
    const f = fingers.get(p.id);
    fingers.delete(p.id);
    if (!f) return;
    if (f.k === 'pad') { setPad(f, null); return; }
    if (!f.swipe) return;
    const g = bgeo(0);
    if (!g) return;
    if (f.drop && PP.time - f.t < 0.4) return press(0, 'drop');
    if (f.drop) return;
    if (!f.moved && p.y - f.y < -g.c * 2) return press(0, 'hold');
    if (!f.moved && Math.hypot(p.x - f.x, p.y - f.y) < 14) press(0, p.x < g.fx + g.fw * 0.3 ? 'rotl' : 'rot');
  }

  // ════════════════════════════════════════════════
  //  SCREENSHOT
  // ════════════════════════════════════════════════
  function stack(b, count) {
    for (let k = 0; k < count && !b.dead; k++) {
      if (!b.cur) spawn(b);
      const list = placements(b, b.cur.t, 0.2);
      if (!list.length) break;
      b.cur = { ...b.cur, r: list[0].r, x: list[0].x };
      hardDrop(b);
      if (b.clearing) { finishClear(b); spawn(b); }
    }
  }
  function demo(n) {
    if (versus()) {
      if (!D) return;
      D.cd = 0; D.go = 0; D.round = 2; D.wins = [1, 0]; D.left = 47;
      const [a, b] = D.boards;
      for (const bd of [a, b]) { if (bd.remote) Object.assign(bd, { remote: false, queue: [nextType(bd), nextType(bd), nextType(bd)] }); spawn(bd); }
      stack(a, 18); stack(b, 26);
      b.pending = []; a.pending = [{ n: 2, h: 3 }];
      for (let k = 0; k < 2; k++) { const row = new Array(COLS).fill('G'); row[6] = null; b.grid.shift(); b.grid.push(row); }
      a.sent = 3; b.sent = 2; a.hold = 'T'; b.hold = 'I';
      a.cur.y = 3; b.cur.y = 5;
      PP.clearFx(); PP.shake = 0;
      return;
    }
    const b = solo;
    stack(b, [0, 34, 70, 10][n] || 0);
    PP.clearFx(); PP.shake = 0;
    b.score = [0, 4200, 18650, 900][n] || b.score; b.lines = Math.max(b.lines, [0, 23, 61, 8][n] || 0); if (mode === 1) b.lines = Math.min(b.lines, 34);
    b.level = mode === 0 ? Math.floor(b.lines / 10) + 1 : 1; timer = [0, 95, 240, 20][n] || 0;
    b.hold = n ? 'T' : null; if (b.cur) b.cur.y = n === 2 ? 3 : 2;
  }

  // ════════════════════════════════════════════════
  //  HUD DOM: modalità alto-sinistra, scoreboard grande alto-centro,
  //  ping mini basso-sinistra solo online. Niente pillole, niente chip.
  // ════════════════════════════════════════════════
  const $id = id => document.getElementById(id);
  const hudMode = $id('hud-mode'), hudModeName = $id('hud-mode-name'), hudModeSub = $id('hud-mode-sub');
  const scoreEl = $id('scoreboard'), pingEl = $id('ping'), pingMs = $id('ping-ms');
  const sbNames = [$id('sb-name-1'), $id('sb-name-2'), $id('sb-name-3')];
  const sbVals = [$id('sb-val-1'), $id('sb-val-2'), $id('sb-val-3')];
  let hudCache = '';
  function syncHud() {
    const inGame = PP.state !== 'menu';
    hudMode.classList.toggle('hidden', !inGame);
    scoreEl.classList.toggle('hidden', !inGame);
    const ping = inGame && play === 'online' && net && net.rtt;
    pingEl.classList.toggle('hidden', !ping);
    if (ping) {
      const ms = Math.round(net.rtt);
      pingMs.textContent = ms + ' ms';
      pingEl.className = ms <= 100 ? '' : ms <= 200 ? 'warn' : 'bad';
    }
    if (!inGame) { hudCache = ''; return; }
    let name, sub, cells;
    if (!versus()) {
      name = MODES[mode];
      sub = ['Clear rows · speed rises', 'Clear 40 lines fast', 'Two minutes · max score'][mode];
      cells = solo ? soloStats(solo) : [['Score', 0], ['Level', 1], ['Lines', 0]];
    } else {
      name = play === 'cpu' ? 'vs Computer' : play === 'duo' ? '2 players' : 'Online';
      sub = (play === 'cpu' ? LEVELS[level] + ' · ' : '') + 'Best of 3 rounds';
      const secs = D ? Math.ceil(D.left) : 90;
      cells = D ? [[pname(0), D.wins[0]], [`Round ${D.round}`, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`], [pname(1), D.wins[1]]]
                : [['You', 0], ['Round 1', '1:30'], ['Rival', 0]];
    }
    const key = name + '|' + sub + '|' + cells.flat().join('|') + '|' + versus();
    if (key === hudCache) return;
    hudCache = key;
    hudModeName.textContent = name;
    hudModeSub.textContent = sub;
    scoreEl.classList.toggle('versus', versus());
    cells.forEach(([k, v], i) => { sbNames[i].textContent = k; sbVals[i].textContent = v; });
  }

  // ── fullscreen: pulsante rosso dentro il gioco, anche in menu ──
  // Safari iPhone non ha il fullscreen degli elementi: pulsante nascosto.
  // Se la richiesta viene rifiutata (iframe senza allowfullscreen) si nasconde.
  const btnFs = $id('btn-fullscreen');
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('pointerdown', e => e.stopPropagation());
  btnFs.addEventListener('click', e => {
    e.stopPropagation(); btnFs.blur();
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  // ════════════════════════════════════════════════
  //  SCHERMATA INIZIALE
  // ════════════════════════════════════════════════
  const recordEl = document.getElementById('record');
  const modeBtns = Array.from(document.querySelectorAll('[data-mode]'));
  const levelBtns = Array.from(document.querySelectorAll('[data-level]'));
  function paintMenu() {
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.mode) === mode)));
    levelBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === level)));
    const parts = [];
    const v = store.get(`best-${mode}`, null);
    if (v) parts.push(mode === 1 ? `Sprint best ${fmt(v)}` : `${MODES[mode]} best ${num(v)}`);
    const st = store.get('duel-' + level, { w: 0, l: 0 });
    if (st.w + st.l) parts.push(`vs ${LEVELS[level]}: ${st.w} won · ${st.l} lost`);
    recordEl.textContent = parts.join('  ·  ');
  }
  const onPick = (list, fn) => list.forEach(b => b.addEventListener('click', () => { b.blur(); sfx.click(); fn(b); paintMenu(); }));
  onPick(modeBtns, b => { mode = Number(b.dataset.mode); store.set('mode', mode); });
  onPick(levelBtns, b => { level = Number(b.dataset.level); store.set('level', level); });
  const go = (id, opts) => document.getElementById(id).addEventListener('click', e => { e.currentTarget.blur(); PP.start(opts); });
  go('btn-solo', { play: 'solo' });
  go('btn-cpu', { play: 'cpu' });
  go('btn-duo', { play: 'duo' });
  document.getElementById('btn-online').addEventListener('click', e => {
    e.currentTarget.blur();
    if (!window.PewPlayLobby) return;
    window.PewPlayLobby.open({ game: GAME_ID, max: 2, title: 'Play online', gameTitle: 'Block Drop', onReady: startOnline, onCancel: PP.showMain });
  });
  window.addEventListener('pewplay-theme', applyTheme);
  applyTheme();

  // chi tiene il gioco nascosto per 15 s esce dalla partita online
  document.addEventListener('visibilitychange', () => {
    if (!net) return;
    net.hiddenAt = document.hidden ? performance.now() : 0;
  });
  window.addEventListener('pagehide', () => leaveOnline());
  window.addEventListener('beforeunload', () => leaveOnline());

  const game = {
    id: GAME_ID,
    lastOpts: { play: 'solo' },
    menu() { leaveOnline(); if (play === 'online') play = 'solo'; solo = null; D = null; releaseAll(); keysDown.clear(); paintMenu(); },
    pauseText() {
      if (!versus()) return solo ? `${MODES[mode]} · ${num(solo.score)} points · ${solo.lines} lines` : '';
      return D ? `Round ${D.round} · ${scoreLine()}` : '';
    },
    pause() {
      releaseAll(); keysDown.clear();
      if (play !== 'online') return false;
      onlinePause();
      return true;
    },
    init() {
      mode = clamp(store.get('mode', 0), 0, 2);
      level = clamp(store.get('level', 1), 0, 2);
    },
    start(opts) {
      leaveOnline();
      if (opts && opts.play) { play = opts.play; game.lastOpts = opts; }
      releaseAll(); keysDown.clear(); padPlan = null;
      if (play === 'solo') startSolo();
      else { solo = null; D = null; newMatch(); }
      layout();
    },
    resize() { padPlan = null; },
    update(dt) {
      if (play === 'solo') updateSolo(dt);
      else if (play === 'online') { if (net && !net.waiting) updateVersus(dt); }
      else updateVersus(dt);
    },
    tick(dt) {
      if (play !== 'online' || !net) return;
      if (net.hiddenAt && performance.now() - net.hiddenAt > 15000) {
        leaveOnline();
        PP.state = 'over';
        PP.panel('Match over', 'You were away too long and left the online match.', [{ label: 'Main menu', primary: true, onClick: PP.showMain }]);
        return;
      }
      if (PP.state !== 'playing' && D) for (const b of D.boards) if (b.dead) b.deadT += dt;
      sendMine(false);
      watchdog();
    },
    draw, keyDown, keyUp, pointerDown, pointerMove, pointerUp, demo,
  };
  PP.run(game);
})();
