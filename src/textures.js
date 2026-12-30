/**
 * Procedural PBR texture factory — BECETTI original textures.
 * Pure JS (no canvas) so the same generator runs in Node at build time and
 * in the browser. Output is raw RGBA; tools/generate-assets.mjs encodes PNGs.
 */
import { fbm2, ridge2, valueNoise2, clamp, lerp, smoothstep, hash2 } from './util.js';

export function createImage(size) {
  return { size, data: new Uint8Array(size * size * 4) };
}

export function setPixel(img, x, y, r, g, b, a = 255) {
  const i = (y * img.size + x) * 4;
  img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
}

/** fn(u, v, x, y) -> [r,g,b,a] 0..255 */
export function genTexture(size, fn) {
  const img = createImage(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const c = fn(u, v, x, y);
      setPixel(img, x, y, c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]);
    }
  }
  return img;
}

export function heightToNormal(img, strength = 2.0) {
  const s = img.size;
  const out = createImage(s);
  const h = (x, y) => {
    const i = (((y + s) % s) * s + ((x + s) % s)) * 4;
    return (img.data[i] * 0.299 + img.data[i + 1] * 0.587 + img.data[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      setPixel(out, x, y,
        ((-dx / len) * 0.5 + 0.5) * 255,
        ((dy / len) * 0.5 + 0.5) * 255,
        (1 / len) * 0.5 * 255 + 127,
        255);
    }
  }
  return out;
}

export function grayscaleToRoughness(img, min = 0.35, max = 0.95) {
  const s = img.size;
  const out = createImage(s);
  for (let i = 0; i < s * s; i++) {
    const l = img.data[i * 4] / 255;
    const v = (min + l * (max - min)) * 255;
    out.data[i * 4] = v; out.data[i * 4 + 1] = v; out.data[i * 4 + 2] = v; out.data[i * 4 + 3] = 255;
  }
  return out;
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const addNoise = (c, n, amt) => [c[0] + (n - 0.5) * amt, c[1] + (n - 0.5) * amt, c[2] + (n - 0.5) * amt];

/** Terrain surface set for a world palette. */
export function terrainTextures(palette) {
  const size = 512;
  const { base, patch, rock, dirt, snow } = palette;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n1 = fbm2(u * 8, v * 8, 5);
    const n2 = fbm2(u * 26 + 11, v * 26 + 7, 4);
    const n3 = fbm2(u * 60 + 31, v * 60 + 17, 3);
    let c = mix(base, patch, smoothstep(0.35, 0.7, n1));
    c = mix(c, rock, smoothstep(0.55, 0.85, fbm2(u * 4 + 3, v * 4 + 9, 4)));
    c = mix(c, dirt, smoothstep(0.45, 0.75, fbm2(u * 6 + 21, v * 6 + 5, 4)));
    if (snow) c = mix(c, snow, smoothstep(0.6, 0.9, fbm2(u * 5 + 41, v * 5 + 23, 4)));
    const grain = valueNoise2(u * 180, v * 180);
    c = addNoise(c, grain, 26);
    c = addNoise(c, n3, 14);
    const h = n1 * 0.6 + n2 * 0.3 + n3 * 0.1;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  const normal = heightToNormal(height, 2.4);
  const rough = grayscaleToRoughness(height, palette.roughMin ?? 0.55, palette.roughMax ?? 0.95);
  return { albedo, normal, rough };
}

export function rockTextures() {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 10, v * 10, 6);
    const strata = Math.sin(v * 26 + fbm2(u * 4, v * 4, 3) * 5) * 0.5 + 0.5;
    let c = mix([74, 70, 66], [150, 144, 138], n);
    c = mix(c, [104, 96, 88], strata * 0.35);
    const crack = smoothstep(0.48, 0.5, Math.abs(fbm2(u * 14 + 7, v * 14 + 2, 4) - 0.5));
    c = mix(c, [40, 38, 36], crack * 0.55);
    c = addNoise(c, valueNoise2(u * 200, v * 200), 30);
    const h = n * 0.7 + strata * 0.2 + (1 - crack) * 0.1;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 3.0), rough: grayscaleToRoughness(height, 0.5, 0.95) };
}

