/**
 * BECETTI asset generator — writes the full Assets/ library:
 *   Terrain PBR sets, material PBR textures, GLB 3D models, WAV sound effects & music.
 * Run: npm run assets
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import * as TEX from '../src/textures.js';
import { WORLDS, CARS } from '../src/data.js';
import { buildGLB } from '../src/glb.mjs';
import {
  buildVehicleBody, buildVehicleWheel, buildTree, TREE_TYPES,
  buildRock, buildGrassTuft, buildBush, buildFlower, buildCactus, buildCoin, buildFuelCan,
  buildFence, buildGate, buildBarrel, buildBarn, buildHayBale, buildWindmill, buildTractor, buildFlag,
} from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = (p) => path.join(ROOT, 'Assets', p);
fs.mkdirSync(A(''), { recursive: true });

function savePNG(img, rel) {
  if (img.h && img.h !== img.size) {
    // non-square (rain streak) — build custom
    const png = new PNG({ width: img.size, height: img.h });
    png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.size * img.h * 4);
    fs.writeFileSync(A(rel), PNG.sync.write(png));
    return;
  }
  const png = new PNG({ width: img.size, height: img.size });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.size * img.size * 4);
  fs.writeFileSync(A(rel), PNG.sync.write(png));
  console.log('  texture', rel, `${img.size}x${img.size}`);
}

function saveGLB(builder, rel) {
  fs.mkdirSync(path.dirname(A(rel)), { recursive: true });
  fs.writeFileSync(A(rel), buildGLB(builder));
  console.log('  model  ', rel, `${builder.parts.length} parts`);
}

/* ------------------------------------------------------------------ audio */
const SR = 44100;
function makeBuf(seconds) {
  return new Float32Array(Math.ceil(seconds * SR));
}
function addTone(buf, { f = 440, f2 = null, t = 0, dur = 0.2, type = 'sine', g = 0.3, attack = 0.005, curve = 2 }) {
  const start = Math.floor(t * SR);
  const len = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const p = i / SR;
    const freq = f2 ? f + (f2 - f) * (i / len) : f;
    phase += (2 * Math.PI * freq) / SR;
    let s;
    if (type === 'square') s = Math.sign(Math.sin(phase));
    else if (type === 'saw') s = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
    else if (type === 'tri') s = (2 / Math.PI) * Math.asin(Math.sin(phase));
    else s = Math.sin(phase);
    const env = Math.min(1, p / attack) * Math.exp(-curve * p);
    buf[start + i] += s * g * env;
  }
}
function addNoise(buf, { t = 0, dur = 0.3, g = 0.3, lp = 4000, hp = 100, attack = 0.004, curve = 4 }) {
  const start = Math.floor(t * SR);
  const len = Math.floor(dur * SR);
  let last = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const p = i / SR;
    const white = rnd();
    const a = Math.min(1, lp / SR * 2);
    last = last + a * (white - last);
    const hpOut = white - last;
    const env = Math.min(1, p / attack) * Math.exp(-curve * p);
    buf[start + i] += (last * 0.5 + hpOut * 0.5) * g * env;
  }
}
function addPad(buf, { t = 0, dur = 4, freqs = [220, 277, 330], g = 0.08 }) {
  const start = Math.floor(t * SR);
  const len = Math.floor(dur * SR);
  const phases = freqs.map((f, i) => i * 1.3);
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const p = i / SR;
    const env = Math.min(1, p / 0.8) * Math.min(1, (dur - p) / 1.2);
    let s = 0;
    for (let k = 0; k < freqs.length; k++) {
      phases[k] += (2 * Math.PI * freqs[k] * (1 + 0.0015 * Math.sin(p * 0.7 + k))) / SR;
      s += Math.sin(phases[k]) * (1 / freqs.length);
    }
    buf[start + i] += s * g * env;
  }
}
function writeWAV(buf, rel, gain = 0.85) {
  const n = buf.length;
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVE', 8);
  data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const k = peak > 0 ? gain / peak : 1;
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, buf[i] * k));
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(A(rel)), { recursive: true });
  fs.writeFileSync(A(rel), data);
  console.log('  audio  ', rel, `${(n / SR).toFixed(2)}s`);
}

