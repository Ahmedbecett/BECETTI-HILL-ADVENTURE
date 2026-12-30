/**
 * BECETTI stage map previews — offline, no GPU.
 *
 * Draws each stage's actual driving line so the track design can be reviewed
 * without a browser: a plan view of the winding road (with its graded width,
 * verges and star milestones) above an elevation profile of the same line
 * (hills, crests and the built-in ramps).
 *
 *   node tools/render-stage-map.mjs [worldId] [stageIndex]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import './dom-stub.mjs';
const THREE = await import('three');
globalThis.THREE = THREE;
const { Terrain } = await import('../src/terrain.js');
const { WORLDS, stageList, QUALITY_PRESETS, MAX_STAGE } = await import('../src/data.js');

const W = 1100, H = 620;
const PLAN = { y0: 26, y1: 280 };      // plan view band
const PROF = { y0: 330, y1: 585 };      // elevation profile band
const MARGIN = 54;

function canvas() {
  const png = new PNG({ width: W, height: H });
  return png;
}
function px(png, x, y, rgb, a = 255) {
  const [r, g, b] = rgb;
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (W * y + x) << 2;
  const t = a / 255;
  png.data[i] = Math.round(png.data[i] * (1 - t) + r * t);
  png.data[i + 1] = Math.round(png.data[i + 1] * (1 - t) + g * t);
  png.data[i + 2] = Math.round(png.data[i + 2] * (1 - t) + b * t);
  png.data[i + 3] = 255;
}
function bg(png, top, bottom) {
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const c = top.map((v, i) => Math.round(v * (1 - t) + bottom[i] * t));
    for (let x = 0; x < W; x++) px(png, x, y, c);
  }
}
function disc(png, cx, cy, r, color, a = 255) {
  if (!color) color = [255, 255, 255];
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (Math.hypot(x - cx, y - cy) <= r) px(png, x, y, color, a);
    }
  }
}
function line(png, x0, y0, x1, y1, color, thick = 2) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(png, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thick / 2, color);
  }
}
/** 5x7 bitmap-ish text so the maps need no fonts. */
const GLYPHS = {
  '0': '01110,10001,10011,10101,11001,10001,01110', '1': '00100,01100,00100,00100,00100,00100,01110',
  '2': '01110,10001,00001,00010,00100,01000,11111', '3': '11111,00010,00100,00010,00001,10001,01110',
  '4': '00010,00110,01010,10010,11111,00010,00010', '5': '11111,10000,11110,00001,00001,10001,01110',
  '6': '00110,01000,10000,11110,10001,10001,01110', '7': '11111,00001,00010,00100,01000,01000,01000',
  '8': '01110,10001,10001,01110,10001,10001,01110', '9': '01110,10001,10001,01111,00001,00010,01100',
  'M': '10001,11011,10101,10101,10001,10001,10001', 'E': '11111,10000,10000,11110,10000,10000,11111',
  'T': '11111,00100,00100,00100,00100,00100,00100', 'S': '01111,10000,10000,01110,00001,00001,11110',
  'A': '01110,10001,10001,11111,10001,10001,10001', 'R': '11110,10001,10001,11110,10100,10010,10001',
  'O': '01110,10001,10001,10001,10001,10001,01110', 'K': '10001,10010,10100,11000,10100,10010,10001',
  'H': '10001,10001,10001,11111,10001,10001,10001', 'I': '11111,00100,00100,00100,00100,00100,11111',
  'L': '10000,10000,10000,10000,10000,10000,11111', 'P': '11110,10001,10001,11110,10000,10000,10000',
  'F': '11111,10000,10000,11110,10000,10000,10000', 'G': '01110,10001,10000,10111,10001,10001,01110',
  ' ': '00000,00000,00000,00000,00000,00000,00000',
  '.': '00000,00000,00000,00000,00000,00000,00100', '-': '00000,00000,00000,11111,00000,00000,00000',
  ':': '00000,00100,00000,00000,00100,00000,00000', '/': '00001,00010,00010,00100,01000,01000,10000',
  'B': '11110,10001,10001,11110,10001,10001,11110', 'U': '10001,10001,10001,10001,10001,10001,11111',
  'D': '11100,10010,10001,10001,10001,10010,11100', 'N': '10001,11001,10101,10011,10001,10001,10001',
  'Y': '10001,10001,01010,00100,00100,00100,00100', 'X': '10001,10001,01010,00100,01010,10001,10001',
  'C': '01110,10001,10000,10000,10000,10001,01110',
  'V': '10001,10001,10001,10001,10001,01010,00100', 'J': '00010,00010,00010,00010,00010,10010,01100',
  'W': '10001,10001,10001,10101,10101,11011,10001', 'Q': '01110,10001,10001,10001,10101,01110,00011',
  'Z': '11111,00001,00010,00100,01000,10000,11111', '(': '00010,00100,01000,01000,01000,00100,00010',
  ')': '01000,00100,00010,00010,00010,00100,01000', '=': '00000,00000,11111,00000,11111,00000,00000',
  '+': '00000,00100,00100,11111,00100,00100,00000',
};
function text(png, str, x, y, color = [236, 244, 250], scale = 1) {
  let cx = x;
  for (const ch of String(str).toUpperCase()) {
    const g = GLYPHS[ch] || GLYPHS[' '];
    const rows = g.split(',');
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (rows[r] && rows[r][c] === '1') {
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) px(png, cx + c * scale + dx, y + r * scale + dy, color);
          }
        }
      }
    }
    cx += 6 * scale;
  }
  return cx;
}
function star(png, cx, cy, r, color) {
  for (let a = 0; a < 5; a++) {
    const a0 = (a / 5) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((a + 2) / 5) * Math.PI * 2 - Math.PI / 2;
    line(png, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, color, 2);
  }
}

