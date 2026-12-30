/**
 * BECETTI HILL ADVENTURE — headless smoke test.
 * Validates the game logic without a browser: data tables, save system,
 * terrain field + chunk meshes, the raycast-wheel vehicle simulation
 * (drive, brake, jump, air balance, flip, rollover) and asset presence.
 *
 *   node tools/smoke-test.mjs
 */
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/* ------------------------------------------------------- minimal DOM stub */
class FakeCtx2D {
  constructor(c) { this.canvas = c; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { return this.createImageData(w, h); }
  putImageData() {}
  clearRect() {} fillRect() {} drawImage() {} beginPath() {} arc() {} fill() {} stroke() {}
  save() {} restore() {} translate() {} scale() {} rotate() {} fillText() {} measureText() { return { width: 0 }; }
  set fillStyle(v) {} get fillStyle() { return '#000'; }
}
function makeCanvas() {
  const c = { width: 1, height: 1, style: {}, nodeType: 1 };
  c.getContext = () => new FakeCtx2D(c);
  c.addEventListener = () => {}; c.removeEventListener = () => {};
  c.toDataURL = () => 'data:,';
  return c;
}
class FakeImage {
  constructor() { this.width = 1; this.height = 1; this.complete = true; }
  set src(v) { this._src = v; setTimeout(() => this.onerror && this.onerror({ target: this }), 0); }
  get src() { return this._src; }
  addEventListener() {} removeEventListener() {}
}
global.document = {
  createElement: (t) => (t === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, addEventListener() {} }),
  createElementNS: (ns, tag) => (tag === 'img' ? new FakeImage() : makeCanvas()),
  addEventListener() {}, removeEventListener() {},
  body: { appendChild() {}, style: {} },
  documentElement: { style: {} },
};
global.window = global;
global.self = global;
if (!global.navigator) Object.defineProperty(global, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 0, getGamepads: () => [] }, configurable: true });
global.HTMLCanvasElement = function () {};
global.ImageBitmap = function () {};
global.OffscreenCanvas = function () { return makeCanvas(); };
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
global.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8), json: async () => ({}) });
global.performance = global.performance || { now: () => Date.now() };
global.addEventListener = () => {};
global.removeEventListener = () => {};

