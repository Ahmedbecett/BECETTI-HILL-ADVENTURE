/** BECETTI save system — localStorage with schema migration + cloud-safe export. */
import { deepClone } from './util.js';
import { DEFAULT_SAVE as DS, ACHIEVEMENTS } from './data.js';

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
    for (const id of ['engine', 'tires', 'suspension', 'fuelTank', 'stability']) {
      if (typeof data.upgrades[id] !== 'number') data.upgrades[id] = 0;
    }
    return data;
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
    d.totalRuns++;
    d.totalDistance += distance;
    d.totalAirTime += airTime;
    d.bestSpeed = Math.max(d.bestSpeed, topSpeed);
    d.bestFlips = Math.max(d.bestFlips, flips);
    d.bestDistance = Math.max(d.bestDistance || 0, distance);
    const wp = d.progress[world] || { best: 0, stage: 1, runs: 0, coins: 0 };
    wp.runs++;
    wp.coins += coins;
    if (distance > wp.best) wp.best = Math.round(distance);
    if (won && stage >= wp.stage) wp.stage = Math.min(6, stage + 1);
    d.progress[world] = wp;
    d.totalCoins += coins;
    const st = d.stats;
    st[`${world}_runs`] = (st[`${world}_runs`] || 0) + 1;
    st[`${world}_best`] = Math.max(st[`${world}_best`] || 0, Math.round(distance));
    st[`${world}_wins`] = (st[`${world}_wins`] || 0) + (won ? 1 : 0);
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

  checkAchievements() {
    const d = this.data;
    const has = (id) => !!d.achievements[id];
    if (d.totalRuns >= 1 && !has('first_run')) this.unlock('first_run');
    if (d.totalCoins >= 100) this.unlock('coin_100');
    if (d.totalCoins >= 1000) this.unlock('coin_1000');
    if (d.bestDistance >= 5000) this.unlock('dist_5k');
    if (d.bestDistance >= 20000) this.unlock('dist_20k');
    if (d.totalAirTime >= 3) this.unlock('air_3');
    if (d.bestFlips >= 1) this.unlock('flip');
    if (d.cars.owned.length >= 3) this.unlock('garage_full');
    const worldsDone = Object.values(d.progress).filter((p) => p.runs > 0).length;
    if (worldsDone >= 6) this.unlock('all_worlds');
    const maxed = Object.entries(d.upgrades).some(([k, v]) => v >= 5);
    if (maxed) this.unlock('upgrade_max');
    if (Object.values(d.progress).some((p) => p.stage >= 6)) this.unlock('survivor');
  }

  bestFor(world) {
    return this.data.progress[world]?.best || 0;
  }

  stageFor(world) {
    return this.data.progress[world]?.stage || 1;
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
