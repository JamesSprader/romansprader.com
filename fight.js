// ===== BATTLE ARENA: Armored Hero vs. the Glitch King =====
// Old-school 2D fighting game. All art is drawn with blocks in code.
(() => {
  const W = 384, H = 216, GROUND = 188;
  const cv = document.getElementById("fightCanvas");
  const ctx = cv.getContext("2d");
  const arena = document.getElementById("arena");

  // ---------- Input ----------
  const keys = {}, pressed = {};
  const KEYMAP = {
    ArrowLeft: "left", a: "left", A: "left",
    ArrowRight: "right", d: "right", D: "right",
    ArrowUp: "up", w: "up", W: "up",
    ArrowDown: "down", s: "down", S: "down",
    j: "punch", J: "punch", k: "kick", K: "kick", l: "blast", L: "blast",
    Enter: "start", " ": "start",
  };
  addEventListener("keydown", (e) => {
    if (!running) return;
    if (e.key === "Escape") return closeArena();
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    if (!keys[k]) pressed[k] = true;
    keys[k] = true;
  });
  addEventListener("keyup", (e) => {
    const k = KEYMAP[e.key];
    if (k) keys[k] = false;
  });
  document.querySelectorAll(".pad button").forEach((b) => {
    const k = b.dataset.k;
    const down = (e) => { e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; if (k === "punch") pressed.start = true; };
    const up = (e) => { e.preventDefault(); keys[k] = false; };
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointerleave", up);
    b.addEventListener("pointercancel", up);
  });

  // ---------- Sound (tiny retro beeps) ----------
  let actx = null, muted = false;
  function sfx(freq, dur = 0.08, type = "square", vol = 0.05, slide = 0) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* no sound available */ }
  }
  function jingle(notes) { notes.forEach((n, i) => setTimeout(() => sfx(n, 0.15, "square", 0.05), i * 140)); }
  document.getElementById("muteBtn").onclick = (e) => {
    muted = !muted;
    e.target.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
  };

  // ---------- Moves ----------
  // box = [forward offset, y offset, width, height] when facing right
  const MOVES = {
    punch: { start: 5, active: 4, rec: 9, dmg: 6, box: [10, -42, 24, 9], shout: "POW!" },
    kick: { start: 8, active: 5, rec: 14, dmg: 9, box: [4, -31, 31, 10], shout: "BAM!" },
    blast: { start: 12, active: 0, rec: 16 },
  };
  const SPEED = 1.7, GRAVITY = 0.45, JUMP = -8.2, BLAST_COOLDOWN = 110;

  // ---------- Game state ----------
  let running = false, raf = null;
  let hero, villain, projectiles, sparks, pops;
  let phase, phaseT, timer, round, wins, result, shake = 0;
  let ai;

  function makeFighter(isHero, x) {
    return { isHero, x, y: GROUND, vx: 0, vy: 0, hp: 100, shown: 100, face: isHero ? 1 : -1,
      state: "idle", t: 0, move: null, hit: false, cool: 0, flash: 0, blocking: false, anim: 0 };
  }

  function startMatch() {
    round = 1;
    wins = { h: 0, v: 0 };
    resetRound();
  }

  function resetRound() {
    hero = makeFighter(true, 110);
    villain = makeFighter(false, W - 110);
    projectiles = []; sparks = []; pops = [];
    timer = 60 * 60;
    phase = "intro"; phaseT = 0;
    ai = { wait: 40, held: {} };
    sfx(220, 0.2, "square", 0.04, 220);
  }

  function endRound() {
    let w = null;
    if (hero.hp > villain.hp) w = "h"; else if (villain.hp > hero.hp) w = "v";
    if (w) wins[w]++;
    if (wins.h >= 2 || wins.v >= 2) {
      phase = "over"; phaseT = 0;
      result = wins.h >= 2 ? "win" : "lose";
      if (result === "win") jingle([523, 659, 784, 1047, 784, 1047]);
      else jingle([392, 330, 262, 196]);
    } else {
      round++;
      resetRound();
    }
  }

  // ---------- Fighter logic ----------
  function hurtbox(f) { return { x: f.x - 11, y: f.y - 56, w: 22, h: 56 }; }
  function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

  function physics(f) {
    f.x += f.vx;
    f.vy += GRAVITY;
    f.y += f.vy;
    if (f.y >= GROUND) {
      f.y = GROUND; f.vy = 0;
      if (f.state === "jump") f.state = "idle";
    }
    f.x = Math.max(14, Math.min(W - 14, f.x));
  }

  function startMove(f, name) {
    f.state = "attack"; f.move = name; f.t = 0; f.hit = false;
    if (name === "blast") f.cool = BLAST_COOLDOWN;
    sfx(name === "kick" ? 160 : 240, 0.05, "triangle", 0.04);
  }

  function control(f, o, inp) {
    const onGround = f.y >= GROUND;
    if (f.cool > 0) f.cool--;
    if (f.flash > 0) f.flash--;
    f.anim++;
    f.shown += (f.hp - f.shown) * 0.08;

    if (f.state === "ko") { if (onGround) f.vx *= 0.85; physics(f); return; }
    if (f.state === "hit" || f.state === "blockstun") {
      f.t--;
      f.vx *= 0.85;
      if (f.t <= 0) f.state = onGround ? "idle" : "jump";
      physics(f); return;
    }
    if (f.state === "attack") {
      f.t++;
      const m = MOVES[f.move];
      if (f.move === "blast" && f.t === m.start) spawnProjectile(f);
      if (f.move !== "blast" && f.t >= m.start && f.t < m.start + m.active && !f.hit) checkHit(f, o, m);
      if (f.t >= m.start + m.active + m.rec) { f.state = onGround ? "idle" : "jump"; f.move = null; }
      if (onGround) f.vx *= 0.7;
      physics(f); return;
    }

    // Free to act
    if (onGround) f.face = o.x > f.x ? 1 : -1;
    const back = f.face === 1 ? inp.left : inp.right;
    f.blocking = onGround && (inp.down || back);

    if (inp.punch) { startMove(f, "punch"); physics(f); return; }
    if (inp.kick) { startMove(f, "kick"); physics(f); return; }
    if (inp.blast && f.cool <= 0 && onGround) { startMove(f, "blast"); physics(f); return; }

    if (onGround) {
      if (inp.up && !inp.down) {
        f.vy = JUMP;
        f.vx = (inp.right ? 1.9 : 0) - (inp.left ? 1.9 : 0);
        f.state = "jump";
        sfx(300, 0.12, "square", 0.03, 300);
      } else if (inp.down) {
        f.vx = 0; f.state = "block";
      } else {
        f.vx = (inp.right ? SPEED : 0) - (inp.left ? SPEED : 0);
        if (back) f.vx *= 0.8;
        f.state = f.vx !== 0 ? "walk" : "idle";
      }
    }
    physics(f);
  }

  function checkHit(f, o, m) {
    if (o.state === "ko") return;
    const [dx, dy, w, h] = m.box;
    const box = { x: f.face === 1 ? f.x + dx : f.x - dx - w, y: f.y + dy, w, h };
    if (overlap(box, hurtbox(o))) {
      f.hit = true;
      applyHit(o, f.face, m.dmg, f.face === 1 ? box.x + w : box.x, box.y + h / 2, m.shout);
    }
  }

  function applyHit(o, dir, dmg, hx, hy, shout) {
    const canBlock = o.blocking && o.y >= GROUND && ["idle", "walk", "block"].includes(o.state);
    if (canBlock) {
      o.hp = Math.max(0, o.hp - 1);
      o.state = "blockstun"; o.t = 10; o.vx = dir * 2;
      sfx(180, 0.06, "triangle", 0.05);
      burst(hx, hy, "#cfd8ff", 4);
      pop(hx, hy, "BLOCK", "#cfd8ff");
    } else {
      if (!o.isHero) dmg = Math.round(dmg * 1.1); // hero hits a little harder
      else dmg = Math.round(dmg * 0.85);        // villain hits a little softer
      o.hp = Math.max(0, o.hp - dmg);
      o.state = "hit"; o.t = 16; o.vx = dir * 3; o.flash = 6; o.move = null;
      if (o.y < GROUND) o.vy = -3;
      shake = 6;
      sfx(120, 0.14, "sawtooth", 0.06, -70);
      burst(hx, hy, "#ffd166", 9);
      pop(hx, hy, shout, "#ffd166");
    }
    if (o.hp <= 0) knockOut(o, dir);
  }

  function knockOut(f, dir) {
    f.state = "ko"; f.vy = -5; f.vx = dir * 2.5;
    phase = "ko"; phaseT = 0; shake = 12;
    sfx(90, 0.5, "sawtooth", 0.07, -60);
  }

  function spawnProjectile(f) {
    const col = f.isHero ? suit().C : "#ff3df2";
    projectiles.push({ x: f.x + f.face * 26, y: f.y - 38, vx: f.face * 4, owner: f, col });
    sfx(f.isHero ? 880 : 500, 0.25, "square", 0.04, -500);
  }

  function updateProjectiles() {
    projectiles.forEach((p) => {
      p.x += p.vx;
      const target = p.owner === hero ? villain : hero;
      if (!p.dead && target.state !== "ko" && overlap({ x: p.x - 5, y: p.y - 4, w: 10, h: 8 }, hurtbox(target))) {
        p.dead = true;
        applyHit(target, Math.sign(p.vx), 10, p.x, p.y, "ZAP!");
      }
      if (p.x < -10 || p.x > W + 10) p.dead = true;
    });
    // Two blasts crash into each other
    for (const a of projectiles) for (const b of projectiles) {
      if (a !== b && !a.dead && !b.dead && a.owner !== b.owner && Math.abs(a.x - b.x) < 10 && Math.abs(a.y - b.y) < 10) {
        a.dead = b.dead = true;
        burst((a.x + b.x) / 2, a.y, "#ffffff", 12);
        sfx(600, 0.2, "square", 0.05, -400);
      }
    }
    projectiles = projectiles.filter((p) => !p.dead);
  }

  // ---------- Villain brain ----------
  function aiInput() {
    if (ai.wait > 0) { ai.wait--; return ai.held; }
    const v = villain, h = hero, dist = Math.abs(h.x - v.x);
    const fwd = h.x > v.x ? "right" : "left", back = fwd === "right" ? "left" : "right";
    const lvl = Math.min(round, 3);
    const skill = 0.15 + 0.15 * lvl;           // round 1: 30%, 2: 45%, 3: 60%
    const delay = Math.max(10, 30 - lvl * 6);   // slower reactions in early rounds
    const inp = {};
    let held = {};
    const threat = projectiles.some((p) => p.owner === h && Math.abs(p.x - v.x) < 90 && Math.sign(v.x - p.x) === Math.sign(p.vx));
    const heroSwinging = h.state === "attack" && h.move !== "blast" && dist < 50;

    if (threat && Math.random() < skill) {
      if (Math.random() < 0.5) { inp.up = true; held = { [fwd]: true }; } else held = { down: true };
    } else if (heroSwinging && Math.random() < skill) {
      held = { down: true };
    } else if (dist > 120) {
      if (v.cool <= 0 && Math.random() < 0.35) inp.blast = true; else held = { [fwd]: true };
    } else if (dist > 36) {
      const r = Math.random();
      if (r < 0.1) { inp.up = true; held = { [fwd]: true }; }
      else if (r < 0.2 && v.cool <= 0) inp.blast = true;
      else held = { [fwd]: true };
    } else {
      const r = Math.random();
      if (r < 0.35) inp.punch = true;
      else if (r < 0.65) inp.kick = true;
      else if (r < 0.8) held = { [back]: true };
      else if (r < 0.9) held = { down: true };
      // otherwise: pause and taunt (gives the hero an opening)
    }
    ai.held = held;
    ai.wait = delay + Math.floor(Math.random() * 10);
    return Object.assign({}, held, inp);
  }

  function playerInput() {
    return {
      left: keys.left, right: keys.right, up: keys.up, down: keys.down,
      punch: pressed.punch, kick: pressed.kick, blast: pressed.blast,
    };
  }

  // ---------- Effects ----------
  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      sparks.push({ x, y, vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 4, life: 20 + Math.random() * 10, col });
    }
  }
  function pop(x, y, txt, col) { pops.push({ x, y: y - 6, txt, col, life: 40 }); }

  // ---------- Main update ----------
  function update() {
    phaseT++;
    const none = {};
    if (phase === "intro") {
      control(hero, villain, none); control(villain, hero, none);
      if (phaseT === 90) sfx(440, 0.3, "square", 0.05, 440);
      if (phaseT > 140) { phase = "fight"; phaseT = 0; }
    } else if (phase === "fight") {
      timer--;
      control(hero, villain, playerInput());
      if (phase === "fight") control(villain, hero, aiInput());
      updateProjectiles();
      if (phase === "fight" && timer <= 0) { phase = "timeout"; phaseT = 0; sfx(200, 0.4, "square", 0.05); }
    } else if (phase === "ko" || phase === "timeout") {
      const slow = phase === "ko" && phaseT < 50 && phaseT % 2;
      if (!slow) { control(hero, villain, none); control(villain, hero, none); updateProjectiles(); }
      if (phaseT > 160) endRound();
    } else if (phase === "over") {
      control(hero, villain, none); control(villain, hero, none);
      if (phaseT > 60 && (pressed.start || pressed.punch)) startMatch();
    }

    // keep fighters from walking through each other
    const dx = villain.x - hero.x;
    if (Math.abs(dx) < 22 && Math.abs(hero.y - villain.y) < 40 && hero.state !== "ko" && villain.state !== "ko") {
      const push = ((22 - Math.abs(dx)) / 2) * (Math.sign(dx) || 1);
      hero.x = Math.max(14, Math.min(W - 14, hero.x - push));
      villain.x = Math.max(14, Math.min(W - 14, villain.x + push));
    }

    sparks.forEach((s) => { s.x += s.vx; s.y += s.vy; s.vy += 0.3; s.life--; });
    sparks = sparks.filter((s) => s.life > 0);
    pops.forEach((p) => { p.y -= 0.5; p.life--; });
    pops = pops.filter((p) => p.life > 0);
    if (shake > 0) shake--;
    for (const k in pressed) pressed[k] = false;
  }

  // ---------- Drawing ----------
  function suit() { return window.currentSuit || { R: "#b3121a", G: "#f2b632", C: "#66f6ff" }; }
  function r(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
  function text(s, x, y, size, col, align = "center") {
    ctx.font = `${size}px "Press Start 2P", monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = "#000"; ctx.fillText(s, x + 2, y + 2);
    ctx.fillStyle = col; ctx.fillText(s, x, y);
  }

  // Background painted once
  const bg = document.createElement("canvas");
  bg.width = W; bg.height = H;
  (function paintBackground() {
    const b = bg.getContext("2d");
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const g = b.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, "#0b1026"); g.addColorStop(1, "#3a1d55");
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    b.fillStyle = "#fff";
    for (let i = 0; i < 60; i++) b.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 110), rnd() < 0.2 ? 2 : 1, rnd() < 0.2 ? 2 : 1);
    // square moon
    b.fillStyle = "#f4f1c9"; b.fillRect(300, 22, 22, 22);
    b.fillStyle = "#d9d4a3"; b.fillRect(304, 27, 5, 5); b.fillRect(313, 35, 4, 4);
    // far blocky mountains
    b.fillStyle = "#1d2350";
    for (let x = 0; x < W; x += 8) {
      const h = 40 + Math.sin(x / 37) * 20 + Math.sin(x / 13) * 8;
      b.fillRect(x, GROUND - 30 - Math.round(h / 8) * 8, 8, 200);
    }
    // near hills
    b.fillStyle = "#1f3b2a";
    for (let x = 0; x < W; x += 8) {
      const h = 18 + Math.sin(x / 23 + 2) * 10;
      b.fillRect(x, GROUND - Math.round(h / 8) * 8, 8, 200);
    }
    // blocky trees
    [[40, 3], [150, 2], [250, 3], [345, 2]].forEach(([tx, s]) => {
      b.fillStyle = "#5b3c24"; b.fillRect(tx, GROUND - 8 * s - 8, 6, 8 * s + 8);
      b.fillStyle = "#2e7d32"; b.fillRect(tx - 9, GROUND - 8 * s - 26, 24, 20);
      b.fillStyle = "#3f9a45"; b.fillRect(tx - 5, GROUND - 8 * s - 32, 16, 8);
    });
    // ground blocks
    for (let x = 0; x < W; x += 8) {
      for (let y = GROUND; y < H; y += 8) {
        b.fillStyle = y === GROUND ? (x / 8) % 2 ? "#5dab3c" : "#66b845" : ((x + y) / 8) % 2 ? "#7a5232" : "#6d4a2c";
        b.fillRect(x, y, 8, 8);
      }
    }
    b.fillStyle = "#3f7a27"; b.fillRect(0, GROUND + 6, W, 2);
  })();

  function drawFighter(f) {
    const heroCols = suit();
    const c = f.isHero
      ? { R: heroCols.R, G: heroCols.G, C: heroCols.C, D: "#1a1a1a" }
      : { R: "#4a2470", G: "#1b1b1f", C: "#ff3df2", D: "#ff3df2" };
    if (f.flash > 0 && f.flash % 2) { c.R = c.G = "#ffffff"; }

    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    if (f.state === "ko" && f.y >= GROUND) { ctx.translate(0, -12); ctx.rotate(-f.face * Math.PI / 2); }
    ctx.scale(f.face, 1);
    if (!f.isHero) ctx.scale(1.08, 1.08);

    const atk = f.state === "attack" ? f.move : null;
    const swing = atk && f.t >= MOVES[atk].start - 2;
    const walk = f.state === "walk" ? Math.round(Math.sin(f.anim * 0.3) * 3) : 0;
    const bob = f.state === "idle" ? Math.round(Math.sin(f.anim / 12)) : 0;
    const air = f.y < GROUND && f.state !== "ko";
    const blocking = f.state === "block" || f.state === "blockstun";

    // legs
    if (air) {
      r(-9, -20, 8, 12, c.R); r(1, -20, 8, 12, c.R);
      r(-9, -10, 8, 4, c.G); r(1, -10, 8, 4, c.G);
      if (f.isHero) { r(-8, -6, 6, 3, c.C); r(2, -6, 6, 3, c.C); } // boot jets
    } else {
      r(-9 - walk, -16, 8, 16, c.R); r(-9 - walk, -4, 8, 4, c.G);
      if (atk === "kick" && swing) { r(4, -31, 28, 8, c.R); r(28, -32, 7, 10, c.G); }
      else { r(1 + walk, -16, 8, 16, c.R); r(1 + walk, -4, 8, 4, c.G); }
    }

    ctx.translate(0, bob);
    // back arm
    r(-17, -37, 6, 17, c.R); r(-17, -22, 6, 4, c.G);
    // torso
    r(-12, -38, 24, 22, c.R);
    r(-12, -20, 24, 4, c.G);
    r(-8, -35, 16, 10, c.G);
    r(-3, -33, 6, 6, c.C);
    // head
    r(-9, -54, 18, 16, c.R);
    if (f.isHero) {
      r(-4, -51, 13, 11, c.G);
      r(-1, -48, 4, 2, c.C); r(5, -48, 4, 2, c.C);
      r(0, -43, 8, 1, c.D);
    } else {
      r(-4, -51, 13, 11, "#111");
      const glitch = Math.random() < 0.05 ? 2 : 0;
      r(-1 + glitch, -48, 4, 3, c.C); r(5 + glitch, -48, 4, 3, c.C);
      r(0, -43, 8, 2, c.C);
      // crown
      r(-9, -58, 18, 4, "#f2b632");
      r(-9, -62, 4, 4, "#f2b632"); r(-2, -62, 4, 4, "#f2b632"); r(5, -62, 4, 4, "#f2b632");
      r(-1, -57, 2, 2, "#ff3df2");
    }
    // front arm
    if (atk === "punch" && swing) { r(10, -40, 20, 7, c.R); r(28, -41, 7, 9, c.G); }
    else if (atk === "blast" && f.t >= MOVES.blast.start - 4) {
      r(10, -40, 18, 7, c.R); r(26, -41, 4, 9, c.C);
      ctx.globalAlpha = 0.5; r(28, -44, 6, 15, c.C); ctx.globalAlpha = 1;
    } else if (atk === "blast") { r(11, -37, 6, 12, c.R); r(13, -33, 8, 8, c.C); } // charging
    else if (blocking) { r(9, -52, 7, 24, c.R); r(9, -54, 7, 4, c.G); }
    else { r(11, -37, 6, 17, c.R); r(11, -22, 6, 4, c.G); }
    ctx.restore();
  }

  function drawProjectile(p) {
    ctx.globalAlpha = 0.35;
    r(p.x - 9 - p.vx * 2, p.y - 3, 10, 6, p.col);
    ctx.globalAlpha = 1;
    r(p.x - 6, p.y - 5, 12, 10, p.col);
    r(p.x - 3, p.y - 2, 6, 4, "#ffffff");
  }

  function bar(x, y, w, f, rev, col) {
    r(x - 2, y - 2, w + 4, 12, "#000");
    r(x, y, w, 8, "#5a0d12");
    const sw = Math.round((w * f.shown) / 100), hw = Math.round((w * f.hp) / 100);
    r(rev ? x + w - sw : x, y, sw, 8, "#ffffff");
    r(rev ? x + w - hw : x, y, hw, 8, col);
  }

  function drawHUD() {
    bar(10, 10, 150, hero, false, "#ffd166");
    bar(W - 160, 10, 150, villain, true, "#ffd166");
    text("ROMAN", 10, 32, 7, "#ffffff", "left");
    text("GLITCH KING", W - 10, 32, 7, "#ff3df2", "right");
    // wins
    for (let i = 0; i < 2; i++) {
      r(10 + i * 10, 38, 7, 7, i < wins.h ? "#66f6ff" : "#333");
      r(W - 17 - i * 10, 38, 7, 7, i < wins.v ? "#ff3df2" : "#333");
    }
    // blast meter
    const ready = hero.cool <= 0;
    r(36, 39, 52, 6, "#000");
    r(37, 40, Math.round(50 * (1 - hero.cool / BLAST_COOLDOWN)), 4, ready ? suit().C : "#2a6b73");
    if (ready && phase === "fight" && Math.floor(hero.anim / 20) % 2) text("L", 96, 46, 6, suit().C, "left");
    // timer
    r(W / 2 - 16, 6, 32, 20, "#000");
    text(String(Math.max(0, Math.ceil(timer / 60))), W / 2, 22, 10, timer < 600 ? "#ff5b5b" : "#ffffff");
  }

  function drawBanner() {
    if (phase === "intro") {
      if (phaseT < 90) text("ROUND " + round, W / 2, 95, 16, "#ffd166");
      else text("FIGHT!", W / 2, 95, 20, "#ff5b5b");
    } else if (phase === "ko") {
      text("K.O.!", W / 2, 95, 24, "#ff5b5b");
    } else if (phase === "timeout") {
      text("TIME!", W / 2, 95, 20, "#ffd166");
    } else if (phase === "over") {
      ctx.globalAlpha = 0.55; r(0, 60, W, 80, "#000"); ctx.globalAlpha = 1;
      if (result === "win") {
        text("YOU WIN!", W / 2, 92, 18, "#ffd166");
        text("The block world is safe!", W / 2, 112, 7, "#66f6ff");
      } else {
        text("SO CLOSE!", W / 2, 92, 18, "#ff5b5b");
        text("Every hero gets back up!", W / 2, 112, 7, "#ffffff");
      }
      if (Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR PUNCH TO PLAY AGAIN", W / 2, 130, 6, "#ffffff");
    }
  }

  function draw() {
    ctx.save();
    if (shake) ctx.translate(Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake));
    ctx.drawImage(bg, 0, 0);
    // shadows
    [hero, villain].forEach((f) => {
      const s = Math.max(0.4, 1 - (GROUND - f.y) / 120);
      ctx.globalAlpha = 0.35; r(f.x - 12 * s, GROUND - 2, 24 * s, 3, "#000"); ctx.globalAlpha = 1;
    });
    // draw the KO'd fighter underneath
    [villain, hero].sort((a, b) => (a.state === "ko") - (b.state === "ko")).reverse().forEach(drawFighter);
    projectiles.forEach(drawProjectile);
    sparks.forEach((s) => r(Math.round(s.x), Math.round(s.y), 3, 3, s.col));
    pops.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life / 15); text(p.txt, p.x, p.y, 8, p.col); ctx.globalAlpha = 1; });
    ctx.restore();
    drawHUD();
    drawBanner();
  }

  function loop() {
    if (!running) return;
    update();
    draw();
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function openArena() {
    arena.hidden = false;
    document.body.style.overflow = "hidden";
    running = true;
    for (const k in keys) keys[k] = false;
    startMatch();
    cancelAnimationFrame(raf);
    loop();
  }
  function closeArena() {
    running = false;
    cancelAnimationFrame(raf);
    arena.hidden = true;
    document.body.style.overflow = "";
  }
  document.getElementById("closeArena").onclick = closeArena;
  document.getElementById("fightBtn").onclick = openArena;
  window.openArena = openArena;
  // read-only peek at the match, handy for testing
  window.fightStatus = () => ({ phase, round, wins: { ...wins }, heroHp: hero.hp, villainHp: villain.hp, heroState: hero.state, villainState: villain.state, timer: Math.ceil(timer / 60) });
})();
