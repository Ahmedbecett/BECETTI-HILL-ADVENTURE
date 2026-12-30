/**
 * BECETTI icon authoring helper.
 *
 * Most of Assets/Icons/* come from the licensed icon pack, but a couple of
 * glyphs the game asks for have no pack equivalent (the "World Traveler"
 * achievement uses a globe). Run `node tools/make-icon.mjs` to (re)draw those in
 * the same ~40 px flat-with-dark-outline style as the rest of the set.
 */
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';

const W = 40, H = 42, S = 4;                            // glyph box + supersampling
const OUT = [26, 40, 54];                               // dark outline
const OCEAN = [70, 150, 212];
const OCEAN_LO = [45, 110, 168];
const LAND = [82, 178, 86];
const LAND_LO = [56, 132, 60];
const GRID = [30, 74, 110];
const HILITE = [196, 230, 248];
const CX = 20, CY = 20, R = 17;

const LANDS = [
  [-8.4, -5.0, 6.6, 4.4, -0.35], [4.6, 0.6, 5.8, 4.0, 0.45],
  [8.6, -8.2, 3.8, 2.6, 0.2], [-3.4, 8.4, 4.8, 2.8, 0.85],
];

/** colour + alpha at one point of the glyph (unit space, origin = top-left). */
function sample(px, py) {
  const dx = px - CX, dy = py - CY;
  const d = Math.hypot(dx, dy);
  const lon = dx / R, lat = dy / R;

  // plinth the globe sits on, echoing the trophy/star glyphs
  if (py > 38.6 && py < 41.2) {
    const inPad = Math.abs(dx) < 8.6;
    if (py < 39.2 || !inPad) return inPad || py < 39.2 ? [OUT, band(py, 38.6, 41.2)] : [OUT, 0];
    return [[126, 146, 166], 1];
  }
  if (d > R + 1.1) return [OUT, 0];
  if (d > R - 1.0) return [OUT, 1];                     // rim outline

  let col = lat > 0.22 ? OCEAN_LO : OCEAN;
  for (const [bx, by, rx, ry, rot] of LANDS) {
    const u = dx - bx, v = dy - by;
    const su = u * Math.cos(rot) + v * Math.sin(rot);
    const sv = -u * Math.sin(rot) + v * Math.cos(rot);
    if ((su / rx) ** 2 + (sv / ry) ** 2 < 1) { col = lat > 0.22 ? LAND_LO : LAND; break; }
  }
  // graticule: meridians bend with the sphere, parallels stay horizontal
  const mer = Math.abs(Math.asin(Math.max(-1, Math.min(1, lon))) % 0.62) < 0.085;
  const par = Math.abs(Math.asin(Math.max(-1, Math.min(1, lat))) % 0.62) < 0.075;
  const shrink = Math.hypot(lon, lat);
  if ((mer || par) && shrink < 0.95) col = GRID;
  if (Math.hypot(lon + 0.44, lat + 0.46) < 0.26) col = HILITE;
  if (d > R - 2.0 && shrink > 0.86) col = col.map((c, i) => Math.round(c * 0.82 + OCEAN_LO[i] * 0.18));
  return [col, 1];
}
const band = (v, a, b) => (v >= a && v <= b ? 1 : 0);

function icon() {
  const png = new PNG({ width: W, height: H });
  for (let oy = 0; oy < H; oy++) {
    for (let ox = 0; ox < W; ox++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const [c, al] = sample(ox + (sx + 0.5) / S, oy + (sy + 0.5) / S);
          r += c[0] * al; g += c[1] * al; b += c[2] * al; a += al;
        }
      }
      const n = S * S, i = (W * oy + ox) << 2;
      if (a < 0.02) { png.data[i + 3] = 0; continue; }
      png.data[i] = Math.round(r / a);
      png.data[i + 1] = Math.round(g / a);
      png.data[i + 2] = Math.round(b / a);
      png.data[i + 3] = Math.round((a / n) * 255);
    }
  }
  return png;
}

if (!existsSync('Assets/Icons')) mkdirSync('Assets/Icons', { recursive: true });
writeFileSync('Assets/Icons/globe.png', PNG.sync.write(icon()));
console.log('Icons/globe.png');
