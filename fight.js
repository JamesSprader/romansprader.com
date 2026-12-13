// ===== BATTLE ARENA: Armored Hero vs. three villains =====
// Old-school 2D fighting game. All art is drawn with blocks in code.
// Stage 1: Glitch King · Stage 2: Lava Brute · Stage 3 (BOSS): Obsidian Overlord
(() => {
  const W = 384, H = 216, GROUND = 188;
  const cv = document.getElementById("fightCanvas");
  const ctx = cv.getContext("2d");
  const arena = document.getElementById("arena");

  // ---------- Villains ----------
  const VILLAINS = [
    { id: "glitch", name: "GLITCH KING", tier: 0, scale: 1.08, hp: 100, speed: 1.7, dmgMul: 0.85,
      R: "#4a2470", G: "#1b1b1f", C: "#ff3df2", face: "#111111", nameCol: "#ff3df2", proj: "#ff3df2", bg: "night",
      special: "warp", specialName: "GLITCH WARP!", tip: "Tip: hold DOWN to block his warp attack!" },
    { id: "brute", name: "LAVA BRUTE", tier: 1, scale: 1.2, hp: 115, speed: 1.3, dmgMul: 0.85,
      R: "#3a2a22", G: "#ff7a1a", C: "#ffd23f", face: "#1a1210", nameCol: "#ff7a1a", proj: "#ff5a1a", bg: "lava",
      special: "erupt", specialName: "LAVA GEYSERS!", tip: "Tip: step off the glowing cracks!" },
    { id: "overlord", name: "OBSIDIAN OVERLORD", tier: 2, boss: true, scale: 1.6, hp: 200, speed: 1.15, dmgMul: 0.8,
      R: "#3a2d66", G: "#7a5cc4", C: "#d38bff", face: "#0a0612", nameCol: "#b14bff", proj: "#b14bff", bg: "void",
      special: "vortex", specialCd: 480, specialName: "VOID VORTEX!", tip: "Tip: JUMP vortex & waves, BLOCK the beam!" },
  ];
  const SPECIALS = ["warp", "erupt", "vortex"];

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
  document.querySelectorAll("#arena .pad button").forEach((b) => {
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
  // box = [forward offset, y offset, width, height] facing right, before scaling
  const MOVES = {
    punch: { start: 5, active: 4, rec: 9, dmg: 6, box: [10, -42, 24, 9], shout: "POW!" },
    kick: { start: 8, active: 5, rec: 14, dmg: 9, box: [4, -31, 31, 10], shout: "BAM!" },
    blast: { start: 12, active: 0, rec: 16, spawn: "ball" },
    stomp: { start: 22, active: 0, rec: 22, spawn: "wave" },   // boss only
    beam: { start: 26, active: 0, rec: 18, spawn: "beam" },    // boss only
    // Special moves, one per villain
    warp: { start: 22, active: 0, rec: 4, spawn: "warp" },      // Glitch King: vanish, reappear behind you...
    warpstrike: { start: 16, active: 4, rec: 14, dmg: 10, box: [10, -42, 26, 10], shout: "GLITCH!" }, // ...then strike
    erupt: { start: 24, active: 0, rec: 26, spawn: "geysers" }, // Lava Brute: lava bursts out of the floor
    vortex: { start: 26, active: 0, rec: 20, spawn: "vortex" }, // Overlord: a black hole that pulls you in
  };
  const COOLDOWN = { blast: 110, stomp: 150, beam: 130, special: 300 };
  const GRAVITY = 0.45, JUMP = -8.2;

  // ---------- Game state ----------
  let running = false, raf = null;
  let hero, villain, foe, projectiles, sparks, pops, hazards = [], callout = null, specialHits = 0;
  let phase, phaseT, timer, round, wins, result, shake = 0, banner = null;
  let stage = 0;
  let ai;

  function loadStage() {
    try { return Math.min(2, Math.max(0, parseInt(localStorage.getItem("arenaStage") || "0", 10) || 0)); } catch (e) { return 0; }
  }
  function saveStage(n) { try { localStorage.setItem("arenaStage", String(n)); } catch (e) {} }

  function makeFighter(isHero, x, prof) {
    const hp = isHero ? 100 : prof.hp;
    return { isHero, prof, x, y: GROUND, vx: 0, vy: 0, hp, maxHp: hp, shown: hp, face: isHero ? 1 : -1,
      scale: isHero ? 1 : prof.scale, heavy: !isHero && prof.boss, speed: isHero ? 1.7 : prof.speed,
      state: "idle", t: 0, move: null, hit: false, cd: { blast: 0, stomp: 0, beam: 0, special: 180 },
      flash: 0, blocking: false, anim: 0, enraged: false };
  }

  function needWins() { return foe.boss ? 1 : 2; }

  function startStage() {
    foe = VILLAINS[stage];
    round = 1; specialHits = 0;
    wins = { h: 0, v: 0 };
    resetRound();
    phase = "vs"; phaseT = 0;
    if (foe.boss) jingle([196, 185, 175, 165]); else sfx(220, 0.3, "square", 0.04, 220);
  }

  function resetRound() {
    hero = makeFighter(true, 110);
    villain = makeFighter(false, W - 110, foe);
    projectiles = []; sparks = []; pops = []; banner = null; hazards = []; callout = null;
    timer = (foe.boss ? 99 : 60) * 60;
    phase = "intro"; phaseT = 0;
    ai = { wait: 40, held: {} };
  }

  function endRound() {
    let w = null;
    if (hero.hp / hero.maxHp > villain.hp / villain.maxHp) w = "h";
    else if (villain.hp / villain.maxHp > hero.hp / hero.maxHp) w = "v";
    if (w) wins[w]++;
    const need = needWins();
    if (wins.h >= need) {
      phase = "over"; phaseT = 0;
      if (stage >= VILLAINS.length - 1) {
        result = "champion";
        saveStage(0);
        try { localStorage.setItem("arenaChampion", "1"); } catch (e) {}
        jingle([523, 659, 784, 1047, 784, 880, 1047, 1319]);
      } else {
        result = "win";
        saveStage(stage + 1);
        jingle([523, 659, 784, 1047, 784, 1047]);
      }
    } else if (wins.v >= need) {
      phase = "over"; phaseT = 0; result = "lose";
      jingle([392, 330, 262, 196]);
    } else {
      round++;
      resetRound();
    }
  }

  // ---------- Fighter logic ----------
  function hurtbox(f) { const s = f.scale; return { x: f.x - 11 * s, y: f.y - 56 * s, w: 22 * s, h: 56 * s }; }
  function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  function startup(f, m) { return Math.round(m.start * (f.heavy ? 1.35 : 1)); }

  function physics(f) {
    f.x += f.vx;
    f.vy += GRAVITY;
    f.y += f.vy;
    if (f.y >= GROUND) {
      f.y = GROUND; f.vy = 0;
      if (f.state === "jump") f.state = "idle";
    }
    const edge = 14 * f.scale;
    f.x = Math.max(edge, Math.min(W - edge, f.x));
  }

  function startMove(f, name) {
    f.state = "attack"; f.move = name; f.t = 0; f.hit = false;
    const isSpecial = SPECIALS.includes(name);
    const cdKey = isSpecial ? "special" : name;
    const base = isSpecial ? (f.prof.specialCd || COOLDOWN.special) : COOLDOWN[cdKey];
    if (base) f.cd[cdKey] = Math.round(base * (f.enraged ? 0.7 : 1));
    if (isSpecial) {
      callout = { txt: f.prof.specialName, col: f.prof.nameCol, t: 80 };
      if (name === "warp") sfx(1200, 0.35, "square", 0.03, -1000);
      else if (name === "erupt") sfx(70, 0.45, "sawtooth", 0.06, 40);
      else sfx(300, 0.6, "sine", 0.06, -240);
    } else if (name === "warpstrike") sfx(700, 0.12, "square", 0.04, 300);
    else if (name === "stomp") sfx(90, 0.3, "triangle", 0.05, 60);
    else if (name === "beam") sfx(200, 0.4, "sawtooth", 0.03, 600);
    else sfx(name === "kick" ? 160 : 240, 0.05, "triangle", 0.04);
  }

  function control(f, o, inp) {
    const onGround = f.y >= GROUND;
    for (const k in f.cd) if (f.cd[k] > 0) f.cd[k]--;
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
      const m = MOVES[f.move], st = startup(f, m);
      if (m.spawn && f.t === st) spawn(f, m.spawn);
      if (!m.spawn && f.t >= st && f.t < st + m.active && !f.hit) checkHit(f, o, m);
      if (f.t >= st + m.active + m.rec) { f.state = onGround ? "idle" : "jump"; f.move = null; }
      if (onGround) f.vx *= 0.7;
      physics(f); return;
    }

    // Free to act
    if (onGround) f.face = o.x > f.x ? 1 : -1;
    const back = f.face === 1 ? inp.left : inp.right;
    f.blocking = onGround && (inp.down || back);

    const go = (name) => { startMove(f, name); physics(f); };
    if (inp.punch) return go("punch");
    if (inp.kick) return go("kick");
    if (inp.blast && f.cd.blast <= 0 && onGround) return go("blast");
    if (inp.stomp && f.cd.stomp <= 0 && onGround) return go("stomp");
    if (inp.beam && f.cd.beam <= 0 && onGround) return go("beam");
    if (inp.special && f.prof && f.prof.special && f.cd.special <= 0 && onGround) return go(f.prof.special);

    if (onGround) {
      const spd = f.speed * (f.enraged ? 1.3 : 1);
      if (inp.up && !inp.down) {
        f.vy = JUMP;
        f.vx = (inp.right ? 1.9 : 0) - (inp.left ? 1.9 : 0);
        f.state = "jump";
        sfx(300, 0.12, "square", 0.03, 300);
      } else if (inp.down) {
        f.vx = 0; f.state = "block";
      } else {
        f.vx = (inp.right ? spd : 0) - (inp.left ? spd : 0);
        if (back) f.vx *= 0.8;
        f.state = f.vx !== 0 ? "walk" : "idle";
      }
    }
    physics(f);
  }

  function damageFrom(attacker, base) {
    return Math.max(1, Math.round(base * (attacker.isHero ? 1.1 : attacker.prof.dmgMul)));
  }

  function checkHit(f, o, m) {
    if (o.state === "ko") return;
    const s = f.scale;
    const [dx, dy, w, h] = m.box.map((v) => v * s);
    const box = { x: f.face === 1 ? f.x + dx : f.x - dx - w, y: f.y + dy, w, h };
    if (overlap(box, hurtbox(o))) {
      f.hit = true;
      applyHit(o, f, f.face, damageFrom(f, m.dmg), f.face === 1 ? box.x + w : box.x, box.y + h / 2, m.shout);
    }
  }

  function applyHit(o, attacker, dir, dmg, hx, hy, shout, chip = 1, unblockable = false) {
    const canBlock = !unblockable && o.blocking && o.y >= GROUND && ["idle", "walk", "block"].includes(o.state);
    if (canBlock) {
      o.hp = Math.max(0, o.hp - chip);
      o.state = "blockstun"; o.t = 10; o.vx = dir * (o.heavy ? 0.5 : 2);
      sfx(180, 0.06, "triangle", 0.05);
      burst(hx, hy, "#cfd8ff", 4);
      pop(hx, hy, "BLOCK", "#cfd8ff");
    } else if (!o.isHero && o.state === "attack" && SPECIALS.includes(o.move) && o.hp - Math.ceil(dmg / 2) > 0) {
      // special moves can't be interrupted: the villain is armored (half damage) and keeps going
      o.hp -= Math.ceil(dmg / 2); o.flash = 6; shake = 4;
      shout = "ARMOR!";
      sfx(120, 0.1, "sawtooth", 0.05, -70);
      burst(hx, hy, "#cfd8ff", 6);
      pop(hx, hy, shout, "#cfd8ff");
    } else {
      o.hp = Math.max(0, o.hp - dmg);
      o.state = "hit"; o.move = null; o.flash = 6;
      if (o.isHero && ["GLITCH!", "HOT!", "WHOOSH!"].includes(shout)) specialHits++;
      o.t = o.heavy ? 8 : 16;
      o.vx = dir * (o.heavy ? 1 : 3);
      if (o.y < GROUND) o.vy = -3;
      shake = 6;
      sfx(120, 0.14, "sawtooth", 0.06, -70);
      burst(hx, hy, "#ffd166", 9);
      pop(hx, hy, shout, "#ffd166");
    }
    // The boss gets angry at half health
    if (!o.isHero && o.prof.boss && !o.enraged && o.hp > 0 && o.hp <= o.maxHp / 2) {
      o.enraged = true;
      banner = { txt: "THE OVERLORD IS ANGRY!", col: "#ff2b2b", t: 100 };
      shake = 14;
      jingle([150, 140, 130]);
    }
    if (o.hp <= 0) knockOut(o, dir);
  }

  function knockOut(f, dir) {
    f.state = "ko"; f.vy = -5; f.vx = dir * (f.heavy ? 1.2 : 2.5);
    phase = "ko"; phaseT = 0; shake = f.heavy ? 20 : 12;
    sfx(90, 0.5, "sawtooth", 0.07, -60);
    if (f.heavy) for (let i = 0; i < 4; i++) setTimeout(() => burst(f.x + (Math.random() - 0.5) * 50, f.y - 40, "#b14bff", 16), i * 200);
  }

  // Where the Overlord's vortex opens: in front of him if you're far away,
  // or behind YOU if you're up close (so it never appears right on top of you)
  function vortexSpot(f) {
    const o = f.isHero ? villain : hero, side = Math.sign(o.x - f.x) || 1;
    if (Math.abs(o.x - f.x) >= 100) return { x: f.x + side * 22 * f.scale, dir: side };
    const x = o.x + side * 80;
    return x > 20 && x < W - 20 ? { x, dir: -side } : null;
  }
  function specialReady(f) { return f.prof.special !== "vortex" || !!vortexSpot(f); }

  function spawn(f, kind) {
    const s = f.scale, col = f.isHero ? suit().C : f.prof.proj, fast = f.enraged ? 1.2 : 1;
    if (kind === "ball") {
      projectiles.push({ kind, x: f.x + f.face * 26 * s, y: f.y - 38 * s, w: 12, h: 10, vx: f.face * 4, dmg: damageFrom(f, 10), owner: f, col });
      sfx(f.isHero ? 880 : 500, 0.25, "square", 0.04, -500);
    } else if (kind === "wave") {
      projectiles.push({ kind, x: f.x + f.face * 22 * s, y: GROUND - 7, w: 14, h: 14, vx: f.face * 3.2 * fast, dmg: damageFrom(f, 12), owner: f, col, chip: 2 });
      shake = 10;
      burst(f.x + f.face * 20 * s, GROUND - 2, "#5b3c24", 12);
      sfx(60, 0.35, "sawtooth", 0.07, -20);
    } else if (kind === "beam") {
      projectiles.push({ kind, x: f.x + f.face * 22 * s, y: GROUND - 34, w: 24, h: 6, vx: f.face * 6.5 * fast, dmg: damageFrom(f, 12), owner: f, col, chip: 2 });
      sfx(900, 0.3, "square", 0.04, -700);
    } else if (kind === "warp") {
      // vanish in a puff of static, pop up behind the other fighter, then strike
      const o = f.isHero ? villain : hero;
      const side = Math.sign(o.x - f.x) || 1, gap = 22 + 11 * s, edge = 14 * s;
      let nx = o.x + side * gap;
      if (nx < edge || nx > W - edge) nx = o.x - side * gap; // wall behind them: appear in front instead
      burst(f.x, f.y - 30 * s, f.prof.C, 14);
      f.x = Math.max(edge, Math.min(W - edge, nx));
      f.face = o.x > f.x ? 1 : -1;
      burst(f.x, f.y - 30 * s, f.prof.C, 14);
      startMove(f, "warpstrike");
    } else if (kind === "geysers") {
      // three glowing cracks: one under the hero and one on each side
      const o = f.isHero ? villain : hero;
      const spots = [o.x, o.x - 85, o.x + 85].map((x) => Math.max(20, Math.min(W - 20, x)));
      spots.forEach((x, i) => {
        if (i > 0 && Math.abs(x - spots[0]) < 30) return;
        hazards.push({ kind: "geyser", x, warn: 55 + i * 8, life: 26, hit: false, owner: f, dmg: damageFrom(f, 12), age: 0 });
      });
      shake = 8;
      burst(f.x + f.face * 14 * s, GROUND - 2, "#ff7a1a", 14);
    } else if (kind === "vortex") {
      const spot = vortexSpot(f);
      if (!spot) return;
      hazards.push({ kind: "vortex", x: spot.x, y: GROUND - 20, life: 220, vx: spot.dir * 0.35,
        owner: f, dmg: damageFrom(f, 13), age: 0 });
      burst(spot.x, GROUND - 20, "#b14bff", 12);
    }
  }

  // ---------- Special-move hazards (lava geysers, void vortex) ----------
  function updateHazards() {
    const live = phase === "fight";
    hazards.forEach((z) => {
      z.age++;
      if (z.kind === "geyser") {
        if (z.warn > 0) {
          z.warn--;
          if (z.warn % 12 === 0 && z.warn > 0) sfx(140, 0.05, "triangle", 0.03);
          if (z.warn === 0) { shake = Math.max(shake, 5); sfx(80, 0.4, "sawtooth", 0.06, 120); burst(z.x, GROUND - 10, "#ffd23f", 10); }
          return;
        }
        z.life--;
        if (live && !z.hit && hero.state !== "ko" && Math.abs(hero.x - z.x) < 14 && hero.y > GROUND - 64) {
          z.hit = true;
          applyHit(hero, z.owner, Math.sign(hero.x - z.x) || 1, z.dmg, z.x, hero.y - 30, "HOT!", 0, true);
        }
        if (z.age % 3 === 0) sparks.push({ x: z.x + (Math.random() - 0.5) * 14, y: GROUND - 60 * Math.random(), vx: (Math.random() - 0.5) * 2, vy: -2 - Math.random() * 2, life: 14, col: Math.random() < 0.5 ? "#ffd23f" : "#ff5a1a" });
      } else if (z.kind === "vortex") {
        z.life--;
        z.x += z.vx;
        // pulls the hero in (only on the ground, so jumping over it works)
        if (live && z.age > 20 && hero.state !== "ko" && hero.y >= GROUND) {
          const dx = z.x - hero.x;
          // only while it is heading at you: once you jump past it, you are free
          if (Math.abs(dx) < 170 && Math.sign(z.vx) === Math.sign(-dx)) hero.x = Math.max(14, Math.min(W - 14, hero.x + Math.sign(dx) * 0.6));
        }
        const box = { x: z.x - 8, y: z.y - 4, w: 16, h: 16 }; // a bit smaller than it looks: easy to jump
        if (live && z.age > 20 && hero.state !== "ko" && hero.y >= GROUND - 4 && overlap(box, hurtbox(hero))) { // in the air = safe
          z.life = 0;
          applyHit(hero, z.owner, Math.sign(hero.x - z.x) || 1, z.dmg, z.x, z.y, "WHOOSH!", 0, true);
          burst(z.x, z.y, "#b14bff", 16);
        }
        // the hero's blast pops it
        projectiles.forEach((p) => {
          if (z.life > 0 && p.owner === hero && !p.dead && Math.abs(p.x - z.x) < 16 && Math.abs(p.y - z.y) < 22) {
            p.dead = true; z.life = 0;
            burst(z.x, z.y, "#ffffff", 18); pop(z.x, z.y - 10, "POP!", "#66f6ff");
            sfx(500, 0.25, "square", 0.05, 500);
          }
        });
        if (z.x < -20 || z.x > W + 20) z.life = 0;
      }
    });
    hazards = hazards.filter((z) => z.life > 0);
  }

  function drawHazard(z) {
    if (z.kind === "geyser") {
      if (z.warn > 0) {
        const blink = z.warn < 20 ? z.age % 4 < 2 : z.age % 10 < 6;
        ctx.globalAlpha = blink ? 0.95 : 0.45;
        r(z.x - 14, GROUND - 3, 28, 3, "#ff5a1a");
        r(z.x - 9, GROUND - 5, 4, 2, "#ffd23f"); r(z.x + 3, GROUND - 6, 5, 3, "#ffd23f"); r(z.x - 2, GROUND - 4, 3, 1, "#ffffff");
        // see-through warning glow, so you can spot it even when standing on it
        ctx.globalAlpha = blink ? 0.28 : 0.12;
        r(z.x - 12, GROUND - 60, 24, 57, "#ff5a1a");
        ctx.globalAlpha = 1;
        if (blink) text("!", z.x, GROUND - 64, 9, "#ffd23f");
        return;
      }
      const grow = Math.min(1, (26 - z.life + 1) / 5), h = Math.round(72 * grow * (z.life < 6 ? z.life / 6 : 1));
      ctx.globalAlpha = 0.35; r(z.x - 13, GROUND - h - 4, 26, h + 4, "#ff5a1a"); ctx.globalAlpha = 1;
      r(z.x - 9, GROUND - h, 18, h, "#ff5a1a");
      r(z.x - 5, GROUND - h, 10, h, "#ffd23f");
      r(z.x - 2, GROUND - h + 2, 4, Math.max(0, h - 4), "#fff3b0");
      r(z.x - 11, GROUND - h - 4, 8, 6, "#ff7a1a"); r(z.x + 3, GROUND - h - 6, 8, 7, "#ff7a1a");
      return;
    }
    if (z.kind === "vortex") {
      const sz = Math.min(1, z.age / 20) * (z.life < 15 ? z.life / 15 : 1);
      ctx.save();
      ctx.translate(Math.round(z.x), Math.round(z.y));
      ctx.globalAlpha = 0.25; r(-22 * sz, -22 * sz, 44 * sz, 44 * sz, "#b14bff"); ctx.globalAlpha = 1;
      ctx.rotate(z.age * 0.15);
      r(-14 * sz, -14 * sz, 28 * sz, 28 * sz, "#2a1e48");
      ctx.rotate(-z.age * 0.27);
      r(-10 * sz, -10 * sz, 20 * sz, 20 * sz, "#b14bff");
      ctx.rotate(z.age * 0.2);
      r(-6 * sz, -6 * sz, 12 * sz, 12 * sz, "#0a0612");
      r(-2, -2, 4, 4, "#ffffff");
      ctx.restore();
      // bits of dust getting sucked in
      for (let i = 0; i < 3; i++) {
        const a = z.age * 0.12 + i * 2.1, d = 30 - ((z.age * 1.5 + i * 10) % 28);
        r(Math.round(z.x + Math.cos(a) * d), Math.round(z.y + Math.sin(a) * d), 2, 2, "#d38bff");
      }
    }
  }

  function updateProjectiles() {
    projectiles.forEach((p) => {
      p.x += p.vx;
      p.age = (p.age || 0) + 1;
      const target = p.owner === hero ? villain : hero;
      const box = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      if (!p.dead && target.state !== "ko" && overlap(box, hurtbox(target))) {
        p.dead = true;
        applyHit(target, p.owner, Math.sign(p.vx), p.dmg, p.x, p.y, p.kind === "wave" ? "QUAKE!" : "ZAP!", p.chip || 1);
      }
      if (p.x < -20 || p.x > W + 20) p.dead = true;
    });
    // Blasts in the air crash into each other (ground waves can't be stopped: jump!)
    for (const a of projectiles) for (const b of projectiles) {
      if (a !== b && !a.dead && !b.dead && a.owner !== b.owner && a.kind !== "wave" && b.kind !== "wave" &&
          Math.abs(a.x - b.x) < 12 && Math.abs(a.y - b.y) < 12) {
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
    const v = villain, h = hero, P = v.prof;
    const dist = Math.abs(h.x - v.x);
    const reach = 30 * v.scale + 8;
    const fwd = h.x > v.x ? "right" : "left", back = fwd === "right" ? "left" : "right";
    const lvl = Math.min(round, 3) + P.tier * 0.5;
    const skill = Math.min(0.7, 0.15 + 0.12 * lvl);
    let delay = Math.max(8, 32 - lvl * 5);
    if (v.enraged) delay = Math.max(6, delay - 8);
    const inp = {};
    let held = {};
    const threat = projectiles.some((p) => p.owner === h && Math.abs(p.x - v.x) < 90 && Math.sign(v.x - p.x) === Math.sign(p.vx));
    const heroSwinging = h.state === "attack" && h.move !== "blast" && dist < reach + 14;
    const r = Math.random();

    if (threat && Math.random() < skill) {
      if (!P.boss && Math.random() < 0.5) { inp.up = true; held = { [fwd]: true }; } else held = { down: true };
    } else if (heroSwinging && Math.random() < skill) {
      held = { down: true };
    } else if (hazards.some((z) => z.kind === "vortex")) {
      // while his vortex is out, the Overlord guards instead of punching you into it
      if (dist < reach + 12) held = { down: true };
    } else if (P.special && v.cd.special <= 0 && specialReady(v) && r < 0.3 + 0.1 * P.tier && !hazards.length) {
      inp.special = true;                       // signature move!
    } else if (P.boss) {
      if (dist > 110) {
        if (r < 0.35 && v.cd.beam <= 0) inp.beam = true;
        else if (r < 0.6 && v.cd.stomp <= 0) inp.stomp = true;
        else held = { [fwd]: true };
      } else if (dist > reach) {
        if (r < 0.22 && v.cd.stomp <= 0) inp.stomp = true;
        else if (r < 0.32 && v.cd.beam <= 0) inp.beam = true;
        else held = { [fwd]: true };
      } else {
        if (r < 0.35) inp.punch = true;
        else if (r < 0.62) inp.kick = true;
        else if (r < 0.77 && v.cd.stomp <= 0) inp.stomp = true;
        else if (r < 0.87) held = { [back]: true };
      }
    } else if (dist > 120) {
      if (v.cd.blast <= 0 && r < 0.35) inp.blast = true; else held = { [fwd]: true };
    } else if (dist > reach) {
      if (r < 0.1) { inp.up = true; held = { [fwd]: true }; }
      else if (r < 0.2 && v.cd.blast <= 0) inp.blast = true;
      else held = { [fwd]: true };
    } else {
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
    if (phase === "vs") {
      control(hero, villain, none); control(villain, hero, none);
      if (phaseT > 150 || (phaseT > 40 && (pressed.start || pressed.punch))) { phase = "intro"; phaseT = 0; }
    } else if (phase === "intro") {
      control(hero, villain, none); control(villain, hero, none);
      if (phaseT === 90) sfx(440, 0.3, "square", 0.05, 440);
      if (phaseT > 140) { phase = "fight"; phaseT = 0; villain.cd.special = 180; } // first special ~3 s into the round
    } else if (phase === "fight") {
      timer--;
      control(hero, villain, playerInput());
      if (phase === "fight") control(villain, hero, aiInput());
      updateProjectiles();
      if (phase === "fight") updateHazards();
      if (phase === "fight" && timer <= 0) { phase = "timeout"; phaseT = 0; sfx(200, 0.4, "square", 0.05); }
    } else if (phase === "ko" || phase === "timeout") {
      const slow = phase === "ko" && phaseT < 50 && phaseT % 2;
      if (!slow) { control(hero, villain, none); control(villain, hero, none); updateProjectiles(); updateHazards(); }
      if (phaseT > 160) endRound();
    } else if (phase === "over") {
      control(hero, villain, none); control(villain, hero, none);
      if (result === "champion" && phaseT % 18 === 0) {
        const cols = ["#ffd166", "#66f6ff", "#ff3df2", "#9ef07a", "#ff7a1a"];
        burst(40 + Math.random() * (W - 80), 30 + Math.random() * 60, cols[Math.floor(Math.random() * cols.length)], 24);
        sfx(300 + Math.random() * 600, 0.1, "square", 0.02);
      }
      if (phaseT > 60 && (pressed.start || pressed.punch)) {
        if (result === "win") stage++;
        else if (result === "champion") stage = 0;
        startStage();
      }
    }

    // keep fighters from walking through each other
    const dx = villain.x - hero.x, minGap = 11 * hero.scale + 11 * villain.scale;
    if (Math.abs(dx) < minGap && Math.abs(hero.y - villain.y) < 40 && hero.state !== "ko" && villain.state !== "ko") {
      const push = ((minGap - Math.abs(dx)) / 2) * (Math.sign(dx) || 1);
      hero.x = Math.max(14, Math.min(W - 14, hero.x - push));
      villain.x = Math.max(14 * villain.scale, Math.min(W - 14 * villain.scale, villain.x + push));
    }

    sparks.forEach((s) => { s.x += s.vx; s.y += s.vy; s.vy += 0.3; s.life--; });
    sparks = sparks.filter((s) => s.life > 0);
    pops.forEach((p) => { p.y -= 0.5; p.life--; });
    pops = pops.filter((p) => p.life > 0);
    if (banner && --banner.t <= 0) banner = null;
    if (callout && --callout.t <= 0) callout = null;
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

  // Backgrounds, painted once per theme
  function paintBackground(theme) {
    const bg = document.createElement("canvas");
    bg.width = W; bg.height = H;
    const b = bg.getContext("2d");
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sky = { night: ["#0b1026", "#3a1d55"], lava: ["#1a0505", "#7a1e0a"], void: ["#05010d", "#1b0a33"] }[theme];
    const g = b.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
    b.fillStyle = g; b.fillRect(0, 0, W, H);

    if (theme === "night") {
      b.fillStyle = "#fff";
      for (let i = 0; i < 60; i++) b.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 110), rnd() < 0.2 ? 2 : 1, rnd() < 0.2 ? 2 : 1);
      b.fillStyle = "#f4f1c9"; b.fillRect(300, 22, 22, 22);
      b.fillStyle = "#d9d4a3"; b.fillRect(304, 27, 5, 5); b.fillRect(313, 35, 4, 4);
      b.fillStyle = "#1d2350";
      for (let x = 0; x < W; x += 8) {
        const h = 40 + Math.sin(x / 37) * 20 + Math.sin(x / 13) * 8;
        b.fillRect(x, GROUND - 30 - Math.round(h / 8) * 8, 8, 200);
      }
      b.fillStyle = "#1f3b2a";
      for (let x = 0; x < W; x += 8) b.fillRect(x, GROUND - Math.round((18 + Math.sin(x / 23 + 2) * 10) / 8) * 8, 8, 200);
      [[40, 3], [150, 2], [250, 3], [345, 2]].forEach(([tx, s]) => {
        b.fillStyle = "#5b3c24"; b.fillRect(tx, GROUND - 8 * s - 8, 6, 8 * s + 8);
        b.fillStyle = "#2e7d32"; b.fillRect(tx - 9, GROUND - 8 * s - 26, 24, 20);
        b.fillStyle = "#3f9a45"; b.fillRect(tx - 5, GROUND - 8 * s - 32, 16, 8);
      });
      for (let x = 0; x < W; x += 8) for (let y = GROUND; y < H; y += 8) {
        b.fillStyle = y === GROUND ? ((x / 8) % 2 ? "#5dab3c" : "#66b845") : (((x + y) / 8) % 2 ? "#7a5232" : "#6d4a2c");
        b.fillRect(x, y, 8, 8);
      }
      b.fillStyle = "#3f7a27"; b.fillRect(0, GROUND + 6, W, 2);
    }

    if (theme === "lava") {
      // embers
      for (let i = 0; i < 50; i++) { b.fillStyle = rnd() < 0.5 ? "#ff7a1a" : "#ffd23f"; b.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 150), 1 + (rnd() < 0.2 ? 1 : 0), 1); }
      // volcanoes
      b.fillStyle = "#2b1410";
      for (let x = 0; x < W; x += 8) {
        const h = Math.max(0, 90 - Math.abs(x - 110) * 0.9) + Math.max(0, 70 - Math.abs(x - 300) * 0.8) + 10;
        b.fillRect(x, GROUND - Math.round(h / 8) * 8, 8, 200);
      }
      // lava falls from the peaks
      [[104, 96], [296, 78]].forEach(([lx, top]) => {
        b.fillStyle = "#ff7a1a"; b.fillRect(lx, GROUND - top, 8, top);
        b.fillStyle = "#ffd23f"; b.fillRect(lx + 2, GROUND - top, 3, top);
        b.fillStyle = "#ff3b1a"; b.fillRect(lx - 8, GROUND - top - 4, 24, 6);
      });
      // ground: dark stone with glowing cracks
      for (let x = 0; x < W; x += 8) for (let y = GROUND; y < H; y += 8) {
        b.fillStyle = ((x + y) / 8) % 2 ? "#3a3030" : "#2f2626";
        b.fillRect(x, y, 8, 8);
        if (rnd() < 0.18) { b.fillStyle = rnd() < 0.5 ? "#ff7a1a" : "#ffd23f"; b.fillRect(x + 2 + Math.floor(rnd() * 4), y + 2 + Math.floor(rnd() * 4), 2, 2); }
      }
      b.fillStyle = "#ff5a1a"; b.fillRect(0, GROUND, W, 2);
    }

    if (theme === "void") {
      for (let i = 0; i < 80; i++) { b.fillStyle = rnd() < 0.3 ? "#b14bff" : "#ffffff"; b.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 160), 1, 1); }
      // floating obsidian islands
      [[40, 50, 5], [150, 90, 3], [250, 40, 4], [330, 100, 3]].forEach(([ix, iy, n]) => {
        for (let k = 0; k < n; k++) {
          b.fillStyle = "#1c1430"; b.fillRect(ix + k * 8, iy, 8, 8);
          if (k > 0 && k < n - 1) b.fillRect(ix + k * 8, iy + 8, 8, 8);
          b.fillStyle = "#b14bff"; b.fillRect(ix + k * 8, iy, 8, 1);
        }
      });
      // crystal pillars
      [[20, 70], [70, 50], [320, 64], [360, 44]].forEach(([px, ph]) => {
        b.fillStyle = "#241a3d"; b.fillRect(px, GROUND - ph, 12, ph);
        b.fillStyle = "#3d2a63"; b.fillRect(px + 2, GROUND - ph, 3, ph);
        b.fillStyle = "#b14bff"; b.fillRect(px + 3, GROUND - ph - 6, 6, 6);
      });
      for (let x = 0; x < W; x += 8) for (let y = GROUND; y < H; y += 8) {
        b.fillStyle = ((x + y) / 8) % 2 ? "#1c1430" : "#241a3d";
        b.fillRect(x, y, 8, 8);
        if (rnd() < 0.12) { b.fillStyle = "#b14bff"; b.fillRect(x + 3, y + 3, 2, 2); }
      }
      b.fillStyle = "#b14bff"; b.fillRect(0, GROUND, W, 1);
    }
    return bg;
  }
  const BACKGROUNDS = { night: paintBackground("night"), lava: paintBackground("lava"), void: paintBackground("void") };

  function drawFighter(f) {
    let c;
    if (f.isHero) { const s = suit(); c = { R: s.R, G: s.G, C: s.C, D: "#1a1a1a", F: s.G }; }
    else { const P = f.prof; c = { R: P.R, G: P.G, C: f.enraged ? "#ff2b2b" : P.C, D: P.C, F: P.face }; }
    if (f.flash > 0 && f.flash % 2) { c.R = c.G = c.F = "#ffffff"; }
    const id = f.isHero ? "hero" : f.prof.id;

    // Glitch warp: flicker into static before vanishing
    if (f.state === "attack" && f.move === "warp" && f.t % 4 < 2) {
      const s = f.scale;
      for (let i = 0; i < 9; i++) {
        r(Math.round(f.x + (Math.random() - 0.5) * 26 * s), Math.round(f.y - Math.random() * 58 * s),
          Math.round(3 + Math.random() * 9), 2, Math.random() < 0.5 ? f.prof.C : "#ffffff");
      }
      return;
    }

    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    if (f.state === "ko" && f.y >= GROUND) { ctx.translate(0, -12 * f.scale); ctx.rotate(-f.face * Math.PI / 2); }
    ctx.scale(f.face, 1);
    ctx.scale(f.scale, f.scale);

    const atk = f.state === "attack" ? f.move : null;
    const st = atk ? startup(f, MOVES[atk]) : 0;
    const swing = atk && f.t >= st - 2;
    const walk = f.state === "walk" ? Math.round(Math.sin(f.anim * 0.3) * 3) : 0;
    const bob = f.state === "idle" ? Math.round(Math.sin(f.anim / 12)) : 0;
    const air = f.y < GROUND && f.state !== "ko";
    const blocking = f.state === "block" || f.state === "blockstun";

    // angry boss aura
    if (f.enraged && f.state !== "ko") {
      ctx.globalAlpha = 0.18 + 0.1 * Math.sin(f.anim / 4);
      r(-20, -66, 40, 66, "#ff2b2b");
      ctx.globalAlpha = 1;
    }

    // legs
    if (air) {
      r(-9, -20, 8, 12, c.R); r(1, -20, 8, 12, c.R);
      r(-9, -10, 8, 4, c.G); r(1, -10, 8, 4, c.G);
      if (f.isHero) { r(-8, -6, 6, 3, c.C); r(2, -6, 6, 3, c.C); } // boot jets
    } else {
      r(-9 - walk, -16, 8, 16, c.R); r(-9 - walk, -4, 8, 4, c.G);
      if (atk === "kick" && swing) { r(4, -31, 28, 8, c.R); r(28, -32, 7, 10, c.G); }
      else if (atk === "stomp" && f.t < st) { r(1, -28, 8, 14, c.R); r(1, -16, 8, 4, c.G); } // leg raised
      else { r(1 + walk, -16, 8, 16, c.R); r(1 + walk, -4, 8, 4, c.G); }
    }

    ctx.translate(0, bob);
    // back arm
    r(-17, -37, 6, 17, c.R); r(-17, -22, 6, 4, c.G);
    // torso
    r(-12, -38, 24, 22, c.R);
    r(-12, -20, 24, 4, c.G);
    r(-8, -35, 16, 10, id === "hero" ? c.G : c.R);
    if (atk === "beam" && f.t < st + 6) {
      const grow = Math.min(10, Math.floor(f.t / 2));
      ctx.globalAlpha = 0.5; r(-3 - grow / 2, -33 - grow / 2, 6 + grow, 6 + grow, c.C); ctx.globalAlpha = 1;
    }
    r(-3, -33, 6, 6, c.C);
    if (id === "brute") { r(-8, -30, 2, 6, c.G); r(5, -27, 2, 5, c.G); r(-2, -24, 5, 2, c.G); }
    if (id === "overlord") { r(-10, -26, 2, 8, c.C); r(8, -30, 2, 10, c.C); r(-6, -22, 4, 1, c.C); }
    // head
    r(-9, -54, 18, 16, c.R);
    if (id === "hero") {
      r(-4, -51, 13, 11, c.G);
      r(-1, -48, 4, 2, c.C); r(5, -48, 4, 2, c.C);
      r(0, -43, 8, 1, c.D);
    } else if (id === "glitch") {
      r(-4, -51, 13, 11, c.F);
      const glitch = Math.random() < 0.05 ? 2 : 0;
      r(-1 + glitch, -48, 4, 3, c.C); r(5 + glitch, -48, 4, 3, c.C);
      r(0, -43, 8, 2, c.C);
      r(-9, -58, 18, 4, "#f2b632");
      r(-9, -62, 4, 4, "#f2b632"); r(-2, -62, 4, 4, "#f2b632"); r(5, -62, 4, 4, "#f2b632");
      r(-1, -57, 2, 2, "#ff3df2");
    } else if (id === "brute") {
      r(-4, -51, 13, 11, c.F);
      r(-1, -48, 4, 3, c.C); r(5, -48, 4, 3, c.C);
      r(-1, -43, 10, 2, c.G);
      r(-12, -60, 4, 10, c.G); r(9, -60, 4, 10, c.G);        // horns
      r(-13, -63, 3, 4, "#ffd23f"); r(10, -63, 3, 4, "#ffd23f");
    } else if (id === "overlord") {
      r(-4, -51, 13, 11, c.F);
      r(-3, -48, 12, 3, c.C);                                 // visor slit
      r(-9, -58, 4, 4, c.G); r(-2, -60, 4, 6, c.G); r(5, -58, 4, 4, c.G); // head spikes
      r(-20, -42, 9, 8, c.G); r(11, -42, 9, 8, c.G);           // shoulder plates
      r(-18, -46, 4, 4, c.C); r(14, -46, 4, 4, c.C);
    }
    // front arm
    if ((atk === "punch" || atk === "warpstrike") && swing) { r(10, -40, 20, 7, c.R); r(28, -41, 7, 9, c.G); }
    else if (atk === "warpstrike") { r(-2, -40, 12, 7, c.R); r(-4, -41, 6, 9, c.C); } // wind-up
    else if (atk === "erupt") { r(11, -50, 6, 18, c.R); r(11, -54, 6, 5, c.G); }      // fist raised to smash
    else if (atk === "vortex") { r(10, -40, 14, 7, c.R); r(22, -44, 8, 14, c.C); ctx.globalAlpha = 0.4; r(20, -48, 14, 22, "#b14bff"); ctx.globalAlpha = 1; }
    else if (atk === "blast" && f.t >= st - 4) {
      r(10, -40, 18, 7, c.R); r(26, -41, 4, 9, c.C);
      ctx.globalAlpha = 0.5; r(28, -44, 6, 15, c.C); ctx.globalAlpha = 1;
    } else if (atk === "blast") { r(11, -37, 6, 12, c.R); r(13, -33, 8, 8, c.C); } // charging
    else if (atk === "stomp") { r(11, -44, 6, 17, c.R); r(11, -48, 6, 4, c.G); } // arms up
    else if (blocking) { r(9, -52, 7, 24, c.R); r(9, -54, 7, 4, c.G); }
    else { r(11, -37, 6, 17, c.R); r(11, -22, 6, 4, c.G); }
    ctx.restore();
  }

  function drawProjectile(p) {
    if (p.kind === "wave") {
      const h = 14 + Math.round(Math.sin((p.age || 0) / 2) * 3);
      ctx.globalAlpha = 0.35; r(p.x - 11, GROUND - h - 8, 22, h + 8, p.col); ctx.globalAlpha = 1;
      r(p.x - 8, GROUND - h, 16, h, "#2a1e48");
      r(p.x - 8, GROUND - h, 16, 4, p.col);
      r(p.x - 4, GROUND - h - 5, 8, 5, p.col);
      r(p.x - 2, GROUND - h - 3, 4, 2, "#ffffff");
      // little rocks kicked up behind it
      r(p.x - Math.sign(p.vx) * 14, GROUND - 6 - ((p.age || 0) % 6), 4, 4, "#7a5cc4");
      return;
    }
    if (p.kind === "beam") {
      ctx.globalAlpha = 0.35; r(p.x - 30 * Math.sign(p.vx) - 12, p.y - 2, 24, 4, p.col); ctx.globalAlpha = 1;
      r(p.x - 12, p.y - 3, 24, 6, p.col);
      r(p.x - 10, p.y - 1, 20, 2, "#ffffff");
      return;
    }
    ctx.globalAlpha = 0.35;
    r(p.x - 9 - p.vx * 2, p.y - 3, 10, 6, p.col);
    ctx.globalAlpha = 1;
    r(p.x - 6, p.y - 5, 12, 10, p.col);
    r(p.x - 3, p.y - 2, 6, 4, "#ffffff");
  }

  function bar(x, y, w, f, rev, col) {
    r(x - 2, y - 2, w + 4, 12, "#000");
    r(x, y, w, 8, "#5a0d12");
    const sw = Math.round((w * f.shown) / f.maxHp), hw = Math.round((w * f.hp) / f.maxHp);
    r(rev ? x + w - sw : x, y, sw, 8, "#ffffff");
    r(rev ? x + w - hw : x, y, hw, 8, col);
  }

  function drawHUD() {
    bar(10, 10, 150, hero, false, "#ffd166");
    bar(W - 160, 10, 150, villain, true, foe.boss ? (villain.enraged ? "#ff2b2b" : "#b14bff") : "#ffd166");
    text("ROMAN", 10, 32, 7, "#ffffff", "left");
    text(foe.name, W - 10, 32, 7, foe.nameCol, "right");
    const need = needWins();
    for (let i = 0; i < need; i++) {
      r(10 + i * 10, 38, 7, 7, i < wins.h ? "#66f6ff" : "#333");
      r(W - 17 - i * 10, 38, 7, 7, i < wins.v ? foe.nameCol : "#333");
    }
    // hero blast meter
    const ready = hero.cd.blast <= 0, mx = 16 + need * 10;
    r(mx, 39, 52, 6, "#000");
    r(mx + 1, 40, Math.round(50 * (1 - hero.cd.blast / COOLDOWN.blast)), 4, ready ? suit().C : "#2a6b73");
    if (ready && phase === "fight" && Math.floor(hero.anim / 20) % 2) text("L", mx + 58, 46, 6, suit().C, "left");
    // timer + stage
    r(W / 2 - 16, 6, 32, 20, "#000");
    text(String(Math.max(0, Math.ceil(timer / 60))), W / 2, 22, 10, timer < 600 ? "#ff5b5b" : "#ffffff");
    text(foe.boss ? "BOSS" : `STAGE ${stage + 1}/3`, W / 2, 38, 8, foe.boss ? "#ff5b5b" : "#cfd8ff");
  }

  function drawBanner() {
    if (phase === "vs") {
      ctx.globalAlpha = 0.6; r(0, 50, W, 96, "#000"); ctx.globalAlpha = 1;
      if (foe.boss) {
        if (Math.floor(phaseT / 15) % 2) text("!! WARNING !!", W / 2, 74, 10, "#ff2b2b");
        text("FINAL BOSS", W / 2, 96, 18, "#ff2b2b");
      } else {
        text(`STAGE ${stage + 1}`, W / 2, 88, 16, "#ffd166");
      }
      text("ROMAN", W / 4, 124, 9, "#66f6ff");
      text("VS", W / 2, 124, 10, "#ffffff");
      text(foe.name, (W * 3) / 4, 124, foe.name.length > 12 ? 7 : 9, foe.nameCol);
      text("SPECIAL MOVE: " + foe.specialName.replace("!", ""), W / 2, 141, 6, "#ffffff");
    } else if (phase === "intro") {
      if (phaseT < 90) text(foe.boss ? (round === 1 ? "BOSS FIGHT!" : "ROUND " + round) : "ROUND " + round, W / 2, 95, 16, "#ffd166");
      else text("FIGHT!", W / 2, 95, 20, "#ff5b5b");
    } else if (phase === "ko") {
      text("K.O.!", W / 2, 95, 24, "#ff5b5b");
    } else if (phase === "timeout") {
      text("TIME!", W / 2, 95, 20, "#ffd166");
    } else if (phase === "over") {
      ctx.globalAlpha = 0.55; r(0, 60, W, 84, "#000"); ctx.globalAlpha = 1;
      if (result === "champion") {
        text("CHAMPION!", W / 2, 90, 20, "#ffd166");
        text("You beat the Obsidian Overlord!", W / 2, 110, 7, "#66f6ff");
      } else if (result === "win") {
        text("YOU WIN!", W / 2, 90, 18, "#ffd166");
        const next = VILLAINS[stage + 1];
        text(next.boss ? "Next: THE FINAL BOSS..." : "Next challenger: " + next.name, W / 2, 110, 7, next.boss ? "#ff5b5b" : "#66f6ff");
      } else {
        text("SO CLOSE!", W / 2, 90, 18, "#ff5b5b");
        text(foe.tip, W / 2, 110, 7, "#ffffff");
      }
      const again = result === "win" ? "PRESS ENTER OR PUNCH TO CONTINUE" : result === "champion" ? "PRESS ENTER OR PUNCH TO PLAY AGAIN" : "PRESS ENTER OR PUNCH TO TRY AGAIN";
      if (Math.floor(phaseT / 30) % 2) text(again, W / 2, 132, 6, "#ffffff");
    }
    if (banner) text(banner.txt, W / 2, 70, 9, banner.col);
    if (callout && phase === "fight") {
      const big = callout.t > 70 ? 12 : 10;
      text(callout.txt, W / 2, banner ? 86 : 62, big, callout.col);
    }
  }

  function draw() {
    ctx.save();
    if (shake) ctx.translate(Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake));
    ctx.drawImage(BACKGROUNDS[foe.bg], 0, 0);
    [hero, villain].forEach((f) => {
      const s = Math.max(0.4, 1 - (GROUND - f.y) / 120) * f.scale;
      ctx.globalAlpha = 0.35; r(f.x - 12 * s, GROUND - 2, 24 * s, 3, "#000"); ctx.globalAlpha = 1;
    });
    // draw a KO'd fighter underneath the other one
    [villain, hero].sort((a, b) => (b.state === "ko") - (a.state === "ko")).forEach(drawFighter);
    hazards.forEach(drawHazard);
    projectiles.forEach(drawProjectile);
    // warning "!" before the glitch strike lands
    if (villain.state === "attack" && villain.move === "warpstrike" && villain.t < startup(villain, MOVES.warpstrike))
      text("!", villain.x, villain.y - 64 * villain.scale, 12, "#ff3df2");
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
    stage = loadStage();
    startStage();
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
  window.fightStatus = () => ({ stage: stage + 1, villain: foe.name, phase, round, result, wins: { ...wins },
    heroHp: hero.hp, villainHp: villain.hp, enraged: villain.enraged, heroState: hero.state, villainState: villain.state, timer: Math.ceil(timer / 60),
    dist: Math.round(Math.abs(villain.x - hero.x)), villainMove: villain.move,
    threats: projectiles.filter((p) => p.owner === villain).map((p) => ({ kind: p.kind, dx: Math.round((p.x - hero.x) * -Math.sign(p.vx)) })),
    villainT: villain.t, villainX: Math.round(villain.x), heroX: Math.round(hero.x), heroY: Math.round(hero.y), heroBlastCd: hero.cd.blast,
    hazards: hazards.map((z) => ({ kind: z.kind, dx: Math.round(z.x - hero.x), warn: z.warn || 0, age: z.age })),
    callout: callout && callout.txt, specialHits });
})();