function buildSFX() {
  const s = (sec) => makeBuf(sec);
  let b;

  b = s(0.35); addTone(b, { f: 1318, dur: 0.09, g: 0.32, curve: 6 }); addTone(b, { f: 1975, t: 0.07, dur: 0.2, g: 0.3, curve: 5 }); writeWAV(b, 'Sounds/coin.wav');
  b = s(0.12); addTone(b, { f: 2200, dur: 0.05, type: 'square', g: 0.2, curve: 8 }); addNoise(b, { dur: 0.05, g: 0.1, lp: 6000 }); writeWAV(b, 'Sounds/click.wav');
  b = s(0.9); addNoise(b, { dur: 0.5, g: 0.7, lp: 1400, curve: 3 }); addTone(b, { f: 90, f2: 40, dur: 0.5, g: 0.5, curve: 3 }); addNoise(b, { t: 0.4, dur: 0.3, g: 0.25, lp: 500, curve: 5 }); writeWAV(b, 'Sounds/crash.wav');
  b = s(0.5); addTone(b, { f: 300, f2: 900, dur: 0.4, type: 'tri', g: 0.25, curve: 1.5 }); addNoise(b, { dur: 0.4, g: 0.12, lp: 3000, curve: 1.5 }); writeWAV(b, 'Sounds/jump.wav');
  b = s(0.4); addTone(b, { f: 130, f2: 50, dur: 0.28, g: 0.5, curve: 5 }); addNoise(b, { dur: 0.18, g: 0.22, lp: 900, curve: 6 }); writeWAV(b, 'Sounds/land.wav');
  b = s(0.8); [523, 659, 784, 1046].forEach((f, i) => addTone(b, { f, t: i * 0.09, dur: 0.25, g: 0.26, curve: 4 })); writeWAV(b, 'Sounds/checkpoint.wav');
  b = s(0.6); addTone(b, { f: 200, f2: 90, dur: 0.2, g: 0.4, curve: 3 }); addTone(b, { f: 160, f2: 70, t: 0.2, dur: 0.25, g: 0.4, curve: 3 }); writeWAV(b, 'Sounds/fuel.wav');
  b = s(1.0); [880, 1108, 1318, 1760].forEach((f, i) => addTone(b, { f, t: i * 0.08, dur: 0.35, g: 0.22, curve: 3 })); writeWAV(b, 'Sounds/unlock.wav');
  b = s(1.4); [523, 659, 784, 1046, 1318].forEach((f, i) => addTone(b, { f, t: i * 0.11, dur: 0.5, type: 'tri', g: 0.24, curve: 2.5 })); writeWAV(b, 'Sounds/achievement.wav');
  b = s(1.2); [440, 392, 330, 262].forEach((f, i) => addTone(b, { f, t: i * 0.22, dur: 0.4, type: 'tri', g: 0.28, curve: 2.5 })); writeWAV(b, 'Sounds/gameover.wav');
  b = s(0.15); addTone(b, { f: 1046, dur: 0.12, g: 0.3, curve: 5 }); writeWAV(b, 'Sounds/count.wav');
  b = s(0.8); addTone(b, { f: 660, dur: 0.1, type: 'square', g: 0.2, curve: 6 }); addTone(b, { f: 990, t: 0.12, dur: 0.2, type: 'square', g: 0.2, curve: 5 }); writeWAV(b, 'Sounds/flip.wav');
  b = s(0.5); addTone(b, { f: 1567, dur: 0.3, g: 0.25, curve: 4 }); writeWAV(b, 'Sounds/levelup.wav');
  b = s(0.4); addNoise(b, { dur: 0.3, g: 0.3, lp: 2200, curve: 4 }); writeWAV(b, 'Sounds/skid.wav');
  b = s(0.7); addNoise(b, { dur: 0.6, g: 0.35, lp: 700, hp: 60, curve: 2.5 }); addTone(b, { f: 70, f2: 45, dur: 0.5, g: 0.3, curve: 3 }); writeWAV(b, 'Sounds/rollover.wav');
}