export function barkTextures() {
  const size = 256;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const ridge = Math.abs(Math.sin(u * 40 + fbm2(u * 6, v * 3, 4) * 8));
    const n = fbm2(u * 8, v * 12, 5);
    let c = mix([62, 48, 36], [120, 98, 74], ridge * 0.6 + n * 0.4);
    c = addNoise(c, valueNoise2(u * 160, v * 160), 22);
    const h = ridge * 0.6 + n * 0.4;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 2.6), rough: grayscaleToRoughness(height, 0.6, 0.95) };
}

export function leafTexture(color = [64, 128, 52], size = 256) {
  return genTexture(size, (u, v) => {
    const n = fbm2(u * 6, v * 6, 4);
    const vein = smoothstep(0.03, 0.0, Math.abs(u - 0.5)) * 0.5 +
      smoothstep(0.02, 0.0, Math.abs(v - 0.5)) * 0.3;
    const holes = fbm2(u * 9 + 5, v * 9 + 2, 4) > 0.62 ? 0.35 : 1;
    let c = mix(color, scale(color, 0.55), n * 0.7);
    c = mix(c, scale(color, 1.4), vein);
    c = scale(c, holes);
    const a = fbm2(u * 7 + 9, v * 7 + 3, 4) > 0.42 ? 255 : 220;
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), a];
  });
}

export function grassBladeTexture(size = 128) {
  return genTexture(size, (u, v) => {
    const blade = Math.abs(u - 0.5) * 2;
    const a = smoothstep(1.0, 0.15, blade);
    const tip = smoothstep(0.95, 1.0, v);
    const grad = lerp(0.45, 1.15, v);
    const c = [44 * grad, 96 * grad, 34 * grad];
    return [c[0], c[1], c[2], a * (1 - tip * 0.6) * 255];
  });
}

export function tireTreadTextures() {
  const size = 256;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const tread = Math.abs(Math.sin(u * 22 + Math.sin(v * 6) * 1.4));
    const n = fbm2(u * 14, v * 14, 4);
    let c = mix([26, 26, 28], [52, 52, 54], tread * 0.8 + n * 0.2);
    c = addNoise(c, valueNoise2(u * 120, v * 120), 14);
    const h = tread * 0.8 + n * 0.2;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 3.2), rough: grayscaleToRoughness(height, 0.7, 0.98) };
}

export function paintTexture(baseColor = [196, 32, 38], size = 256) {
  return genTexture(size, (u, v) => {
    const n = fbm2(u * 12, v * 12, 4);
    const scratch = smoothstep(0.012, 0.0, Math.abs(fbm2(u * 8 + 2, v * 40 + 6, 3) - 0.5)) * 0.25;
    const c = addNoise(baseColor, n, 10);
    const m = 1 + scratch;
    return [clamp(c[0] * m, 0, 255), clamp(c[1] * m, 0, 255), clamp(c[2] * m, 0, 255), 255];
  });
}

export function metalTextures(base = [168, 172, 178], size = 256) {
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 20, v * 4, 4);
    const brushed = Math.sin(v * 240) * 0.03;
    const c = addNoise(base, n, 16);
    const m = 1 + brushed;
    const h = n * 0.7 + 0.15;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0] * m, 0, 255), clamp(c[1] * m, 0, 255), clamp(c[2] * m, 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 0.8), rough: grayscaleToRoughness(height, 0.18, 0.45) };
}

export function glassTexture(size = 128) {
  return genTexture(size, (u, v) => {
    const n = fbm2(u * 4, v * 4, 3);
    const c = lerp(28, 58, n);
    return [c, c + 6, c + 10, 200];
  });
}

export function woodTextures(base = [140, 100, 62], size = 256) {
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const ring = Math.sin((u * 12 + fbm2(u * 3, v * 8, 3) * 3) * Math.PI) * 0.5 + 0.5;
    const n = fbm2(u * 6, v * 14, 4);
    let c = mix(scale(base, 0.75), scale(base, 1.2), ring * 0.5 + n * 0.5);
    c = addNoise(c, valueNoise2(u * 140, v * 140), 12);
    const h = ring * 0.5 + n * 0.5;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 1.8), rough: grayscaleToRoughness(height, 0.5, 0.85) };
}

/** Soft radial sprite (dust / glow / smoke). */
export function radialSprite(size = 128, inner = 0.0, hardness = 1.0, color = [255, 255, 255]) {
  return genTexture(size, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const d = Math.sqrt(dx * dx + dy * dy) * 2;
    const a = Math.pow(clamp(1 - (d - inner) / (1 - inner), 0, 1), hardness);
    return [color[0], color[1], color[2], a * 255];
  });
}

