/* The Lost Trail - single-folder build: only index.html, style.css and script.js are needed (Phaser loads from a CDN, see index.html). */
(() => {
/* THE LOST TRAIL: A TREASURE ADVENTURE  -  NIGHT EDITION
   Endless moonlit runner with a painterly 2.5D look: layered parallax scenery and a reflective river
   in front of the ground (everything standing on the bank is mirrored in the water).
   CONTROLS: the hero RUNS BY HIMSELF and gets faster the further you go (endless runner, no walking buttons).
             Swipe UP (or tap) anywhere = jump, swipe DOWN anywhere = roll (in the air: dive, then roll on landing).
             Keyboard: Space/Up/W = jump, Down/S = roll, P/Esc = pause.
   Grab coins, don't fall in the gaps (you'd splash into the river!).
   THE RIVER: everything on the bank (scenery, ground + grass, lamps, the hero) is reflected as a wavy, rippling image
   (see drawReflection). Lamp poles come with yellow AND pink lights.
   All art has a built-in procedural (hand-painted style) fallback, so the game runs with no image files at all. */

const H = 540;
const W = (() => {
  const a = Math.max(innerWidth, innerHeight) / Math.max(1, Math.min(innerWidth, innerHeight));
  return Math.max(800, Math.min(1320, Math.round((H * (a || 16 / 9)) / 2) * 2));
})();

/* hero + physics (everything is smaller than before; the jump keeps the same airtime) */
const SX = Math.round(W * 0.4), GRAV = 1500, JV = 520, MAXL = 3;
const AIR = (2 * JV) / GRAV;                  // seconds a normal jump stays in the air
const HERO_H = 54, ROLL_H = 28, ROLL_R = 14;  // hit-box heights (standing / rolling) and ball radius
const ROLL_MS = 520, DIVE_V = 640, PIT_M = 10;
const WALK = 190;                          // (kept for reference)
const BASE_SPEED = 250, MAX_SPEED = 400;   // auto-run speed in px/s: starts at BASE_SPEED and rises to MAX_SPEED the further you run
const speedAt = (d) => BASE_SPEED + (MAX_SPEED - BASE_SPEED) * Math.min(1, d / 16000);
const FEET_SINK = 2;   // px the hero's feet sink into the grass so he really stands ON the ground

/* world layout (y positions on the 540px high screen)
   FAR  = the far shoreline: all background scenery stands here, the river starts here
   WL   = the bottom edge of the ground bank: below it you see the river in front of the ground */
const FAR = 312, WL = 340, TILE = 96, TOP_H = 18;
const PIPE_H = [30, 44, 58];  // heights of the pipe obstacle (only exists when you give it an image, see OPTIONAL)

/* ---- river reflection settings ---- */
const RQ = 0.5;        // the reflection is painted at half size (soft look, cheap to draw). 1 = full size
const RALPHA = 2.5;    // how strong the scenery reflections are (bigger = clearer river, smaller = more hidden)
const WAVE = 1;        // how wavy the reflections are (0 = still mirror, 1 = normal, 2 = very wavy)
/* lamp light colours: glow = soft halo (r,g,b), hi/lo = bulb colours */
const YEL = { glow: '255,200,110', hi: '#fff4c0', lo: '#ffb040', hi2: '#ffeaa6', lo2: '#ff9a3a' };
const PINK = { glow: '255,100,185', hi: '#ffe6f6', lo: '#ff4aa6', hi2: '#ffd6ee', lo2: '#ff3d9a' };
const PINK_POLES = ['b_poles_3', 'b_poles_4'];   // the pink-light background poles: they show up now and then between the yellow ones
const PINK_SHARE = 0.3;                          // share of background poles that are pink (0.3 = about 3 in 10)
const LIGHT = {};                                // texture key -> where its bulb is { x, y, r, rgb } (filled in makeTextures)

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // seeded random for the painted art

/* =====================================================================
   1) YOUR ASSETS  (edit this section)
   ===================================================================== */

/* Folder (inside /public) that holds your images. */
const ASSET_DIR = 'assets/';

/* ---------- MAIN CHARACTER SPRITESHEET ----------
   One image (PNG/WebP, transparent background) described as a grid of `cols` x `rows` equal cells,
   numbered left to right, top to bottom from 0. List which cells belong to which pose:
     run (needed) / jump / fall / roll / hurt (optional).   `fps` = animation speed of that pose.
   `height` = how tall ONE cell is drawn on screen (px). It is now SMALL (58) to match the reference look.
   `file: ''` turns the sheet off (built-in hero is used). A file that can't be loaded also falls back. */
const HERO_SHEET = {
  file: 'builtin',   // 'builtin' = the sheet embedded at the very bottom of this file (HERO_SHEET_DATA). A normal file name like 'hero_sheet.png' (put it in /assets) also works.
  cols: 6,
  rows: 3,
  height: 120,      // size of ONE sheet cell on screen (px). The hero himself fills about half of it. Make bigger/smaller here.
  anchorX: 0.53,    // where the body is inside a cell horizontally (the cape trails to the left)
  autoFeet: true,   // true = the game finds the soles of each pose itself, so the hero always stands right on the ground
  anchorY: 1,       //   only used when autoFeet is false
  flipX: false,     // set true if your character faces LEFT in the sheet
  poses: {
    idle: { frames: range(0, 5), fps: 6 },     // row 1: standing, cape swaying (menu / when blocked)
    run:  { frames: range(6, 11), fps: 12 },   // row 2: the sprint
    jump: { frames: [13] },                    // row 3: leaping swing
    fall: { frames: [16] },
    roll: { frames: [12, 13, 14, 15], fps: 14 }, // row 3: low sword slash (the roll / dive move)
    hurt: { frames: [17] },
  },
};

/* ---------- OTHER CONTROLS ---------- */
const CONTROLS = {
  swipe: 24,        // finger travel (screen px) that counts as a swipe
  tapJumps: true,   // a quick tap also jumps
};

/* ---------- GROUND (the thin bank the hero runs on) ----------
   By default it is painted in code (dark soil with glowing grass). If you add `ground: 'ground.png'` to ASSETS,
   your slab image is used instead: `cap` skips the rounded left end, `tile` = width of the repeating piece and
   `topFrac` = how much of the image height is the grassy top. White/transparent padding is removed automatically.
   floor : y position where the hero's feet stand     grass : px of grass that stick up above the feet line */
const GROUND = { floor: 316, grass: 8, cap: 0.03, tile: 0.15, topFrac: 0.3 };

/* ---------- OPTIONAL ITEMS: completely OFF until YOU give them an image ----------
   These things have NO built-in art any more: they simply do not exist in the game. ONE change brings each one in:
   type the file name (a file inside public/assets/) between the quotes, nothing else to touch.
     box.file          mystery boxes (blocks you bump from below). `usedFile` = the box after it was hit (optional).
                       With boxes in the game the hidden extra lives and bonus coins come back too.
     fire.file         a campfire / flame standing on the track (it is mirrored in the river)
     foe.file          an enemy that walks along the ground (you stomp it from above, it hurts from the side)
     pipe.file         a pipe (or any block) you can jump onto or over, it is stretched down to the ground
     houses.files      houses in the background - list as many files as you like, they are picked at random
     lighthouses.files lighthouses in the background (same: a list of files)
   `width` / `h` = how big the picture is drawn on screen (px).
   Example:  box: { file: 'box.png', usedFile: 'box_used.png', width: 30 },   houses: { files: ['house_1.png', 'house_2.png'], h: 150 } */
const OPTIONAL = {
  box:         { file: '', usedFile: '', width: 30 },
  fire:        { file: '', width: 44 },
  pipe:        { file: '', width: 40 },
  foe:         { file: '', width: 34 },
  houses:      { files: [], h: 150 },
  lighthouses: { files: [], h: 240 },
};

/* ---------- OTHER IMAGES (optional, leave commented to keep the painted built-in art) ----------
     coin 22px wide
     sky_night = the night sky, stretched to the screen.   ground = your slab image (see GROUND).
     hero_run_0, hero_run_1 ... / hero_jump / hero_fall / hero_hurt : OLD single-image hero style
         (only used when HERO_SHEET above isn't available) */
const ASSETS = {
  // hero_run_0: 'hero_run_0.png',
  // hero_jump: 'hero_jump.png',
  // hero_fall: 'hero_fall.png',
  // hero_hurt: 'hero_hurt.png',
  // coin: 'coin.png',
  // sky_night: 'sky_night.png',
  // ground: 'ground.png',
};
/* the optional items above join the asset list only when you gave them a file */
if (OPTIONAL.box.file) ASSETS.box = OPTIONAL.box.file;
if (OPTIONAL.box.usedFile) ASSETS.box_used = OPTIONAL.box.usedFile;
if (OPTIONAL.fire.file) ASSETS.fire = OPTIONAL.fire.file;
if (OPTIONAL.pipe.file) ASSETS.pipe = OPTIONAL.pipe.file;
if (OPTIONAL.foe.file) ASSETS.foe = OPTIONAL.foe.file;
const SIZE = { hero: 56, coin: 22, box: OPTIONAL.box.width, box_used: OPTIONAL.box.width, fire: OPTIONAL.fire.width, pipe: OPTIONAL.pipe.width, foe: OPTIONAL.foe.width };
/* built-in textures are painted at a bigger size and scaled down by these factors */
const PROC = { coin: 0.55 };

/* =====================================================================
   2) SCENERY - the layered parallax background (back to front).
   =====================================================================
   Each type can use your own images: list files (in public/assets/) and `h` = on-screen height (px).
   With no files the game paints its own hand-painted scenery (BUILTIN says how many variants exist). */
const SCENERY = {
  skylineFar:  { files: [], h: 190 },   // hazy city silhouettes far away
  skylineNear: { files: [], h: 150 },   // darker skyline with a few lit windows
  pinesFar:    { files: [], h: 210 },   // misty forests
  houses:      { files: OPTIONAL.houses.files, h: OPTIONAL.houses.h },            // yours only (see OPTIONAL)
  lighthouses: { files: OPTIONAL.lighthouses.files, h: OPTIONAL.lighthouses.h },  // yours only (see OPTIONAL)
  poles:       { files: [], h: 200 },   // street lamps and utility poles
  trees:       { files: [], h: 260 },   // big pines in front of everything
  lilies:      { files: [], h: 16 },    // lily pads floating on the river
  reeds:       { files: [], h: 120 },   // dark reeds in the very front of the river
};
const BUILTIN = { skylineFar: 3, skylineNear: 3, pinesFar: 3, houses: 0, lighthouses: 0, poles: 5, trees: 3, lilies: 2, reeds: 3 };   // poles: 3 yellow + 2 pink

/* How the layers behave (back to front). f = parallax speed (0 = still, 1 = same speed as the ground, >1 = faster than the
   ground = foreground). y = bottom edge of the item (or [min,max]). gap = random space between items.
   refl = opacity of the item's reflection in the river (leave out = no reflection). sc = random size range. */
const LAYERS = [
  { id: 'skyF',   kinds: { skylineFar: 1 },  f: 0.06, y: FAR,      gap: [-60, 60],   depth: -90, refl: 0.3 },
  { id: 'skyN',   kinds: { skylineNear: 1 }, f: 0.12, y: FAR,      gap: [-40, 80],   depth: -86, refl: 0.34 },
  { id: 'pinesF', kinds: { pinesFar: 1 },    f: 0.22, y: FAR,      gap: [-30, 140],  depth: -80, refl: 0.36 },
  { id: 'town',   kinds: { houses: 1, lighthouses: 1 },   f: 0.32, y: FAR + 4,  gap: [220, 640],  depth: -74, refl: 0.4 },
  { id: 'poles',  kinds: { poles: 1 },       f: 0.46, y: FAR + 8,  gap: [380, 900],  depth: -70, refl: 0.4, sc: [0.6, 0.75] },
  { id: 'trees',  kinds: { trees: 1 },       f: 0.62, y: FAR + 16, gap: [160, 520],  depth: -62, refl: 0.42 },
  { id: 'lilyF',  kinds: { lilies: 1 },      f: 0.9,  y: [352, 390], gap: [90, 320],  depth: 4.7, sc: [0.5, 0.8] },
  { id: 'lilyN',  kinds: { lilies: 1 },      f: 1.1,  y: [410, 470], gap: [100, 340], depth: 4.7, sc: [0.9, 1.3] },
  { id: 'reeds',  kinds: { reeds: 1 },       f: 1.5,  y: H + 10,  gap: [140, 460],  depth: 20, sc: [0.5, 0.85] },
];

/* Ground heights: most slabs keep the same height, now and then the ground steps up or down (STEP px).
   FLOOR_MIN / FLOOR_MAX = highest / lowest place the hero's feet can ever stand. */
const FLOOR = GROUND.floor, FLOOR_MIN = 304, FLOOR_MAX = 326, STEP = [12, 20];

/* things that stand on the track as decoration (they are mirrored in the river too) */
const DECOS = ['bush', 'bush', 'tent', 'stones', 'shroom', 'lamp', 'lamp', 'lampP'];   // 'lampP' = pink-light lamp. The campfire joins only when you give it an image

/* small helpers */
const mulc = (a, b) => { const m = (s) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255); return (m(16) << 16) | (m(8) << 8) | m(0); };
const poly = (c, pts, fill, stroke) => {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke(); }
};