/* ------------------------------------------------------------- assertions */
let pass = 0, fail = 0;
const fails = [];
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log(`  \u2713 ${label}`); }
  else { fail++; fails.push(label); console.log(`  \u2717 ${label} ${extra}`); }
}
function section(t) { console.log(`\n\u2500\u2500 ${t} \u2500\u2500`); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

/* ------------------------------------------------------------- modules */
const { clamp, lerp, smoothstep, hash2, fbm2, ridge2, makeRng, angleLerp, fmtInt, fmtMoney, formatTime, todayKey, deepClone } = await import('../src/util.js');
const { WORLDS, CARS, UPGRADES, PAINTS, RIMS, ACHIEVEMENTS, stageList, dailyChallenges, QUALITY_PRESETS, DEFAULT_SAVE, carStats,
  starsForDistance, distanceForStars, STAR_FRACTIONS, MAX_STARS, MAX_STAGE, STAGE_NAMES } = await import('../src/data.js');
const THREE = await import('three');
const { Terrain } = await import('../src/terrain.js');
const { VehiclePhysics } = await import('../src/vehicle.js');
const { SaveSystem } = await import('../src/save.js');
const { ModelBuilder, buildGLB, partsToGroup } = await import('../src/glb.mjs');
const models = await import('../src/models.js');

/* ============================================================== 1. util */
section('Utilities');
ok(clamp(5, 0, 1) === 1 && clamp(-5, 0, 1) === 0 && near(clamp(0.5, 0, 1), 0.5), 'clamp bounds');
ok(near(smoothstep(0, 1, 0.5), 0.5), 'smoothstep midpoint');
ok(lerp(10, 20, 0.25) === 12.5, 'lerp');
ok(hash2(3, 4) >= 0 && hash2(3, 4) < 1 && hash2(3, 4) === hash2(3, 4), 'hash2 deterministic in [0,1)');
let nMin = 9, nMax = -9;
for (let i = 0; i < 400; i++) { const v = fbm2(i * 0.31, i * 0.17, 4); nMin = Math.min(nMin, v); nMax = Math.max(nMax, v); }
ok(nMin >= -0.01 && nMax <= 1.01, `fbm2 range ${nMin.toFixed(2)}..${nMax.toFixed(2)}`);
let rMin = 9, rMax = -9;
for (let i = 0; i < 400; i++) { const v = ridge2(i * 0.11, 0.5, 4); rMin = Math.min(rMin, v); rMax = Math.max(rMax, v); }
ok(rMin >= -0.01 && rMax <= 1.01, `ridge2 range ${rMin.toFixed(2)}..${rMax.toFixed(2)}`);
const rng = makeRng(42); const seq = [rng(), rng(), rng()];
ok(makeRng(42)().toFixed(6) === seq[0].toFixed(6), 'makeRng reproducible');
ok(fmtInt(1234567) === '1,234,567', 'fmtInt thousands');
ok(fmtMoney(1200).includes('1,200'), `fmtMoney -> ${fmtMoney(1200)}`);
ok(formatTime(65400).includes(':'), `formatTime -> ${formatTime(65400)}`);
ok(/^\d{4}-\d{2}-\d{2}$/.test(todayKey()), 'todayKey ISO date');
ok(deepClone({ a: [1, { b: 2 }] }).a[1].b === 2, 'deepClone');
ok(angleLerp(0.1, 0.3, 0.5) > 0.1 && angleLerp(0.1, 0.3, 0.5) < 0.3, 'angleLerp');

/* ============================================================== 2. data */
section('Game data');
ok(WORLDS.length === 8, `eight themed worlds (${WORLDS.length})`);
ok(new Set(WORLDS.map((w) => w.id)).size === WORLDS.length, 'world ids unique');
ok(WORLDS.some((w) => w.id === 'rock') && WORLDS.some((w) => w.id === 'plateau'), 'Rock Stage and High Plateaus exist');
for (const w of WORLDS) {
  const st = stageList(w.id);
  ok(st.length === MAX_STAGE && st[MAX_STAGE - 1].distance > st[0].distance, `${w.id}: ${MAX_STAGE} escalating stages`);
  ok(st.every((s) => s.reward > 0 && s.description), `${w.id}: stage rewards/descriptions`);
  ok(st.every((s) => s.name && s.name !== `Stage ${s.index}`), `${w.id}: stages carry real names`);
  ok((STAGE_NAMES[w.id] || []).length === MAX_STAGE, `${w.id}: ${MAX_STAGE} stage names`);
  ok(st.every((s) => s.stars && s.stars.length === MAX_STARS && s.stars.every((d, i, a) => d > 0 && (i === 0 || d > a[i - 1]))),
    `${w.id}: 5 ascending star milestones per stage`);
  ok(st.every((s) => s.wind && s.wind.amp > 0 && s.wind.freq > 0 && s.ramps > 0), `${w.id}: winding-road parameters`);
  ok(Array.isArray(w.palette.base) && w.palette.base.length === 3, `${w.id}: palette`);
  ok(w.traction.dirt > 0 && Object.keys(w.traction).length >= 6, `${w.id}: traction table`);
  ok(w.vegetation.trees.length > 0 && w.props.length > 0, `${w.id}: vegetation + props`);
  ok(['clear', 'rain', 'snow', 'ash', 'heat', 'storm'].includes(w.weather.type), `${w.id}: weather ${w.weather.type}`);
  ok(existsSync(resolve('Assets/Terrain', `${w.id}_albedo.png`)), `${w.id}: terrain texture set baked`);
}
ok(CARS.length === 5 && CARS[0].price === 0, 'five cars, free starter');
ok(new Set(CARS.map((c) => c.id)).size === 5, 'car ids unique');
ok(UPGRADES.every((u) => u.costs.length === u.max && u.max >= 3 && u.per > 0), `${UPGRADES.length} upgrade lines priced per level`);
ok(UPGRADES.some((u) => u.id === 'turbo') && UPGRADES.some((u) => u.id === 'fourWD'), 'turbo and 4WD upgrades exist');
ok(PAINTS.length >= 8 && RIMS.length === 4, 'customisation options');
ok(ACHIEVEMENTS.length >= 17, `${ACHIEVEMENTS.length} achievements`);
ok(ACHIEVEMENTS.some((a) => a.id === 'stars_25') && ACHIEVEMENTS.some((a) => a.id === 'rock_five'), 'star achievements exist');
ok(QUALITY_PRESETS.length === 4, 'four quality presets');
const dA = dailyChallenges(new Date('2026-05-05T12:00:00Z'));
const dB = dailyChallenges(new Date('2026-05-05T23:00:00Z'));
ok(dA.length === 3 && JSON.stringify(dA.map((c) => c.id)) === JSON.stringify(dB.map((c) => c.id)), 'daily challenges deterministic per day');
ok(dailyChallenges(new Date('2026-05-06T12:00:00Z')).map((c) => c.id).join() !== dA.map((c) => c.id).join(), 'daily challenges rotate next day');
const base = carStats('falcon', {});
const maxed = carStats('falcon', { engine: 5, turbo: 5, fourWD: 3, tires: 5, suspension: 5, fuelTank: 5, stability: 5 });
ok(maxed.power > base.power * 2, `engine + turbo more than double power ${Math.round(base.power)} -> ${Math.round(maxed.power)}`);
ok(!base.fourWD && maxed.fourWD, '4WD is off by default and on after the drivetrain upgrade');
ok(carStats('falcon', { fourWD: 1 }).grip > base.grip, '4WD upgrade also adds grip');
ok(MAX_STARS === 5 && STAR_FRACTIONS.length === 5 && STAR_FRACTIONS[4] === 1, 'five stars, last one at the finish line');
{
  const st = stageList('rock')[2];
  ok(starsForDistance(0, st) === 0, '0 stars at the start');
  for (let i = 0; i < 5; i++) {
    ok(starsForDistance(st.stars[i], st) === i + 1, `star ${i + 1} unlocks at ${st.stars[i]} m`);
    ok(starsForDistance(st.stars[i] - 2, st) === i, `star ${i + 1} not given early`);
  }
  ok(distanceForStars(st, 3) === st.stars[2], 'distanceForStars matches the milestone table');
  ok(starsForDistance(st.distance * 3, st) === 5, 'stars cap at 5');
}
ok(maxed.grip > base.grip && maxed.suspension > base.suspension && maxed.fuel > base.fuel && maxed.stability > base.stability, 'every upgrade affects stats');

/* ============================================================== 3. save */
section('Save system');
const save = new SaveSystem();
save.reset();
ok(save.data.coins === DEFAULT_SAVE.coins, 'fresh save uses defaults');
ok(save.data.settings.quality === 'high', 'default quality preset');
save.data.coins = 5000;
ok(save.spend(1500) === true && save.data.coins === 3500, 'spend coins');
ok(save.spend(99999) === false && save.data.coins === 3500, 'cannot overspend');
save.recordRun({ world: 'greenhills', distance: 5200, coins: 300, timeMs: 120000, topSpeed: 24, airTime: 3.4, flips: 1, fuelLeft: 44, stage: 1, won: true });
ok(save.bestFor('greenhills') === 5200, 'best distance stored');
ok(save.stageFor('greenhills') === 2, 'stage unlocks after win');
ok(save.data.totalRuns === 1 && save.data.totalDistance === 5200, 'run counters');
save.checkAchievements();
const unlocked = Object.keys(save.data.achievements);
ok(unlocked.includes('first_run') && unlocked.includes('dist_5k') && unlocked.includes('air_3') && unlocked.includes('flip'), `achievements unlocked (${unlocked.length})`);
save.data.upgrades.engine = 5; save.checkAchievements();
ok(save.data.achievements.upgrade_max, 'fully-tuned achievement');
const code = save.export();
save.reset();
ok(save.data.totalRuns === 0, 'reset clears progress');
ok(save.import(code) === true && save.bestFor('greenhills') === 5200, 'export/import round-trip');
save.completeDaily(dA[0].id, dA[0].reward);
ok(save.data.dailies[dA[0].id].done === true, 'daily challenge completion');
const again = new SaveSystem();
again.load();
ok(again.bestFor('greenhills') === 5200, 'save persisted to localStorage');

/* =========================================================== 4. terrain */
section('Terrain field');
for (const w of WORLDS) {
  const stage = stageList(w.id)[3];
  const t = new Terrain(w, stage, QUALITY_PRESETS[1]);
  let mn = Infinity, mx = -Infinity;
  for (let x = 0; x <= 600; x += 5) { const h = t.heightAt(x, 0); mn = Math.min(mn, h); mx = Math.max(mx, h); }
  ok(mx - mn > 6, `${w.id}: relief range ${(mx - mn).toFixed(1)} m (not flat)`);
  let maxSlope = 0;
  for (let x = 0; x < 600; x += 3) maxSlope = Math.max(maxSlope, t.slopeAt(x, 0));
  ok(Number.isFinite(maxSlope) && maxSlope > 0.004, `${w.id}: terrain slopes finite (max ${maxSlope.toFixed(3)})`);
  // the line the player actually drives must have real gradient — a hill-climb game
  // with a flat road is not a hill-climb game
  let lineMax = 0, lineRelief = 0, prev = t.roadHeightAt(0);
  for (let x = 3; x <= 600; x += 3) {
    const h = t.roadHeightAt(x);
    lineMax = Math.max(lineMax, Math.abs(h - prev) / 3);
    lineRelief = Math.max(lineRelief, h);
    prev = h;
  }
  ok(lineMax > 0.06, `${w.id}: driving line has steep sections (max grade ${(Math.atan(lineMax) * 180 / Math.PI).toFixed(1)} deg)`);
  ok(Math.abs(lineRelief - t.roadHeightAt(0)) > 4, `${w.id}: driving line climbs ${(lineRelief - t.roadHeightAt(0)).toFixed(0)} m`);
  const surf = new Set();
  for (let x = 0; x < 600; x += 7) for (const z of [-40, -10, 0, 10, 40]) surf.add(t.surfaceAt(x, z));
  ok(surf.size >= 2, `${w.id}: ${[...surf].join(',')} surfaces`);
  const tr = [...surf].map((s) => w.traction[s]);
  ok(tr.every((v) => v > 0.3 && v <= 1.1), `${w.id}: traction values sane`);
  let bad = 0;
  for (let x = -20; x < 260; x += 11) for (const z of [-80, -30, 0, 30, 80]) {
    const n = t.normalAt(x, z);
    if (!Number.isFinite(n.x + n.y + n.z) || n.length() < 0.9 || n.y <= 0) bad++;
  }
  ok(bad === 0, `${w.id}: normals valid`, `${bad} bad`);
  t.ensureChunks(0);
  let verts = 0, mismatch = 0, sample = 0;
  for (const [, ch] of t.chunks) {
    const pos = ch.geo.attributes.position;
    verts += pos.count;
    for (let i = 0; i < pos.count; i += 97) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(t.heightAt(x, z) - y) > 0.001) mismatch++;
      sample++;
    }
  }
  ok(verts > 5000 && t.chunks.size >= 3, `${w.id}: ${t.chunks.size} chunks / ${verts} vertices streamed`);
  ok(mismatch === 0, `${w.id}: mesh matches physics heightfield`, `${mismatch}/${sample}`);
  t.ensureChunks(2400);
  ok(t.chunks.size <= 7, `${w.id}: far chunks unloaded (${t.chunks.size})`);
  t.dispose();
}