export function cloudTexture(size = 256) {
  return genTexture(size, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const falloff = clamp(1 - Math.sqrt(dx * dx + dy * dy) * 2.1, 0, 1);
    const n = fbm2(u * 5, v * 5, 5);
    const a = clamp((falloff * 0.7 + n * 0.5 - 0.25) * 1.6, 0, 1);
    const shade = lerp(235, 255, n);
    return [shade, shade, shade, a * 255];
  });
}

export function snowflakeTexture(size = 64) {
  return genTexture(size, (u, v) => {
    const dx = Math.abs(u - 0.5), dy = Math.abs(v - 0.5);
    const d = Math.max(dx, dy) * 2;
    const a = Math.pow(clamp(1 - d, 0, 1), 1.4);
    return [255, 255, 255, a * 255];
  });
}

export function rainTexture(w = 16, h = 64) {
  const img = createImage(1);
  img.size = w;
  const out = { size: w, h, data: new Uint8Array(w * h * 4) };
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const a = Math.sin(v * Math.PI) * 190;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out.data[i] = 210; out.data[i + 1] = 225; out.data[i + 2] = 245; out.data[i + 3] = a;
    }
  }
  return out;
}

export function flowerTexture(petal = [226, 92, 140], size = 128) {
  return genTexture(size, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const ang = Math.atan2(dy, dx);
    const petals = Math.pow(Math.abs(Math.sin(ang * 3)), 0.6);
    const a = clamp(1 - (r - petals * 0.85) * 6, 0, 1);
    const c = mix(petal, [255, 226, 120], clamp(1 - r * 1.6, 0, 1));
    return [c[0], c[1], c[2], a * 255];
  });
}

export function coinTexture(size = 128) {
  return genTexture(size, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const ring = smoothstep(0.95, 0.85, r) - smoothstep(0.62, 0.55, r);
    const inner = smoothstep(0.58, 0.5, r);
    const c = mix([214, 158, 32], [255, 226, 110], ring * 0.8 + inner * 0.5);
    const a = r < 0.98 ? 255 : 0;
    return [c[0], c[1], c[2], a];
  });
}

export function skyGradientTexture(size = 64, top = [86, 148, 214], bottom = [198, 222, 240]) {
  return genTexture(size, (u, v) => {
    const c = mix(bottom, top, Math.pow(v, 0.7));
    return [c[0], c[1], c[2], 255];
  });
}

export function carbonTexture(size = 128) {
  return genTexture(size, (u, v) => {
    const weave = (Math.sin(u * 60) * Math.sin(v * 60)) * 0.5 + 0.5;
    const c = lerp(16, 44, weave);
    return [c, c, c + 4, 255];
  });
}

export function mudTextures() {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 9, v * 9, 5);
    const puddle = smoothstep(0.62, 0.8, fbm2(u * 5 + 13, v * 5 + 29, 4));
    let c = mix([96, 74, 52], [150, 122, 88], n);
    c = mix(c, [58, 46, 36], puddle);
    c = addNoise(c, valueNoise2(u * 190, v * 190), 20);
    const h = n * 0.8 + puddle * 0.2;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 1.6), rough: grayscaleToRoughness(height, 0.25, 0.8) };
}

export function sandTextures() {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 12, v * 12, 5);
    const ripple = Math.sin(v * 90 + fbm2(u * 6, v * 6, 3) * 6) * 0.5 + 0.5;
    let c = mix([206, 178, 128], [236, 214, 168], n * 0.7 + ripple * 0.3);
    c = addNoise(c, valueNoise2(u * 200, v * 200), 18);
    const h = n * 0.6 + ripple * 0.4;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 1.4), rough: grayscaleToRoughness(height, 0.6, 0.95) };
}

export function snowTextures() {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 10, v * 10, 5);
    const sparkle = valueNoise2(u * 240, v * 240) > 0.93 ? 20 : 0;
    let c = mix([222, 230, 240], [250, 252, 255], n);
    c = addNoise(c, valueNoise2(u * 200, v * 200), 10 + sparkle);
    const h = n;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 0.9), rough: grayscaleToRoughness(height, 0.25, 0.6) };
}