/* ---------------- save ---------------- */
const Save = {
  d: { coins: 0, best: 0, mute: false, how: 0 },
  load() { try { Object.assign(this.d, JSON.parse(localStorage.getItem('lostTrail.v2')) || {}); } catch (e) { /* ignore */ } },
  flush() { try { localStorage.setItem('lostTrail.v2', JSON.stringify(this.d)); } catch (e) { /* ignore */ } },
};

/* ---------------- sound (synthesised) ---------------- */
const Snd = {
  c: null,
  on() {
    if (!this.c) { const A_ = window.AudioContext || window.webkitAudioContext; if (!A_) return; try { this.c = new A_(); } catch (e) { return; } }
    if (this.c.state === 'suspended') this.c.resume().catch(() => {});
  },
  t(f, d, type = 'square', v = 0.08, t0 = 0, sl) {
    const c = this.c; if (!c || c.state !== 'running' || Save.d.mute) return;
    const t = c.currentTime + t0, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (sl) o.frequency.exponentialRampToValueAtTime(sl, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.02);
  },
  play(n, p = 0) {
    const k = Math.pow(2, p / 12);
    switch (n) {
      case 'coin': this.t(988 * k, 0.08); this.t(1319 * k, 0.16, 'square', 0.08, 0.07); break;
      case 'jump': this.t(280, 0.2, 'square', 0.07, 0, 620); break;
      case 'roll': this.t(520, 0.18, 'triangle', 0.09, 0, 180); break;
      case 'hurt': this.t(400, 0.35, 'sawtooth', 0.12, 0, 100); break;
      case 'bonk': this.t(160, 0.12, 'square', 0.1, 0, 90); break;
      case 'splash': this.t(260, 0.32, 'triangle', 0.1, 0, 70); this.t(900, 0.12, 'sawtooth', 0.04, 0, 200); break;
      case 'stomp': this.t(300, 0.1, 'square', 0.1, 0, 600); this.t(150, 0.1, 'triangle', 0.12, 0.05, 80); break;
      case 'up': [523, 659, 784, 1047].forEach((f, i) => this.t(f, 0.14, 'triangle', 0.12, i * 0.07)); break;
      case 'over': [392, 330, 262, 196].forEach((f, i) => this.t(f, 0.25, 'triangle', 0.14, i * 0.18)); break;
      case 'click': this.t(660, 0.06, 'triangle', 0.1, 0, 880); break;
      default: break;
    }
  },
};

/* =====================================================================
   3) PROCEDURAL PAINTED ART
   ===================================================================== */
const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
const cv = (s, k, w, h, fn) => { if (!s.textures.exists(k)) s.textures.addCanvas(k, mk(w, h, fn)); };
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const lg = (c, x0, y0, x1, y1, st) => { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach((s, i) => g.addColorStop(i / (st.length - 1), s)); return g; };
const circ = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
/* soft round light (windows, lamps, fire, moon halo) */
const glow = (c, x, y, r, rgb, a = 0.5) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
};
/* hand-painted look: translucent light/dark brush strokes, only painted ON the shapes that already exist */
function brush(c, w, h, seed, n = 120) {
  const r = rng(seed); c.save(); c.globalCompositeOperation = 'source-atop'; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, l = 6 + r() * 16, a = (r() - 0.5) * 1.2;
    c.strokeStyle = r() < 0.5 ? `rgba(200,255,245,${0.03 + r() * 0.05})` : `rgba(0,0,0,${0.05 + r() * 0.07})`; c.lineWidth = 2 + r() * 4;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  c.restore();
}
/* misty haze blended into the lower part of a painted object (atmospheric perspective) */
function haze(c, w, h, col) {
  c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = lg(c, 0, h * 0.4, 0, h, ['rgba(100,150,145,0)', col]); c.fillRect(0, 0, w, h); c.restore();
}

function drawHero(c, p) {
  const hx = 36 + p.l * 0.4, hy = 62 + p.b, sx = hx + p.l * 0.7, sy = 42 + p.b;
  const limb = (x, y, a, b, l, w, col) => {
    const x1 = x + Math.sin(a) * l, y1 = y + Math.cos(a) * l, x2 = x1 + Math.sin(b) * l, y2 = y1 + Math.cos(b) * l;
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke(); return [x2, y2];
  };
  const boot = (e, col) => { c.fillStyle = col; rr(c, e[0] - 7, e[1] - 8, 19, 15, 5); c.fill(); };
  c.fillStyle = '#b3322a'; c.beginPath(); c.moveTo(sx, sy - 2); c.lineTo(sx - 30, sy + 2 + p.s * 10); c.lineTo(sx - 22, sy + 9 + p.s * 6); c.lineTo(sx - 2, sy + 7); c.fill();
  c.fillStyle = '#e04a3c'; c.beginPath(); c.moveTo(sx, sy - 4); c.lineTo(sx - 27, sy - 8 - p.s * 8); c.lineTo(sx - 3, sy + 3); c.fill();
  let e = limb(sx, sy + 4, p.ab[0], p.ab[1], 11, 8, '#2f5fb8'); circ(c, e[0], e[1], 5, '#d9a679');
  e = limb(hx - 2, hy, p.lb[0], p.lb[1], 15, 11, '#4e4238'); boot(e, '#6a3a1a');
  c.fillStyle = '#2f5fb8'; rr(c, sx - 11, sy - 2, 22, hy - sy + 8, 8); c.fill();
  c.fillStyle = '#a8743c'; rr(c, sx - 9, sy + 1, 19, hy - sy + 2, 6); c.fill();
  c.fillStyle = '#5a3a1c'; c.fillRect(hx - 10, hy - 4, 20, 5); circ(c, hx, hy - 1, 2.5, '#f0cd5a');
  e = limb(hx + 2, hy, p.lf[0], p.lf[1], 15, 11, '#6a5a48'); boot(e, '#8a4f22');
  const x = sx + 4, y = sy - 15;
  circ(c, x, y, 13, '#f3c99d');
  c.fillStyle = '#e04a3c'; rr(c, sx - 7, sy - 6, 20, 9, 4); c.fill();
  circ(c, x + 7, y + 6, 3, 'rgba(240,130,110,.6)');
  c.fillStyle = '#6b3a1e'; c.beginPath(); c.arc(x, y, 14, Math.PI * 0.8, Math.PI * 2.1); c.lineTo(x + 10, y - 3); c.lineTo(x + 2, y - 8); c.lineTo(x - 9, y + 1); c.closePath(); c.fill();
  [[-12, -8], [-6, -17], [2, -18], [10, -13]].forEach(([dx, dy]) => { c.beginPath(); c.moveTo(x + dx - 5, y + dy + 7); c.lineTo(x + dx + (dx > 0 ? 4 : -3), y + dy - 6); c.lineTo(x + dx + 5, y + dy + 7); c.fill(); });
  if (p.f === 'h') { c.strokeStyle = '#2b1b10'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 4, y - 1); c.lineTo(x + 10, y + 5); c.moveTo(x + 10, y - 1); c.lineTo(x + 4, y + 5); c.stroke(); }
  else { circ(c, x + 7, y + 1, 3.2, '#fff'); circ(c, x + 8, y + 1.5, 2.2, '#2c6fd0'); circ(c, x + 8.5, y + 1.5, 1, '#111'); }
  c.strokeStyle = '#8a4a2b'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x + 5, y + 8); c.quadraticCurveTo(x + 8, y + 10, x + 11, y + 7); c.stroke();
  e = limb(sx + 1, sy + 4, p.af[0], p.af[1], 11, 8, '#2f5fb8'); circ(c, e[0], e[1], 6, '#f3c99d');
  c.strokeStyle = '#6a3a1a'; c.lineWidth = 3; c.beginPath(); c.arc(e[0] - 2, e[1] - 2, 6, 0, 3); c.stroke();
}

/* Looks at the sheet's running / standing frames and finds the lowest visible pixel (the soles). Returns it as a 0..1
   fraction of the cell height, so the sprite can be placed with its soles exactly on the ground, even if the
   picture has empty space under the feet. Falls back to HERO_SHEET.anchorY if the image can't be read. */
function feetAnchor(im, S, cw, ch, frames) {
  try {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    let low = -1;
    frames.forEach((i) => {
      const x0 = (i % S.cols) * cw, y0 = Math.floor(i / S.cols) * ch, d = g.getImageData(x0, y0, cw, ch).data;
      for (let y = ch - 1; y > low; y--) {
        let hit = false;
        for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] > 60) { hit = true; break; }
        if (hit) { low = y; break; }
      }
    });
    return low < 0 ? S.anchorY : clamp((low + 1) / ch, 0.4, 1);
  } catch (e) { return S.anchorY; }
}

function heroPoses() {
  const P = {};
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2, s = Math.sin(t), cc = Math.cos(t), s2 = -s, c2 = -cc;
    P['hero_run_' + i] = { l: 5, b: -Math.abs(s) * 4, s: Math.sin(t + 1), lf: [s * 0.95, s * 0.95 - 1.1 * Math.max(0, cc)], lb: [s2 * 0.95, s2 * 0.95 - 1.1 * Math.max(0, c2)], af: [-s * 0.8, -s * 0.8 + 0.9], ab: [s * 0.8, s * 0.8 + 0.9] };
  }
  P.hero_idle = { l: 4, b: 0, s: 0.2, lf: [0.12, 0.1], lb: [-0.1, -0.08], af: [0.1, 0.3], ab: [-0.08, 0.12] };
  P.hero_jump = { l: 3, b: -2, s: -0.6, lf: [1, -0.4], lb: [-0.5, -0.9], af: [2.4, 2.2], ab: [2, 1.8] };
  P.hero_fall = { l: 2, b: 0, s: 0.9, lf: [0.5, 0.3], lb: [-0.4, -0.1], af: [1.9, 1.6], ab: [1.5, 1.3] };
  P.hero_hurt = { l: -6, b: 0, s: 1, lf: [0.35, 0.45], lb: [-0.25, -0.1], af: [2.6, 2.4], ab: [2.8, 2.6], f: 'h' };
  return P;
}

/* ---- ground bank ---- */

/* Take your ground image, remove a solid-white background if there is one, trim transparent padding,
   and resize it to `th` px tall. Returns a canvas. Throws if the image is empty. */
function slabFrom(img, th) {
  const w = img.width, h = img.height, a = document.createElement('canvas'); a.width = w; a.height = h;
  const g = a.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data;
  const near = (i) => d[i * 4 + 3] > 200 && d[i * 4] > 232 && d[i * 4 + 1] > 232 && d[i * 4 + 2] > 232;
  if (near(0)) {
    const st = [], seen = new Uint8Array(w * h);
    const push = (i) => { if (!seen[i] && near(i)) { seen[i] = 1; st.push(i); } };
    for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); }
    for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
    while (st.length) {
      const i = st.pop(), x = i % w; d[i * 4 + 3] = 0;
      if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w);
    }
    g.putImageData(id, 0, 0);
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('ground image is empty');
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, o = document.createElement('canvas');
  o.height = th; o.width = Math.max(8, Math.round((bw * th) / bh));
  const og = o.getContext('2d'); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
  og.drawImage(a, x0, y0, bw, bh, 0, 0, o.width, o.height);
  return o;
}