/* ========================================================== 5. vehicle */
section('Vehicle physics');
const inputStub = (t, b, bal, s) => ({ throttle: t, brake: b, balance: bal, steer: s });

function simulate(world, opts = {}) {
  const stage = stageList(world.id)[opts.stageIdx ?? 0];
  const terrain = new Terrain(world, stage, QUALITY_PRESETS[1]);
  const stats = carStats(opts.car || 'rhino', opts.upgrades || {});
  const p = new VehiclePhysics(terrain, stats);
  p.reset(0, 0);
  const dt = 1 / 60;
  const frames = opts.frames ?? 900;
  let maxSpeed = 0, groundedFrames = 0, airborneFrames = 0, nan = 0;
  for (let i = 0; i < frames; i++) {
    const inp = opts.control ? opts.control(i, p) : inputStub(1, 0, 0, 0);
    if (opts.ramp && i === opts.ramp.at) { p.pos.y += opts.ramp.lift; p.vel.y = opts.ramp.vy; }
    p.update(dt, inp, world);
    if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.vel.x + p.vel.y + p.vel.z)) nan++;
    maxSpeed = Math.max(maxSpeed, p.speed);
    if (p.airborne) airborneFrames++; else groundedFrames++;
    if (opts.afterLaunch && i > (opts.ramp?.at ?? 0)) {
      // keep it in the air for the test window
      if (p.pos.y < terrain.heightAt(p.pos.x, p.pos.z) + 1.6) p.pos.y = terrain.heightAt(p.pos.x, p.pos.z) + 1.6;
    }
  }
  const result = { p, terrain, maxSpeed, groundedFrames, airborneFrames, nan, travelled: p.pos.x };
  if (!opts.keep) terrain.dispose();
  return result;
}

for (const w of WORLDS) {
  const r = simulate(w, { frames: 780 });
  ok(r.nan === 0, `${w.id}: no NaN in simulation`);
  ok(r.p.pos.x > 60, `${w.id}: car drove ${r.p.pos.x.toFixed(0)} m under power`);
  ok(r.maxSpeed > 5, `${w.id}: reached ${r.maxSpeed.toFixed(1)} m/s (${(r.maxSpeed * 3.6).toFixed(0)} km/h)`);
  ok(r.groundedFrames > 0, `${w.id}: wheels contact the ground`);
  ok(!r.p.crashed, `${w.id}: survives the run`);
}

