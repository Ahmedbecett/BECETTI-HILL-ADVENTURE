/** BECETTI HILL ADVENTURE — game data: worlds, upgrades, stages, achievements, challenges. */

import { VEHICLES as CARS } from './models.js';

export { CARS };

export const WORLDS = [
  {
    id: 'greenhills', name: 'Green Hills', tagline: 'Rolling meadows and soft climbs',
    desc: 'Lush grass, oak groves and gentle hills. Perfect for learning the ropes.',
    palette: {
      base: [96, 150, 62], patch: [130, 178, 78], rock: [122, 118, 110], dirt: [140, 108, 70],
      roughMin: 0.55, roughMax: 0.95,
    },
    terrain: { amp: 7.5, freq: 0.011, ridge: 0.25, rough: 0.55, flat: 46, width: 60, maxSlope: 0.42 },
    sky: { top: [72, 140, 214], bottom: [188, 220, 244], sun: [1.0, 0.96, 0.86], sunPos: [0.5, 0.72, 0.35], fog: [0.012, 196, 224, 240], clouds: 0.75 },
    weather: { type: 'clear', intensity: 0.15 },
    ambient: 'birds', music: 'menu',
    vegetation: { trees: [0, 2, 4], grass: 1.0, bushes: 0.7, flowers: 0.8, rocks: 0.35, density: 0.9 },
    props: ['fence', 'barn', 'hay', 'flag'],
    traction: { ground: 1.0, dirt: 0.94, grass: 0.9, rock: 0.86, sand: 0.9, snow: 0.62, mud: 0.7 , ice: 0.72 },
    fuelDrain: 1.0, coinDensity: 1.0, dust: [0.55, 0.48, 0.36],
  },
  {
    id: 'desert', name: 'Desert', tagline: 'Dunes, canyons and scorching sand',
    desc: 'Loose sand steals grip. Cacti, red rock and a blazing sun.',
    palette: {
      base: [214, 182, 128], patch: [232, 206, 152], rock: [168, 108, 74], dirt: [188, 146, 96],
      roughMin: 0.6, roughMax: 0.96,
    },
    terrain: { amp: 11, freq: 0.009, ridge: 0.4, rough: 0.5, flat: 40, width: 70, maxSlope: 0.5 },
    sky: { top: [96, 158, 220], bottom: [244, 214, 168], sun: [1.0, 0.9, 0.7], sunPos: [0.6, 0.8, 0.25], fog: [0.014, 238, 208, 168], clouds: 0.28 },
    weather: { type: 'heat', intensity: 0.35 },
    ambient: 'wind', music: 'desert',
    vegetation: { trees: [3], grass: 0.15, bushes: 0.25, flowers: 0.1, rocks: 0.8, density: 0.55 },
    props: ['cactus', 'barrel', 'flag'],
    traction: { ground: 0.92, dirt: 0.9, grass: 0.9, rock: 0.88, sand: 0.78, snow: 0.6, mud: 0.7 , ice: 0.68 },
    fuelDrain: 1.15, coinDensity: 1.15, dust: [0.82, 0.7, 0.5],
  },
  {
    id: 'snow', name: 'Snow Mountains', tagline: 'Icy peaks and whiteout climbs',
    desc: 'Low traction on ice and powder. Snowfall, pines and freezing wind.',
    palette: {
      base: [222, 230, 240], patch: [202, 216, 234], rock: [110, 118, 132], dirt: [150, 158, 172],
      roughMin: 0.25, roughMax: 0.7,
    },
    terrain: { amp: 17, freq: 0.008, ridge: 0.75, rough: 0.7, flat: 44, width: 56, maxSlope: 0.62 },
    sky: { top: [108, 148, 196], bottom: [214, 228, 244], sun: [1.0, 0.97, 0.9], sunPos: [0.4, 0.5, 0.4], fog: [0.02, 208, 222, 238], clouds: 0.9 },
    weather: { type: 'snow', intensity: 0.8 },
    ambient: 'wind', music: 'snow',
    vegetation: { trees: [1], grass: 0.1, bushes: 0.2, flowers: 0.0, rocks: 0.75, density: 0.6 },
    props: ['flag', 'barrel'],
    traction: { ground: 0.68, dirt: 0.72, grass: 0.7, rock: 0.62, sand: 0.6, snow: 0.5, mud: 0.55 , ice: 0.42 },
    fuelDrain: 1.35, coinDensity: 1.3, dust: [0.95, 0.96, 1.0],
  },
  {
    id: 'forest', name: 'Forest', tagline: 'Dense pines, mist and wildlife',
    desc: 'Tall pines, thick bushes and muddy trails under a green canopy.',
    palette: {
      base: [70, 118, 54], patch: [96, 146, 62], rock: [104, 108, 100], dirt: [96, 74, 52],
      roughMin: 0.6, roughMax: 0.95,
    },
    terrain: { amp: 9, freq: 0.013, ridge: 0.35, rough: 0.65, flat: 40, width: 52, maxSlope: 0.5 },
    sky: { top: [68, 120, 168], bottom: [176, 208, 208], sun: [0.95, 0.98, 0.88], sunPos: [0.35, 0.6, 0.5], fog: [0.022, 168, 196, 188], clouds: 0.85 },
    weather: { type: 'rain', intensity: 0.35 },
    ambient: 'forest', music: 'forest',
    vegetation: { trees: [1, 0, 4], grass: 1.2, bushes: 1.2, flowers: 0.6, rocks: 0.5, density: 1.4 },
    props: ['fence', 'flag'],
    traction: { ground: 0.95, dirt: 0.88, grass: 0.86, rock: 0.84, sand: 0.88, snow: 0.6, mud: 0.66 , ice: 0.6 },
    fuelDrain: 1.1, coinDensity: 1.1, dust: [0.42, 0.38, 0.3],
  },
  {
    id: 'volcano', name: 'Volcano', tagline: 'Obsidian fields and molten cracks',
    desc: 'Dark basalt, glowing lava seams and ash in the air. Brutal grip changes.',
    palette: {
      base: [52, 46, 44], patch: [78, 66, 60], rock: [40, 36, 34], dirt: [64, 52, 46],
      roughMin: 0.45, roughMax: 0.9,
    },
    terrain: { amp: 14, freq: 0.01, ridge: 0.85, rough: 0.8, flat: 42, width: 58, maxSlope: 0.58 },
    sky: { top: [58, 42, 52], bottom: [196, 110, 72], sun: [1.0, 0.72, 0.45], sunPos: [0.5, 0.42, 0.4], fog: [0.02, 150, 96, 78], clouds: 0.55 },
    weather: { type: 'ash', intensity: 0.7 },
    ambient: 'volcano', music: 'volcano',
    vegetation: { trees: [5], grass: 0.06, bushes: 0.12, flowers: 0.02, rocks: 1.1, density: 0.5 },
    props: ['barrel', 'flag'],
    traction: { ground: 0.9, dirt: 0.86, grass: 0.8, rock: 0.94, sand: 0.82, snow: 0.6, mud: 0.7 , ice: 0.55 },
    fuelDrain: 1.45, coinDensity: 1.4, dust: [0.3, 0.26, 0.24],
  },
  {
    id: 'countryside', name: 'Countryside', tagline: 'Farms, hay fields and country lanes',
    desc: 'Patchwork fields, barns, hay bales and a slow windmill on the hill.',
    palette: {
      base: [118, 164, 70], patch: [156, 186, 84], rock: [128, 124, 112], dirt: [150, 118, 78],
      roughMin: 0.55, roughMax: 0.95,
    },
    terrain: { amp: 6, freq: 0.012, ridge: 0.2, rough: 0.45, flat: 50, width: 64, maxSlope: 0.38 },
    sky: { top: [84, 152, 216], bottom: [206, 228, 236], sun: [1.0, 0.95, 0.82], sunPos: [0.45, 0.66, 0.4], fog: [0.012, 210, 226, 232], clouds: 0.7 },
    weather: { type: 'clear', intensity: 0.2 },
    ambient: 'birds', music: 'country',
    vegetation: { trees: [0, 2, 4], grass: 1.1, bushes: 0.8, flowers: 0.9, rocks: 0.3, density: 0.85 },
    props: ['barn', 'hay', 'fence', 'windmill', 'tractor', 'flag'],
    traction: { ground: 1.0, dirt: 0.96, grass: 0.94, rock: 0.86, sand: 0.9, snow: 0.62, mud: 0.72 , ice: 0.66 },
    fuelDrain: 0.95, coinDensity: 1.05, dust: [0.6, 0.54, 0.4],
  },
];

