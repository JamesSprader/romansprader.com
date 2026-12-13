// ===== Pixel hero (original design) =====
// R = armor, G = trim, D = dark, C = glow, W = white shine, . = empty
const HERO = [
  "................",
  ".....RRRRRR.....",
  "....RRRRRRRR....",
  "....RGGGGGGR....",
  "....RGCGGCGR....",
  "....RGGGGGGR....",
  "....RRGDDGRR....",
  ".....RRRRRR.....",
  "...RRRRRRRRRR...",
  "..RRRRGGGGRRRR..",
  "..RRRGGCCGGRRR..",
  "..RRRGGCCGGRRR..",
  "..GG.RRGGRR.GG..",
  "..GG.RRRRRR.GG..",
  "..CC.RRRRRR.CC..",
  ".....RR..RR.....",
  ".....RR..RR.....",
  ".....GG..GG.....",
  "....RRR..RRR....",
  "................",
];

const SUITS = [
  { name: "Classic", R: "#b3121a", G: "#f2b632", C: "#66f6ff" },
  { name: "Diamond", R: "#2fb8c9", G: "#d8fbff", C: "#ffffff" },
  { name: "Emerald", R: "#169c45", G: "#9ef07a", C: "#e7ff66" },
  { name: "Stealth", R: "#2b2b35", G: "#6b6b80", C: "#ff3b3b" },
  { name: "Gold", R: "#c98b14", G: "#ffe27a", C: "#66f6ff" },
  { name: "Redstone", R: "#7a0b0b", G: "#ff4b2b", C: "#ffd166" },
];

function drawHero(canvas, suit) {
  const ctx = canvas.getContext("2d");
  const size = canvas.width / 16;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const colors = { R: suit.R, G: suit.G, C: suit.C, D: "#1a1a1a" };
  HERO.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      ctx.fillStyle = colors[ch];
      ctx.fillRect(x * size, y * size, size, size);
      // little shading so blocks look 3D
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(x * size, y * size + size - 2, size, 2);
      ctx.fillRect(x * size + size - 2, y * size, 2, size);
    });
  });
}

const heroCanvas = document.getElementById("heroSprite");
const labCanvas = document.getElementById("labSprite");
drawHero(heroCanvas, SUITS[0]);
drawHero(labCanvas, SUITS[0]);

// ===== Suit lab =====
const swatchBox = document.getElementById("swatches");
SUITS.forEach((suit, i) => {
  const b = document.createElement("button");
  b.className = "swatch" + (i === 0 ? " active" : "");
  b.innerHTML = `<i style="background:${suit.R}"></i><i style="background:${suit.G}"></i>${suit.name}`;
  b.onclick = () => {
    document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
    b.classList.add("active");
    drawHero(labCanvas, suit);
    drawHero(heroCanvas, suit);
    window.currentSuit = suit;
  };
  swatchBox.appendChild(b);
});

// ===== Mine game =====
const grid = document.getElementById("mineGrid");
const msg = document.getElementById("mineMsg");
const fill = document.getElementById("powerFill");
const pct = document.getElementById("powerPct");
const CRYSTALS_TO_WIN = 8;
let crystalsFound = 0;

function buildMine() {
  grid.innerHTML = "";
  crystalsFound = 0;
  updatePower();
  msg.textContent = "Grass = 1 hit · Dirt = 2 hits · Stone = 3 hits";
  const rows = 6, cols = 10;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const type = r === 0 ? "grass" : r < 3 ? "dirt" : "stone";
      cells.push({ type, hits: { grass: 1, dirt: 2, stone: 3 }[type], crystal: false });
    }
  }
  // hide crystals deeper down (rows 2+)
  const deep = cells.map((c, i) => i).filter((i) => i >= cols * 2);
  for (let k = 0; k < CRYSTALS_TO_WIN + 4; k++) {
    const pick = deep.splice(Math.floor(Math.random() * deep.length), 1)[0];
    cells[pick].crystal = true;
  }
  cells.forEach((cell) => {
    const el = document.createElement("button");
    el.className = `block ${cell.type}`;
    el.setAttribute("aria-label", `${cell.type} block`);
    let left = cell.hits;
    el.onclick = (e) => {
      if (el.classList.contains("mined") || el.classList.contains("crystal")) {
        if (el.classList.contains("crystal") && !el.dataset.got) collect(el, e);
        return;
      }
      left--;
      if (left > 0) {
        el.classList.toggle("crack1", cell.hits - left === 1);
        el.classList.toggle("crack2", cell.hits - left === 2);
        return;
      }
      el.className = cell.crystal ? "block crystal" : "block mined";
      if (cell.crystal) msg.textContent = "A power crystal! Click it to collect!";
    };
    grid.appendChild(el);
  });
}

function collect(el, e) {
  el.dataset.got = "1";
  el.className = "block mined";
  crystalsFound++;
  updatePower();
  const p = document.createElement("div");
  p.className = "pop";
  p.textContent = "+POWER";
  p.style.left = e.clientX + "px";
  p.style.top = e.clientY + "px";
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 900);
  if (crystalsFound >= CRYSTALS_TO_WIN) {
    msg.innerHTML = '<span class="cyan">SUIT FULLY CHARGED! Three games unlocked: Battle Arena, Block City Brawl and Armor Vision!</span>';
    heroCanvas.style.animationDuration = "0.8s";
    unlockFight();
  } else {
    msg.textContent = `Crystals: ${crystalsFound} / ${CRYSTALS_TO_WIN}. Keep digging!`;
  }
}

function updatePower() {
  const p = Math.min(100, Math.round((crystalsFound / CRYSTALS_TO_WIN) * 100));
  fill.style.width = p + "%";
  pct.textContent = p;
  if (p < 100) heroCanvas.style.animationDuration = "";
}

// Once the suit has been charged, the fight stays unlocked on this device
function unlockFight() {
  const btn = document.getElementById("fightBtn");
  if (btn.hidden) {
    btn.hidden = false;
    document.getElementById("brawlBtn").hidden = false;
    document.getElementById("visionBtn").hidden = false;
    try { localStorage.setItem("suitCharged", "1"); } catch (e) {}
  }
}
try { if (localStorage.getItem("suitCharged")) unlockFight(); } catch (e) {}

document.getElementById("resetMine").onclick = buildMine;
buildMine();

// ===== Pixel stars background =====
const stars = document.getElementById("stars");
const sctx = stars.getContext("2d");
let starList = [];
function resizeStars() {
  stars.width = innerWidth;
  stars.height = innerHeight;
  starList = Array.from({ length: 90 }, () => ({
    x: Math.random() * stars.width,
    y: Math.random() * stars.height,
    s: Math.random() < 0.2 ? 4 : 2,
    t: Math.random() * Math.PI * 2,
  }));
}
function twinkle() {
  sctx.clearRect(0, 0, stars.width, stars.height);
  starList.forEach((st) => {
    st.t += 0.03;
    sctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(st.t));
    sctx.fillStyle = "#ffffff";
    sctx.fillRect(st.x, st.y, st.s, st.s);
  });
  sctx.globalAlpha = 1;
  requestAnimationFrame(twinkle);
}
addEventListener("resize", resizeStars);
resizeStars();
twinkle();