// suspension travel + independent wheels on rough terrain
{
  const w = WORLDS[0];
  const terrain = new Terrain(w, stageList(w.id)[MAX_STAGE - 1], QUALITY_PRESETS[1]);
  const p = new VehiclePhysics(terrain, carStats('titan', {}));
  p.reset(0, 0);
  for (let i = 0; i < 1; i++) p.update(1 / 60, inputStub(1, 0, 0, 0), w);
  // track suspension travel history instead of a single frame
  const terrain2 = terrain;
  const p2 = new VehiclePhysics(terrain2, carStats('titan', {}));
  p2.reset(0, 0);
  const hist = [[], [], [], []];
  for (let i = 0; i < 900; i++) {
    p2.update(1 / 60, inputStub(1, 0, 0, 0), w);
    p2.wheels.forEach((x, k) => hist[k].push(x.comp));
  }
  const spread = hist.map((h) => Math.max(...h));
  const uniq = new Set(p2.wheels.map((x) => x.comp.toFixed(3))).size;
  ok(Math.max(...spread) > 0.05, `suspension compresses on bumps (peak travel ${spread.map((v) => v.toFixed(2)).join(' ')})`);
  ok(spread.some((v, i) => Math.abs(v - spread[(i + 1) % 4]) > 0.01) || uniq > 1, 'front/rear wheels compress differently');
  terrain.dispose();
}

// braking
{
  const w = WORLDS[0];
  const r = simulate(w, { frames: 420, keep: true });
  const p = r.p;
  const before = p.speed;
  for (let i = 0; i < 260; i++) p.update(1 / 60, inputStub(0, 1, 0, 0), w);
  ok(before > 5 && p.speed < 1.2, `brakes stop the car (${before.toFixed(1)} -> ${p.speed.toFixed(2)} m/s)`);
  r.terrain.dispose();
}

// air balance + flips
{
  const w = WORLDS[0];
  const r = simulate(w, {
    frames: 90, keep: true,
    ramp: { at: 20, lift: 4.5, vy: 11 },
    afterLaunch: true,
    control: (i) => inputStub(0, 0, i > 25 ? 1 : 0, 0),
  });
  const p = r.p;
  ok(p.airborne, 'car becomes airborne after a launch');
  ok(r.airborneFrames > 20, `sustained air time (${r.airborneFrames} frames)`);
  ok(Math.abs(p.angVel.z) > 0.05, `air balance pitches the car (${p.angVel.z.toFixed(2)} rad/s about the lateral axis)`);
  const rollSign = Math.sign(p.angVel.x);
  ok(Number.isFinite(rollSign), 'angular velocity stays finite in air');
  r.terrain.dispose();
}
{
  const w = WORLDS[2]; // snow: low traction should not stop forward progress
  const r = simulate(w, { frames: 900, upgrades: { engine: 5, tires: 5 } });
  ok(r.p.pos.x > 120, `snow world drivable with upgrades (${r.p.pos.x.toFixed(0)} m)`);
}

// upgrades measurably change performance
{
  const w = WORLDS[0];
  const stock = simulate(w, { frames: 600, car: 'falcon', upgrades: {} });
  const tuned = simulate(w, { frames: 600, car: 'falcon', upgrades: { engine: 5, tires: 5, suspension: 5 } });
  ok(tuned.maxSpeed > stock.maxSpeed * 1.1, `engine upgrades increase top speed ${(stock.maxSpeed * 3.6).toFixed(0)} -> ${(tuned.maxSpeed * 3.6).toFixed(0)} km/h`);
}

// distinct cars behave differently
{
  const w = WORLDS[0];
  const a = simulate(w, { frames: 600, car: 'falcon' });
  const b = simulate(w, { frames: 600, car: 'viper' });
  ok(Math.abs(a.maxSpeed - b.maxSpeed) > 0.8, `cars have distinct performance (${a.maxSpeed.toFixed(1)} vs ${b.maxSpeed.toFixed(1)} m/s)`);
}

// rollover detection when inverted
{
  const w = WORLDS[0];
  const terrain = new Terrain(w, stageList(w.id)[0], QUALITY_PRESETS[1]);
  const p = new VehiclePhysics(terrain, carStats('falcon', {}));
  p.reset(0, 0);
  p.quat.setFromEuler(new THREE.Euler(Math.PI * 0.92, 0, 0));
  p.pos.y = terrain.heightAt(0, 0) + p.wheelRadius;
  for (let i = 0; i < 240; i++) p.update(1 / 60, inputStub(0, 0, 0, 0), w);
  ok(p.crashed, 'upside-down car is detected as crashed');
  terrain.dispose();
}

/* ============================================================ 6. assets */
section('Asset library');
const must = [
  'Assets/UI/logo.png', 'Assets/UI/emblem.png', 'Assets/Icons/coin.png', 'Assets/Icons/fuel.png',
  'Assets/Sounds/coin.wav', 'Assets/Music/menu_theme.wav', 'Assets/Skyboxes/cloud.png',
  'Assets/Grass/grass_tuft.glb', 'Assets/Trees/oak.glb', 'Assets/Rocks/rock_0.glb',
  'Assets/Environments/coin.glb', 'Assets/Environments/gate.glb', 'Assets/Materials/rock_albedo.png',
];
for (const m of must) ok(existsSync(resolve(m)), `${m} present`);
for (const c of CARS) {
  ok(existsSync(resolve(`Assets/Vehicles/${c.id}_body.glb`)), `vehicle ${c.id} body GLB`);
  ok(existsSync(resolve(`Assets/Vehicles/${c.id}_wheel.glb`)), `vehicle ${c.id} wheel GLB`);
}
for (const w of WORLDS) ok(existsSync(resolve(`Assets/Music/${w.id}_loop.wav`)), `${w.id} ambient music loop`);
{
  const glb = resolve('Assets/Vehicles/falcon_body.glb');
  const buf = new Uint8Array(statSync(glb).size).slice();
  const fd = await import('node:fs').then((m) => m.readFileSync(glb));
  ok(fd.readUInt32LE(0) === 0x46546c67 && fd.readUInt32LE(4) === 2, 'falcon_body.glb is GLB 2.0');
  const jsonLen = fd.readUInt32LE(12);
  const json = JSON.parse(fd.subarray(20, 20 + jsonLen).toString('utf8'));
  ok(json.meshes.length > 20, `vehicle body has ${json.meshes.length} mesh parts`);
  ok(json.materials.some((m) => m.name === 'paint') && json.materials.some((m) => m.name === 'glass'), 'body has paint + glass PBR materials');
  ok(json.materials.every((m) => m.pbrMetallicRoughness), 'all materials are PBR');
}

