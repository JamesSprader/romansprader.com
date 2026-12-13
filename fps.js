// ===== ARMOR VISION: first-person robot blaster in the shifting halls =====
// See through the hero's helmet and explore bright, empty, dreamy floors
// (the Yellow Halls, the Pool Rooms, the Pastel Mall) full of robots.
// Sliding doors close behind you, and rooms you leave can quietly rearrange.
// Clear a floor to unlock the exit elevator; the top floor holds THE MEGA CORE.
// Everything is drawn in code with a little "raycaster".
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
  let FR = 236, FG = 226, FB = 170;                     // haze color of the current floor
  function haze(c, t) {                                 // blend a color into the bright haze
    if (t <= 0) return c;
    const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    return rgb(r + (FR - r) * t, g + (FG - g) * t, b + (FB - b) * t);
  }
  function dim(c, k) { return rgb((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k); }

  // ---------- Textures (16x16, made from simple patterns) ----------
  const rnd = (x, y, s) => { const n = Math.sin(x * 12.9898 + y * 78.233 + s * 37.7) * 43758.5453; return n - Math.floor(n); };
  function makeTex(fn) {
    const t = new Uint32Array(256);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t[y * 16 + x] = fn(x, y);
    return t;
  }
  const lampTex = (glow, frame) => makeTex((x, y) => {
    if (x < 2 || y < 2 || x > 13 || y > 13) return frame;
    return x === 2 || y === 2 || x === 13 || y === 13 ? rgb(230, 232, 236) : glow;
  });
  const THEMES = [
    { name: "THE YELLOW HALLS", fog: [238, 228, 172], fogDist: 12, decor: "chair",
      wall: makeTex((x, y) => {                                     // pale yellow wallpaper
        if (y >= 14) return rgb(176, 150, 92);                       // baseboard
        const stripe = x % 4 === 1 ? 0.94 : 1;
        const v = (0.97 + rnd(x, y, 1) * 0.05) * stripe;
        return rgb(226 * v, 210 * v, 140 * v);
      }),
      pillar: makeTex((x, y) => { const v = 0.9 + rnd(x >> 2, y, 2) * 0.06; return rgb(214 * v, 196 * v, 128 * v); }),
      floor: makeTex((x, y) => { const v = 0.92 + rnd(x, y, 3) * 0.1; return rgb(182 * v, 164 * v, 112 * v); }), // carpet
      ceil: makeTex((x, y) => (x === 0 || y === 0 ? rgb(200, 196, 176) : rgb(232, 228, 210))),
      lamp: lampTex(rgb(255, 255, 248), rgb(200, 196, 176)) },
    { name: "THE POOL ROOMS", fog: [214, 238, 242], fogDist: 12, decor: "floatie", pools: true,
      wall: makeTex((x, y) => (x % 4 === 0 || y % 4 === 0 ? rgb(196, 214, 220) : rgb(240, 248, 250))),
      pillar: makeTex((x, y) => (x % 4 === 0 || y % 4 === 0 ? rgb(150, 200, 214) : rgb(206, 236, 242))),
      floor: makeTex((x, y) => (x % 4 === 0 || y % 4 === 0 ? rgb(190, 208, 214) : rgb(232, 242, 244))),
      water: makeTex((x, y) => {
        const wave = (y + Math.round(Math.sin(x / 2) * 1.5) + 16) % 6 === 0;
        return wave ? rgb(214, 246, 255) : rgb(120 + rnd(x, y, 5) * 16, 200, 236);
      }),
      ceil: makeTex((x, y) => (x % 8 === 0 || y % 8 === 0 ? rgb(206, 220, 224) : rgb(238, 246, 248))),
      lamp: lampTex(rgb(250, 255, 255), rgb(206, 220, 224)) },
    { name: "THE PASTEL MALL", fog: [244, 218, 232], fogDist: 12, decor: "plant",
      wall: makeTex((x, y) => {
        if (y >= 7 && y <= 8) return rgb(150, 226, 196);              // mint band
        if (y >= 14) return rgb(206, 150, 182);
        return rgb(246, 196, 220);
      }),
      pillar: makeTex((x, y) => (x === 0 || x === 15 ? rgb(110, 196, 164) : rgb(160, 232, 204))),
      floor: makeTex((x, y) => ((x >> 3) + (y >> 3)) % 2 ? rgb(250, 240, 222) : rgb(176, 232, 208)),
      ceil: makeTex((x, y) => (x === 0 || y === 0 ? rgb(226, 206, 220) : rgb(248, 236, 244))),
      lamp: lampTex(rgb(255, 250, 252), rgb(226, 206, 220)) },
    { name: "THE SKY ATRIUM", fog: [216, 208, 246], fogDist: 16, decor: "plant",
      wall: makeTex((x, y) => {
        if (x === 0 || y === 0) return rgb(150, 132, 210);
        return y >= 13 ? rgb(170, 150, 226) : rgb(206, 192, 246);
      }),
      pillar: makeTex((x, y) => (x === 0 || x === 15 ? rgb(170, 150, 226) : rgb(236, 230, 255))),
      floor: makeTex((x, y) => ((x >> 3) + (y >> 3)) % 2 ? rgb(214, 204, 246) : rgb(238, 234, 252)),
      ceil: makeTex((x, y) => (x === 0 || y === 0 ? rgb(190, 180, 230) : rgb(230, 226, 250))),
      lamp: makeTex((x, y) => {                                         // skylight with a cloud
        if (x < 1 || y < 1 || x > 14 || y > 14) return rgb(190, 180, 230);
        const cloud = (y >= 6 && y <= 8 && x >= 4 && x <= 11) || (y === 5 && x >= 6 && x <= 9);
        return cloud ? rgb(255, 255, 255) : rgb(126, 196, 255);
      }) },
  ];
  const DOOR_TEX = makeTex((x, y) => {                       // sliding door with a little window
    if (x === 0 || x === 15) return rgb(120, 134, 156);
    if (y >= 3 && y <= 6 && x >= 5 && x <= 10) return rgb(150, 196, 236);
    if (x === 12 && y >= 8 && y <= 10) return rgb(90, 100, 120);
    return rgb(196, 206, 222);
  });
  const elevTex = (light) => makeTex((x, y) => {             // elevator doors + light above
    if (y <= 2) return x >= 5 && x <= 10 ? light : rgb(70, 76, 90);
    if (x === 7 || x === 8) return rgb(110, 118, 134);
    return rgb(176 + ((x + y) % 3) * 6, 184 + ((x + y) % 3) * 6, 196 + ((x + y) % 3) * 6);
  });
  const ELEV_LOCKED = elevTex(rgb(255, 80, 80)), ELEV_OPEN = elevTex(rgb(90, 255, 140));

  // ---------- Pixel-art sprites ----------
  function sprite(rows, pal, glowChars = "") {
    const w = rows[0].length, h = rows.length;
    const px = new Uint32Array(w * h), white = new Uint32Array(w * h), glow = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch !== "." && pal[ch]) { px[y * w + x] = hex(pal[ch]); white[y * w + x] = rgb(255, 255, 255); }
      if (glowChars.includes(ch)) glow[y * w + x] = 1;
    }
    return { w, h, px, white, glow };
  }
  const BOSS_ROWS = [
    "..kkkkkkkkkkkk..", ".kOOOOOOOOOOOOk.", "kOOooooooooooOOk", "kOoPPPPPPPPPPoOk",
    "kOoPkkkkkkkkPoOk", "kOoPkRRRRRRkPoOk", "kOoPkRYYYYRkPoOk", "kOoPkRYWWYRkPoOk",
    "kOoPkRYWWYRkPoOk", "kOoPkRYYYYRkPoOk", "kOoPkRRRRRRkPoOk", "kOoPkkkkkkkkPoOk",
    "kOoPPPPPPPPPPoOk", "kOOooooooooooOOk", ".kOOOOOOOOOOOOk.", "..kkkkkkkkkkkk..",
  ];
  const ORB_ROWS = [".mmmm.", "mMWWMm", "mWWWWm", "mWWWWm", "mMWWMm", ".mmmm."];
  const SPR = {
    drone: sprite([
      "..kkkkkk..", ".kPPPPPPk.", "kPPMMMMPPk", "kPMWWWWMPk", "kPMWRRWMPk",
      "kPMWWWWMPk", "kPPMMMMPPk", ".kPPPPPPk.", "..c....c..",
    ], { k: "#1b1b1f", P: "#4a2470", M: "#7a3cc4", W: "#ffffff", R: "#ff3df2", c: "#66f6ff" }, "R"),
    bot: sprite([
      "....YY....", ".....k....", "..OOOOOO..", "..OGGGGO..", "..OooooO..", "..OOOOOO..", ".AAAAAAAA.",
      "A.AaaaaA.A", "A.AaLLaA.A", "A.AaaaaA.A", "..AAAAAA..", "..AA..AA..", ".FFF..FFF.",
    ], { O: "#5d6678", o: "#9aa3b5", G: "#9ef07a", A: "#2f7a3a", a: "#3fae4f", L: "#ffd166", F: "#1b1b1f", Y: "#ffd166", k: "#1b1b1f" }, "G"),
    turret: sprite([
      "...kkkk...", "...kRRk...", "..kMMMMk..", ".kMMMMMMk.", "kMMcMMcMMk",
      "kMMMMMMMMk", "kkkkkkkkkk", ".kMk..kMk.", "kkkk..kkkk",
    ], { k: "#1b1b1f", R: "#ff3d3d", M: "#8b93a8", c: "#66f6ff" }, "R"),
    boss: sprite(BOSS_ROWS, { k: "#0a0612", O: "#3a2d66", o: "#7a5cc4", P: "#b14bff", R: "#ff2b2b", Y: "#ffd166", W: "#ffffff" }, "YW"),
    bossAngry: sprite(BOSS_ROWS, { k: "#0a0612", O: "#3a2d66", o: "#7a5cc4", P: "#ff2b2b", R: "#ffd166", Y: "#ff2b2b", W: "#ffffff" }, "YW"),
    health: sprite(["..WWWW..", ".WWRRWW.", "WWWRRWWW", "WRRRRRRW", "WRRRRRRW", "WWWRRWWW", ".WWRRWW.", "..WWWW.."],
      { W: "#ffffff", R: "#ff3d3d" }),
    gem: sprite(["...cc...", "..cCCc..", ".cCWCCc.", "cCWCCCCc", "cCCCCCCc", ".cCCCCc.", "..cCCc..", "...cc..."],
      { c: "#2a8fa0", C: "#66f6ff", W: "#ffffff" }),
    orb: sprite(ORB_ROWS, { m: "#ff3df2", M: "#ff9df7", W: "#ffffff" }),
    bossOrb: sprite(ORB_ROWS, { m: "#ff2b2b", M: "#ff9d6b", W: "#ffffff" }),
    plant: sprite([
      "...gg...", ".g.Gg.g.", "gGgGGgGg", ".gGGGGg.", "..gGGg..", "...GG...",
      "...gg...", ".TTTTTT.", ".TttttT.", "..TttT..", "..TttT..", "..TTTT..",
    ], { G: "#5fd068", g: "#2f9a48", T: "#c96f3b", t: "#e08a52" }),
    chair: sprite([
      ".BBBBBB.", ".BbbbbB.", ".BbbbbB.", ".BBBBBB.", "BBBBBBBB", "...kk...", "..kkkk..", ".k.kk.k.",
    ], { B: "#8fb4d9", b: "#b8d3ee", k: "#4b5563" }),
    floatie: sprite(["..PPPPPP..", ".PpWWWWpP.", "PpW....WpP", ".PpWWWWpP.", "..PPPPPP.."],
      { P: "#ff7eb6", p: "#ffb3d4", W: "#ffffff" }),
  };
  const DECOR_SIZE = { plant: 0.55, chair: 0.42, floatie: 0.16 };

  // ---------- Enemy types ----------
  const TYPES = {
    d: { kind: "drone", spr: "drone", hp: 4, speed: 0.022, size: 0.5, z: 0.42, score: 100, shootCd: 170, keep: 3.2, dmg: 7, r: 0.25 },
    b: { kind: "bot", spr: "bot", hp: 6, speed: 0.026, size: 0.85, z: 0, score: 150, melee: true, dmg: 10, r: 0.25 },
    t: { kind: "turret", spr: "turret", hp: 5, speed: 0, size: 0.6, z: 0, score: 120, shootCd: 130, dmg: 6, r: 0.3 },
    X: { kind: "boss", spr: "boss", hp: 80, speed: 0, size: 1.5, z: 0.2, score: 2000, shootCd: 130, dmg: 8, r: 0.6 },
  };
  // floors 1-3: which robots live there (the top floor is the boss)
  const FLOORS = ["dbdt", "dbtdb", "bdtdbt"];
  const BOSS_FLOOR = FLOORS.length;

  // ---------- The map: a 3x3 grid of rooms joined by sliding doors ----------
  const N = 25;                                         // map is N x N cells
  let grid, floorT, doors, rooms, conn, startRoom, exitRoom, exitDoor, theme = THEMES[0], zone = 0;
  const key = (x, y) => x + "," + y;
  const roomXY = (i, j) => ({ x0: 1 + i * 8, y0: 1 + j * 8 });
  function roomAt(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (zone === BOSS_FLOOR || cx % 8 === 0 || cy % 8 === 0 || cx < 1 || cy < 1 || cx > N - 2 || cy > N - 2) return -1;
    return Math.floor((cy - 1) / 8) * 3 + Math.floor((cx - 1) / 8);
  }
  function solidAt(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return true;
    const ch = grid[cy][cx];
    if (ch === ".") return false;
    if (ch === "D" || ch === "E") { const d = doors.get(key(cx, cy)); return !d || d.open < 0.95; }
    return true;
  }
  const blocked = (x, y, r) => solidAt(x - r, y - r) || solidAt(x + r, y - r) || solidAt(x - r, y + r) || solidAt(x + r, y + r);
  function los(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, n = Math.ceil(Math.hypot(dx, dy) / 0.15);
    for (let i = 1; i < n; i++) if (solidAt(ax + (dx * i) / n, ay + (dy * i) / n)) return false;
    return true;
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const neighbors = (r) => {
    const i = r % 3, j = Math.floor(r / 3), out = [];
    if (i > 0) out.push(r - 1); if (i < 2) out.push(r + 1); if (j > 0) out.push(r - 3); if (j < 2) out.push(r + 3);
    return out;
  };
  const edgeKey = (a, b) => (a < b ? a + "-" + b : b + "-" + a);
  function doorCell(a, b) {                              // the wall cell between two neighboring rooms
    const lo = Math.min(a, b), hi = Math.max(a, b), i = lo % 3, j = Math.floor(lo / 3), { x0, y0 } = roomXY(i, j);
    return hi - lo === 1 ? { x: 8 * (i + 1), y: y0 + 3 } : { x: x0 + 3, y: 8 * (j + 1) };
  }
  function connected(edges) {                            // can every room still be reached?
    const seen = new Set([0]), q = [0];
    while (q.length) { const r = q.pop(); for (const n of neighbors(r)) if (!seen.has(n) && edges.has(edgeKey(r, n))) { seen.add(n); q.push(n); } }
    return seen.size === 9;
  }
  function addDoor(x, y, opts = {}) {
    grid[y][x] = opts.elevator ? "E" : "D";
    doors.set(key(x, y), { x, y, open: 0, locked: !!opts.locked, exit: !!opts.exit, elevator: !!opts.elevator, ra: opts.ra, rb: opts.rb });
  }
  function outerWall(r) {                                // a spot on the outside wall of an edge room
    const i = r % 3, j = Math.floor(r / 3), { x0, y0 } = roomXY(i, j), opts = [];
    if (i === 0) opts.push({ x: 0, y: y0 + 3, px: 1.5, py: y0 + 3.5, a: 0 });
    if (i === 2) opts.push({ x: N - 1, y: y0 + 3, px: N - 1.5, py: y0 + 3.5, a: Math.PI });
    if (j === 0) opts.push({ x: x0 + 3, y: 0, px: x0 + 3.5, py: 1.5, a: Math.PI / 2 });
    if (j === 2) opts.push({ x: x0 + 3, y: N - 1, px: x0 + 3.5, py: N - 1.5, a: -Math.PI / 2 });
    return pick(opts);
  }

  // Furnish a room: pillars, pools, decorations. Row/column 3 stay clear so doors always connect.
  const PATTERNS = [
    [],
    [[1, 1], [5, 1], [1, 5], [5, 5]],
    [[1, 1], [2, 1], [1, 2], [2, 2], [4, 4], [5, 4], [4, 5], [5, 5]],
    [[4, 1], [5, 1], [4, 2], [5, 2], [1, 4], [2, 4], [1, 5], [2, 5]],
    [[2, 2], [4, 2], [2, 4], [4, 4]],
    [[1, 1], [1, 2], [5, 1], [5, 2], [1, 4], [1, 5], [5, 4], [5, 5]],
  ];
  let decor = [];
  function furnish(r, avoidPattern = -1) {
    const i = r % 3, j = Math.floor(r / 3), { x0, y0 } = roomXY(i, j);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { grid[y0 + y][x0 + x] = "."; floorT[y0 + y][x0 + x] = 0; }
    decor = decor.filter((d) => roomAt(d.x, d.y) !== r);
    let p;
    do { p = Math.floor(Math.random() * PATTERNS.length); } while (p === avoidPattern);
    rooms[r].pattern = p;
    const busy = (x, y) => pickups.some((k) => Math.floor(k.x) === x && Math.floor(k.y) === y) ||
      enemies.some((e) => !e.dead && Math.floor(e.x) === x && Math.floor(e.y) === y) ||
      (Math.floor(px) === x && Math.floor(py) === y);
    if (r !== startRoom) for (const [qx, qy] of PATTERNS[p]) if (!busy(x0 + qx, y0 + qy)) grid[y0 + qy][x0 + qx] = "P";
    if (theme.pools && r !== startRoom && Math.random() < 0.6) {
      for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) if (grid[y0 + y][x0 + x] === ".") floorT[y0 + y][x0 + x] = 1;
    }
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const cx = x0 + pick([0, 1, 5, 6]), cy = y0 + pick([0, 1, 5, 6]);
      if (grid[cy][cx] !== ".") continue;
      let kind = theme.decor;
      if (theme.pools) kind = floorT[cy][cx] === 1 ? "floatie" : "chair";
      decor.push({ kind, x: cx + 0.3 + Math.random() * 0.4, y: cy + 0.3 + Math.random() * 0.4, bobT: Math.random() * 6 });
    }
  }

  function freeCellIn(r) {
    const i = r % 3, j = Math.floor(r / 3), { x0, y0 } = roomXY(i, j);
    for (let t = 0; t < 80; t++) {
      const x = Math.floor(Math.random() * 7), y = Math.floor(Math.random() * 7);
      if (x === 3 || y === 3) continue;
      const cx = x0 + x, cy = y0 + y;
      if (grid[cy][cx] === "." && !enemies.some((e) => Math.floor(e.x) === cx && Math.floor(e.y) === cy) &&
          !pickups.some((p) => Math.floor(p.x) === cx && Math.floor(p.y) === cy)) return { x: cx + 0.5, y: cy + 0.5 };
    }
    return { x: x0 + 3.5, y: y0 + 3.5 };
  }

  function makeEnemy(ch, x, y, extra = {}) {
    const T = TYPES[ch];
    return Object.assign({ T, x, y, hp: T.hp, maxHp: T.hp, awake: false, cd: 60 + Math.random() * 60, state: "idle", t: 0,
      flash: 0, alert: 0, dead: false, summoned: false, phase: Math.random() * 6,
      home: roomAt(x, y), x0: x, y0: y, blink: 0, glitch: 0 }, extra);
  }

  function genFloor(z) {
    zone = z;
    theme = THEMES[Math.min(z, THEMES.length - 1)];
    [FR, FG, FB] = theme.fog;
    grid = Array.from({ length: N }, () => new Array(N).fill("#"));
    floorT = Array.from({ length: N }, () => new Array(N).fill(0));
    doors = new Map(); decor = []; pickups = []; enemies = []; orbs = []; boss = null;
    exitDoor = null; exitOpen = false; bossActive = false; flow = null;
    if (z === BOSS_FLOOR) return genBossFloor();

    rooms = Array.from({ length: 9 }, (_, r) => ({ r, pattern: 0 }));
    for (let r = 0; r < 9; r++) {
      const { x0, y0 } = roomXY(r % 3, Math.floor(r / 3));
      for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) grid[y0 + y][x0 + x] = ".";
    }
    // a random tree of doors, plus a couple of extra loops
    conn = new Set();
    startRoom = pick([0, 2, 6, 8]);
    const seen = new Set([startRoom]), stack = [startRoom];
    while (stack.length) {
      const r = stack[stack.length - 1];
      const opts = neighbors(r).filter((n) => !seen.has(n));
      if (!opts.length) { stack.pop(); continue; }
      const n = pick(opts);
      conn.add(edgeKey(r, n)); seen.add(n); stack.push(n);
    }
    for (let k = 0; k < 2; k++) { const a = Math.floor(Math.random() * 9), b = pick(neighbors(a)); conn.add(edgeKey(a, b)); }
    for (const e of conn) { const [a, b] = e.split("-").map(Number); const c = doorCell(a, b); addDoor(c.x, c.y, { ra: a, rb: b }); }
    // the exit is in the room that's furthest away (never the middle one)
    const dist = { [startRoom]: 0 }, q = [startRoom];
    while (q.length) { const r = q.shift(); for (const n of neighbors(r)) if (dist[n] === undefined && conn.has(edgeKey(r, n))) { dist[n] = dist[r] + 1; q.push(n); } }
    exitRoom = [0, 1, 2, 3, 5, 6, 7, 8].filter((r) => r !== startRoom).sort((a, b) => dist[b] - dist[a] || Math.random() - 0.5)[0];
    const s = outerWall(startRoom), e = outerWall(exitRoom);
    addDoor(s.x, s.y, { elevator: true, locked: true });
    addDoor(e.x, e.y, { elevator: true, locked: true, exit: true });
    exitDoor = doors.get(key(e.x, e.y));
    px = s.px; py = s.py; pa = s.a;
    // furniture, then robots and goodies in the other rooms
    for (let r = 0; r < 9; r++) furnish(r);
    const others = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((r) => r !== startRoom).sort(() => Math.random() - 0.5);
    FLOORS[z].split("").forEach((ch, k) => {
      const c = freeCellIn(others[k % others.length]);
      enemies.push(makeEnemy(ch, c.x, c.y));
    });
    for (let k = 0; k < 2; k++) { const c = freeCellIn(pick(others)); pickups.push({ kind: "health", x: c.x, y: c.y }); }
    for (let k = 0; k < 2; k++) { const c = freeCellIn(pick(others)); pickups.push({ kind: "gem", x: c.x, y: c.y }); }
    enemiesLeft = enemies.length;
  }

  function genBossFloor() {
    rooms = []; conn = new Set(); startRoom = -1; exitRoom = -1;
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) grid[y][x] = ".";
    for (const [bx, by] of [[5, 12], [18, 12], [9, 16], [14, 16]]) {
      grid[by][bx] = "P"; grid[by][bx + 1] = "P"; grid[by + 1][bx] = "P"; grid[by + 1][bx + 1] = "P";
    }
    for (const [x, y] of [[2, 22], [22, 22], [2, 2], [22, 2], [8, 20], [16, 20]]) decor.push({ kind: "plant", x: x + 0.5, y: y + 0.5, bobT: 0 });
    addDoor(12, N - 1, { elevator: true, locked: true });
    px = 12.5; py = N - 1.6; pa = -Math.PI / 2;
    boss = makeEnemy("X", 12.5, 6.5);
    enemies.push(boss);
    pickups.push({ kind: "health", x: 3.5, y: 12.5 }, { kind: "health", x: 21.5, y: 12.5 });
    enemiesLeft = 0;
  }

  // ---------- When a door closes behind you, the room you left may rearrange ----------
  let lastShift = -9999, shifts = 0;
  function nearAnyone(x, y, d) {
    if (Math.abs(px - x) < d && Math.abs(py - y) < d) return true;
    return enemies.some((e) => !e.dead && Math.abs(e.x - x) < d && Math.abs(e.y - y) < d);
  }
  function shiftRoom(r, cameThrough) {
    furnish(r, rooms[r].pattern);
    // maybe move one of its doorways (never the one you just used; every room must stay reachable)
    const ops = [];
    for (const n of neighbors(r)) {
      const ek = edgeKey(r, n);
      if (ek === cameThrough) continue;
      const c = doorCell(r, n);
      if (conn.has(ek)) {
        const d = doors.get(key(c.x, c.y));
        const test = new Set(conn); test.delete(ek);
        if (d && d.open === 0 && connected(test) && !nearAnyone(c.x + 0.5, c.y + 0.5, 2)) ops.push({ remove: ek, c });
      } else if (!nearAnyone(c.x + 0.5, c.y + 0.5, 1)) ops.push({ add: ek, c, a: r, b: n });
    }
    if (ops.length && Math.random() < 0.8) {
      const op = pick(ops);
      if (op.remove) { conn.delete(op.remove); doors.delete(key(op.c.x, op.c.y)); grid[op.c.y][op.c.x] = "#"; }
      else { conn.add(op.add); addDoor(op.c.x, op.c.y, { ra: op.a, rb: op.b }); }
    }
    shifts++; lastShift = tick; flow = null;
    pops.push({ txt: "The halls shifted...", life: 90, col: "#6d5bd0" });
    sfx(660, 0.4, "sine", 0.04); setTimeout(() => sfx(880, 0.5, "sine", 0.035), 180);
  }
  function doorClosed(d) {
    if (d.elevator || zone === BOSS_FLOOR) return;
    const here = roomAt(px, py);
    if (here !== d.ra && here !== d.rb) return;
    const behind = here === d.ra ? d.rb : d.ra;
    if (behind === exitRoom || enemies.some((e) => !e.dead && roomAt(e.x, e.y) === behind)) return;
    if (tick - lastShift < 300) return;
    if (shifts > 0 && Math.random() > 0.6) return;     // the first time always shifts, then often
    shiftRoom(behind, edgeKey(d.ra, d.rb));
  }

  function updateDoors() {
    for (const d of doors.values()) {
      let want = false;
      if (!d.locked) {
        const near = (x, y) => Math.abs(x - (d.x + 0.5)) < 1.45 && Math.abs(y - (d.y + 0.5)) < 1.45;
        if (near(px, py)) want = true;
        else if (!d.elevator) for (const e of enemies) if (!e.dead && e.awake && e.T.kind !== "boss" && near(e.x, e.y)) { want = true; break; }
      }
      const before = d.open;
      d.open = want ? Math.min(1, d.open + 0.07) : Math.max(0, d.open - 0.05);
      if (before === 0 && d.open > 0) sfx(300, 0.18, "triangle", 0.025, 200);
      if (before > 0 && d.open === 0) { sfx(260, 0.15, "triangle", 0.025, -120); doorClosed(d); }
    }
  }

  // ---------- Input ----------
  const keys = {}, pressed = {};
  const KEYMAP = {
    ArrowUp: "fwd", w: "fwd", W: "fwd", ArrowDown: "back", s: "back", S: "back", Shift: "aim", i: "aim", I: "aim",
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
  addEventListener("mousedown", (e) => {
    if (document.pointerLockElement !== cv) return;
    if (e.button === 2) { keys.aim = true; return; }
    if (!keys.fire) pressed.fire = true; keys.fire = true;
  });
  addEventListener("mouseup", (e) => { if (document.pointerLockElement !== cv) return; if (e.button === 2) keys.aim = false; else keys.fire = false; });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());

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
  const jingle = (notes, type = "square") => notes.forEach((n, i) => setTimeout(() => sfx(n, 0.15, type, 0.05), i * 140));
  document.getElementById("visionMute").onclick = (e) => {
    muted = !muted;
    e.target.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
  };

  // ---------- Game state ----------
  let running = false, raf = null;
  let phase = "title", phaseT = 0, tick = 0;
  let px = 2, py = 2, pa = 0, hp = 100, score = 0, best = 0, invuln = 0, hurt = 0, shake = 0;
  let fireCd = 0, megaCd = 0, recoil = 0, beamT = 0, ring = 0, bob = 0, turnHeld = 0;
  let aimT = 0, FOV = 0.66;                            // aimT: 0 = normal view, 1 = fully zoomed in
  let enemies = [], orbs = [], pickups = [], debris = [], pops = [], banner = null, flow = null;
  let enemiesLeft = 0, exitOpen = false, bossActive = false, boss = null, aimed = null, fade = 0;
  try { best = parseInt(localStorage.getItem("visionBest") || "0", 10) || 0; } catch (e) {}

  function announceFloor() {
    banner = zone === BOSS_FLOOR
      ? { txt: "TOP FLOOR: " + theme.name, sub: "THE MEGA CORE is waiting...", col: "#6d5bd0", t: 170 }
      : { txt: "FLOOR " + (zone + 1) + ": " + theme.name, sub: "Blast every robot to unlock the elevator", col: "#1d4ed8", t: 170 };
  }

  function startGame() {
    score = 0; hp = 100; invuln = 0; hurt = 0; fireCd = 0; megaCd = 0; ring = 0; shifts = 0; lastShift = -9999;
    debris = []; pops = [];
    genFloor(0);
    phase = "play"; phaseT = 0; fade = 0;
    announceFloor();
    sfx(440, 0.3, "square", 0.04, 440);
  }

  // ---------- Path finding: distance from every cell to the player (doors count as open) ----------
  const passable = (ch) => ch === "." || ch === "D";
  function buildFlow() {
    const f = Array.from({ length: N }, () => new Array(N).fill(Infinity));
    const sx = Math.floor(px), sy = Math.floor(py);
    if (!grid[sy] || grid[sy][sx] === undefined) return;
    const q = [[sx, sy]]; f[sy][sx] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || !passable(grid[ny][nx]) || f[ny][nx] !== Infinity) continue;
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
    const d = Math.hypot(px - e.x, py - e.y);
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
      banner = { txt: "THE MEGA CORE IS ANGRY!", col: "#e0245e", t: 120 };
      shake = 14;
      jingle([150, 140, 130]);
    }
    if (e.hp <= 0) kill(e);
  }

  function kill(e) {
    e.dead = true;
    const cols = e.T.kind === "drone" ? ["#4a2470", "#7a3cc4", "#ff3df2"] : e.T.kind === "bot" ? ["#5d6678", "#2f7a3a", "#ffd166"]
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
    if (enemiesLeft === 0 && !exitOpen && exitDoor) {
      exitOpen = true; exitDoor.locked = false;
      banner = { txt: "ELEVATOR UNLOCKED!", sub: "Find the green light on the map", col: "#15803d", t: 200 };
      jingle([523, 659, 784, 1047]);
    }
  }

  function wake(e) {
    e.awake = true; e.alert = 56;                     // shows "?" for a moment, then "!"
    e.cd = Math.max(e.cd, 75);                         // a moment to react before the first shot
    if (e.T.kind !== "boss") { sfx(523, 0.14, "sine", 0.045); setTimeout(() => sfx(392, 0.2, "sine", 0.045), 140); }
  }

  // Which robot is under the crosshair? (with a little aim help for young players)
  function target() {
    let bestE = null, bd = Infinity;
    for (const e of enemies) {
      if (e.dead) continue;
      const p = project(e.x, e.y, e.T.z, e.T.size, SPR[e.T.spr]);
      if (!p) continue;
      if (Math.abs(p.sx - W / 2) > p.sw / 2 + 14 || HALF < p.top - 12 || HALF > p.bottom + 12 || p.ty >= bd) continue;
      // is any part of the robot near the crosshair in view (not hidden behind a wall or pillar)?
      const c0 = Math.max(0, Math.ceil(Math.max(p.sx - p.sw / 2, W / 2 - 14))), c1 = Math.min(W - 1, Math.floor(Math.min(p.sx + p.sw / 2, W / 2 + 14)));
      let seen = false;
      for (let c = c0; c <= c1 && !seen; c++) if (p.ty < zbuf[c] + 0.3) seen = true;
      if (seen) { bestE = e; bd = p.ty; }
    }
    return bestE;
  }

  function shoot() {
    fireCd = 14; recoil = 6; beamT = 4;
    sfx(900, 0.08, "square", 0.035, -500);
    const t = target();
    if (t) {
      const power = aimT > 0.8;                         // a steady, aimed shot does double damage
      damage(t, power ? 2 : 1);
      if (power) pops.push({ txt: "POWER SHOT!", life: 30, col: "#c026d3" });
    }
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
    aimT = keys.aim ? Math.min(1, aimT + 0.12) : Math.max(0, aimT - 0.15);
    FOV = 0.66 - 0.3 * aimT;                           // zoom in while aiming
    const steady = 1 - 0.6 * aimT;                    // turn and walk slower for careful aim
    pa += (turn * (turnHeld < 12 ? 0.02 : 0.045) + mouseDX * 0.0035) * steady;   // gentle at first for fine aiming
    mouseDX = 0;
    const dx = Math.cos(pa), dy = Math.sin(pa);
    const mv = 1 - 0.5 * aimT;
    const mx = (dx * fwd * 0.05 - dy * str * 0.04) * mv, my = (dy * fwd * 0.05 + dx * str * 0.04) * mv;
    if (!blocked(px + mx, py, 0.22)) px += mx;
    if (!blocked(px, py + my, 0.22)) py += my;
    if (fwd || str) bob += 0.22;
    if ((keys.fire || pressed.fire) && fireCd <= 0) shoot();
    if (pressed.mega && megaCd <= 0) mega();
    if (fireCd > 0) fireCd--;
    if (megaCd > 0) megaCd--;
    if (invuln > 0) invuln--;

    pickups = pickups.filter((p) => {
      if (Math.hypot(p.x - px, p.y - py) > 0.5) return true;
      if (p.kind === "health") {
        if (hp >= 100) return true;
        hp = Math.min(100, hp + 30);
        pops.push({ txt: "+30 HEALTH", life: 50, col: "#e0245e" });
        sfx(660, 0.2, "square", 0.04, 400);
      } else {
        score += 500;
        pops.push({ txt: "+500", life: 50, col: "#0e7490" });
        sfx(1200, 0.15, "square", 0.04, 400);
      }
      return false;
    });

    // step into the open exit elevator: the doors close behind you and the whole floor changes
    if (exitOpen && exitDoor && Math.floor(px) === exitDoor.x && Math.floor(py) === exitDoor.y) {
      phase = "elevator"; phaseT = 0;
      exitDoor.locked = true;
      sfx(520, 0.3, "sine", 0.05);
      if (document.pointerLockElement === cv) document.exitPointerLock();
    }
    // the top floor: THE MEGA CORE wakes up when you step out of the elevator
    if (zone === BOSS_FLOOR && !bossActive && (py < N - 3 || phaseT > 240)) {
      bossActive = true;
      banner = { txt: "THE MEGA CORE AWAKENS!", sub: "Hide behind pillars, dodge the red orbs!", col: "#e0245e", t: 160 };
      jingle([196, 185, 175, 165]);
      wake(boss);
      boss.cd = 120;
    }
  }

  function updateEnemies() {
    if (!flow || tick % 20 === 0) buildFlow();
    for (const e of enemies) {
      if (e.dead) continue;
      if (e.flash > 0) e.flash--;
      if (e.alert > 0) e.alert--;
      if (e.blink > 0) e.blink--; else if (Math.random() < 0.004) e.blink = 8;      // eyes blink now and then
      if (e.glitch > 0) e.glitch--; else if (Math.random() < 0.0025) e.glitch = 7;  // a little signal glitch
      const dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy) || 0.001;
      const see = d < 11 && los(e.x, e.y, px, py);
      const T = e.T;
      if (T.kind === "boss") { updateBoss(e, see); continue; }
      if (!e.awake) {
        if (see && d < 9) wake(e);
        else { if (T.melee && d > 2.5 && !lookingAt(e)) sneak(e, dx / d, dy / d); continue; }
      }
      e.t++;
      if (T.melee) {
        // Block bot: walk up, flash a warning, then zap
        if (e.state === "windup") {
          if (--e.wind <= 0) {
            if (d < 1.15) hurtPlayer(T.dmg);
            burstAt(e.x + (dx / d) * 0.4, e.y + (dy / d) * 0.4, 0.4, ["#ffd166", "#ffffff"], 6);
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
        if (e.second > 0 && --e.second === 0 && see) fireOrb(e, Math.atan2(dy, dx));
        if (--e.cd <= 0 && see) {
          fireOrb(e, Math.atan2(dy, dx));
          if (T.kind === "turret") e.second = 18;          // turrets fire a quick double shot
          e.cd = T.shootCd * (0.8 + Math.random() * 0.4);
        }
      }
    }
    for (const a of enemies) for (const b of enemies) {
      if (a === b || a.dead || b.dead || a.T.kind === "boss" || b.T.kind === "boss") continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 0.5) moveEnt(a, (-dx / d) * 0.02, (-dy / d) * 0.02);
    }
  }

  // is the player looking toward this robot (and could see it)?
  function lookingAt(e) {
    let da = Math.atan2(e.y - py, e.x - px) - pa;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    return Math.abs(da) < Math.atan(FOV) + 0.2 && los(px, py, e.x, e.y);
  }
  function sneak(e, ux, uy) {
    const ox = e.x, oy = e.y;
    moveEnt(e, ux * 0.008, uy * 0.008);
    if (roomAt(e.x, e.y) !== e.home || Math.hypot(e.x - e.x0, e.y - e.y0) > 3) { e.x = ox; e.y = oy; }
  }

  function updateBoss(e, see) {
    if (!bossActive) return;
    e.t++;
    const angry = e.angry;
    e.x = 12.5 + Math.sin(e.t * (angry ? 0.011 : 0.007)) * 7.5;   // glides across the atrium
    e.y = 6.5 + Math.sin(e.t * 0.02) * 0.5;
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
        const h = makeEnemy("d", e.x + (i ? 1 : -1), e.y + 1.5, { hp: 2, maxHp: 2, awake: true, cd: 120 + i * 40, alert: 40, summoned: true });
        if (!blocked(h.x, h.y, 0.25)) enemies.push(h);
      }
      pops.push({ txt: "DRONES INCOMING!", life: 70, col: "#c026d3" });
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
      if (phase === "play") { updateDoors(); updateEnemies(); updateOrbs(); }
    } else if (phase === "elevator") {
      // the doors close behind you... ding... and you step out onto a brand new floor
      updateDoors();
      fade = phaseT < 30 ? 0 : phaseT < 60 ? (phaseT - 30) / 30 : phaseT < 90 ? 1 : Math.max(0, 1 - (phaseT - 90) / 30);
      if (phaseT === 60) {
        genFloor(zone + 1);
        jingle([784, 988], "sine");
      }
      if (phaseT >= 120) { phase = "play"; phaseT = 0; fade = 0; announceFloor(); }
    } else if (phase === "down") {
      if (phaseT > 50 && (pressed.start || pressed.fire)) {
        // reboot right where you fell, with a short shield: robots you beat stay beaten
        hp = 100; invuln = 180; orbs = [];
        enemies.forEach((e) => { if (e.T.melee) e.state = "idle"; e.cd = Math.max(e.cd, 90); });
        phase = "play"; phaseT = 0;
        banner = { txt: "SUIT REBOOTED!", col: "#0e7490", t: 90 };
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
  function suit() { return window.currentSuit || { R: "#b3121a", G: "#f2b632", C: "#66f6ff" }; }

  function project(x, y, z, size, s) {
    const dirX = Math.cos(pa), dirY = Math.sin(pa), plX = -dirY * FOV, plY = dirX * FOV;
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

  const fogT = (d) => Math.min(0.82, d / theme.fogDist);

  function drawSprite(x, y, z, size, s, flash = false, solidCol = 0, fx = null) {
    const p = project(x, y, z, size, s);
    if (!p) return null;
    if (fx && fx.dx) p.sx += fx.dx;
    const eyes = fx && !flash ? s.glow : null, shut = fx && fx.blink;
    const x0 = Math.max(0, Math.ceil(p.sx - p.sw / 2)), x1 = Math.min(W - 1, Math.floor(p.sx + p.sw / 2));
    const y0 = Math.max(0, Math.ceil(p.top)), y1 = Math.min(H - 1, Math.floor(p.bottom));
    const t = fogT(p.ty) * 0.8;
    const src = flash ? s.white : s.px;
    for (let sxp = x0; sxp <= x1; sxp++) {
      if (p.ty >= zbuf[sxp]) continue;
      const tx = Math.min(s.w - 1, Math.floor(((sxp - (p.sx - p.sw / 2)) * s.w) / p.sw));
      for (let syp = y0; syp <= y1; syp++) {
        const ty = Math.min(s.h - 1, Math.floor(((syp - p.top) * s.h) / p.sh));
        const i = ty * s.w + tx;
        const c = solidCol || src[i];
        if (!c) continue;
        if (eyes && eyes[i]) buf[syp * W + sxp] = shut ? rgb(40, 40, 52) : c;   // glowing eyes cut through the haze
        else buf[syp * W + sxp] = haze(c, t);
      }
    }
    return p;
  }

  function render() {
    const dirX = Math.cos(pa), dirY = Math.sin(pa), plX = -dirY * FOV, plY = dirX * FOV;
    const TH = theme, wave = (tick >> 3) & 15;
    // floor and ceiling
    const r0x = dirX - plX, r0y = dirY - plY, r1x = dirX + plX, r1y = dirY + plY;
    for (let y = HALF + 1; y < H; y++) {
      const rowDist = HALF / (y - HALF);
      const stepX = (rowDist * (r1x - r0x)) / W, stepY = (rowDist * (r1y - r0y)) / W;
      let fx = px + rowDist * r0x, fy = py + rowDist * r0y;
      const t = fogT(rowDist);
      const yc = H - y - 1;
      for (let x = 0; x < W; x++) {
        const cx = Math.floor(fx), cy = Math.floor(fy);
        const tx = ((fx - cx) * 16) & 15, ty = ((fy - cy) * 16) & 15;
        const inside = cx >= 0 && cy >= 0 && cx < N && cy < N;
        const water = inside && TH.water && floorT[cy][cx] === 1;
        const fc = water ? TH.water[ty * 16 + ((tx + wave) & 15)] : TH.floor[ty * 16 + tx];
        buf[y * W + x] = haze(fc, t);
        const lamp = (cx & 1) === 0 && (cy & 1) === 0;
        buf[yc * W + x] = haze((lamp ? TH.lamp : TH.ceil)[ty * 16 + tx], lamp ? t * 0.4 : t);
        fx += stepX; fy += stepY;
      }
    }
    // walls and doors
    for (let x = 0; x < W; x++) {
      const cam = (2 * x) / W - 1;
      const rdx = dirX + plX * cam, rdy = dirY + plY * cam;
      let mx = Math.floor(px), my = Math.floor(py);
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stepX, stepY, sdx, sdy;
      if (rdx < 0) { stepX = -1; sdx = (px - mx) * ddx; } else { stepX = 1; sdx = (mx + 1 - px) * ddx; }
      if (rdy < 0) { stepY = -1; sdy = (py - my) * ddy; } else { stepY = 1; sdy = (my + 1 - py) * ddy; }
      let side = 0, tex = TH.wall, perp = 30, wx = 0, slide = -1;
      for (let i = 0; i < 64; i++) {
        if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
        perp = side === 0 ? sdx - ddx : sdy - ddy;
        if (mx < 0 || my < 0 || mx >= N || my >= N) { tex = TH.wall; break; }
        const ch = grid[my][mx];
        if (ch === ".") continue;
        wx = side === 0 ? py + perp * rdy : px + perp * rdx;
        wx -= Math.floor(wx);
        if (ch === "D" || ch === "E") {
          const d = doors.get(key(mx, my));
          const open = d ? d.open : 0;
          if (wx < open) continue;                     // this part of the door has slid away
          slide = open;
          tex = ch === "D" ? DOOR_TEX : d && !d.locked ? ELEV_OPEN : ELEV_LOCKED;
        } else tex = ch === "P" ? TH.pillar : TH.wall;
        break;
      }
      perp = Math.max(0.05, perp);
      if (slide < 0) { wx = side === 0 ? py + perp * rdy : px + perp * rdx; wx -= Math.floor(wx); }
      zbuf[x] = perp;
      const lineH = H / perp, top = HALF - lineH / 2;
      let tx;
      if (slide >= 0) tx = Math.floor((wx - slide) * 16);
      else { tx = Math.floor(wx * 16); if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) tx = 15 - tx; }
      tx = Math.max(0, Math.min(15, tx));
      const t = fogT(perp), k = side ? 0.9 : 1;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(top + lineH));
      for (let y = y0; y <= y1; y++) {
        const ty = Math.min(15, Math.floor(((y - top) * 16) / lineH));
        const c = tex[ty * 16 + tx];
        buf[y * W + x] = haze(k < 1 ? dim(c, k) : c, t);
      }
    }
    // things in the world, far to near
    const things = [];
    for (const e of enemies) if (!e.dead) things.push({ e, x: e.x, y: e.y });
    for (const p of pickups) things.push({ p, x: p.x, y: p.y });
    for (const d of decor) things.push({ dec: d, x: d.x, y: d.y });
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
        const jit = e.glitch > 0 ? (tick % 2 ? 2 : -2) : 0;
        e.scr = drawSprite(e.x, e.y, T.z + hover, T.size, s, e.flash > 0 || warn, 0, { dx: jit, blink: e.blink > 0 });
      } else if (t.p) {
        drawSprite(t.p.x, t.p.y, 0.08 + Math.sin(tick / 12) * 0.04, 0.28, t.p.kind === "health" ? SPR.health : SPR.gem);
      } else if (t.dec) {
        const d = t.dec, bobZ = d.kind === "floatie" ? Math.sin(tick / 25 + d.bobT) * 0.015 : 0;
        drawSprite(d.x, d.y, bobZ, DECOR_SIZE[d.kind], SPR[d.kind]);
      } else if (t.o) {
        if (t.dist > 0.12) drawSprite(t.o.x, t.o.y, t.o.z - 0.1, t.o.big ? 0.24 : 0.18, t.o.big ? SPR.bossOrb : SPR.orb);
      } else if (t.d) {
        drawSprite(t.d.x, t.d.y, t.d.z, 0.06, SPR.orb, false, t.d.col);
      }
    }
    const ox = shake ? Math.round((Math.random() - 0.5) * shake) : 0, oy = shake ? Math.round((Math.random() - 0.5) * shake) : 0;
    ctx.fillStyle = `rgb(${FR},${FG},${FB})`; ctx.fillRect(0, 0, W, H);
    ctx.putImageData(img, ox, oy);
  }

  function r(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function text(s, x, y, size, col, align = "center") {
    ctx.font = `${size}px "Press Start 2P", monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillText(s, x + 1, y + 1);
    ctx.fillStyle = col; ctx.fillText(s, x, y);
  }

  const EYES = { drone: [0.45, "#ff3df2"], bot: [0.27, "#9ef07a"], turret: [0.16, "#ff3d3d"] };
  function drawEyeGlow() {
    // a soft glow around robot eyes, so you can spot them down a hazy hallway
    for (const e of enemies) {
      const eye = EYES[e.T.kind];
      if (!eye || e.dead || !e.scr || e.blink > 0) continue;
      const col = Math.max(0, Math.min(W - 1, Math.round(e.scr.sx)));
      if (e.scr.ty >= zbuf[col] || e.scr.ty < 1.5) continue;
      const ey = e.scr.top + e.scr.sh * eye[0], rad = Math.max(2.5, e.scr.sw * 0.16);
      ctx.globalAlpha = 0.28 + 0.08 * Math.sin(tick / 9 + e.phase);
      ctx.fillStyle = eye[1];
      ctx.beginPath(); ctx.arc(e.scr.sx, ey, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    const S = suit();
    drawEyeGlow();
    for (const e of enemies) {
      if (e.dead || !e.scr || e.alert <= 0 || e.T.kind === "boss") continue;
      if (e.scr.ty < zbuf[Math.max(0, Math.min(W - 1, Math.round(e.scr.sx)))] + 0.2) {
        const q = e.alert > 40 && e.state !== "windup";
        text(q ? "?" : "!", e.scr.sx, e.scr.top - 3, Math.max(8, Math.min(16, Math.round(e.scr.sh / 4))), e.state === "windup" ? "#e11d48" : q ? "#6d5bd0" : "#d97706");
      }
    }
    if (ring) {
      ctx.globalAlpha = 1 - ring / 24;
      ctx.strokeStyle = S.C; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(W / 2, HALF, ring * 10, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const cx = W / 2 + 58 - 30 * aimT, cy = H - 46 + recoil + Math.abs(Math.sin(bob)) * 3 + 22 * aimT;
    if (beamT > 0) {
      ctx.strokeStyle = S.C; ctx.lineWidth = 4 - beamT / 2;
      ctx.beginPath(); ctx.moveTo(cx + 8, cy - 10); ctx.lineTo(W / 2, HALF); ctx.stroke();
      ctx.globalAlpha = 0.5; r(W / 2 - 5, HALF - 5, 10, 10, "#ffffff"); ctx.globalAlpha = 1;
    }
    r(cx - 8, cy + 26, 60, 40, S.R);
    r(cx + 30, cy + 22, 10, 44, S.G);
    r(cx - 14, cy + 6, 44, 24, S.R);
    r(cx - 16, cy + 2, 48, 6, S.G);
    r(cx - 12, cy - 10, 40, 14, S.R);
    r(cx - 2, cy - 12, 20, 10, megaCd <= 0 && tick % 30 < 15 ? "#ffffff" : S.C);
    r(cx + 2, cy - 10, 12, 6, "#ffffff");
    if (beamT > 0) { ctx.globalAlpha = 0.6; r(cx - 10, cy - 24, 40, 18, S.C); ctx.globalAlpha = 1; }
    aimed = phase === "play" ? target() : null;
    const ch = aimed ? "#e11d48" : "#1d4ed8";
    if (aimT > 0.05) {
      // targeting scope
      const rad = 40 - 10 * aimT;
      ctx.globalAlpha = 0.18 * aimT;
      ctx.fillStyle = "#1e1b3a";
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(W / 2, HALF, rad + 6, 0, Math.PI * 2, true); ctx.fill();
      ctx.globalAlpha = Math.min(1, aimT * 1.2);
      ctx.strokeStyle = ch; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(W / 2, HALF, rad, 0, Math.PI * 2); ctx.stroke();
      r(W / 2 - rad - 6, HALF - 1, 12, 2, ch); r(W / 2 + rad - 6, HALF - 1, 12, 2, ch);
      r(W / 2 - 1, HALF - rad - 6, 2, 12, ch); r(W / 2 - 1, HALF + rad - 6, 2, 12, ch);
      r(W / 2 - 1, HALF - 1, 2, 2, ch);
      if (aimed && tick % 20 < 14) text("LOCKED", W / 2, HALF + rad + 14, 6, "#e11d48");
      else if (aimT > 0.8) text("AIM x2", W / 2, HALF + rad + 14, 6, "#1d4ed8");
      ctx.globalAlpha = 1;
    } else {
      r(W / 2 - 8, HALF - 1, 5, 2, ch); r(W / 2 + 3, HALF - 1, 5, 2, ch);
      r(W / 2 - 1, HALF - 8, 2, 5, ch); r(W / 2 - 1, HALF + 3, 2, 5, ch);
    }
    ctx.globalAlpha = 0.85;
    r(0, 0, 26, 4, S.R); r(0, 0, 4, 26, S.R); r(W - 26, 0, 26, 4, S.R); r(W - 4, 0, 4, 26, S.R);
    r(0, H - 4, 26, 4, S.R); r(0, H - 26, 4, 26, S.R); r(W - 26, H - 4, 26, 4, S.R); r(W - 4, H - 26, 4, 26, S.R);
    ctx.globalAlpha = 1;
    r(8, H - 26, 104, 10, "#000");
    r(10, H - 24, hp, 6, hp > 30 ? "#ffd166" : tick % 20 < 10 ? "#ff3d3d" : "#ffd166");
    text("SUIT", 10, H - 30, 6, "#1e1b3a", "left");
    r(8, H - 13, 56, 7, "#000");
    r(9, H - 12, Math.round(54 * (1 - megaCd / 300)), 5, megaCd <= 0 ? S.C : "#2a6b73");
    if (megaCd <= 0 && tick % 40 < 20) text("MEGA READY (L)", 68, H - 7, 5, "#0e7490", "left");
    text("SCORE " + String(score).padStart(6, "0"), 10, 14, 6, "#1e1b3a", "left");
    if (zone === BOSS_FLOOR && boss && !boss.dead && bossActive) {
      r(W / 2 - 80, 8, 160, 8, "#000");
      r(W / 2 - 79, 9, Math.round((158 * Math.max(0, boss.hp)) / boss.maxHp), 6, boss.angry ? "#ff2b2b" : "#b14bff");
      text("THE MEGA CORE", W / 2, 26, 6, boss.angry ? "#e0245e" : "#6d28d9");
    } else if (zone !== BOSS_FLOOR) {
      if (!exitOpen) text("FLOOR " + (zone + 1) + "  ROBOTS LEFT: " + enemiesLeft, W / 2, 14, 6, "#1e1b3a");
      else text("GO TO THE GREEN ELEVATOR!", W / 2, 14, 6, tick % 30 < 20 ? "#15803d" : "#1e1b3a");
    }
    drawMinimap();
    pops.forEach((p, i) => {
      ctx.globalAlpha = Math.min(1, p.life / 15);
      text(p.txt, W / 2, HALF - 24 - (90 - Math.min(90, p.life)) * 0.2 - i * 10, 7, p.col || "#b45309");
      ctx.globalAlpha = 1;
    });
    if (banner) {
      text(banner.txt, W / 2, 52, banner.txt.length > 24 ? 8 : 10, banner.col);
      if (banner.sub) text(banner.sub, W / 2, 66, 6, "#1e1b3a");
    }
    if (hurt > 0) { ctx.globalAlpha = hurt / 30; r(0, 0, W, H, "#ff0000"); ctx.globalAlpha = 1; }
    if (invuln > 0 && tick % 10 < 5) text("SHIELD", W / 2, H - 8, 6, "#0e7490");
  }

  function drawMinimap() {
    const cs = 2, mx0 = W - N * cs - 6, my0 = 6;
    ctx.globalAlpha = 0.75;
    r(mx0 - 2, my0 - 2, N * cs + 4, N * cs + 4, "#1e1b3a");
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const ch = grid[y][x];
      if (ch === ".") { if (floorT[y][x] === 1) r(mx0 + x * cs, my0 + y * cs, cs, cs, "#3b82c4"); continue; }
      let col = "#c8c4e8";
      if (ch === "D") col = "#7dd3fc";
      else if (ch === "E") { const d = doors.get(key(x, y)); col = d && d.exit ? (exitOpen ? (tick % 20 < 12 ? "#4ade80" : "#166534") : "#f87171") : "#94a3b8"; }
      r(mx0 + x * cs, my0 + y * cs, cs, cs, col);
    }
    ctx.globalAlpha = 1;
    for (const e of enemies) {
      if (e.dead || (e.T.kind === "boss" && !bossActive)) continue;
      r(mx0 + e.x * cs - 1, my0 + e.y * cs - 1, e.T.kind === "boss" ? 4 : 2, e.T.kind === "boss" ? 4 : 2, "#ff3d3d");
    }
    r(mx0 + px * cs - 1, my0 + py * cs - 1, 3, 3, "#ffffff");
    r(mx0 + (px + Math.cos(pa) * 1.5) * cs, my0 + (py + Math.sin(pa) * 1.5) * cs, 1, 1, "#ffd166");
  }

  function drawScreens() {
    if (phase === "title") {
      r(0, 0, W, H, "#f3ecc8");
      text("ARMOR VISION", W / 2, 46, 18, "#1d4ed8");
      text("Explore the shifting halls. Blast the robots.", W / 2, 66, 6, "#7c5a10");
      text("Doors close behind you... and rooms may change!", W / 2, 80, 6, "#6d5bd0");
      text("Move: UP/DOWN or W S   Turn: LEFT/RIGHT", W / 2, 104, 6, "#1e1b3a");
      text("Side-step: A D   Blast: SPACE or J (hold it!)", W / 2, 118, 6, "#1e1b3a");
      text("AIM: hold SHIFT (or right mouse) = zoom + x2 damage", W / 2, 132, 6, "#c026d3");
      text("Mega blast: L   Mouse: click the game   Exit: Esc", W / 2, 141, 5, "#1e1b3a");
      text("Red ! means a robot is about to zap: back up!", W / 2, 150, 6, "#c2410c");
      if (Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO START", W / 2, 178, 7, "#1d4ed8");
      if (best) text("BEST " + best, W / 2, 198, 6, "#6b6b8a");
    } else if (phase === "down") {
      ctx.globalAlpha = 0.6; r(0, 60, W, 90, "#000"); ctx.globalAlpha = 1;
      text("SUIT DOWN!", W / 2, 92, 16, "#ff5b5b");
      text("You'll reboot right here with a shield!", W / 2, 112, 6, "#ffffff");
      if (phaseT > 50 && Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO REBOOT", W / 2, 134, 7, "#ffffff");
    } else if (phase === "elevator") {
      if (fade > 0) { ctx.globalAlpha = fade; r(0, 0, W, H, "#fffbea"); ctx.globalAlpha = 1; }
      if (phaseT > 30 && phaseT < 110) {
        const next = zone === BOSS_FLOOR ? "TOP FLOOR" : "FLOOR " + (zone + 1);
        text(phaseT < 60 ? "GOING UP..." : next, W / 2, 100, 12, "#6d5bd0");
        text("The halls are changing...", W / 2, 120, 6, "#6b6b8a");
      }
    } else if (phase === "win") {
      ctx.globalAlpha = 0.6; r(0, 50, W, 110, "#000"); ctx.globalAlpha = 1;
      text("YOU MADE IT OUT!", W / 2, 84, 14, "#ffd166");
      text("You beat THE MEGA CORE!", W / 2, 104, 7, "#66f6ff");
      text("SCORE " + score + (score >= best ? "   NEW BEST!" : "   BEST " + best), W / 2, 122, 7, "#ffffff");
      if (phaseT > 60 && Math.floor(phaseT / 30) % 2) text("PRESS ENTER OR FIRE TO PLAY AGAIN", W / 2, 146, 6, "#ffffff");
    }
  }

  function draw() {
    if (phase === "title") { drawScreens(); return; }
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
    phase, zone, score, hp, px: +px.toFixed(2), py: +py.toFixed(2), pa: +pa.toFixed(3), enemiesLeft, exitOpen, bossActive,
    fireCd, megaCd, aimed: !!aimed, aimT: +aimT.toFixed(2), shifts, roomHere: grid ? roomAt(px, py) : -1,
    exit: exitDoor && { x: exitDoor.x, y: exitDoor.y, open: +exitDoor.open.toFixed(2) },
    doors: doors ? [...doors.values()].map((d) => ({ x: d.x, y: d.y, open: +d.open.toFixed(2), locked: d.locked, elevator: d.elevator })) : [],
    boss: boss && { hp: boss.hp, angry: !!boss.angry, x: +boss.x.toFixed(2), y: +boss.y.toFixed(2), dead: boss.dead },
    enemies: enemies.filter((e) => !e.dead).map((e) => ({ kind: e.T.kind, x: +e.x.toFixed(2), y: +e.y.toFixed(2), hp: e.hp, awake: e.awake, state: e.state, summoned: e.summoned })),
    orbs: orbs.map((o) => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), vx: o.vx, vy: o.vy })),
    map: grid ? grid.map((row) => row.join("")) : null,
    zCenter: +zbuf[W >> 1].toFixed(2),
    proj: enemies.filter((e) => !e.dead).map((e) => { const p = project(e.x, e.y, e.T.z, e.T.size, SPR[e.T.spr]); return p && { sx: Math.round(p.sx), sw: Math.round(p.sw), top: Math.round(p.top), bottom: Math.round(p.bottom), ty: +p.ty.toFixed(2) }; }),
  });
})();