export function lavaTextures() {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 7, v * 7, 5);
    const cracks = smoothstep(0.48, 0.52, Math.abs(fbm2(u * 9 + 4, v * 9 + 15, 4) - 0.5));
    let c = mix([34, 30, 30], [72, 62, 58], n);
    const glow = Math.pow(1 - cracks, 2.2);
    c = mix(c, [255, 96, 20], glow);
    c = mix(c, [255, 190, 60], Math.pow(glow, 2.5));
    const h = n * 0.6 + glow * 0.4;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 2.2), rough: grayscaleToRoughness(height, 0.4, 0.9) };
}

export function grassGroundTextures(palette) {
  const size = 512;
  const height = createImage(size);
  const albedo = genTexture(size, (u, v) => {
    const n = fbm2(u * 14, v * 14, 5);
    const n2 = fbm2(u * 40 + 7, v * 40 + 3, 4);
    let c = mix(palette.base, palette.patch, n);
    c = addNoise(c, n2, 34);
    c = addNoise(c, valueNoise2(u * 220, v * 220), 18);
    const h = n * 0.7 + n2 * 0.3;
    setPixel(height, Math.floor(u * size), Math.floor(v * size), h * 255, h * 255, h * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 1.8), rough: grayscaleToRoughness(height, 0.6, 0.95) };
}

/**
 * Graded single-track road surface (Hill Climb Racing style dirt/gravel lane).
 * u runs across the road (0 = left verge, 1 = right verge), v along the drive
 * direction, so the two compacted wheel ruts are vertical stripes that tile
 * seamlessly down the road.
 */
export function roadTextures(size = 512) {
  const height = createImage(size);
  const rutA = 0.3, rutB = 0.7;
  const rut = (u) => Math.exp(-(((u - rutA) / 0.085) ** 2)) + Math.exp(-(((u - rutB) / 0.085) ** 2));
  const albedo = genTexture(size, (u, v) => {
    const grain = fbm2(u * 26, v * 26, 5);
    const coarse = fbm2(u * 7 + 3.1, v * 5.5 + 1.7, 4);
    let c = mix([126, 110, 88], [176, 156, 124], grain * 0.65 + coarse * 0.35);
    // compacted wheel tracks: darker and slightly greyer
    const r = rut(u);
    c = mix(c, [104, 92, 76], Math.min(1, r * 0.85));
    // loose gravel stones
    const stone = valueNoise2(u * 150, v * 150);
    const stoneMask = smoothstep(0.78, 0.95, stone);
    c = mix(c, [206, 198, 184], stoneMask * 0.55);
    const pebble = smoothstep(0.9, 0.99, valueNoise2(u * 62 + 21, v * 62 + 7));
    c = mix(c, [72, 64, 54], pebble * 0.5);
    // potholes / soft patches
    const patch = smoothstep(0.68, 0.88, fbm2(u * 4.5 + 41, v * 3.2 + 17, 4));
    c = mix(c, [82, 68, 52], patch * 0.55);
    // verges creep in at the edges: gravel grades into dirt and grass flecks
    const edge = smoothstep(0.86, 0.99, Math.abs(u * 2 - 1));
    c = mix(c, [96, 92, 66], edge * 0.7);
    const tuft = smoothstep(0.62, 0.9, fbm2(u * 34 + 5, v * 34 + 9, 3));
    c = mix(c, [78, 104, 58], edge * tuft * 0.8);
    c = addNoise(c, valueNoise2(u * 260, v * 260), 14);
    const h = grain * 0.55 + coarse * 0.2 - r * 0.35 - patch * 0.25 + stoneMask * 0.3 + pebble * 0.25 + edge * 0.12;
    const hh = clamp(h, 0, 1);
    setPixel(height, Math.floor(u * size), Math.floor(v * size), hh * 255, hh * 255, hh * 255, 255);
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), 255];
  });
  return { albedo, normal: heightToNormal(height, 2.2), rough: grayscaleToRoughness(height, 0.72, 0.99) };
}

/** Soft vehicle contact shadow (RGBA, used as a blended decal under the car). */
export function shadowBlobTexture(size = 128) {
  return genTexture(size, (u, v) => {
    const dx = (u - 0.5) * 2, dy = (v - 0.5) * 2;
    const d = Math.hypot(dx, dy);
    const core = clamp(1 - Math.pow(clamp(d / 0.94, 0, 1), 2.4), 0, 1);
    const grain = valueNoise2(u * 24 + 3, v * 24 + 7) * 0.1;
    const a = clamp(core - grain, 0, 1);
    return [26, 24, 22, Math.round(a * 235)];
  });
}