export const UPGRADES = [
  { id: 'engine', name: 'Engine', icon: 'gear', max: 5, costs: [800, 1800, 3600, 7000, 12000], desc: 'More horsepower and torque for faster acceleration and top speed.', stat: 'Power', per: 0.13 },
  { id: 'tires', name: 'Tires', icon: 'cart', max: 5, costs: [700, 1600, 3200, 6200, 10500], desc: 'Stickier compound and deeper tread for grip on dirt, snow and mud.', stat: 'Grip', per: 0.07 },
  { id: 'suspension', name: 'Suspension', icon: 'gear', max: 5, costs: [750, 1700, 3400, 6600, 11200], desc: 'Longer travel and stiffer damping to absorb jumps and landings.', stat: 'Travel', per: 0.09 },
  { id: 'fuelTank', name: 'Fuel Tank', icon: 'fuel', max: 5, costs: [600, 1400, 2900, 5600, 9800], desc: 'Bigger tank so you can drive further before running dry.', stat: 'Capacity', per: 0.16 },
  { id: 'stability', name: 'Stability', icon: 'star', max: 5, costs: [650, 1500, 3100, 6000, 10200], desc: 'Lower center of gravity and wider track to resist rollovers.', stat: 'Stability', per: 0.08 },
];

export const PAINTS = [
  { id: 'crimson', name: 'Crimson', hex: '#c8202c', price: 0 },
  { id: 'azure', name: 'Azure', hex: '#1d5fa8', price: 0 },
  { id: 'amber', name: 'Amber', hex: '#e07b1c', price: 1200 },
  { id: 'emerald', name: 'Emerald', hex: '#2fa84f', price: 1200 },
  { id: 'violet', name: 'Violet', hex: '#6a2fb0', price: 1800 },
  { id: 'graphite', name: 'Graphite', hex: '#3a3f46', price: 1800 },
  { id: 'ivory', name: 'Ivory', hex: '#e8e2d2', price: 2200 },
  { id: 'magenta', name: 'Magenta', hex: '#c2237a', price: 2200 },
  { id: 'gold', name: 'Gold', hex: '#d4a017', price: 3500 },
  { id: 'midnight', name: 'Midnight', hex: '#16233f', price: 3500 },
];