/* Built-in bank: dark wet soil, a mossy lip and glowing lime grass blades (top 18px = grass, rest = soil). */
function procBank() {
  const w = 192, h = 64, r = rng(7);
  return mk(w, h, (g) => {
    g.fillStyle = lg(g, 0, 10, 0, h, ['#1d2e27', '#0f1b19', '#060d10']); g.fillRect(0, 10, w, h - 10);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(70,110,100,${0.1 + r() * 0.2})` : `rgba(0,0,0,${0.2 + r() * 0.2})`;
      g.beginPath(); g.ellipse(r() * w, 16 + r() * (h - 20), 2 + r() * 6, 1 + r() * 2.5, 0, 0, 7); g.fill();
    }
    g.fillStyle = lg(g, 0, 7, 0, 18, ['#3b6a2e', '#1c3a22']); g.fillRect(0, 7, w, 9);
    g.fillStyle = 'rgba(190,240,90,.35)'; g.fillRect(0, 7, w, 1.5);
    const blade = (x, hh, col, lean) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(x - 1.7, 11); g.quadraticCurveTo(x + lean * 0.2, 11 - hh * 0.6, x + lean, 11 - hh);
      g.quadraticCurveTo(x + lean * 0.4 + 1.2, 11 - hh * 0.5, x + 1.7, 11); g.fill();
    };
    for (let i = 0; i < 90; i++) {
      const x = r() * w, k = r(), hh = 4 + r() * 7, lean = (r() - 0.4) * 5, col = k < 0.25 ? '#d2f060' : k < 0.6 ? '#8fcb3c' : '#3f7d2c';
      [-w, 0, w].forEach((o) => blade(x + o, hh, col, lean));
    }
    g.fillStyle = 'rgba(170,225,215,.3)'; g.fillRect(0, h - 2, w, 2);
  });
}

/* ---- scenery painters ---- */

/* city skyline silhouettes; `o` = colours (top / bottom of a building, moonlit side, lit-window chance, base haze) */
function skyline(c, w, h, o, seed) {
  const r = rng(seed); let x = -8;
  while (x < w) {
    const bw = 24 + r() * 48, bh = Math.min(h - 6, h * (0.26 + r() * 0.62) * (r() < 0.12 ? 1.25 : 1)), y0 = h - bh;
    c.fillStyle = lg(c, 0, y0, 0, h, [o.top, o.bot]); c.fillRect(x, y0, bw, bh);
    c.fillStyle = o.side; c.fillRect(x + bw - 4, y0, 4, bh);
    if (r() < 0.5) c.fillRect(x + bw * 0.2, y0 - 7, bw * 0.4, 7);
    if (r() < 0.3) c.fillRect(x + bw * 0.5, y0 - 20, 2, 20);
    if (o.lit) {
      for (let yy = y0 + 10; yy < h - 14; yy += 12) {
        for (let xx = x + 6; xx < x + bw - 8; xx += 10) {
          if (r() < o.lit) { c.fillStyle = r() < 0.8 ? 'rgba(255,206,120,.85)' : 'rgba(150,230,220,.75)'; c.fillRect(xx, yy, 4, 6); }
          else if (r() < 0.3) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(xx, yy, 4, 6); }
        }
      }
    }
    x += bw + (r() < 0.35 ? -8 : r() * 6);
  }
  haze(c, w, h, o.haze); brush(c, w, h, seed + 3, 90);
}

/* one layered fir tree: stacked jagged tiers, moon-lit on the right edge */
function pine(c, cx, base, h, w, o, r) {
  const n = 7 + ((r() * 3) | 0), top = base - h;
  c.fillStyle = o.trunk; c.fillRect(cx - w * 0.04, base - h * 0.16, w * 0.08, h * 0.16);
  for (let i = 0; i < n; i++) {
    const ya = top + (h * 0.84 * i) / n, yb = ya + (h * 0.84 * 2.1) / n, hw = w * (0.16 + 0.34 * ((i + 1) / n)), j = () => (r() - 0.5) * hw * 0.16;
    const pts = [[cx + j() * 0.3, ya], [cx + hw * 0.5, ya + (yb - ya) * 0.5], [cx + hw * 0.32 + j(), ya + (yb - ya) * 0.46], [cx + hw, yb + j()]];
    for (let q = 1; q < 5; q++) pts.push([cx + hw - (2 * hw * q) / 5, yb - 4 + (q % 2 ? 7 : 0) + r() * 4]);
    pts.push([cx - hw, yb + j()], [cx - hw * 0.32 + j(), ya + (yb - ya) * 0.46], [cx - hw * 0.5, ya + (yb - ya) * 0.5]);
    poly(c, pts, lg(c, cx - hw, 0, cx + hw, 0, [o.dark, o.mid, o.lite]));
    c.strokeStyle = o.rim; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx + hw * 0.5, ya + (yb - ya) * 0.5); c.lineTo(cx + hw, yb + 1); c.stroke();
  }
}
/* a misty cluster of far-away pines */
function forest(c, w, h, o, seed) {
  const r = rng(seed), n = 5 + ((r() * 3) | 0), items = [];
  for (let i = 0; i < n; i++) items.push({ x: 30 + r() * (w - 60), hh: h * (0.5 + r() * 0.5), ww: 46 + r() * 36 });
  items.sort((a, b) => a.hh - b.hh).forEach((p) => pine(c, p.x, h, p.hh, p.ww, o, r));
  haze(c, w, h, o.haze); brush(c, w, h, seed + 5, 110);
}

/* ---- poles ---- */
function lampPole(c, w, h, o, seed, L = YEL) {
  const r = rng(seed), cx = w * 0.4;
  glow(c, cx + 18, 26, 56, L.glow, 0.58);
  c.fillStyle = o.iron; c.fillRect(cx - 3, 34, 6, h - 34); c.fillRect(cx - 7, h - 14, 14, 14);
  c.strokeStyle = o.iron; c.lineWidth = 4; c.beginPath(); c.moveTo(cx, 40); c.quadraticCurveTo(cx, 18, cx + 18, 18); c.stroke();
  poly(c, [[cx + 8, 14], [cx + 28, 14], [cx + 24, 9], [cx + 12, 9]], o.iron);
  c.fillStyle = lg(c, 0, 16, 0, 32, [L.hi, L.lo]); rr(c, cx + 10, 16, 16, 14, 3); c.fill();
  c.fillStyle = 'rgba(160,220,215,.35)'; c.fillRect(cx + 1.5, 34, 1.6, h - 34);
  for (let i = 0; i < 14; i++) {      // glowing vines twisting around the pole
    const y = 60 + (i * (h - 90)) / 14, x = cx + Math.sin(i * 1.2) * 7;
    circ(c, x, y, 2.6, r() < 0.5 ? 'rgba(150,225,70,.85)' : 'rgba(70,150,50,.9)');
    if (i % 4 === 0) { glow(c, x, y, 7, '200,255,110', 0.5); }
  }
  brush(c, w, h, seed + 1, 40);
}
function utilPole(c, w, h, o) {
  const cx = w / 2;
  c.fillStyle = lg(c, cx - 4, 0, cx + 4, 0, [o.wood, o.wood2]); c.fillRect(cx - 4, 12, 8, h - 12);
  [[26, 70], [58, 50]].forEach(([y, hw]) => {
    c.fillStyle = o.wood; c.fillRect(cx - hw, y, hw * 2, 5);
    [-1, 1].forEach((sd) => [0.55, 1].forEach((q) => { c.fillStyle = '#8fb8b4'; c.fillRect(cx + sd * hw * q - 1.5, y - 6, 3, 6); }));
    c.strokeStyle = o.wire; c.lineWidth = 1.3;
    [-1, 1].forEach((sd) => { c.beginPath(); c.moveTo(cx + sd * hw, y - 5); c.quadraticCurveTo(cx + sd * (hw + 8), y + 14, cx + sd * (w / 2), y + 8); c.stroke(); });
  });
  glow(c, cx, 10, 14, '255,80,60', 0.6); circ(c, cx, 10, 2, '#ff7a60');
  c.fillStyle = 'rgba(160,220,215,.3)'; c.fillRect(cx + 1.5, 12, 1.5, h - 12);
  brush(c, w, h, 9, 40);
}
function lanternPost(c, w, h, o, L = YEL) {
  const cx = w * 0.4;
  c.fillStyle = o.iron; c.fillRect(cx - 2.5, 20, 5, h - 20); c.fillRect(cx - 6, h - 10, 12, 10);
  c.strokeStyle = o.iron; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, 22); c.quadraticCurveTo(cx + 2, 8, cx + 16, 10); c.stroke();
  glow(c, cx + 16, 24, 34, L.glow, 0.58);
  c.fillStyle = lg(c, 0, 16, 0, 34, [L.hi2, L.lo2]); rr(c, cx + 10, 16, 12, 16, 3); c.fill();
  c.fillStyle = o.iron; c.fillRect(cx + 9, 14, 14, 3); c.fillRect(cx + 9, 32, 14, 3);
  brush(c, w, h, 14, 24);
}

/* ---- front-of-river plants ---- */
function reeds(c, w, h, seed) {
  const r = rng(seed), n = 8 + ((r() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const x0 = 8 + r() * (w - 16), hh = h * (0.45 + r() * 0.55), lean = (r() - 0.5) * 36, wd = 2.2 + r() * 1.6;
    c.fillStyle = lg(c, 0, h - hh, 0, h, ['#0d2226', '#02070a']);
    c.beginPath(); c.moveTo(x0 - wd, h); c.quadraticCurveTo(x0 + lean * 0.15, h - hh * 0.6, x0 + lean, h - hh); c.quadraticCurveTo(x0 + lean * 0.15 + wd, h - hh * 0.55, x0 + wd, h); c.fill();
    c.strokeStyle = 'rgba(90,170,155,.28)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0 + wd * 0.6, h); c.quadraticCurveTo(x0 + lean * 0.15 + wd, h - hh * 0.55, x0 + lean, h - hh); c.stroke();
    if (r() < 0.35) { c.fillStyle = '#120d0a'; c.beginPath(); c.ellipse(x0 + lean * 0.93, h - hh * 0.88, 3, 11, 0, 0, 7); c.fill(); }
  }
}
function lilies(c, w, h, seed, n) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = w * (n === 1 ? 0.5 : (i + 0.5) / n), y = h * 0.62 + (r() - 0.5) * 4, rx = Math.min(w * 0.4, 13 + r() * 9), ry = rx * 0.32;
    c.fillStyle = 'rgba(0,10,12,.4)'; c.beginPath(); c.ellipse(x, y + 2, rx + 2, ry + 1.5, 0, 0, 7); c.fill();
    c.fillStyle = lg(c, 0, y - ry, 0, y + ry, ['#58a64a', '#1f5a36']); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(190,240,120,.6)'; c.lineWidth = 1; c.stroke();
    if (i === 0 || r() < 0.4) { glow(c, x - 3, y - 4, 12, '170,240,255', 0.5); circ(c, x - 3, y - 4, 2.6, '#e8fbff'); }
  }
}

function makeTextures(s) {
  const P = heroPoses(); Object.keys(P).forEach((k) => cv(s, k, 80, 100, (c) => drawHero(c, P[k])));
  // curled-up hero used for rolling when no sprite sheet is available (it gets spun in code)
  cv(s, 'hero_roll', 64, 64, (c) => {
    c.fillStyle = '#b3322a'; c.beginPath(); c.moveTo(16, 26); c.lineTo(1, 21); c.lineTo(5, 34); c.lineTo(18, 37); c.fill();
    circ(c, 32, 34, 24, '#2f5fb8'); circ(c, 32, 34, 17, '#a8743c');
    c.fillStyle = '#6a3a1a'; rr(c, 38, 46, 20, 13, 5); c.fill(); rr(c, 20, 51, 20, 11, 5); c.fill();
    circ(c, 19, 31, 6, '#f3c99d');
    circ(c, 44, 22, 13, '#f3c99d');
    c.fillStyle = '#6b3a1e'; c.beginPath(); c.arc(44, 22, 14, Math.PI * 0.85, Math.PI * 2.05); c.lineTo(52, 17); c.lineTo(44, 14); c.lineTo(34, 22); c.closePath(); c.fill();
    circ(c, 49, 24, 3.2, '#fff'); circ(c, 50, 24.5, 2, '#2c6fd0'); circ(c, 50.4, 24.5, 0.9, '#111');
    c.fillStyle = '#e04a3c'; rr(c, 30, 31, 20, 8, 4); c.fill();
  });
  cv(s, 'coin', 40, 40, (c) => {
    glow(c, 20, 20, 20, '255,210,90', 0.35);
    circ(c, 20, 20, 17, '#9a5a0e'); c.fillStyle = lg(c, 0, 3, 0, 37, ['#ffe680', '#f6b928', '#d98d12']); c.beginPath(); c.arc(20, 20, 15, 0, 7); c.fill();
    c.strokeStyle = '#c27a10'; c.lineWidth = 2.5; c.beginPath(); c.arc(20, 20, 11, 0, 7); c.stroke();
    c.fillStyle = '#b8700f'; rr(c, 17, 11, 6, 18, 3); c.fill(); c.fillStyle = '#ffe9a0'; rr(c, 18.2, 12, 3, 16, 1.5); c.fill(); circ(c, 12, 11, 2.6, 'rgba(255,255,255,.85)');
  });
  // every particle is just a tiny shining dot (soft glow + bright core)
  cv(s, 'spark', 10, 10, (c) => { glow(c, 5, 5, 5, '255,255,255', 0.7); circ(c, 5, 5, 1.3, '#ffffff'); });
  cv(s, 'ff', 24, 24, (c) => { glow(c, 12, 12, 12, '220,255,110', 0.9); circ(c, 12, 12, 2.2, '#fffbd0'); });

  /* --- night sky: deep teal gradient, hazy horizon and long painterly cloud streaks lit by the moon --- */
  cv(s, 'skyg', W, H, (c, w, h) => {
    c.fillStyle = lg(c, 0, 0, 0, FAR + 10, ['#07121c', '#0e2b37', '#1f4d58', '#4f827f']); c.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 30; i++) {
      const x = r() * w, y = 24 + r() * 250, rw = 120 + r() * 320, rh = 8 + r() * 22;
      c.fillStyle = `rgba(${r() < 0.5 ? '150,195,195' : '8,22,32'},${0.05 + r() * 0.07})`; c.beginPath(); c.ellipse(x, y, rw, rh, (r() - 0.5) * 0.08, 0, 7); c.fill();
    }
    glow(c, w * 0.7, FAR + 10, w * 0.5, '120,200,190', 0.18);
  });
  cv(s, 'stars', W, 330, (c) => {
    const r = rng(77);
    for (let i = 0; i < 130; i++) { c.fillStyle = `rgba(255,255,230,${0.3 + r() * 0.7})`; c.beginPath(); c.arc(r() * W, r() * 320, 0.5 + r() * 1.5, 0, 7); c.fill(); }
    for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * 220; glow(c, x, y, 9, '230,255,240', 0.6); }
  });
  cv(s, 'moon', 420, 420, (c) => {
    glow(c, 210, 210, 210, '170,220,225', 0.28); glow(c, 210, 210, 90, '200,240,240', 0.3);
    c.fillStyle = lg(c, 190, 190, 235, 235, ['#ffffff', '#cfe0dc']); circ(c, 210, 210, 28, '#eaf4ee'); c.fill();
    [[200, 202, 6], [221, 218, 8], [213, 194, 4]].forEach(([x, y, r]) => circ(c, x, y, r, 'rgba(120,150,150,.35)'));
  });
  cv(s, 'rays', W, FAR, (c, w, h) => {
    const mx = w * 0.7, my = 95;
    for (let i = 0; i < 6; i++) {
      const tx = mx + (i - 2.5) * 190;
      poly(c, [[mx - 6, my], [mx + 6, my], [tx + 40, h], [tx - 40, h]], lg(c, 0, my, 0, h, ['rgba(200,235,235,.2)', 'rgba(200,235,235,0)']));
    }
  });

  /* --- far mountain ridges (tile sideways) + their flipped copy for the river --- */
  const rc = mk(2048, 256, (c) => {
    const ridge = (fill, base, amp, off) => {
      c.fillStyle = fill; c.beginPath(); c.moveTo(0, 256);
      for (let x = 0; x <= 2048; x += 8) { const t = (x / 2048) * Math.PI * 2; c.lineTo(x, base - amp * (0.55 * Math.sin(t * 2 + off) + 0.3 * Math.sin(t * 5 + off * 2) + 0.15 * Math.sin(t * 11 + off * 3))); }
      c.lineTo(2048, 256); c.fill();
    };
    ridge(lg(c, 0, 40, 0, 256, ['#3b6a72', '#52878a']), 130, 60, 0.4);
    ridge(lg(c, 0, 110, 0, 256, ['#2a525c', '#3f6f74']), 178, 38, 1.7);
  });
  if (!s.textures.exists('ridge')) s.textures.addCanvas('ridge', rc);
  if (!s.textures.exists('ridge_r')) s.textures.addCanvas('ridge_r', mk(2048, 256, (c) => { c.translate(0, 256); c.scale(1, -1); c.drawImage(rc, 0, 0); }));

  /* --- the river --- */
  const wh = H - FAR;
  cv(s, 'waterg', 4, wh, (c, w, h) => { c.fillStyle = lg(c, 0, 0, 0, h, ['#4f9692', '#3d7f82', '#2b6571', '#1c4a58', '#133847']); c.fillRect(0, 0, w, h); });   // clearer, lighter teal river
  cv(s, 'wfade', 4, wh, (c, w, h) => { c.fillStyle = lg(c, 0, 0, 0, h, ['rgba(6,18,26,0)', 'rgba(6,18,26,.03)', 'rgba(6,18,26,.16)', 'rgba(6,18,26,.32)', 'rgba(6,18,26,.42)']); c.fillRect(0, 0, w, h); });   // soft darkening towards the bottom (was much heavier)
  cv(s, 'shade2', 4, 16, (c, w, h) => { c.fillStyle = lg(c, 0, 0, 0, h, ['rgba(2,8,10,.7)', 'rgba(2,8,10,0)']); c.fillRect(0, 0, w, h); });
  cv(s, 'fog', 4, 140, (c, w, h) => { c.fillStyle = lg(c, 0, 0, 0, h, ['rgba(110,165,160,0)', 'rgba(110,165,160,.55)', 'rgba(110,165,160,0)']); c.fillRect(0, 0, w, h); });
  cv(s, 'ripples', 1024, 256, (c) => {
    const r = rng(9);
    for (let i = 0; i < 260; i++) {
      const y = 2 + r() * 250, k = y / 256, len = 14 + r() * 60 * (0.4 + k), x = r() * 1024, a = 0.05 + r() * 0.16, col = r() < 0.85 ? `rgba(170,225,220,${a})` : `rgba(255,190,120,${a * 0.8})`;
      c.fillStyle = col; [-1024, 0, 1024].forEach((o) => { c.beginPath(); c.ellipse(x + o, y, len, 0.8 + k * 1.8, 0, 0, 7); c.fill(); });
    }
    // crisp pale dashes, like light catching little waves
    for (let i = 0; i < 90; i++) {
      const y = 3 + r() * 250, k = y / 256, x = r() * 1024, len = 6 + r() * 20 * (0.5 + k);
      c.fillStyle = `rgba(235,252,248,${0.22 + r() * 0.35})`; [-1024, 0, 1024].forEach((o) => c.fillRect(x + o, y, len, k > 0.5 ? 2 : 1));
    }
  });
  cv(s, 'mist', 1024, 128, (c) => {
    const r = rng(15);
    for (let i = 0; i < 26; i++) {
      const x = r() * 1024, y = 30 + r() * 70, rad = 60 + r() * 90;
      [-1024, 0, 1024].forEach((o) => { c.save(); c.translate(x + o, y); c.scale(1, 0.4); glow(c, 0, 0, rad, '150,200,195', 0.1); c.restore(); });
    }
  });
  cv(s, 'glint', 90, 230, (c, w, h) => {
    const r = rng(3);
    for (let i = 0; i < 44; i++) { const k = i / 44; c.fillStyle = `rgba(225,245,240,${0.55 * (1 - k)})`; const lw = (8 + r() * 30) * (1 - k * 0.5); c.fillRect(w / 2 - lw / 2 + (r() - 0.5) * 8, i * 5.2, lw, 1.6 + k * 1.5); }
  });

  /* --- layered background scenery --- */
  const farO = { top: '#35616a', bot: '#4a7c7e', side: '#5d9392', lit: 0, haze: 'rgba(100,152,146,.75)' };
  const nearO = { top: '#213f47', bot: '#2c5156', side: '#3d6f76', lit: 0.12, haze: 'rgba(90,140,135,.55)' };
  for (let i = 0; i < 3; i++) cv(s, 'b_skylineFar_' + i, 420, 190, (c, w, h) => skyline(c, w, h, farO, 31 + i));
  for (let i = 0; i < 3; i++) cv(s, 'b_skylineNear_' + i, 380, 150, (c, w, h) => skyline(c, w, h, nearO, 41 + i));
  const farP = { dark: '#2b5057', mid: '#37636a', lite: '#4d8186', rim: '#7db1ad', trunk: '#203c42', haze: 'rgba(100,150,145,.6)' };
  for (let i = 0; i < 3; i++) cv(s, 'b_pinesFar_' + i, 340, 210, (c, w, h) => forest(c, w, h, farP, 51 + i));
  const poleO = { iron: '#1f3a40', wood: '#2c3c40', wood2: '#1c2a2e', wire: 'rgba(10,25,30,.7)' };
  /* the pole pictures have empty padding around them (left 20, top 40) so the glow of the bulb fades out softly instead of being cut off */
  cv(s, 'b_poles_0', 150, 250, (c) => { c.translate(20, 40); lampPole(c, 70, 210, poleO, 3); });
  cv(s, 'b_poles_1', 160, 240, (c, w, h) => utilPole(c, w, h, poleO));
  cv(s, 'b_poles_2', 120, 160, (c) => { c.translate(15, 30); lanternPost(c, 60, 130, poleO); });
  cv(s, 'b_poles_3', 150, 250, (c) => { c.translate(20, 40); lampPole(c, 70, 210, poleO, 13, PINK); });    // pink-light lamp pole
  cv(s, 'b_poles_4', 120, 160, (c) => { c.translate(15, 30); lanternPost(c, 60, 130, poleO, PINK); });     // pink-light lantern post
  const nearT = { dark: '#091a1f', mid: '#12303a', lite: '#1d4650', rim: '#5c9a98', trunk: '#07141a' };
  cv(s, 'b_trees_0', 150, 260, (c, w, h) => pine(c, w / 2, h, h - 6, w * 0.9, nearT, rng(81)));
  cv(s, 'b_trees_1', 170, 250, (c, w, h) => { const r = rng(82); pine(c, w * 0.7, h, h * 0.66, w * 0.62, nearT, r); pine(c, w * 0.36, h, h - 6, w * 0.74, nearT, r); });
  cv(s, 'b_trees_2', 200, 258, (c, w, h) => { const r = rng(83); pine(c, w * 0.3, h, h * 0.72, w * 0.5, nearT, r); pine(c, w * 0.62, h, h - 8, w * 0.52, nearT, r); pine(c, w * 0.88, h, h * 0.6, w * 0.34, nearT, r); });
  [[110, 150], [90, 120], [130, 170]].forEach(([w, h], i) => cv(s, 'b_reeds_' + i, w, h, (c) => reeds(c, w, h, 61 + i)));
  cv(s, 'b_lilies_0', 72, 26, (c, w, h) => lilies(c, w, h, 71, 3));
  cv(s, 'b_lilies_1', 34, 18, (c, w, h) => lilies(c, w, h, 72, 1));

  /* --- decorations that stand on the track (feet at the bottom edge) --- */
  const ironNear = { iron: '#0f1c20' };
  cv(s, 'd_lamp', 140, 210, (c) => { c.translate(20, 40); lampPole(c, 90, 170, ironNear, 5); });   // (the pole stands at 40% of the width, like before)
  cv(s, 'd_lampP', 140, 210, (c) => { c.translate(20, 40); lampPole(c, 90, 170, ironNear, 15, PINK); });   // pink-light lamp that stands on the track
  /* where each bulb is inside its picture: the river paints a wavy glow streak under it */
  Object.assign(LIGHT, {
    b_poles_0: { x: 66, y: 63, r: 44, rgb: YEL.glow },
    b_poles_1: { x: 80, y: 10, r: 22, rgb: '255,80,60' },   // (the wire pole's red light)
    b_poles_2: { x: 55, y: 54, r: 34, rgb: YEL.glow },
    b_poles_3: { x: 66, y: 63, r: 44, rgb: PINK.glow },
    b_poles_4: { x: 55, y: 54, r: 34, rgb: PINK.glow },
    d_lamp: { x: 74, y: 63, r: 44, rgb: YEL.glow },
    d_lampP: { x: 74, y: 63, r: 44, rgb: PINK.glow },
  });
  cv(s, 'd_bush', 96, 56, (c, w, h) => {
    glow(c, w * 0.5, h * 0.7, 46, '150,230,80', 0.16);
    const blobs = [[30, 38, 22], [52, 30, 26], [72, 38, 20], [46, 44, 22], [64, 44, 18]];
    blobs.forEach(([x, y, rad]) => { c.fillStyle = lg(c, 0, y - rad, 0, y + rad, ['#3f8a3c', '#10301f']); c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); });
    c.strokeStyle = 'rgba(190,240,90,.75)'; c.lineWidth = 2; blobs.forEach(([x, y, rad]) => { c.beginPath(); c.arc(x, y, rad, -1.5, 0.1); c.stroke(); });
    brush(c, w, h, 52, 100);
  });
  cv(s, 'd_tent', 112, 72, (c, w, h) => {
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(56, h - 3, 52, 5, 0, 0, 7); c.fill();
    poly(c, [[6, h - 4], [56, 8], [106, h - 4]], lg(c, 6, 0, 106, 0, ['#4d5a1f', '#7b8c34', '#a3b64a']), '#2b3412');
    poly(c, [[44, h - 4], [56, 30], [68, h - 4]], lg(c, 0, 30, 0, h, ['#ffb855', '#7a3b12']));
    poly(c, [[44, h - 4], [56, 30], [56, h - 4]], 'rgba(30,25,8,.55)');
    c.strokeStyle = 'rgba(40,50,15,.85)'; c.lineWidth = 1.5; c.strokeRect(77, 36, 9, 9);
    c.strokeStyle = 'rgba(220,245,140,.6)'; c.beginPath(); c.moveTo(56, 8); c.lineTo(106, h - 4); c.stroke();
    brush(c, w, h, 53, 70);
  });
  cv(s, 'd_stones', 76, 36, (c, w, h) => {
    [[22, 26, 20, 12], [48, 24, 26, 14], [64, 28, 12, 8]].forEach(([x, y, a, b]) => {
      c.fillStyle = lg(c, 0, y - b, 0, y + b, ['#6b7f80', '#2b3a3e']); c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(120,190,70,.8)'; c.beginPath(); c.ellipse(x + 3, y - b + 3, a * 0.7, 3, 0, 0, 7); c.fill();
    });
    brush(c, w, h, 54, 30);
  });
  cv(s, 'd_shroom', 64, 46, (c, w, h) => {
    [[16, 32, 9], [34, 22, 12], [50, 34, 8]].forEach(([x, y, rad]) => {
      glow(c, x, y - 4, rad * 2.6, '90,230,255', 0.32);
      c.fillStyle = '#cfe8e6'; c.fillRect(x - 2, y, 4, h - y - 2);
      c.fillStyle = lg(c, 0, y - rad, 0, y + 4, ['#8ff4ff', '#2a8fb5']); c.beginPath(); c.ellipse(x, y, rad, rad * 0.7, 0, Math.PI, 0); c.fill();
      circ(c, x - rad * 0.3, y - rad * 0.3, 1.6, '#e8ffff');
    });
  });
}

/* ---------------- app state / DOM ---------------- */
const A = { s: 'menu' };
let game;
const sc = () => game.scene.getScene('Game');
const Ctl = { id: null, x: 0, y: 0, used: false, moved: false };
/* the hero always runs by himself; this tiny object only exists so the rest of the code stays simple */
const Mv = { run: 1, dir() { return 1; }, setRun() {}, reset() {} };
const go = (s) => { A.s = s; document.body.dataset.s = s; Ctl.id = null; };
/* life battery: 3 lives = 100%, 2 = 67%, 1 = 33%, 0 = 0% */
const setLife = (n) => {
  const pct = Math.round((clamp(n, 0, MAXL) / MAXL) * 100), b = $('batt');
  b.style.setProperty('--p', pct + '%'); b.classList.toggle('low', pct <= 34); b.setAttribute('aria-label', 'Life ' + pct + '%');
};
let toastT = 0;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }
function menuStats() {
  $('menuStats').innerHTML = `<div class="chip"><i class="coin"></i><b>${Save.d.coins}</b></div><div class="chip">\u2605 Best <b>${Save.d.best}</b></div>`;
}
function muteUI() { document.querySelectorAll('[data-act=mute]').forEach((b) => { b.textContent = Save.d.mute ? '🔇' : '🔊'; }); }
function begin() {
  if (!sc() || !sc().ready) { toast('Loading\u2026'); return; }
  if (!Save.d.how) { Save.d.how = 1; Save.flush(); }
  Snd.play('click'); sc().scene.resume(); sc().start(); go('play');
}
function act(a) {
  switch (a) {
    case 'start': if (!Save.d.how) { go('how'); break; } begin(); break;   // first time: show the instructions before playing
    case 'restart': case 'begin': begin(); break;
    case 'how': go('how'); break;
    case 'pause': if (A.s === 'play') { sc().scene.pause(); go('pause'); Save.flush(); } break;
    case 'resume': if (A.s === 'pause') { sc().scene.resume(); go('play'); } break;
    case 'menu': sc().scene.resume(); sc().toMenu(); go('menu'); menuStats(); break;
    case 'mute': Save.d.mute = !Save.d.mute; Save.flush(); muteUI(); break;
    default: break;
  }
}
let fsTried = false;
function goFullscreen() {
  if (fsTried || document.fullscreenElement) return; fsTried = true;
  try {
    const e = document.documentElement, r = e.requestFullscreen || e.webkitRequestFullscreen; if (!r) return;
    const p = r.call(e, { navigationUI: 'hide' });
    if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) { /* ignore */ } }).catch(() => {});
  } catch (_) { /* ignore */ }
}

/* input actions (buffered for 140 ms inside the scene so they feel forgiving) */
const doJump = () => { if (A.s === 'play') { const s = sc(); s.jb = s.t; } };
const doRoll = () => { if (A.s === 'play') { const s = sc(); s.rb = s.t; } };

function bind() {
  $('ui').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; goFullscreen(); Snd.on(); act(b.dataset.act); });

  // swipe up = jump, swipe down = roll, quick tap = jump (if enabled)
  window.addEventListener('pointerdown', (e) => {
    Snd.on();
    if (e.target.closest && e.target.closest('button')) return;
    e.preventDefault();
    if (Ctl.id === null) { Ctl.id = e.pointerId; Ctl.x = e.clientX; Ctl.y = e.clientY; Ctl.used = false; Ctl.moved = false; }
  }, { passive: false });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== Ctl.id || Ctl.used) return;
    const dx = e.clientX - Ctl.x, dy = e.clientY - Ctl.y;
    if (Math.hypot(dx, dy) > 12) Ctl.moved = true;
    if (Math.abs(dy) >= CONTROLS.swipe && Math.abs(dy) > Math.abs(dx)) { Ctl.used = true; if (dy < 0) doJump(); else doRoll(); }
  });
  const end = (e) => {
    if (e.pointerId !== Ctl.id) return;
    const tap = !Ctl.used && !Ctl.moved && e.type === 'pointerup' && CONTROLS.tapJumps;
    Ctl.id = null; if (tap) doJump();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);

  window.addEventListener('keydown', (e) => {
    Snd.on();
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) act(A.s === 'play' ? 'pause' : 'resume'); e.preventDefault(); return; }
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (!e.repeat) doJump(); }
    else if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); if (!e.repeat) doRoll(); }
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Save.flush(); act('pause'); } });
  window.addEventListener('pagehide', () => Save.flush());
  const mq = matchMedia('(orientation: portrait)');
  const f = () => { if (mq.matches) act('pause'); };
  if (mq.addEventListener) mq.addEventListener('change', f);
}

/* paint one sprite upside-down below the bank (the mirror line is WL) into a 2D canvas whose coordinates are game pixels.
   It copies the sprite's picture, position, size, flip and rotation; `a` = extra opacity. */
function mirror(g, s, a) {
  const f = s.frame; if (!f || !s.visible) return;
  const im = f.source && f.source.image, al = s.alpha * a; if (!im || al < 0.01) return;
  g.globalAlpha = al;
  g.save(); g.translate(0, 2 * WL); g.scale(1, -1); g.translate(s.x, s.y); if (s.rotation) g.rotate(s.rotation); g.scale(s.scaleX, s.scaleY);
  if (s.flipX) { const cx = (0.5 - s.originX) * f.width; g.translate(cx, 0); g.scale(-1, 1); g.translate(-cx, 0); }
  g.drawImage(im, f.cutX, f.cutY, f.cutWidth, f.cutHeight, -s.originX * f.width, -s.originY * f.height, f.width, f.height);
  g.restore();
}

/* ---------------- the game scene ---------------- */
class Game extends Phaser.Scene {
  constructor() { super('Game'); this.t = 0; }

  preload() {
    this.load.on('loaderror', (f) => console.warn('[assets] could not load "' + f.key + '" - using built-in art'));
    Object.entries(ASSETS).forEach(([k, p]) => { if (p) this.load.image(k, ASSET_DIR + p); });
    if (HERO_SHEET.file === 'builtin') {   // the embedded sheet: turn the base64 text into a blob URL the loader can read
      try {
        const bin = atob(HERO_SHEET_DATA), u8 = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        this.load.image('hero_sheet', URL.createObjectURL(new Blob([u8], { type: 'image/png' })));
      } catch (e) { console.warn('[hero] could not read the embedded sheet', e); }
    } else if (HERO_SHEET.file) this.load.image('hero_sheet', ASSET_DIR + HERO_SHEET.file);
    Object.entries(SCENERY).forEach(([kind, d]) => d.files.forEach((f, i) => { if (f) this.load.image('sc_' + kind + '_' + i, ASSET_DIR + f); }));
  }

  create() {
    // keys whose image loaded successfully replace the built-in art automatically
    this.custom = new Set(Object.keys(ASSETS).filter((k) => ASSETS[k] && this.textures.exists(k)));
    makeTextures(this);
    this.decos = DECOS.concat(this.custom.has('fire') ? ['fire', 'fire'] : []);
    this.buildPoses();
    if (this.custom.has('coin')) { document.documentElement.style.setProperty('--coin-img', `url(${ASSET_DIR + ASSETS.coin})`); document.body.classList.add('coin-img'); }

    /* ----- sky, moon, stars, moonbeams ----- */
    this.add.image(0, 0, this.custom.has('sky_night') ? 'sky_night' : 'skyg').setOrigin(0).setDisplaySize(W, H).setDepth(-100);
    this.stars = this.add.image(0, 0, 'stars').setOrigin(0).setDepth(-99);
    this.tweens.add({ targets: this.stars, alpha: { from: 0.65, to: 1 }, yoyo: true, repeat: -1, duration: 2400 });
    const mx = W * 0.7;
    this.add.image(mx, 95, 'moon').setDepth(-97);
    this.rays = this.add.image(0, 0, 'rays').setOrigin(0).setDepth(-64).setBlendMode('ADD').setAlpha(0.7);
    this.tweens.add({ targets: this.rays, alpha: { from: 0.45, to: 0.85 }, yoyo: true, repeat: -1, duration: 4200, ease: 'Sine.easeInOut' });

    /* ----- the river (starts at the far shoreline, reflections are drawn on top of it) ----- */
    this.add.image(0, FAR, 'waterg').setOrigin(0).setDisplaySize(W, H - FAR).setDepth(-98);
    this.ridge = this.add.tileSprite(0, FAR - 256, W, 256, 'ridge').setOrigin(0).setDepth(-93);
    /* (the reflection of the far mountains is painted into the river reflection, see drawReflection) */

    /* ----- haze bands that separate the layers (atmospheric perspective) ----- */
    [[-88, FAR - 120, 130, 0.5], [-82, FAR - 90, 110, 0.4], [-66, FAR - 60, 100, 0.35], [4.4, FAR - 50, 130, 0.5]]
      .forEach(([d, y, h, a]) => this.add.image(0, y, 'fog').setOrigin(0).setDisplaySize(W, h).setDepth(d).setAlpha(a));
    this.mist1 = this.add.tileSprite(0, FAR - 110, W, 128, 'mist').setOrigin(0).setDepth(-84).setAlpha(0.5);
    this.mist2 = this.add.tileSprite(0, FAR - 70, W, 128, 'mist').setOrigin(0).setDepth(4.35).setAlpha(0.32);

    this.buildScenery();
    this.setupGround();

    /* ----- water surface: depth fade of the reflections, ripples, moon glitter ----- */
    this.add.image(0, FAR, 'wfade').setOrigin(0).setDisplaySize(W, H - FAR).setDepth(4.5);
    this.rip = this.add.tileSprite(0, FAR, W, H - FAR, 'ripples').setOrigin(0).setDepth(4.6).setAlpha(0.8);
    this.glint = this.add.image(mx, WL + 8, 'glint').setOrigin(0.5, 0).setDepth(4.65).setBlendMode('ADD').setAlpha(0.45);

    /* ----- the river reflection: one small canvas that is repainted every frame (see drawReflection) ----- */
    this.rw = Math.ceil(W * RQ); this.rh = Math.ceil((H - WL) * RQ);
    this.rscratch = document.createElement('canvas'); this.rscratch.width = this.rw; this.rscratch.height = this.rh;
    this.rg = this.rscratch.getContext('2d');
    this.rtex = this.textures.createCanvas('river_refl', this.rw, this.rh); this.rf = this.rtex.getContext();
    this.rimg = this.add.image(0, WL, 'river_refl').setOrigin(0).setDisplaySize(W, H - WL).setDepth(4.2);
    this.ridgeSrc = this.textures.get('ridge_r').getSourceImage();
    this.rfade = this.rg.createLinearGradient(0, WL, 0, H);   // reflections fade out with distance from the bank
    [[0, 1], [0.35, 0.82], [1, 0.3]].forEach(([k, a]) => this.rfade.addColorStop(k, `rgba(0,0,0,${a})`));

    /* ----- fireflies ----- */
    this.ff = range(0, 27).map((i) => ({ spr: this.add.image(0, 0, 'ff').setBlendMode('ADD').setDepth(i % 3 ? 12 : -61), bx: rnd(0, W + 80), by: rnd(170, 420), ph: rnd(0, 6.28), sp: rnd(0.6, 1.4), f: rnd(0.3, 1.2), sc: rnd(0.26, 0.58) }));

    const emit = (tint) => this.add.particles(0, 0, 'spark', { emitting: false, lifespan: 380, speed: { min: 50, max: 180 }, angle: { min: 0, max: 360 }, scale: { start: 0.5, end: 0 }, alpha: { start: 1, end: 0 }, gravityY: 380, tint, blendMode: 'ADD' }).setDepth(18);
    this.gold = emit(0xffd54a); this.red = emit(0xff6a5a);
    this.wat = this.add.particles(0, 0, 'spark', { emitting: false, lifespan: 650, speed: { min: 60, max: 200 }, angle: { min: 230, max: 310 }, scale: { start: 0.5, end: 0 }, alpha: { start: 0.9, end: 0 }, gravityY: 520, tint: 0x9fe6ff, blendMode: 'ADD' }).setDepth(18);
    this.dust = this.add.particles(0, 0, 'spark', { emitting: false, lifespan: 320, speedX: { min: -110, max: -40 }, speedY: { min: -50, max: -10 }, scale: { start: 0.4, end: 0 }, alpha: { start: 0.7, end: 0 }, tint: 0xd8f0e8, blendMode: 'ADD' }).setDepth(9);
    this.hs = this.add.image(SX, FLOOR, 'hero_run_0').setOrigin(0.5, 0.97).setDepth(10);
    this.hc = {};
    this.reset();
    this.ready = true;
  }

  /* ---- hero poses: from HERO_SHEET, or old single images, or the built-in hero ----
     frame format: [textureKey, frameName, scale, anchorY] */
  buildPoses() {
    const T = this.textures, S = HERO_SHEET, P = {}, HSC = SIZE.hero / 100;
    this.sheetMode = false;
    if (S.file && T.exists('hero_sheet')) {
      const tex = T.get('hero_sheet'), im = tex.getSourceImage(), n = S.cols * S.rows;
      const cw = Math.floor(im.width / S.cols), ch = Math.floor(im.height / S.rows), sc0 = S.height / ch;
      for (let i = 0; i < n; i++) tex.add('f' + i, 0, (i % S.cols) * cw, Math.floor(i / S.cols) * ch, cw, ch);
      Object.entries(S.poses).forEach(([name, d]) => {
        const fr = (d.frames || []).filter((i) => i >= 0 && i < n);
        const ay = S.autoFeet ? feetAnchor(im, S, cw, ch, fr) : S.anchorY;   // where the soles are inside a cell (0..1)
        if (fr.length) P[name] = { f: fr.map((i) => ['hero_sheet', 'f' + i, sc0, ay]), fps: d.fps || 12, spin: !!d.spin, k: d.spin ? 0.62 : 1 };
      });
      if (P.run) this.sheetMode = true; else console.warn('[hero] HERO_SHEET has no valid "run" frames - using other hero art');
    }
    if (!this.sheetMode) {
      Object.keys(P).forEach((k) => delete P[k]);
      const one = (k) => [k, undefined, SIZE.hero / T.get(k).getSourceImage().height, 1];
      const bi = (k) => (this.custom.has(k) ? one(k) : [k, undefined, HSC, 0.97]);
      const rk = [...this.custom].filter((k) => /^hero_run_\d+$/.test(k)).sort((a, b) => a.split('_')[2] - b.split('_')[2]);
      if (rk.length) {
        P.run = { f: rk.map(one), fps: 12 };
        ['jump', 'fall', 'hurt', 'idle'].forEach((n) => { if (this.custom.has('hero_' + n)) P[n] = { f: [one('hero_' + n)], fps: 12 }; });
      } else {
        P.run = { f: range(0, 5).map((i) => bi('hero_run_' + i)), fps: 12 };
        ['jump', 'fall', 'hurt', 'idle'].forEach((n) => { P[n] = { f: [bi('hero_' + n)], fps: 12 }; });
        P.roll = { f: [['hero_roll', undefined, HSC, 0.5]], fps: 12, spin: true, k: 1 };
      }
    }
    P.idle = P.idle || { f: [P.run.f[0]], fps: 1 };   // standing still
    P.jump = P.jump || P.run; P.fall = P.fall || P.jump; P.hurt = P.hurt || P.fall;
    if (!P.roll) P.roll = { ...P.jump, f: [P.jump.f[0]], spin: true, k: 0.62 };
    this.poses = P;
  }

  /* ---- ground: a thin bank (grass top + soil) built from tiles; your own ground image is used if provided ---- */
  setupGround() {
    let cvs = null, tx = 0, tw = 0, tp = 0;
    if (this.custom.has('ground')) {
      try {
        cvs = slabFrom(this.textures.get('ground').getSourceImage(), 128);
        tx = Math.round(cvs.width * GROUND.cap); tw = Math.min(cvs.width - tx, Math.max(8, Math.round(cvs.width * GROUND.tile))); tp = Math.max(4, Math.round(cvs.height * GROUND.topFrac));
      } catch (e) { console.warn('[ground] could not use ground image - using built-in bank', e); cvs = null; }
    }
    if (!cvs) { cvs = procBank(); tx = 0; tw = cvs.width; tp = TOP_H; }
    const tex = this.textures.addCanvas('groundTex', cvs);
    tex.add('gT', 0, tx, 0, tw, tp);
    tex.add('gS', 0, tx, tp, tw, cvs.height - tp);
    this.gp = []; this.sp = []; this.gl = [];
  }

  base(key) { return this.custom.has(key) && SIZE[key] ? SIZE[key] / this.textures.get(key).getSourceImage().width : (PROC[key] || 1); }

  reset() {
    (this.objs || []).forEach((o) => this.hideObj(o));
    Object.assign(this, { objs: [], pits: [], segs: [{ a: -3000, b: Infinity, n: 0, f: FLOOR }], dist: 0, hy: FLOOR, vy: 0, prevY: FLOOR, lvl: FLOOR, ground: true, coy: 0.09, jb: 0, rb: 0, falling: false, dead: false,
      lives: MAXL, runCoins: 0, bonus: 0, combo: 0, lastC: -9e3, inv: 0, hurt: 0, sq: 0, af: 0, rot: 0, nx: 700, speed: BASE_SPEED, maxD: 0, face: 1, lastDist: 0,
      rollUntil: 0, rollReady: 0, dive: false, pn: '', cf: null, splashed: false });
    this.hs.setRotation(0); setLife(MAXL); this.clearScenery();
  }
  start() {
    this.reset();
    const hb = $('hb'); hb.classList.add('on'); setTimeout(() => hb.classList.remove('on'), 3600);
  }
  toMenu() { this.reset(); }

  /* ---- level generation: endless, flat ground slabs with gaps, always jumpable ---- */
  addO(k, wx, wy, tex, org, refl) {
    const o = { k, wx, wy, tex, o0: org || [0.5, 0.5], refl: !!refl, b: this.base(tex), spr: null, rs: null };
    this.objs.push(o); return o;
  }
  /* every object is remembered for the whole run (so you can walk all the way back to the start),
     but its pictures only exist while it is near the screen */
  showObj(o) {
    if (o.spr) return;
    const sy = o.sy || o.b;
    o.spr = this.add.image(0, 0, o.tex).setDepth(o.k === 'coin' ? 8 : o.k === 'deco' ? 5.5 : 6).setOrigin(...o.o0).setScale(o.b, sy);
    if (o.tint) o.spr.setTint(o.tint);
  }
  hideObj(o) { if (o.spr) { o.spr.destroy(); o.spr = null; } if (o.rs) { o.rs.destroy(); o.rs = null; } }
  arc(cx, n, gap, h, f = FLOOR) {
    for (let i = 0; i < n; i++) { const u = (i / (n - 1)) * 2 - 1, x = cx + u * ((n - 1) / 2) * gap; this.addO('coin', x, f - 26 - h * (1 - u * u), 'coin'); }
  }
  /* mostly the ground keeps its height; now and then (30%) a slab sits higher or lower */
  nextFloor(f, force) {
    if (!force && Math.random() > 0.3) return f;
    let d = ri(STEP[0], STEP[1]) * (Math.random() < 0.5 ? -1 : 1);
    if (f + d < FLOOR_MIN || f + d > FLOOR_MAX) d = -d;
    return clamp(f + d, FLOOR_MIN, FLOOR_MAX);
  }
  addPipe(x, f, i) {
    const ph = PIPE_H[i], o = this.addO('pipe', x, f - ph, 'pipe', [0.5, 0], true); o.f = f;
    o.sy = (ph + 10) / this.textures.get('pipe').getSourceImage().height;
    return o;
  }
  addDeco(x, f, dk) {
    const o = this.addO('deco', x, f + 1, dk === 'fire' ? 'fire' : 'd_' + dk, dk === 'lamp' || dk === 'lampP' ? [0.4, 1] : [0.5, 1], true); o.dk = dk; return o;
  }
  gen() {
    const seg = this.segs[this.segs.length - 1], d = Math.min(1, this.maxD / 10000), r = Math.random(), f = seg.f;
    let x = Math.round(this.nx / 16) * 16, w = 80;
    const close = () => { const n = Math.max(2, Math.ceil((x - seg.a) / TILE)); x = seg.a + n * TILE; seg.b = x; seg.n = n; };
    if (r < 0.22) { // a gap: the river shows through; the slab after it may sit higher or lower
      close();
      const eff = rnd(0.34, 0.6 + 0.2 * d) * AIR * BASE_SPEED, nf = this.nextFloor(f);   // gap width relative to what one jump can clear
      w = Math.max(60, Math.round((eff + 2 * PIT_M) / 8) * 8);
      seg.gn = true; this.pits.push({ x, w }); this.segs.push({ a: x + w, b: Infinity, n: 0, f: nf, gp: true });
      this.arc(x + w / 2, 7, 22, 70, Math.min(f, nf)); w += 24;
    } else if (r < 0.32) { // a step: the ground jumps up or down, no gap
      close(); const nf = this.nextFloor(f, true);
      this.segs.push({ a: x, b: Infinity, n: 0, f: nf }); this.arc(x, 5, 22, 44, Math.min(f, nf)); w = 120;
    } else if (r < 0.5 && this.custom.has('pipe')) { // your pipe: stand on it, or a two-pipe staircase
      const i = ri(0, 2), ph = PIPE_H[i];
      this.addPipe(x, f, i);
      if (Math.random() > 0.72) { const j = Math.min(2, i + 1); this.addPipe(x + 90, f, j); this.arc(x + 45, 4, 26, PIPE_H[j] + 30, f); w = 170; }
      else { this.arc(x, 5, 22, ph + 20, f); w = 80; }
    } else if (r < 0.5) { // (no pipe image given: a coin arc instead)
      this.arc(x + 60, 7, 22, 50, f); w = 160;
    } else if (r < 0.64 && this.custom.has('foe')) {   // enemies only exist when you gave a foe image
      const fo = this.addO('foe', x, 0, 'foe', [0.5, 1], true); fo.f = f; fo.lo = seg.a + 20; this.arc(x + 14, 3, 24, 26, f);
    } else if (r < 0.76 && this.custom.has('box')) {   // mystery boxes only exist when you gave a box image
      const n = ri(1, 3), hi = this.lives < MAXL && Math.random() < 0.5 ? ri(0, n - 1) : -1;
      for (let i = 0; i < n; i++) { const o = this.addO('box', x + i * 34, f - 84, 'box', [0.5, 1]); o.c = i === hi ? 'h' : 'c'; }
      w = n * 34 + 40;
    } else if (r < 0.88) { // a coin trail along the ground
      for (let i = 0; i < 8; i++) this.addO('coin', x + i * 24, f - 20, 'coin');
      w = 220;
    } else { this.arc(x + 100, 9, 22, 46, f); w = 220; }
    // decorations on the track (tents, campfires, lamps, glowing bushes...). They are mirrored in the river.
    if (Math.random() < 0.55) {
      const dx = x - rnd(70, 130);
      if (dx > seg.a + 24) this.addDeco(dx, f, this.decos[ri(0, this.decos.length - 1)]);
    }
    this.nx = x + w + 250 - d * 70 + rnd(0, 130);
  }

  /* ---- gameplay events ---- */
  pop(x, y, s, col = '#fff') {
    const t = this.add.text(x, y, s, { fontFamily: 'Georgia,serif', fontSize: '20px', fontStyle: 'bold', color: col, stroke: '#06141b', strokeThickness: 4 }).setOrigin(0.5).setDepth(30);
    this.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: 750, onComplete: () => t.destroy() });
  }
  getCoin(o) {
    o.rm = true; o.spr.setVisible(false); this.runCoins++; Save.d.coins++;
    this.combo = this.t - this.lastC < 700 ? Math.min(this.combo + 1, 7) : 0; this.lastC = this.t;
    this.bonus += 10; Snd.play('coin', this.combo); this.gold.emitParticleAt(o.spr.x, o.spr.y, 5);
  }
  bump(o) {
    o.used = true; this.vy = 90; Snd.play('bonk');
    if (this.custom.has('box_used')) { o.tex = 'box_used'; o.b = this.base('box_used'); o.spr.setTexture('box_used'); o.spr.setScale(o.b); } else { o.tint = 0x777777; o.spr.setTint(o.tint); }
    this.tweens.add({ targets: o, wy: o.wy - 8, yoyo: true, duration: 90 });
    const x = o.spr.x, y = o.wy - 40;
    if (o.c === 'h' && this.lives < MAXL) { this.lives++; setLife(this.lives); this.pop(x, y, '+1 life', '#a6ee63'); Snd.play('up'); }
    else { this.runCoins += 5; Save.d.coins += 5; this.bonus += 50; this.pop(x, y, '+5 coins', '#ffe066'); Snd.play('up'); }
    this.gold.emitParticleAt(x, y + 24, 14);
  }
  stomp(o) {
    o.dead = true; this.vy = -420; this.ground = false; this.dive = false; this.bonus += 100;
    Snd.play('stomp'); this.pop(o.spr.x, o.spr.y - 40, '+100', '#fff'); this.gold.emitParticleAt(o.spr.x, o.spr.y - 12, 8);
    this.tweens.add({ targets: o.spr, scaleY: 0.15 * o.b, duration: 120, onComplete: () => { o.rm = true; } });
  }
  hit() {
    if (this.dead || this.falling || this.t < this.inv) return;
    this.lives--; setLife(this.lives); this.inv = this.t + 1600; this.hurt = this.t + 500; this.vy = -330; this.ground = false; this.rollUntil = 0; this.dive = false;
    this.cameras.main.shake(160, 0.008); this.red.emitParticleAt(SX, this.hy - 26, 10);
    if (this.lives <= 0) { this.dead = true; this.vy = -400; Snd.play('over'); this.time.delayedCall(1100, () => this.over()); } else Snd.play('hurt');
  }
  fall() {
    this.falling = false; this.splashed = false; this.lives--; setLife(this.lives); this.cameras.main.shake(160, 0.008); this.rollUntil = 0; this.dive = false;
    if (this.lives <= 0) { this.dead = true; this.hy = H + 200; this.vy = 0; Snd.play('over'); this.time.delayedCall(300, () => this.over()); return; }
    Snd.play('hurt');
    const pit = this.pits.filter((p) => p.x <= this.dist).pop() || this.pits[0];
    this.dist = this.face < 0 ? pit.x + pit.w + 140 : Math.max(0, pit.x - 140); this.maxD = Math.max(this.maxD, this.dist);   // back onto the side you came from
    { const f0 = this.floorAt(this.dist); this.hy = this.lvl = f0 === null ? FLOOR : f0; }
    this.vy = 0; this.ground = true; this.inv = this.t + 1500; this.cameras.main.flash(250, 200, 235, 235);
  }
  /* the hero dropped into the river: splash + expanding ripple ring */
  splash() {
    Snd.play('splash'); this.wat.emitParticleAt(SX, WL + 6, 18);
    const e = this.add.ellipse(SX, WL + 12, 10, 4).setStrokeStyle(2, 0xbff3ff, 0.8).setDepth(15);
    this.tweens.add({ targets: e, scaleX: 8, scaleY: 6, alpha: 0, duration: 700, onComplete: () => e.destroy() });
  }
  over() {
    if (A.s !== 'play') return;
    const sc2 = this.score, d = Save.d, nb = sc2 > d.best; if (nb) d.best = sc2; Save.flush();
    $('oScore').textContent = 'Score ' + sc2; $('oBest').textContent = nb ? '\u2605 New best! \u2605' : 'Best ' + d.best; $('oCoins').textContent = this.runCoins + ' coins this run';
    go('over');
  }

  doJump(v) {
    this.vy = v; this.ground = false; this.coy = 0; this.jb = 0; this.sq = -1; this.rollUntil = 0; this.dive = false;
    Snd.play('jump'); this.dust.emitParticleAt(SX - 6, this.hy, 3);
  }
  startRoll() { this.rollUntil = this.t + ROLL_MS; this.rollReady = this.rollUntil + 180; Snd.play('roll'); this.dust.emitParticleAt(SX - 8, this.hy, 4); }
  doRoll() {
    if (this.ground) { if (this.t >= this.rollReady && this.t >= this.rollUntil) this.startRoll(); }
    else { this.vy = Math.max(this.vy, DIVE_V); this.dive = true; Snd.play('roll'); }   // swipe down in the air: dive, roll on landing
  }

  /* ---- main loop ---- */
  update(_, delta) {
    const dt = Math.min(delta, 40) / 1000, play = A.s === 'play', t = (this.t += dt * 1000);
    if (play) { while (this.nx < this.maxD + W + 300) this.gen(); }
    const can = play && !this.dead && !this.falling;

    // endless run: the hero runs forward by himself, a little faster the further he gets
    const dir = can ? 1 : 0;
    this.speed = speedAt(this.maxD);
    if (dir) {
      this.face = 1;
      let nd = this.dist + this.speed * dt;
      const f2 = this.floorAt(nd);
      if (f2 !== null && this.hy > f2 + 8) nd = this.dist;   // a higher slab is a wall: jump onto it
      else for (const o of this.objs) if (o.k === 'pipe' && !o.rm && Math.abs(o.wx - nd) < 24 && Math.abs(o.wx - nd) < Math.abs(o.wx - this.dist) && this.hy > o.wy + 4) { nd = this.dist; break; }
      this.dist = nd; if (nd > this.maxD) this.maxD = nd;
    }
    const moving = dir !== 0; this.lastDist = this.dist;
    const px = this.dist, fl = this.floorAt(px);

    // input (single jump only - no double jump)
    this.coy = this.ground ? 0.09 : Math.max(0, this.coy - dt);
    if (can && this.jb && t - this.jb < 140 && this.coy > 0) this.doJump(-JV);
    if (can && this.rb && t - this.rb < 140) { this.rb = 0; this.doRoll(); }
    const rolling = can && this.ground && t < this.rollUntil, hh = rolling ? ROLL_H : HERO_H;

    // physics + collisions
    let floor = fl === null ? 1e9 : fl;
    const pv = this.prevY = this.hy; this.vy += GRAV * dt; this.hy += this.vy * dt;
    if (can) {
      for (const o of this.objs) {
        if (o.rm) continue;
        const dx = Math.abs(o.wx - px);
        if (dx < 80 && !o.spr) this.showObj(o);
        if (o.k === 'coin') { if (dx < 20 && Math.abs(o.wy - (this.hy - 26)) < 30) this.getCoin(o); }
        else if (o.k === 'pipe') { if (dx < 24) { if (pv <= o.wy + 8 && this.vy >= 0) floor = Math.min(floor, o.wy); } }
        else if (o.k === 'box') { if (!o.used && dx < 22 && this.vy < 0 && this.hy - hh <= o.wy && pv - hh > o.wy) this.bump(o); }
        else if (o.k === 'foe' && !o.dead && dx < 24) { if (this.vy > 0 && this.hy < o.f - 12) this.stomp(o); else if (this.hy > o.f - 20) this.hit(); }
      }
    }
    if (!this.dead && !this.falling) {
      if (this.vy >= 0 && this.hy >= floor) {
        if (!this.ground) {
          if (this.vy > 220) { this.sq = 1; this.dust.emitParticleAt(SX, this.hy, 5); }
          if (this.dive) { this.dive = false; if (t >= this.rollReady) this.startRoll(); }
        }
        this.hy = floor; this.vy = 0; this.ground = true; this.lvl = floor;
      } else this.ground = false;
      if (fl === null && this.hy > FLOOR_MAX + 6) { this.falling = true; Snd.play('hurt'); }
    }
    if (this.falling && !this.splashed && this.hy > WL) { this.splashed = true; this.splash(); }
    if (this.falling && this.hy > H + 70) this.fall();

    // hero sprite
    let name = this.ground && !rolling && !moving ? 'idle' : 'run';
    if (this.dead || t < this.hurt) name = 'hurt';
    else if (this.falling) name = 'fall';
    else if (!this.ground) name = this.dive ? 'roll' : (this.vy < -100 ? 'jump' : 'fall');
    else if (rolling) name = 'roll';
    const p = this.poses[name];
    if (name !== this.pn) { this.pn = name; this.af = 0; }
    this.af += dt * p.fps * (name === 'run' ? clamp(this.speed / BASE_SPEED, 1, 1.6) : 1);   // legs go faster as the speed rises
    const fr = p.f[Math.floor(this.af) % p.f.length];
    if (fr !== this.cf) { this.cf = fr; this.hs.setTexture(fr[0], fr[1]); }
    let rot = 0;
    if (this.dead) rot = (this.rot += dt * 6); else if (p.spin) rot = (this.rot += dt * 18 * this.face); else this.rot = 0;
    this.sq *= 1 - Math.min(1, dt * 14);
    const bs = fr[2] * (p.k || 1), sx = bs * (1 + this.sq * 0.16), sy = bs * (1 - this.sq * 0.16), hy2 = p.spin ? this.hy - ROLL_R : this.hy + FEET_SINK;
    const ox = this.sheetMode && !p.spin ? HERO_SHEET.anchorX : 0.5, oy = p.spin ? 0.5 : fr[3], fx = (this.sheetMode && !!HERO_SHEET.flipX) !== (this.face < 0);   // facing left when walking back
    const inWater = this.hy > WL - 2, al = t < this.inv && !this.dead && Math.floor(t / 80) % 2 ? 0.4 : 1;
    this.hs.setOrigin(ox, oy).setFlipX(fx).setScale(sx, sy).setPosition(SX, hy2).setRotation(rot).setAlpha(inWater ? 0.6 : al);
    this.hIn = inWater;   // (the hero's reflection is painted by drawReflection, unless he is in the water)

    // world objects
    const winL = px - SX - 200, winR = px - SX + W + 200;
    for (const o of this.objs) {
      if (o.wx < winL || o.wx > winR) { if (o.spr) this.hideObj(o); continue; }
      if (!o.spr) this.showObj(o);
      const s = o.spr; s.x = o.wx - px + SX;
      if (o.k === 'coin') { s.y = o.wy + Math.sin(t * 0.004 + o.wx) * 2; s.scaleX = o.b * (0.2 + 0.8 * Math.abs(Math.cos(t * 0.006 + o.wx * 0.01))); }
      else if (o.k === 'foe') { if (!o.dead) { o.wx = Math.max(o.lo, o.wx - 30 * dt); s.y = o.f + 1; s.scaleY = o.b * (1 + Math.sin(t * 0.012) * 0.05); s.setFlipX(Math.floor(t / 200) % 2 === 0); } }
      else if (o.k === 'deco') { s.y = o.wy; if (o.dk === 'fire') s.scaleY = o.b * (1 + Math.sin(t * 0.02 + o.wx) * 0.05); }
      else s.y = o.wy;
    }
    this.objs = this.objs.filter((o) => { if (o.rm) { this.hideObj(o); return false; } return true; });

    // parallax: every layer moves at its own speed (far = slow, near = fast)
    this.ridge.tilePositionX = px * 0.03;
    this.mist1.tilePositionX = px * 0.08 + t * 0.008; this.mist2.tilePositionX = px * 0.4 + t * 0.014;
    this.rip.tilePositionX = px * 0.95 + t * 0.012; this.rip.tilePositionY = Math.sin(t * 0.001) * 3;
    this.glint.setAlpha(0.35 + 0.15 * Math.sin(t * 0.003)).setScale(1 + 0.08 * Math.sin(t * 0.002), 1);
    this.sceneryUpdate(px, t);
    this.drawGround();
    this.drawReflection(px, t);
    const m = W + 80;
    for (const q of this.ff) {
      q.spr.setPosition(((((q.bx - px * q.f) % m) + m) % m) - 40 + Math.sin(t * 0.0012 * q.sp + q.ph) * 14, q.by + Math.sin(t * 0.0009 * q.sp + q.ph * 2) * 10)
        .setAlpha(0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 0.003 * q.sp + q.ph))).setScale(q.sc);
    }

    this.score = Math.floor(this.maxD / 12) + this.bonus;
    const hc = this.hc; if (hc.s !== this.score) { hc.s = this.score; $('sc').textContent = this.score; }
    if (hc.c !== this.runCoins) { hc.c = this.runCoins; $('cn').textContent = this.runCoins; }
  }

  /* ---- walkable height at x (null = gap). Where two slabs touch (a step) the higher one wins ---- */
  floorAt(x) {
    let f = null;
    for (const s of this.segs) {   // next to a gap you may stand PIT_M px past the slab edge (forgiving)
      const lo = s.gp ? s.a - PIT_M : s.a, hi = s.gn ? s.b + PIT_M : s.b;
      if (x >= lo && x <= hi && (f === null || s.f < f)) f = s.f;
    }
    return f;
  }
  /* lower slabs are drawn a little darker, so stacked ledges look 3D */
  gTint(f) { const v = Math.round(255 * (0.8 + (0.2 * (FLOOR_MAX - f)) / (FLOOR_MAX - FLOOR_MIN))); return (v << 16) | (v << 8) | v; }

  /* ---- background scenery: random mix of painted (or your own) images in parallax layers, each mirrored in the river ---- */
  buildScenery() {
    this.pool = {};
    Object.entries(SCENERY).forEach(([kind, d]) => {
      const ks = d.files.map((_, i) => 'sc_' + kind + '_' + i).filter((k) => this.textures.exists(k));
      this.pool[kind] = ks.length ? { keys: ks, custom: true } : { keys: range(0, BUILTIN[kind] - 1).map((i) => 'b_' + kind + '_' + i), custom: false };
    });
    this.lay = LAYERS.map((L) => ({ L, cx: 0, list: [], last: '', on: Object.keys(L.kinds).some((k) => this.pool[k].keys.length > 0) }));
  }
  clearScenery() {
    (this.lay || []).forEach((S) => { S.list.forEach((o) => { if (o.spr) o.spr.destroy(); if (o.rs) o.rs.destroy(); }); S.list = []; S.cx = -300; });
  }
  pickKind(kinds) {   // only kinds that have at least one picture (built-in or yours)
    const ks = Object.entries(kinds).filter(([k]) => this.pool[k].keys.length > 0);
    let r = Math.random() * ks.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of ks) { if ((r -= w) < 0) return k; }
    return ks[0][0];
  }
  sceneryUpdate(px, t) {
    for (const S of this.lay) {
      if (!S.on) continue;
      const L = S.L, off = px * L.f;
      while (S.cx < off + W + 500) this.spawnScenery(S);
      for (const o of S.list) {   // scenery is remembered for the whole run; its pictures exist only near the screen
        const x = o.lx - off;
        if (x + o.w < -200 || x > W + 200) { if (o.spr) { o.spr.destroy(); o.spr = null; } if (o.rs) { o.rs.destroy(); o.rs = null; } continue; }
        if (!o.spr) {
          o.spr = this.add.image(0, o.y, o.key).setOrigin(0, 1).setScale(o.sc).setFlipX(o.fl).setDepth(L.depth);
        }
        o.spr.x = x;
      }
    }
  }
  spawnScenery(S) {
    const L = S.L, kind = this.pickKind(L.kinds), P = this.pool[kind];
    let key = P.keys[ri(0, P.keys.length - 1)];
    if (P.keys.length > 1 && key === S.last) key = P.keys[(P.keys.indexOf(key) + 1) % P.keys.length];
    if (kind === 'poles' && !P.custom) {   // mostly yellow-light poles, now and then a pink-light one
      const pink = Math.random() < PINK_SHARE, pool = P.keys.filter((k) => PINK_POLES.includes(k) === pink && k !== S.last);
      if (pool.length) key = pool[ri(0, pool.length - 1)];
    }
    S.last = key;
    const src = this.textures.get(key).getSourceImage(), z = L.sc ? rnd(L.sc[0], L.sc[1]) : rnd(0.92, 1.08), sc = (P.custom ? SCENERY[kind].h / src.height : 1) * z, w = src.width * sc;
    const y = Array.isArray(L.y) ? rnd(L.y[0], L.y[1]) : L.y, fl = Math.random() < 0.5;
    S.list.push({ key, lx: S.cx, y, sc, w, fl, spr: null, rs: null }); S.cx += w + rnd(L.gap[0], L.gap[1]);   // its reflection is painted by drawReflection while it is on screen
  }

  /* flat slabs of ground: grass top + soil strip per 96px tile (alternately mirrored), each slab at its own height.
     Between slabs there is NOTHING drawn, so the river, the far shore and the reflections show through the gap. */
  drawGround() {
    const px = this.dist, vl = px - SX - 30, vr = px - SX + W + 30, ops = [], sh = [];
    for (const s of this.segs) {
      if (s.b < vl || s.a > vr) continue;
      const i0 = Math.max(0, Math.floor((vl - s.a) / TILE)), i1 = Math.floor((vr - s.a) / TILE), last = s.b === Infinity ? i1 : Math.min(s.n - 1, i1);
      for (let i = i0; i <= last; i++) ops.push([s.a + i * TILE, (i & 1) === 1, s.f]);
      sh.push([Math.max(s.a, vl), Math.min(s.b, vr), s.f]);
    }
    const pool = this.gp;
    ops.forEach(([x, flip, f], i) => {
      const a = pool[2 * i] || (pool[2 * i] = this.add.image(0, 0, 'groundTex', 'gT').setOrigin(0, 0)), b = pool[2 * i + 1] || (pool[2 * i + 1] = this.add.image(0, 0, 'groundTex', 'gS').setOrigin(0, 0));
      const y = f - GROUND.grass, tint = this.gTint(f), dp = 5 + (FLOOR_MAX - f) / 200, xx = x - px + SX - 0.5;
      a.setFlipX(flip).setPosition(xx, y).setDisplaySize(TILE + 1, TOP_H).setDepth(dp).setTint(tint).setVisible(true);
      b.setFlipX(flip).setPosition(xx, y + TOP_H).setDisplaySize(TILE + 1, Math.max(2, WL - (y + TOP_H))).setDepth(dp).setTint(tint).setVisible(true);
    });
    for (let i = ops.length * 2; i < pool.length; i++) pool[i].setVisible(false);
    // soft shadow the bank throws on the water
    const sp = this.sp;
    sh.forEach(([x0, x1], i) => {
      const im = sp[i] || (sp[i] = this.add.image(0, 0, 'shade2').setOrigin(0, 0).setDepth(4.95));
      im.setPosition(x0 - px + SX, WL).setDisplaySize(Math.max(1, x1 - x0), 20).setVisible(true);
    });
    for (let i = sh.length; i < sp.length; i++) sp[i].setVisible(false);
    this.gl = sh.map(([x0, x1, f]) => [x0 - px + SX, x1 - px + SX, f]);   // visible ground slabs on screen (for the grass glow in the river)
  }

  /* ---- THE RIVER REFLECTION ----
     1) everything standing on the bank (far mountains, scenery, the ground slabs + grass, lamps, decorations, the hero) is
        painted upside-down about the bank's bottom edge (WL) into a small scratch canvas,
     2) it gets a cool tint and fades with distance; lamp bulbs add a soft glowing streak (yellow or pink),
     3) the scratch canvas is copied row by row into the river texture, every row pushed a little sideways by moving sine waves
        that grow stronger further from the bank, so the reflection looks like it lies on rippling water, not in a mirror. */
  drawReflection(px, t) {
    const g = this.rg, w = this.rw, h = this.rh, RH = H - WL;
    g.setTransform(RQ, 0, 0, RQ, 0, -WL * RQ);   // from now on we draw in game pixels: y = WL is the top edge of the river canvas
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, WL, W, RH);

    g.globalAlpha = 0.32;   // far mountains
    for (let x = -((px * 0.03) % 2048); x < W; x += 2048) g.drawImage(this.ridgeSrc, x, FAR);
    for (const S of this.lay) {   // scenery layers, back to front
      if (!S.on || !S.L.refl) continue;
      const a = Math.min(0.92, S.L.refl * RALPHA);
      for (const o of S.list) if (o.spr) mirror(g, o.spr, a);
    }
    for (let i = 0; i < this.gp.length; i++) if (this.gp[i].visible) mirror(g, this.gp[i], 0.9);   // the ground bank + its grass
    for (const o of this.objs) if (o.refl && o.spr) mirror(g, o.spr, 0.88);                         // lamps, tents, bushes...
    if (!this.hIn) mirror(g, this.hs, 0.9);                                                          // the hero

    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(110,190,200,.12)'; g.fillRect(0, WL, W, RH);    // cool tint
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = this.rfade; g.fillRect(0, WL, W, RH);              // fade with depth

    g.globalCompositeOperation = 'lighter';
    for (const [x0, x1, f] of this.gl) {   // the glowing grass edge, reflected
      const y = 2 * WL - f + 2, gr = g.createLinearGradient(0, y, 0, y + 9);
      gr.addColorStop(0, 'rgba(190,240,90,.5)'); gr.addColorStop(1, 'rgba(190,240,90,0)');
      g.fillStyle = gr; g.fillRect(x0, y, x1 - x0, 9);
    }
    for (const S of this.lay) if (S.on && S.L.refl) for (const o of S.list) if (o.spr && LIGHT[o.key]) this.lampGlow(g, o.spr, LIGHT[o.key], t);
    for (const o of this.objs) if (o.refl && o.spr && LIGHT[o.tex]) this.lampGlow(g, o.spr, LIGHT[o.tex], t);

    // copy row by row with the waves
    const f = this.rf; f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const amp = (0.45 + (y / h) * 3) * WAVE, off = (Math.sin(y * 0.62 + t * 0.0024) + 0.65 * Math.sin(y * 0.27 - t * 0.0016 + px * 0.004)) * amp;
      f.globalAlpha = 0.84 + 0.16 * Math.sin(y * 1.9 + t * 0.005);   // light and dark bands, like shimmering water
      f.drawImage(this.rscratch, 0, y, w, 1, off, y, w, 1);
    }
    f.globalAlpha = 1; this.rtex.refresh();
  }
  /* soft glowing streak in the river under a lamp bulb (drawn into the reflection, so it ripples too) */
  lampGlow(g, s, L, t) {
    const f = s.frame, lx = s.flipX ? f.width - L.x : L.x;
    const wx = s.x + (lx - s.originX * f.width) * s.scaleX, wy = s.y + (L.y - s.originY * f.height) * s.scaleY;
    const my = 2 * WL - wy, r = L.r * Math.abs(s.scaleX) * 1.15;
    if (wx < -r || wx > W + r || my > H + r * 2.3) return;
    const a = (0.9 + 0.1 * Math.sin(t * 0.004 + L.x)) * (1 - 0.3 * clamp((my - WL) / (H - WL), 0, 1));
    g.save(); g.translate(wx, my); g.scale(1, 2.3);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, `rgba(${L.rgb},${a})`); gr.addColorStop(0.35, `rgba(${L.rgb},${a * 0.38})`); gr.addColorStop(1, `rgba(${L.rgb},0)`);
    g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  }
}

/* ---------------- startup ---------------- */
function boot() {
  Save.load(); Save.d.mute = false; bind(); muteUI(); menuStats(); setLife(MAXL);   // (there is no sound button any more, so sound is always on)
  game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', width: W, height: H, backgroundColor: '#0a1822', banner: false,
    scale: { mode: Phaser.Scale.ENVELOP, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, powerPreference: 'high-performance' },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    scene: [Game],
  });
}
/* the hero sprite sheet (6 x 3 cells, 295 px each), embedded so the game needs no image files */
const HERO_SHEET_DATA = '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';

boot();
})();