function buildMusic() {
  // Menu theme — 112 BPM, 16 bars, warm pads + arpeggio + bass.
  const bpm = 112, beat = 60 / bpm, bars = 16, dur = bars * 4 * beat;
  let b = makeBuf(dur + 1.5);
  const chords = [[261.6, 329.6, 392], [196, 246.9, 293.7], [220, 261.6, 329.6], [174.6, 220, 261.6]];
  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat;
    const ch = chords[bar % 4];
    addPad(b, { t, dur: 4 * beat, freqs: ch, g: 0.1 });
    addTone(b, { f: ch[0] / 2, t, dur: beat * 1.6, type: 'tri', g: 0.16, curve: 1.2 });
    addTone(b, { f: ch[0] / 2, t: t + 2 * beat, dur: beat * 1.6, type: 'tri', g: 0.14, curve: 1.2 });
    for (let s = 0; s < 8; s++) {
      const f = ch[(s * 2 + bar) % 3] * (s % 4 === 3 ? 2 : 1);
      addTone(b, { f, t: t + s * beat / 2, dur: beat * 0.45, type: 'tri', g: 0.07, curve: 3 });
    }
    addNoise(b, { t: t + beat * 3.5, dur: 0.1, g: 0.05, lp: 8000, curve: 8 });
  }
  writeWAV(b, 'Music/menu_theme.wav', 0.6);

  const worldMusic = {
    greenhills: { base: 261.6, scale: [0, 2, 4, 7, 9], g: 0.1 },
    desert: { base: 220, scale: [0, 2, 3, 7, 8], g: 0.1 },
    snow: { base: 329.6, scale: [0, 2, 4, 7, 11], g: 0.1 },
    forest: { base: 196, scale: [0, 3, 5, 7, 10], g: 0.1 },
    volcano: { base: 146.8, scale: [0, 1, 5, 6, 10], g: 0.11 },
    countryside: { base: 293.7, scale: [0, 2, 4, 7, 9], g: 0.1 },
    rock: { base: 174.6, scale: [0, 3, 5, 7, 10], g: 0.105 },
    plateau: { base: 233.1, scale: [0, 2, 5, 7, 9], g: 0.095 },
  };
  for (const [id, cfg] of Object.entries(worldMusic)) {
    const bdur = 24;
    const wb = makeBuf(bdur + 1);
    const scale = cfg.scale.map((s) => cfg.base * Math.pow(2, s / 12));
    addPad(wb, { t: 0, dur: bdur, freqs: [scale[0], scale[2], scale[3]], g: cfg.g });
    let seed = id.length * 977;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 26; i++) {
      const t = rnd() * (bdur - 2);
      const f = scale[Math.floor(rnd() * scale.length)] * (rnd() > 0.7 ? 2 : 1);
      addTone(wb, { f, t, dur: 1.2 + rnd() * 1.6, type: 'tri', g: 0.06, curve: 1.4, attack: 0.25 });
    }
    writeWAV(wb, `Music/${id}_loop.wav`, 0.5);
  }
}

/* ------------------------------------------------------------- 3D library */
function buildModels() {
  CARS.forEach((car, i) => {
    saveGLB(buildVehicleBody(i), `Vehicles/${car.id}_body.glb`);
    saveGLB(buildVehicleWheel(i), `Vehicles/${car.id}_wheel.glb`);
  });
  TREE_TYPES.forEach((t, i) => {
    saveGLB(buildTree(i, 1), `Trees/${t.id}.glb`);
  });
  for (let i = 0; i < 4; i++) saveGLB(buildRock(i + 1, 0.9 + i * 0.35), `Rocks/rock_${i}.glb`);
  saveGLB(buildGrassTuft(1, 9, 0.6), 'Grass/grass_tuft.glb');
  saveGLB(buildGrassTuft(7, 11, 0.42), 'Grass/grass_tuft_short.glb');
  saveGLB(buildBush(1), 'Environments/bush.glb');
  saveGLB(buildBush(2, [72, 108, 44]), 'Environments/bush_dry.glb');
  saveGLB(buildFlower(1), 'Environments/flower.glb');
  saveGLB(buildCactus(1), 'Environments/cactus.glb');
  saveGLB(buildCoin(), 'Environments/coin.glb');
  saveGLB(buildFuelCan(), 'Environments/fuel_can.glb');
  saveGLB(buildFence(1), 'Environments/fence.glb');
  saveGLB(buildGate(1), 'Environments/gate.glb');
  saveGLB(buildBarrel(), 'Environments/barrel.glb');
  saveGLB(buildBarn(1), 'Environments/barn.glb');
  saveGLB(buildHayBale(), 'Environments/hay_bale.glb');
  saveGLB(buildWindmill(1), 'Environments/windmill.glb');
  saveGLB(buildTractor(1), 'Environments/tractor.glb');
  saveGLB(buildFlag(1, [0.9, 0.6, 0.1]), 'Environments/flag.glb');
  saveGLB(buildFlag(2, [0.2, 0.5, 0.9]), 'Environments/flag_blue.glb');
}