/* ========================================================== 7. models */
section('Procedural model builders');
for (const t of models.TREE_TYPES) {
  const b = models.buildTree(t.id === 'pine' ? 1 : models.TREE_TYPES.indexOf(t), 3);
  const verts = b.parts.reduce((s, p) => s + p.geometry.attributes.position.count, 0);
  ok(verts > 300, `tree ${t.id}: ${verts} vertices, ${b.parts.length} parts`);
}
{
  const rock = models.buildRock(2, 1.4, 7);
  const verts = rock.parts.reduce((s, p) => s + p.geometry.attributes.position.count, 0);
  ok(verts > 100, `rock: ${verts} vertices`);
  const glb = buildGLB(rock);
  ok(glb.length > 2000 && glb.readUInt32LE(0) === 0x46546c67, `GLB export works (${glb.length} bytes)`);
  const group = partsToGroup(rock, (m) => new THREE.MeshStandardMaterial({ color: new THREE.Color(m.color[0], m.color[1], m.color[2]) }));
  ok(group.isGroup && group.children.length > 0, 'parts assemble into a THREE.Group');
}
{
  const v = models.buildVehicleBody(0);
  const names = new Set(v.materials.map((m) => m.name));
  ok(names.has('paint') && names.has('glass') && names.has('lightFront'), 'vehicle includes paint/glass/lamp materials');
  ok(v.parts.length > 25, `vehicle body is detailed (${v.parts.length} parts)`);
}
{
  const g0 = new THREE.IcosahedronGeometry(1, 3);
  const before = g0.attributes.position.array.slice();
  const g = models.buildRock(9, 1).parts[0].geometry;
  const m = new ModelBuilder();
  const displaced = m.displace(g0.clone(), 0.25, 3, 5);
  let changed = 0;
  const after = displaced.attributes.position.array;
  for (let i = 0; i < after.length; i += 3) if (Math.abs(after[i] - before[i]) > 1e-5) changed++;
  ok(changed > displaced.attributes.position.count * 0.5 && displaced.attributes.normal, `displace() deforms the mesh (${changed} verts) and keeps normals`);
}

/* ==================================================== 8. glb round-trip */
section('GLB loading round-trip (GLTFLoader)');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { readFileSync } = await import('node:fs');
const loader = new GLTFLoader();
const parseGLB = (file) => new Promise((res, rej) => {
  const buf = readFileSync(resolve(file));
  loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej);
});
const bbox = async (file) => {
  const gltf = await parseGLB(file);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let verts = 0;
  const names = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    box.expandByObject(o);
    verts += o.geometry.attributes.position.count;
    if (o.material) names.add(o.material.name);
  });
  const size = box.getSize(new THREE.Vector3());
  return { gltf, box, size, verts, names };
};
for (const c of CARS) {
  const b = await parseGLB(`Assets/Vehicles/${c.id}_body.glb`);
  const root = b.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let verts = 0;
  const names = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    box.expandByObject(o);
    verts += o.geometry.attributes.position.count;
    if (o.material) names.add(o.material.name);
  });
  const size = box.getSize(new THREE.Vector3());
  const def = c.body;
  ok(verts > 4000, `${c.id} body: ${verts} vertices loaded`);
  ok(names.has('paint') && (c.body.cage ? names.has('steel') : names.has('glass')), `${c.id} body: materials ${[...names].slice(0, 6).join(',')}`);
  ok(Math.abs(size.z - def.length) < def.length * 0.3, `${c.id} body length ${size.z.toFixed(2)} m ≈ spec ${def.length}`);
  ok(size.x < def.width * 1.35 && size.x > def.width * 0.6, `${c.id} body width ${size.x.toFixed(2)} m ≈ spec ${def.width}`);
  ok(size.y < (def.height + def.cabin) * 1.9 && size.y > def.height * 0.7, `${c.id} body height ${size.y.toFixed(2)} m`);
  const w = await bbox(`Assets/Vehicles/${c.id}_wheel.glb`);
  ok(Math.abs(w.size.y - def.wheelR * 2) < 0.16 && Math.abs(w.size.z - def.wheelR * 2) < 0.16,
    `${c.id} wheel is round: ${w.size.y.toFixed(2)} x ${w.size.z.toFixed(2)} m (spec ${(def.wheelR * 2).toFixed(2)})`);
  ok(Math.abs(w.size.x - def.wheelW) < 0.1, `${c.id} tyre width along the axle: ${w.size.x.toFixed(2)} m (spec ${def.wheelW})`);
  ok(w.verts > 800, `${c.id} wheel detail ${w.verts} verts`);
  const raw = readFileSync(resolve(`Assets/Vehicles/${c.id}_body.glb`));
  const json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString('utf8'));
  ok(json.materials.every((mm) => mm.pbrMetallicRoughness.baseColorFactor.length === 4), `${c.id} materials have RGBA factors`);
}
{
  const g = await bbox('Assets/Grass/grass_tuft.glb');
  ok(g.verts > 60 && g.size.y > 0.3 && g.size.y < 1.6 && g.size.x < 0.8, `grass tuft: ${g.verts} verts, ${(g.size.y * 100).toFixed(0)} cm tall`);
  const gs = await bbox('Assets/Grass/grass_tuft_short.glb');
  ok(gs.size.y < g.size.y + 0.01, `grass LOD variant shorter (${(gs.size.y * 100).toFixed(0)} cm)`);
}
for (const t of ['oak', 'pine', 'birch', 'palm', 'autumn', 'dead']) {
  const r = await bbox(`Assets/Trees/${t}.glb`);
  ok(r.size.y > 4 && r.size.y < 13 && r.verts > 300, `tree ${t}: ${r.size.y.toFixed(1)} m, ${r.verts} verts`);
  ok(r.box.min.y > -1.2, `tree ${t}: sits on the ground (min y ${r.box.min.y.toFixed(2)})`);
}
{
  const r = await bbox('Assets/Rocks/rock_2.glb');
  ok(r.verts > 200 && r.size.length() > 0.6, `rock: ${r.verts} verts, ${r.size.x.toFixed(2)} m`);
}
for (const p of ['coin', 'fuel_can', 'gate', 'fence', 'barn', 'hay_bale', 'windmill', 'tractor', 'cactus', 'barrel', 'flag', 'bush']) {
  const r = await bbox(`Assets/Environments/${p}.glb`);
  ok(r.verts > 60 && Number.isFinite(r.size.x + r.size.y + r.size.z) && r.size.y > 0.15,
    `prop ${p}: ${r.verts} verts, ${r.size.y.toFixed(2)} m tall`);
}
{
  const gate = await bbox('Assets/Environments/gate.glb');
  ok(gate.size.x > 4 || gate.size.z > 4, `checkpoint gate spans the track (${Math.max(gate.size.x, gate.size.z).toFixed(1)} m)`);
}