export const RIMS = [
  { id: 'sport', name: 'Sport', price: 0 },
  { id: 'offroad', name: 'Off-Road', price: 900 },
  { id: 'classic', name: 'Classic', price: 1500 },
  { id: 'forged', name: 'Forged', price: 2600 },
];

export function stageList(worldId) {
  const world = WORLDS.find((w) => w.id === worldId);
  const base = { greenhills: 1, desert: 1.15, snow: 1.35, forest: 1.2, volcano: 1.45, countryside: 1.05 }[worldId] || 1;
  const stages = [];
  for (let i = 1; i <= 6; i++) {
    stages.push({
      index: i,
      name: `Stage ${i}`,
      distance: Math.round((260 + i * 170) * base),
      reward: Math.round((400 + i * 260) * base),
      fuelBonus: 0,
      hilliness: Math.min(1, 0.25 + i * 0.14),
      coinBonus: 1 + i * 0.08,
      description: i === 1 ? 'Warm-up run' : i < 4 ? 'Technical climb' : i < 6 ? 'Extreme ascent' : 'Summit attempt',
    });
  }
  return stages;
}

export const ACHIEVEMENTS = [
  { id: 'first_run', name: 'First Tracks', desc: 'Finish your first run.', reward: 250, icon: 'flag' },
  { id: 'coin_100', name: 'Coin Collector', desc: 'Collect 100 coins in total.', reward: 400, icon: 'coin' },
  { id: 'coin_1000', name: 'Treasure Hunter', desc: 'Collect 1,000 coins in total.', reward: 1500, icon: 'coin' },
  { id: 'dist_5k', name: 'Long Haul', desc: 'Drive 5,000 m in a single run.', reward: 600, icon: 'speedometer' },
  { id: 'dist_20k', name: 'Marathon Driver', desc: 'Drive 20,000 m in a single run.', reward: 2000, icon: 'speedometer' },
  { id: 'air_3', name: 'Air Time', desc: 'Stay airborne for 3 seconds.', reward: 500, icon: 'star' },
  { id: 'flip', name: 'Stunt Driver', desc: 'Land a full flip.', reward: 1200, icon: 'trophy' },
  { id: 'all_worlds', name: 'World Traveler', desc: 'Complete a run in all six worlds.', reward: 2500, icon: 'globe' },
  { id: 'upgrade_max', name: 'Fully Tuned', desc: 'Max any upgrade to level 5.', reward: 1500, icon: 'gear' },
  { id: 'daily_3', name: 'Daily Devotee', desc: 'Complete 3 daily challenges.', reward: 1000, icon: 'crown' },
  { id: 'garage_full', name: 'Full Garage', desc: 'Own 3 vehicles.', reward: 2000, icon: 'cart' },
  { id: 'survivor', name: 'Summit Survivor', desc: 'Reach Stage 6 in any world.', reward: 3000, icon: 'trophy' },
];