/* --------------------------------------------------------------- textures */
function buildTextures() {
  for (const w of WORLDS) {
    const t = TEX.terrainTextures(w.palette);
    savePNG(t.albedo, `Terrain/${w.id}_albedo.png`);
    savePNG(t.normal, `Terrain/${w.id}_normal.png`);
    savePNG(t.rough, `Terrain/${w.id}_rough.png`);
  }
  const rock = TEX.rockTextures();
  savePNG(rock.albedo, 'Materials/rock_albedo.png'); savePNG(rock.normal, 'Materials/rock_normal.png'); savePNG(rock.rough, 'Materials/rock_rough.png');
  const bark = TEX.barkTextures();
  savePNG(bark.albedo, 'Materials/bark_albedo.png'); savePNG(bark.normal, 'Materials/bark_normal.png'); savePNG(bark.rough, 'Materials/bark_rough.png');
  const mud = TEX.mudTextures();
  savePNG(mud.albedo, 'Materials/mud_albedo.png'); savePNG(mud.normal, 'Materials/mud_normal.png'); savePNG(mud.rough, 'Materials/mud_rough.png');
  const sand = TEX.sandTextures();
  savePNG(sand.albedo, 'Materials/sand_albedo.png'); savePNG(sand.normal, 'Materials/sand_normal.png'); savePNG(sand.rough, 'Materials/sand_rough.png');
  const snow = TEX.snowTextures();
  savePNG(snow.albedo, 'Materials/snow_albedo.png'); savePNG(snow.normal, 'Materials/snow_normal.png'); savePNG(snow.rough, 'Materials/snow_rough.png');
  const lava = TEX.lavaTextures();
  savePNG(lava.albedo, 'Materials/lava_albedo.png'); savePNG(lava.normal, 'Materials/lava_normal.png'); savePNG(lava.rough, 'Materials/lava_rough.png');
  const grassG = TEX.grassGroundTextures({ base: [86, 140, 56], patch: [122, 170, 74] });
  savePNG(grassG.albedo, 'Grass/ground_albedo.png'); savePNG(grassG.normal, 'Grass/ground_normal.png'); savePNG(grassG.rough, 'Grass/ground_rough.png');
  const tire = TEX.tireTreadTextures();
  savePNG(tire.albedo, 'Materials/tire_albedo.png'); savePNG(tire.normal, 'Materials/tire_normal.png'); savePNG(tire.rough, 'Materials/tire_rough.png');
  const metal = TEX.metalTextures();
  savePNG(metal.albedo, 'Materials/metal_albedo.png'); savePNG(metal.normal, 'Materials/metal_normal.png'); savePNG(metal.rough, 'Materials/metal_rough.png');
  const glass = TEX.glassTexture();
  savePNG(glass, 'Materials/glass_albedo.png');
  const wood = TEX.woodTextures();
  savePNG(wood.albedo, 'Materials/wood_albedo.png'); savePNG(wood.normal, 'Materials/wood_normal.png'); savePNG(wood.rough, 'Materials/wood_rough.png');
  const carbon = TEX.carbonTexture();
  savePNG(carbon, 'Materials/carbon_albedo.png');
  savePNG(TEX.shadowBlobTexture(), 'Particles/shadow.png');
  const road = TEX.roadTextures();
  savePNG(road.albedo, 'Materials/road_albedo.png');
  savePNG(road.normal, 'Materials/road_normal.png');
  savePNG(road.rough, 'Materials/road_rough.png');
  for (const t of TREE_TYPES) {
    savePNG(TEX.leafTexture(t.leaf), `Materials/leaf_${t.id}.png`);
  }
  for (const c of CARS) {
    savePNG(TEX.paintTexture(hexToRgb(c.paint)), `VehicleTextures/${c.id}_paint.png`);
  }
  savePNG(TEX.leafTexture([96, 150, 62]), 'Grass/blade_albedo.png');
  savePNG(TEX.grassBladeTexture(), 'Grass/blade_sprite.png');
  savePNG(TEX.flowerTexture(), 'Particles/flower_sprite.png');
  savePNG(TEX.coinTexture(), 'UI/coin_face.png');
  savePNG(TEX.radialSprite(128, 0.1, 1.6, [255, 255, 255]), 'Particles/dust.png');
  savePNG(TEX.radialSprite(128, 0.0, 2.2, [255, 255, 255]), 'Particles/glow.png');
  savePNG(TEX.radialSprite(128, 0.2, 1.2, [220, 200, 170]), 'Particles/dirt.png');
  savePNG(TEX.cloudTexture(), 'Skyboxes/cloud.png');
  savePNG(TEX.skyGradientTexture(128, [86, 148, 214], [198, 222, 240]), 'Skyboxes/gradient_default.png');
  savePNG(TEX.skyGradientTexture(128, [58, 42, 52], [196, 110, 72]), 'Skyboxes/gradient_volcano.png');
  savePNG(TEX.skyGradientTexture(128, [108, 148, 196], [214, 228, 244]), 'Skyboxes/gradient_snow.png');
  savePNG(TEX.snowflakeTexture(), 'Particles/snowflake.png');
  savePNG(TEX.rainTexture(16, 64), 'Particles/rain.png');
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

console.log('BECETTI asset generation...');
buildTextures();
buildModels();
buildSFX();
buildMusic();
console.log('Done.');