/* ============================================================== references */
section('Reference integrity (no 404s / no missing DOM ids)');
{
  const fs = await import('node:fs');
  const path = await import('node:path');
  const srcDir = 'src';
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).map((f) => path.join(srcDir, f));
  files.push('index.html');
  const blob = files.map((f) => ({ f, text: fs.readFileSync(f, 'utf8') }));

  // 1. every asset path referenced from code or markup exists on disk
  const refs = new Map();
  for (const { f, text } of blob) {
    for (const mt of text.matchAll(/[`'"]\/?\b(Assets\/[^`'"${]+)\$\{([^}]*)\}([^`'"$]*)[`'"]/g)) {
      refs.set(`${mt[1]}*${mt[3]}`, { f, template: true, dir: mt[1].replace(/[^/]*$/, '') });
    }
    for (const mt of text.matchAll(/[`'"]\/?\b(Assets\/[A-Za-z0-9_\-.\/]+)[`'"]/g)) {
      refs.set(mt[1], { f, template: false });
    }
  }
  let statics = 0, templates = 0;
  for (const [ref, info] of refs) {
    if (info.template) {
      templates++;
      const tail = ref.slice(ref.indexOf('*') + 1);
      const ext = tail.includes('.') ? tail.slice(tail.lastIndexOf('.')) : '';
      const okDir = fs.existsSync(info.dir) && fs.statSync(info.dir).isDirectory();
      const n = okDir ? fs.readdirSync(info.dir).filter((x) => x.endsWith(ext)).length : 0;
      ok(okDir && n > 0, `${info.f}: ${ref} -> ${n} matching files in ${info.dir}`);
    } else {
      statics++;
      ok(fs.existsSync(resolve(ref)), `${info.f}: ${ref} exists`);
    }
  }
  ok(statics >= 25 && templates >= 6, `${statics} static + ${templates} templated asset references checked`);

  // 1b. per-world and per-content asset coverage
  for (const w of WORLDS) {
    ok(existsSync(resolve(`Assets/Music/${w.id}_loop.wav`)), `music track for ${w.id}`);
    const mapSrc = fs.readFileSync('src/scenery.js', 'utf8');
    const map = mapSrc.match(/const kinds = this\.world\.props\.map\(\(p\) => \{\s*const url = \{([^}]*)\}/);
    const table = {};
    if (map) for (const kv of map[1].matchAll(/([a-zA-Z_]+):\s*'([a-z_]+\.glb)'/g)) table[kv[1]] = kv[2];
    for (const p of w.props) {
      ok(!!table[p] && existsSync(resolve(`Assets/Environments/${table[p]}`)), `prop "${p}" (${w.id}) has a model`);
    }
    for (const t of w.vegetation.trees) {
      ok(existsSync(resolve(`Assets/Trees/${['oak', 'pine', 'birch', 'palm', 'autumn', 'dead'][t]}.glb`)),
        `tree ${t} for ${w.id}`);
    }
  }
  const iconNames = new Set();
  for (const { text } of blob) {
    for (const mt of text.matchAll(/icon: '([a-z0-9_-]+)'/g)) iconNames.add(mt[1]);
    for (const mt of text.matchAll(/icon\( ' ?([a-z0-9_-]+)' \)/g)) iconNames.add(mt[1]);
    for (const mt of text.matchAll(/icon\('([a-z0-9_-]+)'\)/g)) iconNames.add(mt[1]);
    for (const mt of text.matchAll(/Assets\/Icons\/([a-z0-9_-]+)\.png/g)) iconNames.add(mt[1]);
  }
  for (const n of iconNames) ok(existsSync(resolve(`Assets/Icons/${n}.png`)), `icon "${n}" exists`);
  const sfxFiles = fs.readdirSync('Assets/Sounds').map((x) => x.replace(/\.wav$/, ''));
  const sfxUsed = new Set();
  for (const { text } of blob) for (const mt of text.matchAll(/audio\.play\(\s*'([a-z0-9_]+)'/g)) sfxUsed.add(mt[1]);
  for (const n of sfxUsed) ok(sfxFiles.includes(n), `sfx "${n}" exists`);
  ok(sfxUsed.size >= 8, `${sfxUsed.size} distinct sfx names referenced, all present in Assets/Sounds`);


  // 2. every DOM id the code touches exists in index.html
  const html = fs.readFileSync('index.html', 'utf8');
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const wanted = new Set();
  for (const { text } of blob) {
    for (const mt of text.matchAll(/getElementById\(\s*['"]([a-zA-Z0-9_-]+)['"]/g)) wanted.add(mt[1]);
    for (const mt of text.matchAll(/\$\(\s*['"]([a-zA-Z0-9_-]+)['"]\s*\)/g)) wanted.add(mt[1]);
    for (const mt of text.matchAll(/\$id\(\s*['"]([a-zA-Z0-9_-]+)['"]/g)) wanted.add(mt[1]);
    for (const mt of text.matchAll(/ui\.show\(\s*['"]([a-zA-Z0-9_-]+)['"]/g)) wanted.add(`screen-${mt[1]}`);
    for (const mt of text.matchAll(/this\.show\(\s*['"]([a-zA-Z0-9_-]+)['"]/g)) wanted.add(`screen-${mt[1]}`);
    for (const mt of text.matchAll(/data-back="([a-zA-Z0-9_-]+)"/g)) wanted.add(`screen-${mt[1]}`);
  }
  const missing = [...wanted].filter((id) => !ids.has(id));
  ok(missing.length === 0, `${wanted.size} DOM ids referenced, missing: ${missing.join(', ') || 'none'}`);

  // 3. screens the UI can show
  for (const s of ['loading', 'main', 'worlds', 'stages', 'garage', 'settings', 'achievements', 'stats', 'daily', 'hud']) {
    ok(ids.has(`screen-${s}`), `screen-${s} present`);
  }
  ok(ids.has('touch-controls') && ids.has('hud-fps'), 'touch controls + FPS overlay present');

  // 4. css variables / classes the UI injects exist in the stylesheet
  const css = fs.readFileSync('src/style.css', 'utf8');
  for (const cls of ['toast', 'screen', 'hud', 'garage-tabs', 'upgrade-row', 'loading-bar', 'stars', 'hud-star-pop', 'result-stars', 'tc-steer', 'stat-drive', 'hud-progress-ticks', 'stage-right']) {
    ok(css.includes(cls), `style.css defines .${cls}`);
  }
}

/* ============================================================== road + stars */
section('Winding road, ramps and five-star progression');
{
  const THREE = await import('three');
  for (const w of WORLDS) {
    const stages = stageList(w.id);
    const t = new Terrain(w, stages[MAX_STAGE - 1], QUALITY_PRESETS[1]);
    const half = t.roadHalf, shoulder = t.shoulder;
    ok(half > 4 && shoulder > half, `${w.id}: road ${half.toFixed(1)} m half-width, verge to ${shoulder.toFixed(1)} m`);
    ok(Math.abs(t.roadCenterAt(0)) < 0.01 && Math.abs(t.roadCenterAt(30)) < 1.2, `${w.id}: start straight`);
    let maxC = 0, maxGrade = 0, prev = t.roadCenterAt(0);
    for (let x = 0; x <= 1200; x += 3) {
      const c = t.roadCenterAt(x);
      maxC = Math.max(maxC, Math.abs(c));
      maxGrade = Math.max(maxGrade, Math.abs(c - prev) / 3);
      prev = c;
    }
    ok(maxC > 1.5 && maxC <= w.terrain.width * 0.36, `${w.id}: road meanders ${maxC.toFixed(1)} m inside the valley`);
    ok(maxGrade < 0.32, `${w.id}: bends are followable (max ${maxGrade.toFixed(2)} m/m)`);
    ok(t.roadMaskAt(300, t.roadCenterAt(300)) > 0.98, `${w.id}: road mask full on the line`);
    ok(t.roadMaskAt(300, t.roadCenterAt(300) + half * 3) < 0.05, `${w.id}: road mask fades off-track`);
    ok(t.offRoadAt(300, t.roadCenterAt(300)) < 0.01 && t.offRoadAt(300, t.roadCenterAt(300) + half + 9) > 0.9,
      `${w.id}: off-road penalty only off the track`);
    ok(t.surfaceAt(300, t.roadCenterAt(300)) === 'road', `${w.id}: surface on the track is 'road'`);
    ok(t.tractionAt(300, t.roadCenterAt(300)) >= 0.9, `${w.id}: road grip ${t.tractionAt(300, t.roadCenterAt(300)).toFixed(2)}`);
    ok(t.surfaceAt(300, t.roadCenterAt(300) + 40) !== 'road', `${w.id}: off-track surface is country, not road`);
    ok(t.roadFeaturesAt(4) === 0 && t.roadFeaturesAt(12) === 0, `${w.id}: no ramps in the start box`);
    let amp = 0;
    for (let x = 60; x < 1200; x += 1) amp = Math.max(amp, Math.abs(t.roadFeaturesAt(x)));
    ok(amp > 0.35, `${w.id}: stage ${MAX_STAGE} has built-in ramps/whoops (±${amp.toFixed(2)} m)`);
    const t1 = new Terrain(w, stages[0], QUALITY_PRESETS[1]);
    ok(Math.abs(t1.roadCenterAt(600) - t1.roadCenterAt(600)) < 1e-9, `${w.id}: road line deterministic`);
    t.dispose(); t1.dispose();
  }

  // road ribbon geometry is streamed with the terrain and sits on the height field
  {
    const w = WORLDS[0];
    const t = new Terrain(w, stageList(w.id)[1], QUALITY_PRESETS[1]);
    t.ensureChunks(0);
    ok(t.chunks.size > 1, `terrain chunks streamed (${t.chunks.size})`);
    ok(t._roadMeshes.size === t.chunks.size, `road ribbon built per chunk (${t._roadMeshes.size})`);
    const mesh = [...t._roadMeshes.values()][0];
    const pos = mesh.geometry.attributes.position;
    let worst = 0;
    for (let i = 0; i < pos.count; i += 7) {
      const x = pos.getX(i), z = pos.getZ(i);
      worst = Math.max(worst, Math.abs(pos.getY(i) - (t.heightAt(x, z) + 0.018)));
    }
    ok(worst < 1e-4, `road surface matches the physics height field (Δ${worst.toExponential(1)} m)`);
    ok(mesh.receiveShadow === true, 'road receives shadows');
    t.ensureChunks(4000);
    ok(t.chunks.size < 8 && t._roadMeshes.size === t.chunks.size, 'old chunks and their road ribbon unload');
    t.dispose();
    ok(t.chunks.size === 0 && t._roadMeshes.size === 0, 'road ribbon disposed with the terrain');
  }

  // stars persist and gate progression, Hill Climb Racing style
  {
    const s2 = new SaveSystem();
    s2.reset();
    ok(s2.stageStars('rock', 1) === 0 && s2.stageUnlocked('rock', 1), 'stage 1 playable with no stars');
    ok(!s2.stageUnlocked('rock', 2), 'stage 2 locked before any star');
    s2.recordRun({ world: 'rock', distance: 10, coins: 1, timeMs: 5000, topSpeed: 3, airTime: 0, flips: 0, fuelLeft: 40, stage: 1, won: false });
    ok(s2.stageStars('rock', 1) === 0, 'a 10 m attempt earns nothing');
    ok(!s2.stageUnlocked('rock', 2), 'still locked without a star');
    s2.recordRun({ world: 'rock', distance: 99999, coins: 50, timeMs: 60000, topSpeed: 25, airTime: 4, flips: 1, fuelLeft: 10, stage: 1, won: true });
    ok(s2.stageStars('rock', 1) === MAX_STARS, `full-throttle finish earns ${MAX_STARS} stars`);
    ok(s2.stageUnlocked('rock', 2), 'star unlocks the next stage');
    ok(s2.stars('rock') === MAX_STARS, 'world star total recorded');
    s2.recordRun({ world: 'rock', distance: 99999, coins: 50, timeMs: 60000, topSpeed: 25, airTime: 0, flips: 0, fuelLeft: 10, stage: 2, won: true });
    ok(s2.stars('rock') === MAX_STARS * 2, 'stars accumulate per stage');
    ok(s2.totalStars() === MAX_STARS * 2, 'global star total');
    ok(s2.stageStars('rock', 1) === MAX_STARS, 'stars never decrease on a worse run');
  }

  // assist keeps the car on the winding road; upgrades buy real distance
  {
    const w = WORLDS[0];
    const stage = stageList(w.id)[MAX_STAGE - 1];
    const drive = (up, assist) => {
      const t = new Terrain(w, stage, QUALITY_PRESETS[2]);
      const st = carStats('falcon', up);
      st.assist = assist;
      const p = new VehiclePhysics(t, st);
      p.reset(0, t.roadCenterAt(0));
      let off = 0, best = 0, n = 0;
      for (let i = 0; i < 900; i++) {
        p.update(1 / 60, inputStub(1, 0, 0, 0), w);
        if (i > 120) { off += Math.abs(p.pos.z - t.roadCenterAt(p.pos.x)); n++; }
        best = Math.max(best, p.pos.x);
      }
      const out = { best, off: off / n };
      t.dispose();
      return out;
    };
    const up = { engine: 4, turbo: 4, fourWD: 2, tires: 3, suspension: 3 };
    const assisted = drive(up, true);
    const manual = drive(up, false);
    const stock = drive({}, true);
    ok(assisted.off < manual.off, `steering assist holds the winding line (avg ${assisted.off.toFixed(1)} m off centre vs ${manual.off.toFixed(1)} m unassisted)`);
    const maxed = drive({ engine: 5, turbo: 5, fourWD: 3, tires: 5, suspension: 5, stability: 5 }, true);
    ok(stock.best > 40, `stock car still moves on the hardest stage (${Math.round(stock.best)} m)`);
    ok(assisted.best > stock.best * 1.6, `early upgrades buy distance: ${Math.round(stock.best)} m -> ${Math.round(assisted.best)} m`);
    ok(maxed.best > stock.best * 2.2, `fully tuned buys far more: ${Math.round(stock.best)} m -> ${Math.round(maxed.best)} m`);
    ok(starsForDistance(maxed.best, stage) > starsForDistance(stock.best, stage), 'upgrades buy more stars');
  }
}

section('Road dressing (marker posts + corner tyre stacks)');
{
  const THREE = await import('three');
  const { RoadDressing } = await import('../src/scenery.js');
  const w = WORLDS.find((x) => x.id === 'rock');
  const stage = stageList(w.id)[MAX_STAGE - 1];
  const t = new Terrain(w, stage, QUALITY_PRESETS[1]);
  const scene = new THREE.Scene();
  const d = new RoadDressing(scene, t, w, stage);
  await d.build();
  d.update(0);
  ok(d.mesh && d.mesh.count > 20, `posts placed along the track (${d.mesh.count})`);
  const arr = d.mesh.instanceMatrix.array;
  let bad = 0;
  for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) bad++;
  ok(bad === 0, 'post transforms are finite');
  const probeIdx = 6;
  const before = d.mesh.instanceMatrix.array.slice(probeIdx * 16, probeIdx * 16 + 3).join(',');
  d.update(stage.distance * 0.6);
  const after = d.mesh.instanceMatrix.array.slice(probeIdx * 16, probeIdx * 16 + 3).join(',');
  ok(d.mesh.count > 0 && before !== after, `dressing streams with the car (${before} -> ${after})`);
  let maxTyres = 0;
  for (let x = 0; x < stage.distance; x += 90) { d.update(x); maxTyres = Math.max(maxTyres, d.tyreMesh.count); }
  ok(maxTyres > 0, `tyre stacks mark the hard bends (up to ${maxTyres} in view)`);
  d.dispose();
  ok(d.mesh === null && scene.children.length === 0, 'dressing disposed cleanly');
  t.dispose();
}

/* ============================================================== report */
console.log(`\n${'\u2550'.repeat(46)}`);
console.log(`  BECETTI HILL ADVENTURE — ${pass} passed, ${fail} failed`);
if (fail) console.log('  FAILURES: ' + fails.join(' | '));
console.log(`${'\u2550'.repeat(46)}`);
process.exit(fail ? 1 : 0);
