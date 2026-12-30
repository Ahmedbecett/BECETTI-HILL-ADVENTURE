/** BECETTI save system — localStorage with schema migration + cloud-safe export. */
import { deepClone } from './util.js';
import { DEFAULT_SAVE as DS, ACHIEVEMENTS, WORLDS, CARS, stageList, starsForDistance, MAX_STAGE } from './data.js';

const KEY = 'becetti_hill_adventure_save_v1';

export class SaveSystem {
  constructor() {
    this.data = this.load();
    this.listeners = [];
    this._saveTimer = null;
  }

  load() {
    let data = deepClone(DS);
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        data = this.migrate(parsed);
      }
    } catch (e) { /* corrupted save -> fresh */ }
    // ensure upgrade keys exist
    for (const id of ['engine', 'turbo', 'fourWD', 'tires', 'suspension', 'fuelTank', 'stability']) {
      if (typeof data.upgrades[id] !== 'number') data.upgrades[id] = 0;
    }
    for (const w of WORLDS) this._progress(w.id, data);
    return data;
  }

  _progress(worldId, store = this.data) {
    const p = store.progress[worldId] || (store.progress[worldId] = {});
    p.best = p.best || 0;
    p.runs = p.runs || 0;
    p.coins = p.coins || 0;
    p.stage = Math.min(MAX_STAGE, Math.max(1, p.stage || 1));
    if (!p.stars || typeof p.stars !== 'object') p.stars = {};
    for (let i = 1; i <= MAX_STAGE; i++) p.stars[i] = Math.max(0, Math.min(5, p.stars[i] || 0));
    if (!p.bestCoins) p.bestCoins = 0;
    return p;
  }

  migrate(parsed) {
    const base = deepClone(DS);
    const out = { ...base, ...parsed };
    out.settings = { ...base.settings, ...(parsed.settings || {}) };
    out.cars = { ...base.cars, ...(parsed.cars || {}) };
    out.upgrades = { ...base.upgrades, ...(parsed.upgrades || {}) };
    out.stats = { ...base.stats, ...(parsed.stats || {}) };
    if (!Array.isArray(out.cars.owned) || !out.cars.owned.length) out.cars.owned = ['falcon'];
    return out;
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
      this.emit();
    } catch (e) { /* storage full/blocked */ }
  }

  saveSoon(delay = 200) {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.save(), delay);
  }

  onChange(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach((f) => f(this.data)); }

  /* ------------------------------------------------------------ helpers */
  addCoins(n) {
    this.data.coins += n;
    this.data.totalCoins += Math.max(0, n);
    this.saveSoon();
  }

  spend(n) {
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.saveSoon();
    return true;
  }

  recordRun({ world, distance, coins, timeMs, topSpeed, airTime, flips, fuelLeft, stage, won }) {
    const d = this.data;
    const stageDef = stageList(world).find((s) => s.index === stage) || stageList(world)[0];
    const stars = starsForDistance(distance, stageDef);
    d.totalRuns++;
    d.totalDistance += distance;
    d.totalAirTime += airTime;
    d.bestSpeed = Math.max(d.bestSpeed, topSpeed);
    d.bestFlips = Math.max(d.bestFlips, flips);
    d.bestDistance = Math.max(d.bestDistance || 0, distance);
    const wp = this._progress(world);
    wp.runs++;
    wp.coins += coins;
    if (distance > wp.best) wp.best = Math.round(distance);
    wp.bestCoins = Math.max(wp.bestCoins || 0, coins);
    if (stars > (wp.stars[stage] || 0)) wp.stars[stage] = stars;
    // next stage unlocks from the very first star, like Hill Climb Racing
    if (stars >= 1 && stage >= wp.stage && wp.stage < MAX_STAGE) wp.stage = stage + 1;
    d.progress[world] = wp;
    d.totalCoins += coins;
    const st = d.stats;
    st[`${world}_runs`] = (st[`${world}_runs`] || 0) + 1;
    st[`${world}_best`] = Math.max(st[`${world}_best`] || 0, Math.round(distance));
    st[`${world}_wins`] = (st[`${world}_wins`] || 0) + (won ? 1 : 0);
    st[`${world}_stars_${stage}`] = Math.max(st[`${world}_stars_${stage}`] || 0, stars);
    d.lastStars = stars;
    d.coins += coins;
    this.checkAchievements();
    this.saveSoon();
  }

  completeDaily(id, reward) {
    this.data.dailies[id] = { done: true, when: Date.now() };
    this.data.coins += reward;
    this.data.totalCoins += reward;
    this.dailiesDone = Object.values(this.data.dailies).filter((d) => d.done).length;
    if (this.dailiesDone >= 3) this.unlock('daily_3');
    this.saveSoon();
  }

  /** award an achievement (coins + listener notification) */
  unlock(id) {
    if (this.data.achievements[id]) return false;
    const ach = ACHIEVEMENTS.find((a) => a.id === id);
    if (!ach) return false;
    this.data.achievements[id] = { when: Date.now() };
    this.data.coins += ach.reward;
    this.data.totalCoins += ach.reward;
    this.onUnlock && this.onUnlock(ach);
    this.saveSoon();
    return true;
  }

  /** total stars across every world/stage */
  totalStars() {
    let n = 0;
    for (const w of WORLDS) n += this.stars(w.id);
    return n;
  }

  /** stars earned in one world */
  stars(worldId) {
    const p = this.data.progress[worldId];
    if (!p || !p.stars) return 0;
    return Object.values(p.stars).reduce((a, b) => a + (b || 0), 0);
  }

  /** stars for one stage */
  stageStars(worldId, stage) {
    return this.data.progress[worldId]?.stars?.[stage] || 0;
  }

  /** stage N is playable when the previous one has at least one star */
  stageUnlocked(worldId, stage) {
    if (stage <= 1) return true;
    if (stage <= (this.data.progress[worldId]?.stage || 1)) return true;
    return this.stageStars(worldId, stage - 1) >= 1;
  }

  worldUnlocked(worldId) {
    const i = WORLDS.findIndex((w) => w.id === worldId);
    if (i <= 0) return true;
    const prev = WORLDS[i - 1];
    return this.stageStars(prev.id, MAX_STAGE) >= 1 || this.stars(prev.id) >= MAX_STAGE;
  }

  checkAchievements() {
    const d = this.data;
    const has = (id) => !!d.achievements[id];
    const stars = this.totalStars();
    if (stars >= 25) this.unlock('stars_25');
    if (stars >= 60) this.unlock('stars_60');
    if (this.stageStars('rock', MAX_STAGE) >= 5) this.unlock('rock_five');
    if (this.stageStars('plateau', MAX_STAGE) >= 5) this.unlock('plateau_five');
    if (d.totalRuns >= 1 && !has('first_run')) this.unlock('first_run');
    if (d.totalCoins >= 100) this.unlock('coin_100');
    if (d.totalCoins >= 1000) this.unlock('coin_1000');
    if (d.bestDistance >= 5000) this.unlock('dist_5k');
    if (d.bestDistance >= 20000) this.unlock('dist_20k');
    if (d.totalAirTime >= 3) this.unlock('air_3');
    if (d.bestFlips >= 1) this.unlock('flip');
    if (d.cars.owned.length >= 3) this.unlock('garage_full');
    if (d.cars.owned.length >= CARS.length) this.unlock('full_garage');
    const worldsDone = Object.values(d.progress).filter((p) => p.runs > 0).length;
    if (worldsDone >= 6) this.unlock('all_worlds');
    const maxed = Object.entries(d.upgrades).some(([k, v]) => v >= 5);
    if (maxed) this.unlock('upgrade_max');
    if (Object.values(d.progress).some((p) => (p.stars?.[MAX_STAGE] || 0) >= 1)) this.unlock('survivor');
  }

  bestFor(world) {
    return this.data.progress[world]?.best || 0;
  }

  stageFor(world) {
    return Math.min(MAX_STAGE, this.data.progress[world]?.stage || 1);
  }

  reset() {
    this.data = deepClone(DS);
    this.save();
  }

  export() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.data))));
  }

  import(code) {
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(code))));
      this.data = this.migrate(parsed);
      this.save();
      return true;
    } catch (e) { return false; }
  }
}