function drawStage(world, stageIdx) {
  const w = WORLDS.find((x) => x.id === world) || WORLDS[0];
  const stage = stageList(w.id)[stageIdx] || stageList(w.id)[0];
  const t = new Terrain(w, stage, QUALITY_PRESETS[0]);
  const png = canvas();
  bg(png, w.sky.top.map((v) => v * 0.35), [10, 16, 24]);

  const d = stage.distance;
  const sx = (x) => MARGIN + (x / d) * (W - MARGIN * 2);
  let hMin = Infinity, hMax = -Infinity, maxC = 0;
  const samples = [];
  for (let x = 0; x <= d; x += 2) {
    const c = t.roadCenterAt(x);
    const h = t.heightAt(x, c);
    samples.push([x, c, h]);
    hMin = Math.min(hMin, h); hMax = Math.max(hMax, h); maxC = Math.max(maxC, Math.abs(c));
  }
  const zSpan = Math.max(14, maxC * 2.6);
  const pz = (z) => (PLAN.y0 + PLAN.y1) / 2 + (z / zSpan) * (PLAN.y1 - PLAN.y0) * 0.5;
  const ph = (h) => PROF.y1 - ((h - hMin) / Math.max(1, hMax - hMin)) * (PROF.y1 - PROF.y0);

  // ---- plan view: graded road corridor drawn from its real half-width
  const half = t.roadHalf, shoulder = t.shoulder;
  const zScale = (PLAN.y1 - PLAN.y0) * 0.5 / zSpan;
  const colGrass = w.palette.base.map((v) => v * 0.55);
  for (let x = 0; x <= d; x += 2) {
    const c = t.roadCenterAt(x);
    for (let z = -zSpan; z <= zSpan; z += 0.35) {
      const dz = Math.abs(z - c);
      const yy = pz(z);
      const xx = sx(x);
      if (dz < half) px(png, xx, yy, w.palette.dirt.map((v) => v * 0.9));
      else if (dz < shoulder) px(png, xx, yy, w.palette.dirt.map((v) => v * 0.62));
      else if (dz < shoulder + 6) px(png, xx, yy, colGrass);
    }
  }
  // centre line + edges
  let prev = null;
  for (const [x, c] of samples) {
    const p = [sx(x), pz(c)];
    if (prev) line(png, prev[0], prev[1], p[0], p[1], [255, 224, 150], 1);
    prev = p;
  }
  text(png, `PLAN VIEW - ROAD WIDTH ${(half * 2).toFixed(1)} M, VERGE ${(shoulder - half).toFixed(1)} M`, MARGIN, PLAN.y0 - 16, [180, 200, 214]);
  text(png, `${w.name} / ${stage.name}`, MARGIN, PLAN.y0 + 4, [255, 236, 190], 2);

  // ---- elevation profile with the road ramps isolated
  const base = hMin;
  for (let x = 0; x <= d; x += 1) {
    const c = t.roadCenterAt(x);
    const h = t.heightAt(x, c);
    const feat = t.roadFeaturesAt(x);
    const y0 = ph(base), y1 = ph(h);
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
      px(png, sx(x), y, w.palette.base.map((v) => v * 0.42));
    }
    px(png, sx(x), y1 - 1, w.palette.patch);
    px(png, sx(x), y1 - 2, w.palette.patch);
    if (Math.abs(feat) > 0.05) {
      const yf = ph(h - feat);
      for (const y of [yf - 1, yf, yf + 1]) px(png, sx(x), y, [255, 120, 60]);
    }
  }
  text(png, `ELEVATION PROFILE  ${Math.round(hMin)} M TO ${Math.round(hMax)} M  (CLIMB ${Math.round(hMax - hMin)} M) - ORANGE = BUILT-IN RAMPS`, MARGIN, PROF.y0 - 20, [180, 200, 214]);
  text(png, `LENGTH ${d} M  HILLINESS ${stage.hilliness.toFixed(2)}  RAMPS x${stage.ramps.toFixed(2)}  FUEL x${stage.fuelCans}`, MARGIN, PROF.y1 + 8, [150, 172, 190]);

  // star milestones on both views
  stage.stars.forEach((mark, i) => {
    const c = t.roadCenterAt(mark);
    const h = t.heightAt(mark, c);
    star(png, sx(mark), pz(c), 9, [255, 210, 92]);
    line(png, sx(mark), PROF.y0 - 6, sx(mark), PROF.y1, [255, 210, 92, 90], 1);
    text(png, `${i + 1}`, sx(mark) - 3, PROF.y0 - 18, [255, 210, 92], 2);
    void h;
  });
  // start / finish
  disc(png, sx(0), pz(t.roadCenterAt(0)), 6, [90, 220, 140]);
  text(png, 'START', sx(0) + 10, pz(t.roadCenterAt(0)) - 4, [120, 235, 160]);
  text(png, 'FINISH', sx(d) - 60, pz(t.roadCenterAt(d)) - 4, [255, 120, 110]);
  text(png, `5 STARS AT ${stage.stars.join(' / ')} M`, W - 470, PROF.y0 - 20, [255, 210, 92]);

  writeFileSync(`previews/map_${w.id}_s${stage.index}.png`, PNG.sync.write(png));
  t.dispose();
  console.log(`map_${w.id}_s${stage.index}.png`);
}

if (!existsSync('previews')) mkdirSync('previews', { recursive: true });
const args = process.argv.slice(2);
if (args[0] === '--all') {
  for (const w of WORLDS) drawStage(w.id, MAX_STAGE - 1);
} else if (args.length >= 1) {
  drawStage(args[0], (parseInt(args[1] || '1', 10) || 1) - 1);
} else {
  drawStage('greenhills', 0);
  drawStage('rock', 4);
  drawStage('plateau', 4);
  drawStage('snow', 2);
}
