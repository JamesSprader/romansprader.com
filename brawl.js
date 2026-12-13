// ===== BLOCK CITY BRAWL =====
// Side-scrolling beat-'em-up: walk through the city, clear each wave, beat the boss.
// All characters and art are original and drawn with blocks in code.
(() => {
  const W = 384, H = 216;
  const FT = 136;          // y of the far edge of the street (z = 0)
  const DEPTH = 66;        // how far "toward the camera" you can walk
  const LEVEL_W = 2400;
  const cv = document.getElementById("brawlCanvas");
  const ctx = cv.getContext("2d");
  const overlay = document.getElementById("brawl");

  // ---------- Input ----------
  const keys = {}, pressed = {};
  const KEYMAP = {
    ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right",
    ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down",
    j: "punch", J: "punch", k: "kick", K: "kick", l: "blast", L: "blast",
    " ": "jump", i: "jump", I: "jump", Enter: "start",
  };
  addEventListener("keydown", (e) => {
    if (!running) return;
    if (e.key === "Escape") return closeBrawl();
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    if (!keys[k]) pressed[k] = true;
    keys[k] = true;
  });
  addEventListener("keyup", (e) => { const k = KEYMAP[e.key]; if (k) keys[k] = false; });
  document.querySelectorAll("#brawl .pad button").forEach((b) => {
    const k = b.dataset.k;
    const down = (e) => { e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; if (k === "punch") pressed.start = true; };
    const up = (e) => { e.preventDefault(); keys[k] = false; };
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointerleave", up);
    b.addEventListener("pointercancel", up);
  });

  // ---------- Sound ----------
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
    } catch (e) { /* no sound */ }
  }
  function jingle(notes) { notes.forEach((n, i) => setTimeout(() => sfx(n, 0.15, "square", 0.05), i * 140)); }
  document.getElementById("brawlMute").onclick = (e) => {
    muted = !muted;
    e.target.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
  };

  // ---------- Enemy types ----------
  const TYPES = {
    bitbot:    { name: "BIT BOT",     hp: 18, speed: 1.0, dmg: 5,  reach: 22, cd: 80,  windup: 16, score: 100, scale: 0.8,  w: 9,
                 look: { id: "bitbot", R: "#8a94a6", G: "#4b5263", C: "#ff4040" } },
    blockhead: { name: "BLOCKHEAD",   hp: 32, speed: 0.8, dmg: 7,  reach: 24, cd: 85,  windup: 18, score: 200, scale: 1.0,  w: 10,
                 look: { id: "blockhead", R: "#3b5bdb", G: "#1e2a5a", C: "#ffffff" } },
    zapper:    { name: "ZAPPER",      hp: 22, speed: 0.9, dmg: 5,  ranged: true, cd: 140, windup: 24, score: 250, scale: 0.95, w: 10,
                 look: { id: "zapper", R: "#2f9e44", G: "#1b5e2a", C: "#d4ff3b" } },
    brute:     { name: "BRICK BRUTE", hp: 55, speed: 0.6, dmg: 9, reach: 28, cd: 120, windup: 24, charge: true, score: 400, scale: 1.3, w: 14,
                 look: { id: "brute", R: "#9c3b2b", G: "#5a1f15", C: "#ffd166" } },
    boss:      { name: "THE DEMOLISHER", hp: 280, speed: 0.8, dmg: 12, score: 5000, scale: 2.0, w: 26, boss: true },
  };

  // Waves: the camera locks at "at" until every enemy is beaten
  const WAVES = [
    { at: 0,    list: ["bitbot", "bitbot"] },
    { at: 420,  list: ["bitbot", "blockhead", "bitbot"] },
    { at: 860,  list: ["blockhead", "zapper", "bitbot", "blockhead"] },
    { at: 1300, list: ["brute", "bitbot", "zapper"] },
    { at: 1720, list: ["blockhead", "brute", "bitbot", "zapper"] },
    { at: LEVEL_W - W, list: ["boss"], boss: true },
  ];
  const CRATE_SPOTS = [[300, 10], [640, 50], [1100, 20], [1520, 55], [1640, 25], [1900, 15], [2150, 45]];

  // ---------- Hero moves ----------
  const HMOVES = {
    p1: { start: 3, active: 3, rec: 7, dmg: 5, reach: [4, 26], shout: "POW!" },
    p2: { start: 3, active: 3, rec: 7, dmg: 5, reach: [4, 26], shout: "POW!" },
    p3: { start: 5, active: 4, rec: 14, dmg: 9, reach: [2, 28], kd: true, shout: "BOOM!" },
    kick: { start: 6, active: 4, rec: 14, dmg: 9, reach: [2, 32], push: 4, shout: "BAM!" },
    jkick: { dmg: 10, reach: [0, 30], kd: true, shout: "WHAM!" },
    blast: { start: 10, active: 0, rec: 14 },
  };

  // ---------- State ----------
  let running = false, raf = null;
  let hero, enemies, shots, rocks, pickups, crates, sparks, pops;
  let camX, waveIdx, waveActive, spawnQueue, spawnT, phase, phaseT, score, best, banner, shake, bossRef, calledBackup;

  function loadBest() { try { return parseInt(localStorage.getItem("brawlBest") || "0", 10) || 0; } catch (e) { return 0; } }
  function saveBest() { try { localStorage.setItem("brawlBest", String(best)); } catch (e) {} }

  function makeHero() {
    return { type: "hero", x: 70, z: 34, y: 0, vx: 0, vz: 0, vy: 0, hp: 100, maxHp: 100, face: 1,
      state: "idle", t: 0, move: null, combo: 0, comboT: 0, cd: 0, inv: 60, lives: 3, anim: 0, hitSet: new Set(), jk: false, flash: 0 };
  }
  function makeEnemy(type, x, z) {
    const T = TYPES[type];
    return { type, T, x, z, y: 0, vx: 0, vz: 0, vy: 0, hp: T.hp, maxHp: T.hp, face: -1, state: T.boss ? "enter" : "walkin",
      t: 0, cd: 50 + Math.random() * 60, anim: Math.floor(Math.random() * 100), inv: 0, flash: 0, showBar: 0,
      engaged: false, wanderZ: Math.random() * DEPTH, angry: false, mode: null };
  }

  function newGame() {
    hero = makeHero();
    enemies = []; shots = []; rocks = []; pickups = []; sparks = []; pops = [];
    crates = CRATE_SPOTS.map(([x, z]) => ({ x, z, hp: 1 }));
    camX = 0; waveIdx = 0; waveActive = false; spawnQueue = []; spawnT = 0;
    score = 0; best = loadBest(); banner = null; shake = 0; bossRef = null; calledBackup = false;
    phase = "intro"; phaseT = 0;
  }

  // ---------- Waves & camera ----------
  function startWave() {
    const wv = WAVES[waveIdx];
    waveActive = true;
    let side = 1;
    spawnQueue = wv.list.map((type, i) => ({ type, delay: i === 0 ? 10 : 45, side: (side = -side, type === "boss" ? 1 : (i === 0 ? 1 : side)) }));
    spawnT = 0;
    if (wv.boss) {
      phase = "bossintro"; phaseT = 0;
      jingle([196, 185, 175, 165, 155]);
    }
  }

  function updateSpawns() {
    if (!spawnQueue.length) return;
    spawnT++;
    if (spawnT >= spawnQueue[0].delay) {
      const s = spawnQueue.shift();
      spawnT = 0;
      const x = s.side > 0 ? camX + W + 30 : camX - 30;
      const e = makeEnemy(s.type, x, 8 + Math.random() * (DEPTH - 16));
      if (s.type === "boss") { e.z = DEPTH / 2; bossRef = e; }
      enemies.push(e);
    }
  }

  function updateCamera() {
    const next = WAVES[waveIdx];
    const maxCam = waveActive ? WAVES[waveIdx].at : (next ? next.at : LEVEL_W - W);
    const target = Math.max(camX, Math.min(maxCam, hero.x - 150));
    camX += (target - camX) * 0.12;
    if (Math.abs(target - camX) < 0.5) camX = target;
    if (!waveActive && next && camX >= next.at - 1) startWave();
    if (waveActive && !spawnQueue.length && enemies.every((e) => e.gone)) {
      waveActive = false;
      enemies = [];
      waveIdx++;
      if (waveIdx < WAVES.length) sfx(660, 0.15, "square", 0.04, 200);
    }
  }

  // ---------- Hero ----------
  function startHeroMove(name) {
    const h = hero;
    h.state = "attack"; h.move = name; h.t = 0; h.hitSet = new Set();
    sfx(name === "kick" ? 160 : 260, 0.05, "triangle", 0.04);
  }

  function updateHero() {
    const h = hero;
    h.anim++;
    if (h.cd > 0) h.cd--;
    if (h.inv > 0) h.inv--;
    if (h.flash > 0) h.flash--;
    if (h.comboT > 0) h.comboT--; else h.combo = 0;

    if (h.state === "down") {
      h.t++;
      airPhysics(h);
      if (h.t > 70) {
        if (h.hp <= 0) loseLife();
        else { h.state = "idle"; h.inv = 60; }
      }
      return clampHero();
    }
    if (h.state === "hit") {
      h.t--; h.x += h.vx; h.vx *= 0.8;
      if (h.t <= 0) h.state = "idle";
      return clampHero();
    }
    if (h.state === "attack") {
      h.t++;
      const m = HMOVES[h.move];
      if (h.move === "blast" && h.t === m.start) spawnBlast();
      if (m.active && h.t >= m.start && h.t < m.start + m.active) heroHits(m);
      if (h.t >= m.start + m.active + m.rec) { h.state = "idle"; if (h.move === "p3") h.combo = 0; }
      return clampHero();
    }
    if (h.state === "jump") {
      h.x += h.vx; h.z += h.vz * 0.6;
      h.y += h.vy; h.vy -= 0.42;
      if ((pressed.punch || pressed.kick) && !h.jk) { h.jk = true; h.hitSet = new Set(); sfx(200, 0.06, "triangle", 0.04); }
      if (h.jk) heroHits(HMOVES.jkick);
      if (h.y <= 0) { h.y = 0; h.vy = 0; h.state = "idle"; h.jk = false; }
      return clampHero();
    }

    // free to act
    const mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const mz = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    h.vx = mx * 1.7; h.vz = mz * 1.15;
    if (mx) h.face = mx;
    if (pressed.jump) {
      h.state = "jump"; h.vy = 7; h.jk = false; h.hitSet = new Set();
      sfx(300, 0.12, "square", 0.03, 300);
    } else if (pressed.punch) {
      h.combo = h.comboT > 0 ? h.combo + 1 : 1;
      if (h.combo > 3) h.combo = 1;
      h.comboT = 40;
      startHeroMove("p" + h.combo);
    } else if (pressed.kick) {
      startHeroMove("kick");
    } else if (pressed.blast && h.cd <= 0) {
      startHeroMove("blast");
      h.cd = 120;
    } else {
      h.x += h.vx; h.z += h.vz;
      h.state = mx || mz ? "walk" : "idle";
    }
    clampHero();
  }

  function clampHero() {
    const h = hero;
    h.z = Math.max(0, Math.min(DEPTH, h.z));
    h.x = Math.max(camX + 12, Math.min(camX + W - 12, h.x));
    h.x = Math.min(h.x, LEVEL_W - 12);
  }

  function airPhysics(e) {
    e.x += e.vx;
    if (e.y > 0 || e.vy > 0) {
      e.y += e.vy; e.vy -= 0.4;
      if (e.y <= 0) { e.y = 0; e.vy = 0; e.vx = 0; }
    } else e.vx *= 0.8;
  }

  function heroHits(m) {
    const h = hero;
    for (const e of enemies) {
      if (e.gone || e.state === "down" || e.inv > 0 || h.hitSet.has(e) || e.state === "walkin" || e.state === "enter") continue;
      const dz = Math.abs(e.z - h.z), dx = (e.x - h.x) * h.face;
      const hw = e.T.w;
      if (dz <= (e.T.boss ? 16 : 12) && dx >= m.reach[0] - hw && dx <= m.reach[1] + hw && Math.abs(e.y - h.y) < 30) {
        h.hitSet.add(e);
        hurtEnemy(e, m.dmg, h.face, m.kd, m.shout, m.push || 0);
      }
    }
    for (const c of crates) {
      if (c.hp <= 0 || h.hitSet.has(c)) continue;
      const dz = Math.abs(c.z - h.z), dx = (c.x - h.x) * h.face;
      if (dz <= 12 && dx >= m.reach[0] - 8 && dx <= m.reach[1] + 8) { h.hitSet.add(c); breakCrate(c); }
    }
  }

  function spawnBlast() {
    shots.push({ owner: "hero", x: hero.x + hero.face * 20, z: hero.z, y: 30, vx: hero.face * 5, dmg: 12, col: suit().C });
    sfx(880, 0.25, "square", 0.04, -500);
  }

  function hurtHero(dmg, dir, kd, shout) {
    const h = hero;
    if (h.inv > 0 || h.state === "down" || phase !== "play") return;
    h.hp = Math.max(0, h.hp - dmg);
    h.flash = 8; shake = 6;
    burst(h.x, FT + h.z - 30, "#ff5b5b", 8);
    pop(h.x, FT + h.z - 50, shout || "OUCH!", "#ff5b5b");
    sfx(110, 0.15, "sawtooth", 0.06, -60);
    if (kd || h.hp <= 0) {
      h.state = "down"; h.t = 0; h.vy = 4; h.y = 0.1; h.vx = dir * 2.2; h.inv = 0;
    } else {
      h.state = "hit"; h.t = 14; h.vx = dir * 2.5; h.inv = 20;
    }
  }

  // Suit reboot: a shockwave that knocks nearby enemies over (no damage) so the hero gets a breather
  function rebootWave() {
    const h = hero;
    shake = 10;
    burst(h.x, FT + h.z - 30, suit().C, 24);
    enemies.forEach((e) => {
      if (e.gone || e.T.boss || e.state === "down" || e.state === "walkin") return;
      if (Math.abs(e.x - h.x) < 140) { knockdown(e, Math.sign(e.x - h.x) || 1, false); e.t = -30; }
    });
    shots = shots.filter((s) => s.owner === "hero");
  }

  function loseLife() {
    const h = hero;
    h.lives--;
    if (h.lives > 0) {
      h.hp = 100; h.state = "idle"; h.inv = 150; h.y = 0;
      pop(h.x, FT + h.z - 60, "SUIT REBOOT!", "#66f6ff");
      sfx(440, 0.3, "square", 0.04, 440);
      rebootWave();
    } else {
      h.state = "down"; h.t = -9999;
      phase = "gameover"; phaseT = 0;
      jingle([392, 330, 262, 196]);
    }
  }

  // ---------- Enemies ----------
  function hurtEnemy(e, dmg, dir, kd, shout, push) {
    e.hp = Math.max(0, e.hp - dmg);
    e.flash = 6; e.showBar = 90;
    shake = Math.max(shake, 4);
    burst(e.x, FT + e.z - e.y - 30 * e.T.scale, "#ffd166", 8);
    pop(e.x, FT + e.z - e.y - 46 * e.T.scale, shout, "#ffd166");
    sfx(140, 0.1, "sawtooth", 0.05, -60);
    score += dmg * 10;
    if (e.T.boss) {
      e.x += dir * 1.5;
      if (!e.angry && e.hp <= e.maxHp / 2 && e.hp > 0) bossAngry(e);
      if (e.hp <= 0) killBoss(e, dir);
      return;
    }
    if (e.hp <= 0) return knockdown(e, dir, true);
    if (kd) return knockdown(e, dir, false);
    e.state = "hit"; e.t = 14; e.vx = dir * (2 + push * 0.5);
  }

  function knockdown(e, dir, dead) {
    e.state = "down"; e.t = 0; e.vy = 4; e.y = 0.1; e.vx = dir * 2.5; e.dead = dead;
    if (dead) { score += e.T.score; sfx(90, 0.3, "sawtooth", 0.05, -40); }
  }

  function engageTokens() {
    // only the two closest melee enemies attack at once; the rest circle around
    const melee = enemies.filter((e) => !e.gone && !e.T.ranged && !e.T.boss && e.state !== "down" && e.state !== "walkin");
    melee.sort((a, b) => Math.abs(a.x - hero.x) + Math.abs(a.z - hero.z) - (Math.abs(b.x - hero.x) + Math.abs(b.z - hero.z)));
    melee.forEach((e, i) => { e.engaged = i < 2; });
  }

  function updateEnemy(e) {
    const T = e.T;
    e.anim++;
    if (e.cd > 0) e.cd--;
    if (e.inv > 0) e.inv--;
    if (e.flash > 0) e.flash--;
    if (e.showBar > 0) e.showBar--;
    if (T.boss) return updateBoss(e);

    if (e.state === "down") {
      e.t++;
      airPhysics(e);
      if (e.dead) { if (e.t > 80) { e.gone = true; burst(e.x, FT + e.z - 10, "#ffffff", 10); } }
      else if (e.t > 60) { e.state = "idle"; e.inv = 30; e.cd = 40; }
      return;
    }
    if (e.state === "hit") { e.t--; e.x += e.vx; e.vx *= 0.8; if (e.t <= 0) e.state = "idle"; return; }

    const dx = hero.x - e.x, dz = hero.z - e.z;
    const side = dx > 0 ? -1 : 1; // which side of the hero we stand on

    if (e.state === "windup") {
      e.t++;
      if (e.t >= T.windup) {
        if (e.mode === "shoot") {
          shots.push({ owner: "enemy", x: e.x + e.face * 16, z: e.z, y: 28, vx: e.face * 3, dmg: T.dmg, col: T.look.C });
          sfx(500, 0.2, "square", 0.04, -300);
          e.state = "idle"; e.cd = T.cd + Math.random() * 40;
        } else if (e.mode === "charge") {
          e.state = "charge"; e.t = 0;
          sfx(80, 0.4, "sawtooth", 0.05, 40);
        } else { e.state = "strike"; e.t = 0; }
      }
      return;
    }
    if (e.state === "strike") {
      e.t++;
      if (e.t <= 4 && !e.struck) {
        const fx = (hero.x - e.x) * e.face;
        if (Math.abs(hero.z - e.z) < 12 && fx > -4 && fx < T.reach + 8 && hero.y < 20) { e.struck = true; hurtHero(T.dmg, e.face, false); }
      }
      if (e.t > 16) { e.state = "idle"; e.struck = false; e.cd = T.cd + Math.random() * 40; }
      return;
    }
    if (e.state === "charge") {
      e.t++;
      e.x += e.face * 4.2;
      if (!e.struck && Math.abs(hero.z - e.z) < 12 && Math.abs(hero.x - e.x) < 20 && hero.y < 20) { e.struck = true; hurtHero(T.dmg + 4, e.face, true, "CRASH!"); }
      if (e.t > 55 || e.x < camX + 10 || e.x > camX + W - 10) { e.state = "idle"; e.struck = false; e.cd = T.cd + 60; }
      return;
    }

    // walking in / thinking
    e.face = dx > 0 ? 1 : -1;
    let tx, tz;
    if (T.ranged) { tx = hero.x + side * 110; tz = hero.z; }
    else if (e.engaged) { tx = hero.x + side * (T.reach - 4); tz = hero.z; }
    else { tx = hero.x + side * 85; tz = e.wanderZ; if (e.anim % 120 === 0) e.wanderZ = Math.random() * DEPTH; }
    tx = Math.max(camX + 26, Math.min(camX + W - 26, tx));
    const mx = tx - e.x, mz = tz - e.z;
    e.moving = false;
    if (Math.abs(mx) > 3) { e.x += Math.sign(mx) * Math.min(T.speed, Math.abs(mx)); e.moving = true; }
    if (Math.abs(mz) > 2) { e.z += Math.sign(mz) * Math.min(T.speed * 0.7, Math.abs(mz)); e.moving = true; }
    e.z = Math.max(0, Math.min(DEPTH, e.z));
    if (e.state === "walkin") {
      e.t++;
      if ((e.x > camX + 16 && e.x < camX + W - 16) || e.t > 240) {
        e.state = "idle"; e.t = 0;
        e.x = Math.max(camX + 16, Math.min(camX + W - 16, e.x));
      }
      return;
    }
    e.x = Math.max(camX + 10, Math.min(camX + W - 10, e.x));

    if (e.cd <= 0 && hero.state !== "down" && phase === "play") {
      if (T.ranged && Math.abs(dz) < 6 && Math.abs(dx) > 50) { e.state = "windup"; e.t = 0; e.mode = "shoot"; }
      else if (T.charge && Math.abs(dz) < 8 && Math.abs(dx) > 70 && Math.random() < 0.6) { e.state = "windup"; e.t = 0; e.mode = "charge"; }
      else if (!T.ranged && e.engaged && Math.abs(Math.abs(dx) - (T.reach - 4)) < 8 && Math.abs(dz) < 8) { e.state = "windup"; e.t = 0; e.mode = "melee"; }
    }
  }

  // ---------- Boss: THE DEMOLISHER ----------
  function bossAngry(e) {
    e.angry = true;
    banner = { txt: "THE DEMOLISHER IS ANGRY!", col: "#ff3b3b", t: 110 };
    shake = 14;
    jingle([150, 140, 130]);
    if (!calledBackup) {
      calledBackup = true;
      spawnQueue.push({ type: "bitbot", delay: 40, side: -1 }, { type: "bitbot", delay: 30, side: 1 });
    }
  }

  function killBoss(e, dir) {
    e.state = "down"; e.t = 0; e.vy = 3; e.y = 0.1; e.vx = dir * 1.2; e.dead = true;
    score += e.T.score;
    shake = 24;
    for (let i = 0; i < 6; i++) setTimeout(() => { burst(e.x + (Math.random() - 0.5) * 60, FT + e.z - 40 - Math.random() * 40, i % 2 ? "#f2c230" : "#ff7a1a", 20); sfx(80 + i * 20, 0.3, "sawtooth", 0.05); }, i * 180);
    enemies.forEach((o) => { if (o !== e && !o.gone) knockdown(o, 1, true); });
    phase = "clear"; phaseT = 0;
  }

  function updateBoss(e) {
    const fast = e.angry ? 0.7 : 1;
    const dx = hero.x - e.x, dz = hero.z - e.z;
    if (e.state === "down") { e.t++; airPhysics(e); return; }
    if (e.state === "enter") {
      e.x -= 0.8;
      if (e.x < camX + W - 70) { e.state = "idle"; e.t = 0; e.cd = 40; }
      return;
    }
    if (e.state === "idle") {
      e.face = dx > 0 ? 1 : -1;
      // lumber toward the hero
      if (Math.abs(dx) > 44) { e.x += Math.sign(dx) * e.T.speed * (e.angry ? 1.4 : 1); e.moving = true; } else e.moving = false;
      if (Math.abs(dz) > 3) e.z += Math.sign(dz) * 0.6;
      e.x = Math.max(camX + 30, Math.min(camX + W - 30, e.x));
      if (e.cd <= 0 && phase === "play" && hero.state !== "down") {
        const r = Math.random();
        if (Math.abs(dx) < 64 && Math.abs(dz) < 14) startBossMove(e, "smash");
        else if (r < 0.4 && Math.abs(dz) < 10) startBossMove(e, "charge");
        else if (r < 0.75) startBossMove(e, "rain");
        else e.cd = 30;
      }
      return;
    }
    e.t++;
    if (e.state === "smashWind" && e.t > 30 * fast) { e.state = "smash"; e.t = 0; shake = 8; sfx(60, 0.3, "sawtooth", 0.07); }
    else if (e.state === "smash") {
      if (e.t === 2) {
        const fx = (hero.x - e.x) * e.face;
        if (Math.abs(hero.z - e.z) < 16 && fx > -10 && fx < 66 && hero.y < 24) hurtHero(e.T.dmg, e.face, true, "SMASH!");
        burst(e.x + e.face * 46, FT + e.z - 4, "#8a8a8a", 14);
      }
      if (e.t > 34 * fast) bossRest(e, 50);
    } else if (e.state === "chargeWind" && e.t > 45 * fast) { e.state = "charge"; e.t = 0; e.struck = false; sfx(70, 0.6, "sawtooth", 0.06, 60); }
    else if (e.state === "charge") {
      e.x += e.face * (e.angry ? 6 : 5);
      if (!e.struck && Math.abs(hero.z - e.z) < 14 && Math.abs(hero.x - e.x) < 30 && hero.y < 24) { e.struck = true; hurtHero(e.T.dmg + 3, e.face, true, "CRASH!"); }
      if (e.x < camX + 30 || e.x > camX + W - 30) { e.x = Math.max(camX + 30, Math.min(camX + W - 30, e.x)); shake = 10; sfx(60, 0.3, "sawtooth", 0.06); bossRest(e, 70); }
    } else if (e.state === "rainWind" && e.t > 40 * fast) {
      const n = e.angry ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const x = i === 0 ? hero.x : camX + 30 + Math.random() * (W - 60);
        const z = i === 0 ? hero.z : Math.random() * DEPTH;
        rocks.push({ x, z, y: 140, vy: 0, warn: 70 + i * 12 });
      }
      sfx(300, 0.3, "square", 0.04, 300);
      bossRest(e, 90);
    }
  }
  function startBossMove(e, name) {
    e.state = name + "Wind"; e.t = 0;
    if (name === "charge") pop(e.x, FT + e.z - 110, "!", "#ff3b3b");
    sfx(name === "rain" ? 400 : 120, 0.2, "triangle", 0.04, name === "rain" ? 200 : 0);
  }
  function bossRest(e, n) { e.state = "idle"; e.t = 0; e.cd = n * (e.angry ? 0.6 : 1); }

  // ---------- Shots, rocks, crates, pickups ----------
  function updateShots() {
    for (const s of shots) {
      s.x += s.vx;
      if (s.owner === "hero") {
        for (const e of enemies) {
          if (e.gone || e.state === "down" || e.state === "walkin" || e.state === "enter") continue;
          if (Math.abs(e.z - s.z) < (e.T.boss ? 16 : 12) && Math.abs(e.x - s.x) < e.T.w + 6) { s.dead = true; hurtEnemy(e, s.dmg, Math.sign(s.vx), !e.T.boss, "ZAP!", 0); break; }
        }
      } else if (Math.abs(hero.z - s.z) < 10 && Math.abs(hero.x - s.x) < 10 && hero.y < 22) {
        s.dead = true; hurtHero(s.dmg, Math.sign(s.vx), false, "ZAP!");
      }
      if (s.x < camX - 20 || s.x > camX + W + 20) s.dead = true;
    }
    shots = shots.filter((s) => !s.dead);
  }

  function updateRocks() {
    for (const r of rocks) {
      if (r.warn > 0) { r.warn--; continue; }
      r.vy += 0.5; r.y -= r.vy;
      if (r.y <= 0) {
        r.dead = true;
        burst(r.x, FT + r.z - 4, "#8a8a8a", 10);
        sfx(70, 0.15, "sawtooth", 0.05);
        if (Math.abs(hero.x - r.x) < 16 && Math.abs(hero.z - r.z) < 11 && hero.y < 20) hurtHero(10, Math.sign(hero.x - r.x) || 1, false, "BONK!");
      }
    }
    rocks = rocks.filter((r) => !r.dead);
  }

  function breakCrate(c) {
    c.hp = 0;
    burst(c.x, FT + c.z - 10, "#a8743d", 12);
    sfx(200, 0.1, "square", 0.04, -100);
    score += 50;
    pickups.push({ x: c.x, z: c.z, kind: Math.random() < 0.6 ? "cell" : "gem", t: 0 });
  }

  function updatePickups() {
    for (const p of pickups) {
      p.t++;
      if (Math.abs(hero.x - p.x) < 14 && Math.abs(hero.z - p.z) < 9 && hero.y < 10 && hero.state !== "down") {
        p.dead = true;
        if (p.kind === "cell") { hero.hp = Math.min(100, hero.hp + 35); pop(p.x, FT + p.z - 20, "+POWER", "#66f6ff"); }
        else { score += 500; pop(p.x, FT + p.z - 20, "+500", "#ffd166"); }
        sfx(880, 0.08, "square", 0.04); setTimeout(() => sfx(1320, 0.1, "square", 0.04), 80);
      }
    }
    pickups = pickups.filter((p) => !p.dead);
  }

  // ---------- Effects ----------
  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) sparks.push({ x, y, vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 4, life: 20 + Math.random() * 10, col });
  }
  function pop(x, y, txt, col) { pops.push({ x, y, txt, col, life: 45 }); }

  // ---------- Main update ----------
  function update() {
    phaseT++;
    if (phase === "intro") {
      if (phaseT > 120 || (phaseT > 30 && (pressed.start || pressed.punch))) { phase = "play"; phaseT = 0; }
    } else if (phase === "play" || phase === "bossintro") {
      if (phase === "bossintro" && phaseT > 160) { phase = "play"; phaseT = 0; }
      if (phase === "play") updateHero();
      updateSpawns();
      engageTokens();
      enemies.forEach((e) => { if (!e.gone) updateEnemy(e); });
      updateShots();
      updateRocks();
      updatePickups();
      updateCamera();
    } else if (phase === "clear") {
      enemies.forEach((e) => { if (!e.gone) updateEnemy(e); });
      if (phaseT % 15 === 0) {
        const cols = ["#ffd166", "#66f6ff", "#ff3df2", "#9ef07a", "#ff7a1a"];
        burst(camX + 40 + Math.random() * (W - 80), 30 + Math.random() * 60, cols[Math.floor(Math.random() * cols.length)], 22);
      }
      if (phaseT > 150) {
        phase = "win"; phaseT = 0;
        if (score > best) { best = score; saveBest(); }
        try { localStorage.setItem("brawlCleared", "1"); } catch (e) {}
        jingle([523, 659, 784, 1047, 784, 880, 1047, 1319]);
      }
    } else if (phase === "win") {
      if (phaseT % 20 === 0) burst(40 + camX + Math.random() * (W - 80), 30 + Math.random() * 60, ["#ffd166", "#66f6ff", "#ff3df2"][phaseT % 3], 22);
      if (phaseT > 60 && (pressed.start || pressed.punch)) newGame();
    } else if (phase === "gameover") {
      if (phaseT > 60 && (pressed.start || pressed.punch)) {
        // keep playing from right here with fresh lives
        hero.lives = 3; hero.hp = 100; hero.state = "idle"; hero.inv = 150; hero.y = 0;
        phase = "play"; phaseT = 0;
        sfx(440, 0.3, "square", 0.04, 440);
        rebootWave();
      }
    }

    sparks.forEach((s) => { s.x += s.vx; s.y += s.vy; s.vy += 0.3; s.life--; });
    sparks = sparks.filter((s) => s.life > 0);
    pops.forEach((p) => { p.y -= 0.5; p.life--; });
    pops = pops.filter((p) => p.life > 0);
    if (banner && --banner.t <= 0) banner = null;
    if (shake > 0) shake--;
    for (const k in pressed) pressed[k] = false;
  }

  // ---------- Drawing helpers ----------
  function suit() { return window.currentSuit || { R: "#b3121a", G: "#f2b632", C: "#66f6ff" }; }
  function r(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
  function text(s, x, y, size, col, align = "center") {
    ctx.font = `${size}px "Press Start 2P", monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = "#000"; ctx.fillText(s, x + 2, y + 2);
    ctx.fillStyle = col; ctx.fillText(s, x, y);
  }

  // ---------- Pre-painted city (parallax layers) ----------
  function makeLayer(width, height, paint) {
    const c = document.createElement("canvas");
    c.width = width; c.height = height;
    paint(c.getContext("2d"));
    return c;
  }
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const SKY = makeLayer(W, FT, (b) => {
    const g = b.createLinearGradient(0, 0, 0, FT);
    g.addColorStop(0, "#1b1640"); g.addColorStop(0.65, "#7a3b6e"); g.addColorStop(1, "#ff8a5c");
    b.fillStyle = g; b.fillRect(0, 0, W, FT);
    b.fillStyle = "#ffe7a3"; b.fillRect(60, 70, 26, 26); // square sunset sun
    b.fillStyle = "#fff";
    for (let i = 0; i < 30; i++) b.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 50), 1, 1);
  });

  const FAR_K = 0.25, NEAR_K = 0.6;
  const FAR = makeLayer(Math.ceil(LEVEL_W * FAR_K) + W, FT, (b) => {
    let x = 0;
    while (x < b.canvas.width) {
      const w = 16 + Math.floor(rnd() * 4) * 8, h = 30 + Math.floor(rnd() * 8) * 8;
      b.fillStyle = "#3a2d5a"; b.fillRect(x, FT - h, w, h);
      b.fillStyle = "#4b3a70";
      for (let wy = FT - h + 6; wy < FT - 6; wy += 8) for (let wx = x + 3; wx < x + w - 3; wx += 6) if (rnd() < 0.3) b.fillRect(wx, wy, 2, 3);
      x += w + Math.floor(rnd() * 3) * 4;
    }
  });

  const SIGNS = ["BLOCK MART", "PIXEL PIZZA", "CUBE CAFE", "BYTE BURGER", "BRICK GYM", "VOXEL TOYS", "GEAR SHOP"];
  const NEAR = makeLayer(Math.ceil(LEVEL_W * NEAR_K) + W, FT, (b) => {
    const siteStart = Math.ceil((LEVEL_W - W) * NEAR_K) - 20;
    let x = 0, n = 0;
    const palette = ["#5a3e5d", "#4a4e7a", "#6b4a3a", "#3e5a5a", "#5d4a6b"];
    while (x < siteStart) {
      const w = 56 + Math.floor(rnd() * 4) * 8, h = 64 + Math.floor(rnd() * 6) * 8;
      const col = palette[n % palette.length];
      b.fillStyle = col; b.fillRect(x, FT - h, w, h);
      b.fillStyle = "rgba(0,0,0,.25)"; b.fillRect(x + w - 4, FT - h, 4, h);
      // windows
      for (let wy = FT - h + 8; wy < FT - 34; wy += 12) for (let wx = x + 6; wx < x + w - 10; wx += 12) {
        b.fillStyle = rnd() < 0.55 ? "#ffd166" : "#232040"; b.fillRect(wx, wy, 6, 7);
      }
      // shop front + sign
      b.fillStyle = "#222"; b.fillRect(x + 6, FT - 26, w - 12, 26);
      b.fillStyle = "#3a6ea5"; b.fillRect(x + 10, FT - 22, w - 30, 14);
      b.fillStyle = "#111"; b.fillRect(x + w - 18, FT - 22, 10, 22);
      const sign = SIGNS[n % SIGNS.length];
      b.fillStyle = n % 2 ? "#ff3df2" : "#66f6ff"; b.fillRect(x + 4, FT - 36, w - 8, 9);
      b.fillStyle = "#111"; b.font = '6px "Press Start 2P", monospace'; b.textAlign = "center";
      b.fillText(sign.length * 6 > w - 10 ? sign.slice(0, Math.floor((w - 10) / 6)) : sign, x + w / 2, FT - 29);
      x += w + 8; n++;
    }
    // construction site at the end of the level
    b.fillStyle = "#2a2a2a"; b.fillRect(siteStart, FT - 30, b.canvas.width - siteStart, 30);
    for (let fx = siteStart; fx < b.canvas.width; fx += 10) { b.fillStyle = "#8a8a8a"; b.fillRect(fx, FT - 30, 2, 30); }
    b.fillStyle = "#8a8a8a"; b.fillRect(siteStart, FT - 30, b.canvas.width - siteStart, 2); b.fillRect(siteStart, FT - 16, b.canvas.width - siteStart, 2);
    // crane
    const cx = siteStart + 150;
    b.fillStyle = "#f2c230";
    b.fillRect(cx, FT - 120, 8, 90); b.fillRect(cx - 60, FT - 120, 150, 6);
    for (let i = 0; i < 90; i += 8) { b.fillStyle = "#222"; b.fillRect(cx + 2, FT - 118 + i, 4, 2); }
    b.fillStyle = "#666"; b.fillRect(cx + 70, FT - 114, 1, 40); b.fillRect(cx + 66, FT - 74, 9, 9);
    // hazard sign
    b.fillStyle = "#f2c230"; b.fillRect(siteStart + 40, FT - 52, 50, 16);
    b.fillStyle = "#111"; b.font = '6px "Press Start 2P", monospace'; b.textAlign = "center"; b.fillText("KEEP OUT", siteStart + 65, FT - 41);
  });

  const FLOOR = makeLayer(LEVEL_W + W, H - FT + 12, (b) => {
    const top = 12; // a little wall base above the sidewalk
    b.fillStyle = "#1e1a2e"; b.fillRect(0, 0, b.canvas.width, top);
    for (let x = 0; x < b.canvas.width; x += 16) {
      for (let y = top; y < top + 24; y += 8) {
        b.fillStyle = ((x / 16 + (y - top) / 8) % 2) ? "#8d8fa3" : "#9a9cb0";
        b.fillRect(x, y, 16, 8);
      }
    }
    b.fillStyle = "#cfcfd8"; b.fillRect(0, top + 24, b.canvas.width, 3);
    b.fillStyle = "#2b2b36"; b.fillRect(0, top + 27, b.canvas.width, b.canvas.height);
    for (let x = 0; x < b.canvas.width; x += 8) for (let y = top + 27; y < b.canvas.height; y += 8) if (rnd() < 0.12) { b.fillStyle = "#33333f"; b.fillRect(x, y, 8, 8); }
    for (let x = 0; x < b.canvas.width; x += 40) { b.fillStyle = "#f2c230"; b.fillRect(x, top + 52, 20, 3); }
  });

  // ---------- Character drawing ----------
  function drawHumanoid(sx, sy, face, s, L, pose, anim, flash) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    if (pose === "down") { ctx.translate(0, -9 * s); ctx.rotate(-face * Math.PI / 2); }
    ctx.scale(face * s, s);
    const R = flash ? "#ffffff" : L.R, G = flash ? "#ffffff" : L.G, C = L.C;
    const walk = pose === "walk" ? Math.round(Math.sin(anim * 0.3) * 3) : 0;
    const id = L.id;

    // legs
    if (pose === "jump" || pose === "jkick") {
      r(-8, -20, 7, 11, R); r(-8, -10, 7, 3, G);
      if (pose === "jkick") { r(2, -24, 24, 7, R); r(24, -25, 6, 9, G); }
      else { r(1, -20, 7, 11, R); r(1, -10, 7, 3, G); }
      if (id === "hero") r(-7, -7, 5, 3, C);
    } else {
      r(-8 - walk, -16, 7, 16, R); r(-8 - walk, -4, 7, 4, G);
      if (pose === "kick") { r(3, -28, 26, 7, R); r(26, -29, 6, 9, G); }
      else { r(1 + walk, -16, 7, 16, R); r(1 + walk, -4, 7, 4, G); }
    }
    // back arm, torso
    r(-15, -35, 5, 15, R);
    r(-11, -36, 22, 21, R);
    r(-11, -19, 22, 3, G);
    if (id === "hero") { r(-7, -34, 14, 9, G); r(-3, -32, 6, 6, C); }
    if (id === "brute") { r(-11, -30, 22, 1, G); r(-11, -24, 22, 1, G); r(-3, -36, 1, 6, G); r(4, -30, 1, 6, G); r(-6, -24, 1, 5, G); }
    if (id === "zapper") { r(-4, -32, 8, 6, C); }
    if (id === "bitbot") { r(-3, -31, 6, 4, C); }
    // heads
    if (id === "hero") {
      r(-8, -50, 16, 14, R); r(-4, -47, 12, 10, G);
      r(-1, -45, 3, 2, C); r(5, -45, 3, 2, C); r(0, -40, 7, 1, "#1a1a1a");
    } else if (id === "bitbot") {
      r(-7, -48, 14, 12, R); r(-3, -45, 10, 3, "#111"); r(2, -45, 4, 3, C);
      r(-1, -54, 2, 6, G); r(-2, -57, 4, 3, C);
    } else if (id === "blockhead") {
      const W1 = flash ? "#ffffff" : "#a8743d", W2 = flash ? "#ffffff" : "#7a5228";
      r(-9, -53, 18, 17, W1); r(-9, -48, 18, 2, W2); r(-9, -42, 18, 2, W2); r(-9, -53, 2, 17, W2); r(7, -53, 2, 17, W2);
      r(0, -46, 3, 3, "#111"); r(5, -46, 3, 3, "#111");
    } else if (id === "zapper") {
      r(-7, -49, 14, 13, R); r(-4, -46, 12, 4, C); r(-7, -51, 14, 2, G);
    } else if (id === "brute") {
      r(-6, -46, 12, 10, R); r(-6, -46, 12, 2, G); r(0, -43, 3, 2, C); r(4, -43, 3, 2, C);
    }
    // front arm by pose
    switch (pose) {
      case "punch": r(9, -37, 18, 6, R); r(25, -38, 6, 8, G); break;
      case "upper": r(9, -52, 6, 18, R); r(8, -58, 8, 7, G); break;
      case "windup": r(-21, -37, 9, 6, R); r(-25, -38, 5, 8, G); break;
      case "aim": r(9, -37, 18, 7, G); r(25, -36, 4, 5, C); break;
      case "blastCharge": r(10, -35, 5, 11, R); r(11, -31, 7, 7, C); break;
      case "blastFire": r(9, -37, 16, 6, R); r(24, -39, 4, 10, C); break;
      case "charge": r(9, -34, 14, 6, R); r(22, -35, 5, 8, G); break;
      case "hit": r(10, -42, 5, 12, R); break;
      default:
        if (id === "zapper") { r(9, -34, 14, 6, G); r(22, -33, 3, 4, C); }
        else { r(10, -35, 5, 15, R); r(10, -21, 5, 4, G); }
    }
    ctx.restore();
  }

  function drawBoss(e) {
    const sx = e.x - camX, sy = FT + e.z - e.y, s = e.T.scale;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    if (e.state === "down" && e.y <= 0) { ctx.translate(0, -16 * s); ctx.rotate(-e.face * Math.PI / 2); }
    ctx.scale(e.face * s, s);
    const fl = e.flash > 0 && e.flash % 2;
    const Y = fl ? "#ffffff" : "#f2c230", K = "#222222", M = fl ? "#ffffff" : "#6b6b6b", BALL = fl ? "#ffffff" : "#444444";
    const C = e.angry ? "#ff3b3b" : "#66f6ff";
    const st = e.state;
    const bob = e.moving ? Math.round(Math.sin(e.anim * 0.25) * 1) : 0;
    if (e.angry && st !== "down") { ctx.globalAlpha = 0.18 + 0.1 * Math.sin(e.anim / 4); r(-26, -70, 52, 70, "#ff3b3b"); ctx.globalAlpha = 1; }
    if (st === "charge") ctx.translate(3, 0);
    // legs / treads
    r(-12, -18, 9, 18, M); r(3, -18, 9, 18, M);
    r(-14, -5, 12, 5, K); r(2, -5, 12, 5, K);
    ctx.translate(0, bob);
    // back arm
    if (st === "rainWind") { r(-22, -64, 6, 24, M); r(-25, -74, 12, 12, BALL); }
    else r(-22, -40, 6, 16, M);
    // body
    r(-16, -46, 32, 30, Y);
    for (let i = 0; i < 4; i++) r(-16 + i * 8, -20, 4, 4, K);
    r(-6, -42, 14, 10, "#1a2a3a"); r(0, -39, 6, 3, C);
    r(-14, -54, 4, 8, M);
    if (e.anim % 30 < 15) { ctx.globalAlpha = 0.5; r(-16, -60 - (e.anim % 15), 6, 5, "#999"); ctx.globalAlpha = 1; }
    // front arm + wrecking-ball fist
    if (st === "smashWind" || st === "rainWind") { r(14, -64, 6, 24, M); r(11, -76, 12, 12, BALL); r(13, -74, 3, 3, "#888"); }
    else if (st === "smash") { r(14, -38, 22, 6, M); r(34, -18, 14, 14, BALL); r(36, -16, 3, 3, "#888"); }
    else if (st === "charge" || st === "chargeWind") { r(14, -38, 14, 6, M); r(26, -42, 12, 12, BALL); }
    else { r(14, -40, 6, 14, M); r(12, -28, 12, 12, BALL); r(14, -26, 3, 3, "#888"); }
    ctx.restore();
    if (st === "chargeWind" && Math.floor(e.t / 6) % 2) text("!", sx, sy - 120, 14, "#ff3b3b");
  }

  function heroPose(h) {
    if (h.state === "down") return "down";
    if (h.state === "hit") return "hit";
    if (h.state === "jump") return h.jk ? "jkick" : "jump";
    if (h.state === "attack") {
      if (h.move === "p3") return "upper";
      if (h.move === "kick") return "kick";
      if (h.move === "blast") return h.t >= HMOVES.blast.start - 3 ? "blastFire" : "blastCharge";
      return "punch";
    }
    return h.state === "walk" ? "walk" : "idle";
  }
  function enemyPose(e) {
    if (e.state === "down") return "down";
    if (e.state === "hit") return "hit";
    if (e.state === "windup") return e.mode === "shoot" ? "aim" : e.mode === "charge" ? "charge" : "windup";
    if (e.state === "strike") return "punch";
    if (e.state === "charge") return "charge";
    return e.moving ? "walk" : "idle";
  }

  function drawShadow(x, z, w) { ctx.globalAlpha = 0.3; r(Math.round(x - camX - w / 2), FT + z - 2, w, 3, "#000"); ctx.globalAlpha = 1; }

  function drawWorld() {
    ctx.drawImage(SKY, 0, 0);
    ctx.drawImage(FAR, -Math.round(camX * FAR_K), 0);
    ctx.drawImage(NEAR, -Math.round(camX * NEAR_K), 0);
    ctx.drawImage(FLOOR, -Math.round(camX), FT - 12);

    // things on the street, back to front
    const list = [];
    crates.forEach((c) => { if (c.hp > 0) list.push({ z: c.z, draw: () => {
      drawShadow(c.x, c.z, 20);
      const x = Math.round(c.x - camX), y = FT + c.z;
      r(x - 9, y - 18, 18, 18, "#a8743d"); r(x - 9, y - 18, 18, 2, "#7a5228"); r(x - 9, y - 10, 18, 2, "#7a5228");
      r(x - 9, y - 18, 2, 18, "#7a5228"); r(x + 7, y - 18, 2, 18, "#7a5228"); r(x - 1, y - 16, 2, 14, "#7a5228");
    } }); });
    pickups.forEach((p) => list.push({ z: p.z, draw: () => {
      const x = Math.round(p.x - camX), y = FT + p.z - 6 - Math.round(Math.abs(Math.sin(p.t / 10)) * 4);
      drawShadow(p.x, p.z, 10);
      if (p.kind === "cell") { r(x - 4, y - 8, 8, 10, "#1aa6b7"); r(x - 2, y - 6, 4, 6, "#66f6ff"); r(x - 2, y - 10, 4, 2, "#ccc"); }
      else { r(x - 4, y - 6, 8, 8, "#ff3df2"); r(x - 2, y - 8, 4, 2, "#ff9df7"); r(x - 2, y - 4, 2, 2, "#fff"); }
    } }));
    enemies.forEach((e) => { if (!e.gone) list.push({ z: e.z, draw: () => {
      drawShadow(e.x, e.z, 22 * e.T.scale);
      if (e.state === "down" && e.dead && e.t > 50 && e.t % 4 < 2) return;
      if (e.T.boss) return drawBoss(e);
      drawHumanoid(e.x - camX, FT + e.z - e.y, e.face, e.T.scale, e.T.look, enemyPose(e), e.anim, e.flash > 0 && e.flash % 2);
      if (e.state === "windup" && e.mode === "charge" && Math.floor(e.t / 5) % 2) text("!", e.x - camX, FT + e.z - 70, 10, "#ff3b3b");
      if (e.showBar > 0 && !e.dead) {
        const bx = Math.round(e.x - camX - 12), by = Math.round(FT + e.z - e.y - 62 * e.T.scale);
        r(bx - 1, by - 1, 26, 5, "#000"); r(bx, by, Math.round(24 * e.hp / e.maxHp), 3, "#ffd166");
      }
    } }); });
    list.push({ z: hero.z + 0.1, draw: () => {
      drawShadow(hero.x, hero.z, 22);
      if (hero.inv > 0 && phase === "play" && hero.state !== "down" && Math.floor(hero.inv / 4) % 2) return;
      drawHumanoid(hero.x - camX, FT + hero.z - hero.y, hero.face, 1, { id: "hero", ...suit() }, heroPose(hero), hero.anim, hero.flash > 0 && hero.flash % 2);
    } });
    list.sort((a, b) => a.z - b.z).forEach((o) => o.draw());

    // falling blocks
    rocks.forEach((rk) => {
      const x = Math.round(rk.x - camX), y = FT + rk.z;
      const warnBlink = rk.warn > 0 ? (Math.floor(rk.warn / 6) % 2 ? 0.6 : 0.3) : 0.5;
      ctx.globalAlpha = warnBlink; r(x - 10, y - 3, 20, 5, rk.warn > 0 ? "#ff3b3b" : "#000"); ctx.globalAlpha = 1;
      if (rk.warn <= 0) { const ry = Math.round(y - rk.y); r(x - 8, ry - 16, 16, 16, "#7a7a7a"); r(x - 8, ry - 16, 16, 3, "#9a9a9a"); r(x - 3, ry - 10, 3, 3, "#5a5a5a"); }
    });
    // energy shots
    shots.forEach((s) => {
      const x = Math.round(s.x - camX), y = FT + s.z - s.y;
      ctx.globalAlpha = 0.35; r(x - 8 - s.vx * 2, y - 2, 10, 5, s.col); ctx.globalAlpha = 1;
      r(x - 5, y - 4, 10, 8, s.col); r(x - 2, y - 2, 4, 3, "#fff");
    });
    sparks.forEach((s) => r(Math.round(s.x - (s.x > W * 2 ? camX : 0)), Math.round(s.y), 3, 3, s.col));
  }

  function drawHUD() {
    // hero
    text("ROMAN", 8, 14, 7, "#ffffff", "left");
    r(52, 6, 104, 10, "#000"); r(54, 8, 100, 6, "#5a0d12"); r(54, 8, Math.round(hero.hp), 6, "#ffd166");
    for (let i = 0; i < hero.lives; i++) { r(8 + i * 11, 20, 8, 8, suit().R); r(10 + i * 11, 22, 4, 3, suit().G); }
    r(52, 21, 52, 6, "#000"); r(53, 22, Math.round(50 * (1 - hero.cd / 120)), 4, hero.cd <= 0 ? suit().C : "#2a6b73");
    // score
    text("SCORE " + String(score).padStart(6, "0"), W - 8, 14, 7, "#ffffff", "right");
    text("BEST " + String(Math.max(best, score)).padStart(6, "0"), W - 8, 26, 6, "#cfd8ff", "right");
    // boss bar
    if (bossRef && !bossRef.gone && bossRef.hp > 0 && phase !== "intro") {
      text(bossRef.T.name, W / 2, H - 16, 7, bossRef.angry ? "#ff3b3b" : "#f2c230");
      r(W / 2 - 101, H - 11, 202, 8, "#000");
      r(W / 2 - 100, H - 10, Math.round(200 * bossRef.hp / bossRef.maxHp), 6, bossRef.angry ? "#ff3b3b" : "#f2c230");
    }
    // GO arrow
    if (phase === "play" && !waveActive && waveIdx > 0 && waveIdx < WAVES.length && Math.floor(phaseT / 20) % 2) text("GO ▶", W - 12, 80, 12, "#ffd166", "right");
  }

  function drawBanner() {
    const shade = (y, h) => { ctx.globalAlpha = 0.55; r(0, y, W, h, "#000"); ctx.globalAlpha = 1; };
    if (phase === "intro") {
      shade(60, 70);
      text("BLOCK CITY BRAWL", W / 2, 88, 14, "#ffd166");
      text("Clear the streets. Beat the boss!", W / 2, 108, 7, "#66f6ff");
      if (Math.floor(phaseT / 20) % 2) text("GO!", W / 2, 124, 9, "#ff5b5b");
    } else if (phase === "bossintro") {
      shade(60, 60);
      if (Math.floor(phaseT / 15) % 2) text("!! WARNING !!", W / 2, 82, 10, "#ff3b3b");
      text("THE DEMOLISHER", W / 2, 104, 14, "#f2c230");
    } else if (phase === "gameover") {
      shade(60, 76);
      text("SO CLOSE!", W / 2, 88, 16, "#ff5b5b");
      text("Every hero gets back up!", W / 2, 108, 7, "#ffffff");
      if (Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR PUNCH TO CONTINUE", W / 2, 126, 6, "#ffffff");
    } else if (phase === "win") {
      shade(50, 96);
      text("CITY SAVED!", W / 2, 80, 18, "#ffd166");
      text("You beat The Demolisher!", W / 2, 100, 7, "#66f6ff");
      text("SCORE " + score + (score >= best ? "  NEW BEST!" : ""), W / 2, 116, 7, "#ffffff");
      if (Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR PUNCH TO PLAY AGAIN", W / 2, 134, 6, "#ffffff");
    }
    if (banner) text(banner.txt, W / 2, 60, 9, banner.col);
  }

  function draw() {
    ctx.save();
    if (shake) ctx.translate(Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake));
    drawWorldAdjusted();
    pops.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life / 15); text(p.txt, Math.round(p.x - camX), Math.round(p.y), 8, p.col); ctx.globalAlpha = 1; });
    ctx.restore();
    drawHUD();
    drawBanner();
  }
  // sparks live in world coordinates; draw them with the camera offset
  function drawWorldAdjusted() {
    const saved = sparks;
    sparks = [];
    drawWorld();
    sparks = saved;
    sparks.forEach((s) => r(Math.round(s.x - camX), Math.round(s.y), 3, 3, s.col));
  }

  function loop() {
    if (!running) return;
    update();
    draw();
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function openBrawl() {
    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    running = true;
    for (const k in keys) keys[k] = false;
    newGame();
    cancelAnimationFrame(raf);
    loop();
  }
  function closeBrawl() {
    running = false;
    cancelAnimationFrame(raf);
    overlay.hidden = true;
    document.body.style.overflow = "";
  }
  document.getElementById("brawlClose").onclick = closeBrawl;
  document.getElementById("brawlBtn").onclick = openBrawl;
  window.openBrawl = openBrawl;
  // read-only peek, handy for testing
  window.brawlStatus = () => ({
    phase, phaseT, running, wave: waveIdx + 1, waveActive, camX: Math.round(camX), score, lives: hero.lives, heroHp: hero.hp,
    heroX: Math.round(hero.x), heroZ: Math.round(hero.z), heroState: hero.state,
    enemies: enemies.filter((e) => !e.gone).map((e) => ({ type: e.type, x: Math.round(e.x), z: Math.round(e.z), hp: e.hp, state: e.state })),
    boss: bossRef ? { hp: bossRef.hp, state: bossRef.state, angry: bossRef.angry } : null,
    threats: [
      ...shots.filter((s) => s.owner === "enemy").map((s) => ({ kind: "shot", dx: Math.round(s.x - hero.x), dz: Math.round(s.z - hero.z), vx: s.vx })),
      ...rocks.map((rk) => ({ kind: "rock", dx: Math.round(rk.x - hero.x), dz: Math.round(rk.z - hero.z), warn: rk.warn })),
    ],
  });
})();
