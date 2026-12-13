// ===== ARMOR VISION: first-person robot blaster =====
// See through the hero's helmet, explore a blocky robot factory, blast the robots
// with the repulsor (they pop into blocks), open the boss door and beat THE MEGA CORE.
// Everything is drawn in code with a little "raycaster" (each screen column casts a ray
// into a grid map to find the nearest wall).
(() => {
  const W = 384, H = 216, HALF = H / 2;
  const cv = document.getElementById("visionCanvas");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const overlay = document.getElementById("vision");
  const img = ctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const zbuf = new Float32Array(W);

  // ---------- Colors (ImageData pixels are stored as ABGR) ----------
  const rgb = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const hex = (h) => rgb(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
  function shade(c, k) {
    if (k >= 1) return c;
    return rgb((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k);
  }

  // ---------- Wall textures (16x16, made from simple patterns) ----------
  const rnd = (x, y, s) => { const n = Math.sin(x * 12.9898 + y * 78.233 + s * 37.7) * 43758.5453; return n - Math.floor(n); };
  function makeTex(fn) {
    const t = new Uint32Array(256);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t[y * 16 + x] = fn(x, y);
    return t;
  }
  const TEX = {
    "#": makeTex((x, y) => {                           // stone blocks
      if (x % 8 === 0 || y % 8 === 0) return rgb(70, 70, 80);
      const v = 105 + rnd(x >> 1, y >> 1, 1) * 45;
      return rgb(v, v, v + 8);
    }),
    M: makeTex((x, y) => {                             // metal panels with rivets
      if (x === 0 || y === 0 || x === 15 || y === 15) return rgb(36, 48, 66);
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) return rgb(205, 215, 230);
      const v = 70 + rnd(x, y >> 2, 2) * 20;
      return rgb(v * 0.8, v, v * 1.3);
    }),
    G: makeTex((x, y) => {                             // computer screens
      if (x === 0 || y === 0 || x === 15 || y === 15) return rgb(30, 34, 44);
      return y % 3 === 1 && x > 2 && x < 3 + ((y * 7) % 11) ? rgb(102, 246, 255) : rgb(8, 30, 42);
    }),
    B: makeTex((x, y) => {                             // obsidian blocks (boss room)
      if (x % 8 === 0 || y % 8 === 0) return rgb(20, 10, 34);
      if (rnd(x, y, 3) > 0.92) return rgb(211, 139, 255);
      return rgb(44 + rnd(x >> 1, y >> 1, 4) * 22, 30, 84);
    }),
    D: makeTex((x, y) => {                             // boss door: hazard stripes + red light
      if (y >= 6 && y <= 9 && x >= 6 && x <= 9) return rgb(255, 43, 43);
      return ((x + y) >> 2) % 2 ? rgb(242, 182, 50) : rgb(25, 25, 25);
    }),
  };

  // ---------- Pixel-art sprites ----------
  function sprite(rows, pal) {
    const w = rows[0].length, h = rows.length;
    const px = new Uint32Array(w * h), white = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch !== "." && pal[ch]) { px[y * w + x] = hex(pal[ch]); white[y * w + x] = rgb(255, 255, 255); }
    }
    return { w, h, px, white };
  }
  const SPR = {
    drone: sprite([
      "..kkkkkk..",
      ".kPPPPPPk.",
      "kPPMMMMPPk",
      "kPMWWWWMPk",
      "kPMWRRWMPk",
      "kPMWWWWMPk",
      "kPPMMMMPPk",
      ".kPPPPPPk.",
      "..c....c..",
    ], { k: "#1b1b1f", P: "#4a2470", M: "#7a3cc4", W: "#ffffff", R: "#ff3df2", c: "#66f6ff" }),
    bot: sprite([
      "....YY....",
      ".....k....",
      "..OOOOOO..",
      "..OGGGGO..",
      "..OooooO..",
      "..OOOOOO..",
      ".AAAAAAAA.",
      "A.AaaaaA.A",
      "A.AaLLaA.A",
      "A.AaaaaA.A",
      "..AAAAAA..",
      "..AA..AA..",
      ".FFF..FFF.",
    ], { O: "#5d6678", o: "#9aa3b5", G: "#9ef07a", A: "#2f7a3a", a: "#3fae4f", L: "#ffd166", F: "#1b1b1f", Y: "#ffd166", k: "#1b1b1f" }),
    turret: sprite([
      "...kkkk...",
      "...kRRk...",
      "..kMMMMk..",
      ".kMMMMMMk.",
      "kMMcMMcMMk",
      "kMMMMMMMMk",
      "kkkkkkkkkk",
      ".kMk..kMk.",
      "kkkk..kkkk",
    ], { k: "#1b1b1f", R: "#ff3d3d", M: "#8b93a8", c: "#66f6ff" }),
    boss: sprite([
      "..kkkkkkkkkkkk..",
      ".kOOOOOOOOOOOOk.",
      "kOOooooooooooOOk",
      "kOoPPPPPPPPPPoOk",
      "kOoPkkkkkkkkPoOk",
      "kOoPkRRRRRRkPoOk",
      "kOoPkRYYYYRkPoOk",
      "kOoPkRYWWYRkPoOk",
      "kOoPkRYWWYRkPoOk",
      "kOoPkRYYYYRkPoOk",
      "kOoPkRRRRRRkPoOk",
      "kOoPkkkkkkkkPoOk",
      "kOoPPPPPPPPPPoOk",
      "kOOooooooooooOOk",
      ".kOOOOOOOOOOOOk.",
      "..kkkkkkkkkkkk..",
    ], { k: "#0a0612", O: "#3a2d66", o: "#7a5cc4", P: "#b14bff", R: "#ff2b2b", Y: "#ffd166", W: "#ffffff" }),
    health: sprite([
      "..WWWW..",
      ".WWRRWW.",
      "WWWRRWWW",
      "WRRRRRRW",
      "WRRRRRRW",
      "WWWRRWWW",
      ".WWRRWW.",
      "..WWWW..",
    ], { W: "#ffffff", R: "#ff3d3d" }),
    gem: sprite([
      "...cc...",
      "..cCCc..",
      ".cCWCCc.",
      "cCWCCCCc",
      "cCCCCCCc",
      ".cCCCCc.",
      "..cCCc..",
      "...cc...",
    ], { c: "#2a8fa0", C: "#66f6ff", W: "#ffffff" }),
    orb: sprite([
      ".mmmm.",
      "mMWWMm",
      "mWWWWm",
      "mWWWWm",
      "mMWWMm",
      ".mmmm.",
    ], { m: "#ff3df2", M: "#ff9df7", W: "#ffffff" }),
    bossOrb: sprite([
      ".mmmm.",
      "mMWWMm",
      "mWWWWm",
      "mWWWWm",
      "mMWWMm",
      ".mmmm.",
    ], { m: "#ff2b2b", M: "#ff9d6b", W: "#ffffff" }),
  };
  SPR.bossAngry = sprite([
    "..kkkkkkkkkkkk..", ".kOOOOOOOOOOOOk.", "kOOooooooooooOOk", "kOoPPPPPPPPPPoOk",
    "kOoPkkkkkkkkPoOk", "kOoPkRRRRRRkPoOk", "kOoPkRYYYYRkPoOk", "kOoPkRYWWYRkPoOk",
    "kOoPkRYWWYRkPoOk", "kOoPkRYYYYRkPoOk", "kOoPkRRRRRRkPoOk", "kOoPkkkkkkkkPoOk",
    "kOoPPPPPPPPPPoOk", "kOOooooooooooOOk", ".kOOOOOOOOOOOOk.", "..kkkkkkkkkkkk..",
  ], { k: "#0a0612", O: "#3a2d66", o: "#7a5cc4", P: "#ff2b2b", R: "#ffd166", Y: "#ff2b2b", W: "#ffffff" });

  // ---------- The factory map ----------
  // # stone  M metal  G screens  B obsidian  D boss door  P start
  // d drone  b block bot  t turret  X boss  h health  e gem
  const MAP_SRC = [
    "########################",
    "#P.....#.......#.......#",
    "#......#...b...#...d...#",
    "#..d.........t.....b...#",
    "#......#.......#.......#",
    "#...h..#...e...#...h...#",
    "###.####MMM.MMM####.####",
    "#......M.......M.......#",
    "#..b...M...d...M...t...#",
    "#......G.......G.......#",
    "#...e..........b.......#",
    "#......M.......M...d...#",
    "#.t....M...h...M.......#",
    "####.###MMMMMMMM###.####",
    "#......#.......#.......#",
    "#..d...#...b...#...e...#",
    "#...........h..........#",
    "#BBBBBBBBBBDDBBBBBBBBBB#",
    "#......................#",
    "#....B..........B......#",
    "#..........X...........#",
    "#....B..........B......#",
    "#......................#",
    "########################",
  ];
  const MW = MAP_SRC[0].length, MH = MAP_SRC.length;
  const ARENA_Y = 18;                                   // rows from here down are the boss room
  let grid;                                             // grid[y][x] = wall char or "."
  const solidAt = (x, y) => {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= MW || cy >= MH) return true;
    return grid[cy][cx] !== ".";
  };
  const blocked = (x, y, r) => solidAt(x - r, y - r) || solidAt(x + r, y - r) || solidAt(x - r, y + r) || solidAt(x + r, y + r);
  function los(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, n = Math.ceil(Math.hypot(dx, dy) / 0.15);
    for (let i = 1; i < n; i++) if (solidAt(ax + (dx * i) / n, ay + (dy * i) / n)) return false;
    return true;
  }

  // ---------- Enemy types ----------
  const TYPES = {
    d: { kind: "drone", spr: "drone", hp: 4, speed: 0.022, size: 0.5, z: 0.42, score: 100, shootCd: 170, keep: 3.2, dmg: 7, r: 0.25 },
    b: { kind: "bot", spr: "bot", hp: 6, speed: 0.026, size: 0.85, z: 0, score: 150, melee: true, dmg: 10, r: 0.25 },
    t: { kind: "turret", spr: "turret", hp: 5, speed: 0, size: 0.6, z: 0, score: 120, shootCd: 130, dmg: 6, r: 0.3 },
    X: { kind: "boss", spr: "boss", hp: 80, speed: 0, size: 1.5, z: 0.2, score: 2000, shootCd: 130, dmg: 8, r: 0.6 },
  };

  // ---------- Input ----------
  const keys = {}, pressed = {};
  const KEYMAP = {
    ArrowUp: "fwd", w: "fwd", W: "fwd", ArrowDown: "back", s: "back", S: "back",
    ArrowLeft: "turnL", ArrowRight: "turnR", q: "turnL", Q: "turnL", e: "turnR", E: "turnR",
    a: "strL", A: "strL", d: "strR", D: "strR",
    " ": "fire", j: "fire", J: "fire", l: "mega", L: "mega", k: "mega", K: "mega", Enter: "start",
  };
  addEventListener("keydown", (e) => {
    if (!running) return;
    if (e.key === "Escape") return closeVision();
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    if (!keys[k]) pressed[k] = true;
    keys[k] = true;
  });
  addEventListener("keyup", (e) => { const k = KEYMAP[e.key]; if (k) keys[k] = false; });
  document.querySelectorAll("#vision .pad button").forEach((b) => {
    const k = b.dataset.k;
    const down = (e) => { e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; if (k === "fire") pressed.start = true; };
    const up = (e) => { e.preventDefault(); keys[k] = false; };
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointerleave", up);
    b.addEventListener("pointercancel", up);
  });
  // Optional mouse aiming: click the game to capture the mouse, move to turn, click to fire.
  let mouseDX = 0;
  cv.addEventListener("click", () => { if (running && document.pointerLockElement !== cv && cv.requestPointerLock) cv.requestPointerLock(); });
  addEventListener("mousemove", (e) => { if (document.pointerLockElement === cv) mouseDX += e.movementX || 0; });
  addEventListener("mousedown", () => { if (document.pointerLockElement === cv) { if (!keys.fire) pressed.fire = true; keys.fire = true; } });
  addEventListener("mouseup", () => { if (document.pointerLockElement === cv) keys.fire = false; });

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
  const jingle = (notes) => notes.forEach((n, i) => setTimeout(() => sfx(n, 0.15, "square", 0.05), i * 140));
  document.getElementById("visionMute").onclick = (e) => {
    muted = !muted;
    e.target.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
  };

  // ---------- Game state ----------
  let running = false, raf = null;
  let phase = "title", phaseT = 0, tick = 0;
  let px, py, pa, hp, score, best = 0, invuln = 0, hurt = 0, shake = 0;
  let fireCd = 0, megaCd = 0, recoil = 0, beamT = 0, ring = 0, bob = 0, turnHeld = 0;
  let enemies = [], orbs = [], pickups = [], debris = [], pops = [], banner = null, flow = null;
  let enemiesLeft, doorOpen, bossActive, boss, checkpoint, aimed = null;
  try { best = parseInt(localStorage.getItem("visionBest") || "0", 10) || 0; } catch (e) {}

  function startGame() {
    grid = MAP_SRC.map((row) => row.split(""));
    enemies = []; orbs = []; pickups = []; debris = []; pops = []; banner = null;
    score = 0; hp = 100; invuln = 0; hurt = 0; fireCd = 0; megaCd = 0; ring = 0;
    doorOpen = false; bossActive = false; boss = null;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = grid[y][x];
      if (ch === "P") { checkpoint = { x: x + 0.5, y: y + 0.5, a: 0 }; grid[y][x] = "."; }
      else if (TYPES[ch]) {
        const T = TYPES[ch];
        const e = { T, x: x + 0.5, y: y + 0.5, hp: T.hp, maxHp: T.hp, awake: false, cd: 60 + Math.random() * 60,
          state: "idle", t: 0, flash: 0, alert: 0, dead: false, summoned: false, phase: Math.random() * 6 };
        if (T.kind === "boss") boss = e;
        enemies.push(e);
        grid[y][x] = ".";
      } else if (ch === "h" || ch === "e") { pickups.push({ kind: ch === "h" ? "health" : "gem", x: x + 0.5, y: y + 0.5 }); grid[y][x] = "."; }
    }
    enemiesLeft = enemies.filter((e) => e.T.kind !== "boss").length;
    px = checkpoint.x; py = checkpoint.y; pa = checkpoint.a;
    flow = null;
    phase = "play"; phaseT = 0;
    banner = { txt: "BLAST EVERY ROBOT!", sub: "Then find the boss door", col: "#66f6ff", t: 150 };
    sfx(440, 0.3, "square", 0.04, 440);
  }

  // ---------- Path finding: distance from every floor cell to the player ----------
  function buildFlow() {
    const f = Array.from({ length: MH }, () => new Array(MW).fill(Infinity));
    const sx = Math.floor(px), sy = Math.floor(py);
    const q = [[sx, sy]]; f[sy][sx] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || grid[ny][nx] !== "." || f[ny][nx] !== Infinity) continue;
        f[ny][nx] = f[y][x] + 1;
        q.push([nx, ny]);
      }
    }
    flow = f;
  }

  function moveEnt(e, mx, my) {
    if (!blocked(e.x + mx, e.y, e.T.r)) e.x += mx;
    if (!blocked(e.x, e.y + my, e.T.r)) e.y += my;
  }
  function chase(e, speed) {
    const dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy);
    let tx = px, ty = py;
    if (!(d < 5 && los(e.x, e.y, px, py)) && flow) {
      const cx = Math.floor(e.x), cy = Math.floor(e.y);
      let bestD = flow[cy] ? flow[cy][cx] : Infinity, bx = cx, by = cy;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const v = flow[cy + oy] && flow[cy + oy][cx + ox];
        if (v !== undefined && v < bestD) { bestD = v; bx = cx + ox; by = cy + oy; }
      }
      tx = bx + 0.5; ty = by + 0.5;
    }
    const ax = tx - e.x, ay = ty - e.y, al = Math.hypot(ax, ay) || 1;
    moveEnt(e, (ax / al) * speed, (ay / al) * speed);
  }

  // ---------- Combat ----------
  function fireOrb(e, ang, speed = 0.055) {
    orbs.push({ x: e.x + Math.cos(ang) * 0.4, y: e.y + Math.sin(ang) * 0.4, z: e.T.kind === "boss" ? 0.55 : e.T.kind === "drone" ? 0.5 : 0.32,
      vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, dmg: e.T.dmg, big: e.T.kind === "boss", life: 420 });
    sfx(e.T.kind === "boss" ? 260 : 520, 0.18, "square", 0.03, -300);
  }

  function hurtPlayer(dmg) {
    if (invuln > 0 || phase !== "play") return;
    hp = Math.max(0, hp - dmg);
    hurt = 14; shake = 6;
    sfx(120, 0.2, "sawtooth", 0.06, -60);
    if (hp <= 0) {
      phase = "down"; phaseT = 0;
      jingle([392, 330, 262, 196]);
      if (document.pointerLockElement === cv) document.exitPointerLock();
    }
  }

  function burstAt(x, y, z, cols, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.01 + Math.random() * 0.03) * power;
      debris.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 0.02 + Math.random() * 0.04 * power,
        col: hex(cols[i % cols.length]), life: 30 + Math.random() * 20 });
    }
  }

  function damage(e, n) {
    if (e.dead) return;
    e.hp -= n; e.flash = 5;
    if (!e.awake) wake(e);
    sfx(300, 0.06, "square", 0.04, -150);
    if (e.T.kind === "boss" && !e.angry && e.hp > 0 && e.hp <= e.maxHp / 2) {
      e.angry = true;
      banner = { txt: "THE MEGA CORE IS ANGRY!", col: "#ff2b2b", t: 120 };
      shake = 14;
      jingle([150, 140, 130]);
    }
    if (e.hp <= 0) kill(e);
  }

  function kill(e) {
    e.dead = true;
    const cols = e.T.kind === "drone" ? ["#4a2470", "#7a3cc4", "#ff3df2"] : e.T.kind === "bot" ? ["#8a5a2b", "#2f7a3a", "#ffd166"]
      : e.T.kind === "turret" ? ["#8b93a8", "#ff3d3d", "#1b1b1f"] : ["#b14bff", "#ff2b2b", "#ffd166", "#ffffff"];
    burstAt(e.x, e.y, e.T.z + e.T.size / 2, cols, e.T.kind === "boss" ? 40 : 14, e.T.kind === "boss" ? 2 : 1);
    score += e.T.score;
    pops.push({ txt: "+" + e.T.score, life: 50 });
    sfx(90, 0.35, "sawtooth", 0.06, -50);
    if (e.T.kind === "boss") {
      phase = "bossdie"; phaseT = 0; shake = 20;
      orbs = [];
      enemies.forEach((o) => { if (!o.dead && o.summoned) { o.dead = true; burstAt(o.x, o.y, 0.5, ["#7a3cc4"], 8); } });
      return;
    }
    if (!e.summoned) enemiesLeft--;
    if (e.T.kind === "bot" && Math.random() < 0.35) pickups.push({ kind: "health", x: e.x, y: e.y });
    if (enemiesLeft === 0 && !doorOpen) openDoor();
  }

  function openDoor() {
    doorOpen = true;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (grid[y][x] === "D") grid[y][x] = ".";
    banner = { txt: "BOSS DOOR OPEN!", sub: "Head for the bottom of the map", col: "#ffd166", t: 200 };
    jingle([523, 659, 784, 1047]);
    flow = null;
  }

  function wake(e) {
    e.awake = true; e.alert = 40;
    e.cd = Math.max(e.cd, 75);                         // a moment to react before the first shot
    if (e.T.kind !== "boss") sfx(880, 0.1, "square", 0.03, 200);
  }

  // Which enemy is under the crosshair? (with a little aim help for young players)
  function target() {
    let bestE = null, bd = Infinity;
    for (const e of enemies) {
      if (e.dead) continue;
      const p = project(e.x, e.y, e.T.z, e.T.size, SPR[e.T.spr]);
      if (!p) continue;
      if (Math.abs(p.sx - W / 2) <= p.sw / 2 + 14 && HALF >= p.top - 12 && HALF <= p.bottom + 12 &&
          p.ty < zbuf[W >> 1] + 0.3 && p.ty < bd) { bestE = e; bd = p.ty; }
    }
    return bestE;
  }

  function shoot() {
    fireCd = 14; recoil = 6; beamT = 4;
    sfx(900, 0.08, "square", 0.035, -500);
    const t = target();
    if (t) damage(t, 1);
  }

  function mega() {
    megaCd = 300; ring = 1; shake = 8;
    sfx(200, 0.5, "sawtooth", 0.05, 900);
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - px, dy = e.y - py, d = Math.hypot(dx, dy);
      let da = Math.atan2(dy, dx) - pa;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (d < 7 && Math.abs(da) < 0.7 && los(px, py, e.x, e.y)) damage(e, 3);
    }
  }

  // ---------- Updates ----------
  function updatePlayer() {
    const fwd = (keys.fwd ? 1 : 0) - (keys.back ? 1 : 0);
    const str = (keys.strR ? 1 : 0) - (keys.strL ? 1 : 0);
    const turn = (keys.turnR ? 1 : 0) - (keys.turnL ? 1 : 0);
    turnHeld = turn ? turnHeld + 1 : 0;
    pa += turn * (turnHeld < 12 ? 0.02 : 0.045) + mouseDX * 0.0035;   // gentle at first for fine aiming
    mouseDX = 0;
    const dx = Math.cos(pa), dy = Math.sin(pa);
    const mx = dx * fwd * 0.05 - dy * str * 0.04, my = dy * fwd * 0.05 + dx * str * 0.04;
    if (!blocked(px + mx, py, 0.22)) px += mx;
    if (!blocked(px, py + my, 0.22)) py += my;
    if (fwd || str) bob += 0.22;
    if ((keys.fire || pressed.fire) && fireCd <= 0) shoot();
    if (pressed.mega && megaCd <= 0) mega();
    if (fireCd > 0) fireCd--;
    if (megaCd > 0) megaCd--;
    if (invuln > 0) invuln--;

    // pickups
    pickups = pickups.filter((p) => {
      if (Math.hypot(p.x - px, p.y - py) > 0.5) return true;
      if (p.kind === "health") {
        if (hp >= 100) return true;
        hp = Math.min(100, hp + 30);
        pops.push({ txt: "+30 HEALTH", life: 50, col: "#ff6b6b" });
        sfx(660, 0.2, "square", 0.04, 400);
      } else {
        score += 500;
        pops.push({ txt: "+500", life: 50, col: "#66f6ff" });
        sfx(1200, 0.15, "square", 0.04, 400);
      }
      return false;
    });

    // walking into the boss room wakes THE MEGA CORE and shuts the door behind you
    if (doorOpen && !bossActive && py > ARENA_Y + 0.6) {
      bossActive = true;
      for (let x = 0; x < MW; x++) if (MAP_SRC[ARENA_Y - 1][x] === "D") grid[ARENA_Y - 1][x] = "D";
      checkpoint = { x: 11.5, y: ARENA_Y + 0.7, a: Math.PI / 2 };
      banner = { txt: "THE MEGA CORE AWAKENS!", sub: "Dodge the red orbs!", col: "#ff2b2b", t: 160 };
      jingle([196, 185, 175, 165]);
      wake(boss);
      boss.cd = 120;
      flow = null;
    }
  }

  function updateEnemies() {
    if (!flow || tick % 20 === 0) buildFlow();
    for (const e of enemies) {
      if (e.dead) continue;
      if (e.flash > 0) e.flash--;
      if (e.alert > 0) e.alert--;
      const dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy);
      const see = d < 11 && los(e.x, e.y, px, py);
      const T = e.T;
      if (T.kind === "boss") { updateBoss(e, d, see); continue; }
      if (!e.awake) { if (see && d < 9) wake(e); else continue; }
      e.t++;
      if (T.melee) {
        // Block bot: walk up, flash a warning, then zap
        if (e.state === "windup") {
          if (--e.wind <= 0) {
            if (d < 1.15) hurtPlayer(T.dmg);
            burstAt(e.x + dx / d * 0.4, e.y + dy / d * 0.4, 0.4, ["#ffd166", "#ffffff"], 6);
            sfx(400, 0.12, "square", 0.05, -300);
            e.state = "cool"; e.wind = 50;
          }
        } else if (e.state === "cool") {
          if (--e.wind <= 0) e.state = "idle";
          if (d > 0.8) chase(e, T.speed * 0.6);
        } else if (d < 0.95) {
          e.state = "windup"; e.wind = 38; e.alert = 38;
        } else chase(e, T.speed);
      } else {
        if (T.kind === "drone") {
          if (d > T.keep + 0.6 || !see) chase(e, T.speed);
          else if (d < T.keep - 0.6) moveEnt(e, (-dx / d) * T.speed, (-dy / d) * T.speed);
          else moveEnt(e, (-dy / d) * T.speed * 0.6 * Math.sin(e.t / 60 + e.phase), (dx / d) * T.speed * 0.6 * Math.sin(e.t / 60 + e.phase));
        }
        if (e.second > 0 && --e.second === 0) fireOrb(e, Math.atan2(dy, dx));
        if (--e.cd <= 0 && see) {
          const ang = Math.atan2(dy, dx);
          fireOrb(e, ang);
          if (T.kind === "turret") e.second = 18;           // turrets fire a quick double shot
          e.cd = T.shootCd * (0.8 + Math.random() * 0.4);
        }
      }
    }
    // keep robots from piling into one spot
    for (const a of enemies) for (const b of enemies) {
      if (a === b || a.dead || b.dead || a.T.kind === "boss" || b.T.kind === "boss") continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 0.5) moveEnt(a, (-dx / d) * 0.02, (-dy / d) * 0.02);
    }
  }

  function updateBoss(e, d, see) {
    if (!bossActive) return;
    e.t++;
    const angry = e.angry;
    e.x = 11.5 + Math.sin(e.t * (angry ? 0.011 : 0.007)) * 6.5;   // glides across the room
    e.y = ARENA_Y + 2.5 + Math.sin(e.t * 0.02) * 0.4;
    if (--e.cd <= 0 && see) {
      const base = Math.atan2(py - e.y, px - e.x);
      const spread = angry ? [-0.42, -0.21, 0, 0.21, 0.42] : [-0.25, 0, 0.25];
      spread.forEach((s) => fireOrb(e, base + s, angry ? 0.05 : 0.045));
      e.cd = (angry ? 0.7 : 1) * e.T.shootCd * (0.85 + Math.random() * 0.3);
    }
    e.summon = (e.summon || 0) + 1;
    if (e.summon > (angry ? 420 : 560)) {
      e.summon = 0;
      const helpers = enemies.filter((o) => o.summoned && !o.dead).length;
      for (let i = helpers; i < 2; i++) {
        const h = { T: TYPES.d, x: e.x + (i ? 1 : -1), y: ARENA_Y + 1.5, hp: 2, maxHp: 2, awake: true, cd: 120 + i * 40,
          state: "idle", t: 0, flash: 0, alert: 40, dead: false, summoned: true, phase: Math.random() * 6 };
        if (!blocked(h.x, h.y, 0.25)) enemies.push(h);
      }
      pops.push({ txt: "DRONES INCOMING!", life: 70, col: "#ff3df2" });
      sfx(700, 0.3, "square", 0.04, -400);
    }
  }

  function updateOrbs() {
    orbs = orbs.filter((o) => {
      o.x += o.vx; o.y += o.vy; o.life--;
      if (solidAt(o.x, o.y) || o.life <= 0) { burstAt(o.x - o.vx * 2, o.y - o.vy * 2, o.z, [o.big ? "#ff2b2b" : "#ff3df2"], 4, 0.5); return false; }
      if (Math.hypot(o.x - px, o.y - py) < 0.3) { hurtPlayer(o.dmg); return false; }
      return true;
    });
  }

  function updateFx() {
    debris = debris.filter((p) => {
      p.x += p.vx; p.y += p.vy; p.z += p.vz; p.vz -= 0.004;
      if (p.z < 0) { p.z = 0; p.vz *= -0.4; p.vx *= 0.7; p.vy *= 0.7; }
      return --p.life > 0;
    });
    pops = pops.filter((p) => --p.life > 0);
    if (banner && --banner.t <= 0) banner = null;
    if (recoil > 0) recoil--;
    if (beamT > 0) beamT--;
    if (ring > 0) { ring += 1; if (ring > 24) ring = 0; }
    if (hurt > 0) hurt--;
    if (shake > 0) shake--;
  }

  function update() {
    tick++; phaseT++;
    if (phase === "title") {
      if (phaseT > 20 && (pressed.start || pressed.fire)) startGame();
    } else if (phase === "play") {
      updatePlayer();
      updateEnemies();
      updateOrbs();
    } else if (phase === "down") {
      if (phaseT > 50 && (pressed.start || pressed.fire)) {
        // reboot right where you fell, with a short shield: robots you beat stay beaten
        hp = 100; invuln = 180; orbs = [];
        enemies.forEach((e) => { if (e.T.melee) e.state = "idle"; e.cd = Math.max(e.cd, 90); });
        phase = "play"; phaseT = 0;
        banner = { txt: "SUIT REBOOTED!", col: "#66f6ff", t: 90 };
        sfx(440, 0.3, "square", 0.04, 440);
      }
    } else if (phase === "bossdie") {
      if (phaseT % 10 === 0 && phaseT < 100) {
        burstAt(boss.x + (Math.random() - 0.5), boss.y + (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.8, ["#b14bff", "#ff2b2b", "#ffd166", "#ffffff"], 14, 1.5);
        sfx(80 + Math.random() * 60, 0.3, "sawtooth", 0.05, -40);
        shake = 8;
      }
      if (phaseT > 130) {
        phase = "win"; phaseT = 0;
        if (score > best) { best = score; try { localStorage.setItem("visionBest", String(best)); } catch (e) {} }
        try { localStorage.setItem("visionCleared", "1"); } catch (e) {}
        jingle([523, 659, 784, 1047, 784, 880, 1047, 1319]);
        if (document.pointerLockElement === cv) document.exitPointerLock();
      }
    } else if (phase === "win") {
      if (phaseT > 60 && (pressed.start || pressed.fire)) startGame();
    }
    updateFx();
    for (const k in pressed) pressed[k] = false;
  }

  // ---------- Drawing ----------
  const FLOOR_A = rgb(62, 66, 76), FLOOR_B = rgb(50, 54, 64), ARENA_A = rgb(44, 28, 70), ARENA_B = rgb(34, 22, 56);
  const CEIL = rgb(26, 30, 44), CEIL_ARENA = rgb(20, 12, 34), LAMP = rgb(170, 190, 210), LAMP_ARENA = rgb(211, 139, 255);

  function suit() { return window.currentSuit || { R: "#b3121a", G: "#f2b632", C: "#66f6ff" }; }

  function project(x, y, z, size, s) {
    const dirX = Math.cos(pa), dirY = Math.sin(pa), plX = -dirY * 0.66, plY = dirX * 0.66;
    const sx = x - px, sy = y - py;
    const inv = 1 / (plX * dirY - dirX * plY);
    const tx = inv * (dirY * sx - dirX * sy);
    const ty = inv * (-plY * sx + plX * sy);
    if (ty <= 0.15) return null;
    const scr = (W / 2) * (1 + tx / ty);
    const unit = H / ty;
    const sh = unit * size, sw = sh * (s.w / s.h);
    const bottom = HALF + unit * 0.5 - unit * z;
    return { sx: scr, sw, sh, top: bottom - sh, bottom, ty };
  }

  function drawSprite(x, y, z, size, s, flash = false, solidCol = 0) {
    const p = project(x, y, z, size, s);
    if (!p) return null;
    const x0 = Math.max(0, Math.ceil(p.sx - p.sw / 2)), x1 = Math.min(W - 1, Math.floor(p.sx + p.sw / 2));
    const y0 = Math.max(0, Math.ceil(p.top)), y1 = Math.min(H - 1, Math.floor(p.bottom));
    const fog = Math.max(0.35, 1 - p.ty / 14);
    const src = flash ? s.white : s.px;
    for (let sxp = x0; sxp <= x1; sxp++) {
      if (p.ty >= zbuf[sxp]) continue;
      const tx = Math.min(s.w - 1, Math.floor(((sxp - (p.sx - p.sw / 2)) * s.w) / p.sw));
      for (let syp = y0; syp <= y1; syp++) {
        const ty = Math.min(s.h - 1, Math.floor(((syp - p.top) * s.h) / p.sh));
        const c = solidCol || src[ty * s.w + tx];
        if (c) buf[syp * W + sxp] = shade(c, fog);
      }
    }
    return p;
  }

  function render() {
    const dirX = Math.cos(pa), dirY = Math.sin(pa), plX = -dirY * 0.66, plY = dirX * 0.66;
    // floor and ceiling
    const r0x = dirX - plX, r0y = dirY - plY, r1x = dirX + plX, r1y = dirY + plY;
    for (let y = HALF + 1; y < H; y++) {
      const rowDist = HALF / (y - HALF);
      const stepX = (rowDist * (r1x - r0x)) / W, stepY = (rowDist * (r1y - r0y)) / W;
      let fx = px + rowDist * r0x, fy = py + rowDist * r0y;
      const fog = Math.max(0.3, 1 - rowDist / 13);
      const yc = H - y - 1;
      for (let x = 0; x < W; x++) {
        const cx = Math.floor(fx), cy = Math.floor(fy);
        const arena = cy >= ARENA_Y - 1;
        const chk = (cx + cy) & 1;
        buf[y * W + x] = shade(arena ? (chk ? ARENA_A : ARENA_B) : (chk ? FLOOR_A : FLOOR_B), fog);
        const lx = fx - cx, ly = fy - cy;
        const lamp = cx % 3 === 1 && cy % 3 === 1 && lx > 0.3 && lx < 0.7 && ly > 0.3 && ly < 0.7;
        buf[yc * W + x] = shade(lamp ? (arena ? LAMP_ARENA : LAMP) : (arena ? CEIL_ARENA : CEIL), lamp ? 1 : fog);
        fx += stepX; fy += stepY;
      }
    }
    // walls
    for (let x = 0; x < W; x++) {
      const cam = (2 * x) / W - 1;
      const rdx = dirX + plX * cam, rdy = dirY + plY * cam;
      let mx = Math.floor(px), my = Math.floor(py);
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stepX, stepY, sdx, sdy;
      if (rdx < 0) { stepX = -1; sdx = (px - mx) * ddx; } else { stepX = 1; sdx = (mx + 1 - px) * ddx; }
      if (rdy < 0) { stepY = -1; sdy = (py - my) * ddy; } else { stepY = 1; sdy = (my + 1 - py) * ddy; }
      let side = 0, ch = "#";
      for (let i = 0; i < 64; i++) {
        if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
        if (mx < 0 || my < 0 || mx >= MW || my >= MH) { ch = "#"; break; }
        if (grid[my][mx] !== ".") { ch = grid[my][mx]; break; }
      }
      const perp = Math.max(0.05, side === 0 ? sdx - ddx : sdy - ddy);
      zbuf[x] = perp;
      const lineH = H / perp;
      const top = HALF - lineH / 2;
      let wx = side === 0 ? py + perp * rdy : px + perp * rdx;
      wx -= Math.floor(wx);
      let tx = Math.floor(wx * 16);
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) tx = 15 - tx;
      const tex = TEX[ch] || TEX["#"];
      const k = (side ? 0.78 : 1) * Math.max(0.3, 1 - perp / 13);
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(top + lineH));
      for (let y = y0; y <= y1; y++) {
        const ty = Math.min(15, Math.floor(((y - top) * 16) / lineH));
        buf[y * W + x] = shade(tex[ty * 16 + tx], k);
      }
    }
    // things in the world, far to near
    const things = [];
    for (const e of enemies) if (!e.dead) things.push({ e, x: e.x, y: e.y });
    for (const p of pickups) things.push({ p, x: p.x, y: p.y });
    for (const o of orbs) things.push({ o, x: o.x, y: o.y });
    for (const d of debris) things.push({ d, x: d.x, y: d.y });
    things.forEach((t) => { t.dist = (t.x - px) ** 2 + (t.y - py) ** 2; });
    things.sort((a, b) => b.dist - a.dist);
    for (const t of things) {
      if (t.e) {
        const e = t.e, T = e.T;
        const hover = T.kind === "drone" ? Math.sin(tick / 15 + e.phase) * 0.04 : 0;
        const s = T.kind === "boss" && e.angry ? SPR.bossAngry : SPR[T.spr];
        const warn = e.state === "windup" && tick % 6 < 3;
        e.scr = drawSprite(e.x, e.y, T.z + hover, T.size, s, e.flash > 0 || warn);
      } else if (t.p) {
        const s = t.p.kind === "health" ? SPR.health : SPR.gem;
        drawSprite(t.p.x, t.p.y, 0.08 + Math.sin(tick / 12) * 0.04, 0.28, s);
      } else if (t.o) {
        if (t.dist > 0.12) drawSprite(t.o.x, t.o.y, t.o.z - 0.1, t.o.big ? 0.24 : 0.18, t.o.big ? SPR.bossOrb : SPR.orb);
      } else if (t.d) {
        drawSprite(t.d.x, t.d.y, t.d.z, 0.06, SPR.orb, false, t.d.col);
      }
    }
    const ox = shake ? Math.round((Math.random() - 0.5) * shake) : 0, oy = shake ? Math.round((Math.random() - 0.5) * shake) : 0;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.putImageData(img, ox, oy);
  }

  function r(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function text(s, x, y, size, col, align = "center") {
    ctx.font = `${size}px "Press Start 2P", monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = "#000"; ctx.fillText(s, x + 1, y + 1);
    ctx.fillStyle = col; ctx.fillText(s, x, y);
  }

  function drawHUD() {
    const S = suit();
    // warning "!" over robots that just spotted you or are about to zap
    for (const e of enemies) {
      if (e.dead || !e.scr || e.alert <= 0 || e.T.kind === "boss") continue;
      if (e.scr.ty < zbuf[Math.max(0, Math.min(W - 1, Math.round(e.scr.sx)))] + 0.2) {
        text("!", e.scr.sx, e.scr.top - 3, Math.max(8, Math.min(16, Math.round(e.scr.sh / 4))), e.state === "windup" ? "#ff3d3d" : "#ffd166");
      }
    }
    // mega blast ring
    if (ring) {
      ctx.globalAlpha = 1 - ring / 24;
      ctx.strokeStyle = S.C; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(W / 2, HALF, ring * 10, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // repulsor beam
    const cx = W / 2 + 58, cy = H - 46 + recoil + Math.abs(Math.sin(bob)) * 3;
    if (beamT > 0) {
      ctx.strokeStyle = S.C; ctx.lineWidth = 4 - beamT / 2;
      ctx.beginPath(); ctx.moveTo(cx + 8, cy - 10); ctx.lineTo(W / 2, HALF); ctx.stroke();
      ctx.globalAlpha = 0.5; r(W / 2 - 5, HALF - 5, 10, 10, "#ffffff"); ctx.globalAlpha = 1;
    }
    // the hero's armored arm + repulsor
    r(cx - 8, cy + 26, 60, 40, S.R);                   // forearm
    r(cx + 30, cy + 22, 10, 44, S.G);                  // gold trim
    r(cx - 14, cy + 6, 44, 24, S.R);                   // wrist
    r(cx - 16, cy + 2, 48, 6, S.G);
    r(cx - 12, cy - 10, 40, 14, S.R);                  // palm
    r(cx - 8, cy - 8, 32, 4, "#00000033");
    r(cx - 2, cy - 12, 20, 10, megaCd <= 0 && tick % 30 < 15 ? "#ffffff" : S.C); // repulsor
    r(cx + 2, cy - 10, 12, 6, "#ffffff");
    if (beamT > 0) { ctx.globalAlpha = 0.6; r(cx - 10, cy - 24, 40, 18, S.C); ctx.globalAlpha = 1; }
    // crosshair (red when a robot is lined up)
    aimed = phase === "play" ? target() : null;
    const ch = aimed ? "#ff3d3d" : S.C;
    r(W / 2 - 8, HALF - 1, 5, 2, ch); r(W / 2 + 3, HALF - 1, 5, 2, ch);
    r(W / 2 - 1, HALF - 8, 2, 5, ch); r(W / 2 - 1, HALF + 3, 2, 5, ch);
    // helmet frame corners
    ctx.globalAlpha = 0.85;
    r(0, 0, 26, 4, S.R); r(0, 0, 4, 26, S.R); r(W - 26, 0, 26, 4, S.R); r(W - 4, 0, 4, 26, S.R);
    r(0, H - 4, 26, 4, S.R); r(0, H - 26, 4, 26, S.R); r(W - 26, H - 4, 26, 4, S.R); r(W - 4, H - 26, 4, 26, S.R);
    ctx.globalAlpha = 1;
    // health + mega meter
    r(8, H - 26, 104, 10, "#000");
    r(10, H - 24, hp, 6, hp > 30 ? "#ffd166" : tick % 20 < 10 ? "#ff3d3d" : "#ffd166");
    text("SUIT", 10, H - 30, 6, "#ffffff", "left");
    r(8, H - 13, 56, 7, "#000");
    r(9, H - 12, Math.round(54 * (1 - megaCd / 300)), 5, megaCd <= 0 ? S.C : "#2a6b73");
    if (megaCd <= 0 && tick % 40 < 20) text("MEGA READY (L)", 68, H - 7, 5, S.C, "left");
    // score + robots left / boss bar
    text("SCORE " + String(score).padStart(6, "0"), 10, 14, 6, "#ffffff", "left");
    if (bossActive && boss && !boss.dead) {
      r(W / 2 - 80, 8, 160, 8, "#000");
      r(W / 2 - 79, 9, Math.round(158 * boss.hp / boss.maxHp), 6, boss.angry ? "#ff2b2b" : "#b14bff");
      text("THE MEGA CORE", W / 2, 26, 6, boss.angry ? "#ff2b2b" : "#d38bff");
    } else if (!doorOpen) {
      text("ROBOTS LEFT: " + enemiesLeft, W / 2, 14, 6, "#ffd166");
    } else if (!bossActive) {
      text("FIND THE YELLOW BOSS DOOR!", W / 2, 14, 6, tick % 30 < 20 ? "#ffd166" : "#ff7a1a");
    }
    drawMinimap();
    // pops (score etc.)
    pops.forEach((p, i) => {
      ctx.globalAlpha = Math.min(1, p.life / 15);
      text(p.txt, W / 2, HALF - 24 - (50 - p.life) * 0.4 - i * 10, 7, p.col || "#ffd166");
      ctx.globalAlpha = 1;
    });
    if (banner) {
      text(banner.txt, W / 2, 52, 10, banner.col);
      if (banner.sub) text(banner.sub, W / 2, 66, 6, "#ffffff");
    }
    if (hurt > 0) { ctx.globalAlpha = hurt / 30; r(0, 0, W, H, "#ff0000"); ctx.globalAlpha = 1; }
    if (invuln > 0 && tick % 10 < 5) text("SHIELD", W / 2, H - 8, 6, S.C);
  }

  function drawMinimap() {
    const cs = 2, mx0 = W - MW * cs - 6, my0 = 6;
    ctx.globalAlpha = 0.75;
    r(mx0 - 2, my0 - 2, MW * cs + 4, MH * cs + 4, "#000");
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = grid[y][x];
      if (ch === ".") continue;
      r(mx0 + x * cs, my0 + y * cs, cs, cs, ch === "D" ? "#f2b632" : ch === "B" ? "#5a3a96" : "#8b93a8");
    }
    ctx.globalAlpha = 1;
    for (const e of enemies) {
      if (e.dead || (e.T.kind === "boss" && !bossActive)) continue;
      r(mx0 + e.x * cs - 1, my0 + e.y * cs - 1, e.T.kind === "boss" ? 4 : 2, e.T.kind === "boss" ? 4 : 2, "#ff3d3d");
    }
    r(mx0 + px * cs - 1, my0 + py * cs - 1, 3, 3, "#66f6ff");
    r(mx0 + (px + Math.cos(pa) * 1.5) * cs, my0 + (py + Math.sin(pa) * 1.5) * cs, 1, 1, "#ffffff");
  }

  function drawScreens() {
    if (phase === "title") {
      ctx.globalAlpha = 0.7; r(0, 0, W, H, "#000"); ctx.globalAlpha = 1;
      text("ARMOR VISION", W / 2, 50, 18, "#66f6ff");
      text("Blast the robot factory. Beat THE MEGA CORE!", W / 2, 72, 6, "#ffd166");
      text("Move: UP/DOWN or W S   Turn: LEFT/RIGHT", W / 2, 100, 6, "#ffffff");
      text("Side-step: A D   Blast: SPACE or J (hold it!)", W / 2, 114, 6, "#ffffff");
      text("Mega blast: L   Mouse: click the game   Exit: Esc", W / 2, 128, 6, "#ffffff");
      text("Red ! means a robot is about to zap: back up!", W / 2, 146, 6, "#ff6b6b");
      if (Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO START", W / 2, 176, 7, "#ffffff");
      if (best) text("BEST " + best, W / 2, 196, 6, "#cfd8ff");
    } else if (phase === "down") {
      ctx.globalAlpha = 0.6; r(0, 60, W, 90, "#000"); ctx.globalAlpha = 1;
      text("SUIT DOWN!", W / 2, 92, 16, "#ff5b5b");
      text("You'll reboot right here with a shield!", W / 2, 112, 6, "#ffffff");
      if (phaseT > 50 && Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO REBOOT", W / 2, 134, 7, "#ffffff");
    } else if (phase === "win") {
      ctx.globalAlpha = 0.6; r(0, 50, W, 110, "#000"); ctx.globalAlpha = 1;
      text("FACTORY CLEARED!", W / 2, 84, 14, "#ffd166");
      text("You beat THE MEGA CORE!", W / 2, 104, 7, "#66f6ff");
      text("SCORE " + score + (score >= best ? "   NEW BEST!" : "   BEST " + best), W / 2, 122, 7, "#ffffff");
      if (phaseT > 60 && Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO PLAY AGAIN", W / 2, 146, 6, "#ffffff");
    }
  }

  function draw() {
    if (phase === "title" && !grid) { ctx.fillStyle = "#0b0f1c"; ctx.fillRect(0, 0, W, H); drawScreens(); return; }
    render();
    drawHUD();
    drawScreens();
  }

  function loop() {
    if (!running) return;
    update();
    draw();
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function openVision() {
    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    running = true;
    for (const k in keys) keys[k] = false;
    grid = null;
    phase = "title"; phaseT = 0;
    cancelAnimationFrame(raf);
    loop();
  }
  function closeVision() {
    running = false;
    cancelAnimationFrame(raf);
    if (document.pointerLockElement === cv) document.exitPointerLock();
    overlay.hidden = true;
    document.body.style.overflow = "";
  }
  document.getElementById("visionClose").onclick = closeVision;
  document.getElementById("visionBtn").onclick = openVision;
  window.openVision = openVision;
  // read-only peek at the game, handy for testing
  window.visionStatus = () => ({
    phase, score, hp, px: +px.toFixed(2), py: +py.toFixed(2), pa: +pa.toFixed(3), enemiesLeft, doorOpen, bossActive,
    fireCd, megaCd, aimed: !!aimed,
    boss: boss && { hp: boss.hp, angry: !!boss.angry, x: +boss.x.toFixed(2), y: +boss.y.toFixed(2), dead: boss.dead },
    enemies: (enemies || []).filter((e) => !e.dead).map((e) => ({ kind: e.T.kind, x: +e.x.toFixed(2), y: +e.y.toFixed(2), hp: e.hp, awake: e.awake, state: e.state, summoned: e.summoned })),
    orbs: (orbs || []).map((o) => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), vx: o.vx, vy: o.vy })),
    pickups: (pickups || []).map((p) => ({ kind: p.kind, x: p.x, y: p.y })),
    map: grid ? grid.map((row) => row.join("")) : null,
  });
})();