/** Deterministic daily challenges from the calendar date. */
export function dailyChallenges(date = new Date()) {
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const rnd = (n) => {
    h = (h * 1664525 + 1013904223) >>> 0;
    return h % n;
  };
  const world = WORLDS[rnd(WORLDS.length)].id;
  const pool = [
    { type: 'distance', target: 900 + rnd(2200), text: (v) => `Drive ${v} m in one run`, reward: 500 + rnd(500) },
    { type: 'coins', target: 20 + rnd(80), text: (v) => `Collect ${v} coins`, reward: 400 + rnd(400) },
    { type: 'speed', target: 70 + rnd(50), text: (v) => `Reach ${v} km/h`, reward: 450 + rnd(450) },
    { type: 'airtime', target: 1.2 + rnd(20) / 10, text: (v) => `Fly for ${v.toFixed(1)} s total`, reward: 600 + rnd(500) },
    { type: 'world', target: 600 + rnd(1400), text: (v) => `Drive ${v} m in ${WORLDS.find((w) => w.id === world).name}`, reward: 700 + rnd(600), world },
    { type: 'fuel', target: 40 + rnd(40), text: (v) => `Finish a run with ${v}% fuel left`, reward: 550 + rnd(450) },
  ];
  const picks = [];
  const used = new Set();
  while (picks.length < 3) {
    const i = rnd(pool.length);
    if (used.has(i)) continue;
    used.add(i);
    const p = pool[i];
    picks.push({ id: `${key}-${i}`, type: p.type, target: p.target, text: p.text(p.target), reward: p.reward, world: p.world || null, date: key });
  }
  return picks;
}

export const QUALITY_PRESETS = [
  { id: 'low', name: 'Low', pixelRatio: 0.75, shadows: 0, shadowMap: 512, grass: 6000, trees: 220, rocks: 120, particles: 0.5, drawDistance: 260, lod: 2 },
  { id: 'medium', name: 'Medium', pixelRatio: 1, shadows: 1, shadowMap: 1024, grass: 16000, trees: 420, rocks: 240, particles: 0.75, drawDistance: 380, lod: 1 },
  { id: 'high', name: 'High', pixelRatio: 1.25, shadows: 2, shadowMap: 2048, grass: 32000, trees: 640, rocks: 380, particles: 1, drawDistance: 520, lod: 1 },
  { id: 'ultra', name: 'Ultra', pixelRatio: 1.6, shadows: 2, shadowMap: 4096, grass: 60000, trees: 900, rocks: 520, particles: 1.4, drawDistance: 700, lod: 0 },
];

export const DEFAULT_SAVE = {
  version: 1,
  coins: 1200,
  totalCoins: 0,
  totalDistance: 0,
  totalRuns: 0,
  totalAirTime: 0,
  bestSpeed: 0,
  bestFlips: 0,
  cars: { owned: ['falcon'], selected: 'falcon', paints: {}, rims: {} },
  upgrades: {},
  progress: {},
  dailies: {},
  achievements: {},
  stats: {},
  settings: { quality: 'high', music: 0.7, sfx: 0.85, engine: 0.9, shake: true, touch: true, fps: false, autoQuality: true, units: 'kmh', camera: 'chase' },
  seenIntro: false,
};

export function carStats(carId, upgrades) {
  const car = CARS.find((c) => c.id === carId) || CARS[0];
  const up = (id) => (upgrades?.[id] || 0);
  const per = (id) => UPGRADES.find((u) => u.id === id).per;
  return {
    power: car.power * (1 + per('engine') * up('engine')),
    grip: car.grip * (1 + per('tires') * up('tires')),
    suspension: car.suspension * (1 + UPGRADES.find((u) => u.id === 'suspension').per * up('suspension')),
    fuel: car.fuel * (1 + UPGRADES.find((u) => u.id === 'fuelTank').per * up('fuelTank')),
    stability: car.stability * (1 + UPGRADES.find((u) => u.id === 'stability').per * up('stability')),
    mass: car.mass,
    body: car.body,
  };
}
