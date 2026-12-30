/** BECETTI UI controller — DOM screens, menus, HUD, toasts and touch controls. */
import { WORLDS, CARS, UPGRADES, PAINTS, RIMS, ACHIEVEMENTS, stageList, dailyChallenges, QUALITY_PRESETS, carStats, MAX_STAGE, MAX_STARS, STAT_LIMITS } from './data.js';
import { fmtInt, fmtMoney, formatTime } from './util.js';

const $ = (id) => document.getElementById(id);
const icon = (n) => `Assets/Icons/${n}.png`;

export class UI {
  constructor(game) {
    this.game = game;
    this.save = game.save;
    this.screen = 'loading';
    this.garageTab = 'upgrades';
    this.selectedWorld = WORLDS[0].id;
    this.selectedStage = 1;
    this._bind();
  }

  /* ------------------------------------------------------------- helpers */
  get showTouch() {
    if (!this.isTouch) this.isTouch = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    return this.isTouch && this.save.data.settings.touch !== false;
  }

  show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $(`screen-${name}`);
    if (el) el.classList.add('active');
    this.screen = name;
    if (name === 'hud' && this.showTouch) $('touch-controls').classList.add('on');
    else $('touch-controls').classList.remove('on');
    this.refreshWallet();
  }

  hideAll() {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  }

  refreshWallet() {
    document.querySelectorAll('.wallet-coins, #menu-coins').forEach((el) => { el.textContent = fmtInt(this.save.data.coins); });
  }

  toast(text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    $('toast-wrap').appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  /* --------------------------------------------------------------- bind */
  _bind() {
    const g = this.game;
    $('btn-play').onclick = () => { g.audio.play('click'); this.renderWorlds(); this.show('worlds'); };
    $('btn-garage').onclick = () => { g.audio.play('click'); this.openGarage(); };
    $('btn-settings').onclick = () => { g.audio.play('click'); this.renderSettings(); this.show('settings'); };
    $('btn-achievements').onclick = () => { g.audio.play('click'); this.renderAchievements(); this.show('achievements'); };
    $('btn-stats').onclick = () => { g.audio.play('click'); this.renderStats(); this.show('stats'); };
    $('btn-daily').onclick = () => { g.audio.play('click'); this.renderDaily(); this.show('daily'); };
    document.querySelectorAll('[data-back]').forEach((b) => {
      b.onclick = () => { g.audio.play('click'); this.show(b.dataset.back); if (b.dataset.back === 'main') g.toMenu(); };
    });
    $('btn-pause').onclick = () => g.pause();
    $('btn-resume').onclick = () => g.resume();
    $('btn-restart').onclick = () => { g.audio.play('click'); g.restartRun(); };
    $('btn-quit').onclick = () => { g.audio.play('click'); g.quitToMenu(); };
    $('btn-replay').onclick = () => { g.audio.play('click'); g.restartRun(); };
    $('btn-next-stage').onclick = () => { g.audio.play('click'); g.nextStage(); };
    $('btn-results-menu').onclick = () => { g.audio.play('click'); g.quitToMenu(); };
    document.querySelectorAll('.garage-tabs .tab').forEach((t) => {
      t.onclick = () => {
        this.garageTab = t.dataset.tab;
        document.querySelectorAll('.garage-tabs .tab').forEach((x) => x.classList.toggle('active', x === t));
        g.audio.play('click');
        this.renderGaragePanel();
      };
    });
    this._bindTouch();
  }

  _bindTouch() {
    const input = this.game.input;
    const bind = (id, name) => {
      const el = $(id);
      const on = (e) => { e.preventDefault(); input.setTouch(name, name === 'balance' ? parseFloat(el.dataset.v) : 1); };
      const off = (e) => { e.preventDefault(); input.setTouch(name, 0); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };
    $('tc-gas').dataset.v = 1;
    $('tc-brake').dataset.v = 1;
    $('tc-balance-left').dataset.v = -1;
    $('tc-balance-right').dataset.v = 1;
    $('tc-steer-left').dataset.v = -1;
    $('tc-steer-right').dataset.v = 1;
    bind('tc-gas', 'throttle');
    bind('tc-brake', 'brake');
    bind('tc-balance-left', 'balance');
    bind('tc-balance-right', 'balance');
    bind('tc-steer-left', 'steer');
    bind('tc-steer-right', 'steer');
  }

  /* ------------------------------------------------------------- worlds */
  renderWorlds() {
    const grid = $('world-grid');
    grid.innerHTML = '';
    WORLDS.forEach((w, i) => {
      const prog = this.save.data.progress[w.id];
      const unlocked = this.save.worldUnlocked(w.id);
      const card = document.createElement('div');
      card.className = 'world-card' + (unlocked ? '' : ' locked');
      const banner = document.createElement('div');
      banner.className = 'world-banner';
      banner.style.background = `linear-gradient(160deg, rgb(${w.sky.top.join(',')}), rgb(${w.palette.base.join(',')}))`;
      card.appendChild(banner);
      if (!unlocked) {
        const lock = document.createElement('div');
        lock.className = 'lock-badge';
        lock.textContent = 'LOCKED';
        card.appendChild(lock);
      }
      const name = document.createElement('div');
      name.className = 'world-name';
      name.textContent = w.name.toUpperCase();
      card.appendChild(name);
      const tag = document.createElement('div');
      tag.className = 'world-tag';
      tag.textContent = unlocked ? w.tagline : `${w.tagline} — unlock by starring the previous world`;
      card.appendChild(tag);
      const best = document.createElement('div');
      best.className = 'world-best';
      const cap = MAX_STAGE * MAX_STARS;
      best.textContent = unlocked
        ? `${this.save.stars(w.id)}/${cap} ★ · BEST ${fmtInt(prog?.best || 0)} m`
        : `${this.save.stars(WORLDS[i - 1].id)}/${cap} ★ in ${WORLDS[i - 1].name} to unlock`;
      card.appendChild(best);
      card.appendChild(this.starRow(this.save.stars(w.id), 5, 'compact world-stars'));
      if (unlocked) card.onclick = () => {
        this.game.audio.play('click');
        this.selectedWorld = w.id;
        this.renderStages();
        this.show('stages');
      };
      grid.appendChild(card);
    });
  }

  renderStages() {
    const w = WORLDS.find((x) => x.id === this.selectedWorld);
    $('stages-title').textContent = `${w.name.toUpperCase()} · STAGES`;
    const list = $('stage-list');
    list.innerHTML = '';
    stageList(w.id).forEach((s) => {
      const locked = !this.save.stageUnlocked(w.id, s.index);
      const earned = this.save.stageStars(w.id, s.index);
      const prog = this.save.data.progress[w.id] || {};
      const row = document.createElement('div');
      row.className = 'stage-row' + (locked ? ' locked' : '') + (earned >= 5 ? ' cleared' : '');
      row.innerHTML = `
        <div class="stage-num">${s.index}</div>
        <div class="stage-info">
          <b>${s.name}</b>
          <small>${s.description}</small>
          <small class="stage-meta">${fmtInt(s.distance)} m · reward ${fmtMoney(s.reward)} · ${s.fuelCans} fuel · best ${fmtInt(prog[`s${s.index}_best`] || prog.best || 0)} m</small>
        </div>
        <div class="stage-right"></div>
      `;
      row.querySelector('.stage-right').appendChild(this.starRow(earned, 5, 'stage'));
      if (locked) {
        const b = document.createElement('span');
        b.className = 'badge';
        b.textContent = 'LOCKED';
        row.querySelector('.stage-right').appendChild(b);
      } else {
        const go = document.createElement('span');
        go.className = 'stage-check';
        go.textContent = earned >= 5 ? '★ REPLAY' : '▶ PLAY';
        row.querySelector('.stage-right').appendChild(go);
        row.onclick = () => {
          this.game.audio.play('click');
          this.selectedStage = s.index;
          this.game.startRun(w.id, s.index);
        };
      }
      list.appendChild(row);
    });
  }

  /* ------------------------------------------------------------- garage */
  openGarage() {
    this.game.enterGarage();
    this.show('garage');
    this.renderGarageCars();
    this.renderGaragePanel();
  }

  renderGarageCars() {
    const wrap = $('garage-cars');
    wrap.innerHTML = '';
    const owned = this.save.data.cars.owned;
    const selected = this.save.data.cars.selected;
    CARS.forEach((c) => {
      const isOwned = owned.includes(c.id);
      const isSel = selected === c.id;
      const needStars = c.starsReq || 0;
      const starOk = this.save.totalStars() >= needStars;
      const paint = this.save.data.cars.paints[c.id] || c.paint;
      const card = document.createElement('div');
      card.className = 'car-card' + (isSel ? ' selected' : '') + (isOwned ? '' : ' locked');
      card.innerHTML = `
        <div class="car-swatch" style="background: linear-gradient(150deg, ${paint}, #0a141e)"></div>
        <div class="car-meta">
          <b>${c.name}</b>
          <small>${c.class}</small>
          ${isOwned ? '' : `<div class="car-price">${fmtMoney(c.price)}</div>`}
          ${isOwned || starOk ? '' : `<div class="car-stars">needs ${needStars} ★ (${this.save.totalStars()})</div>`}
        </div>
        ${isSel ? '<span class="badge amber">SELECTED</span>' : ''}
      `;
      card.onclick = () => {
        if (isOwned) {
          this.save.data.cars.selected = c.id;
          this.save.save();
          this.game.audio.play('click');
          this.game.refreshGarageCar();
          this.renderGarageCars();
          this.renderGaragePanel();
        } else if (!starOk) {
          this.game.audio.play('click');
          this.toast(`${c.name} needs ${needStars} stars — you have ${this.save.totalStars()}`);
        } else if (this.save.spend(c.price)) {
          this.save.data.cars.owned.push(c.id);
          this.save.data.cars.selected = c.id;
          this.save.save();
          this.game.audio.play('unlock');
          this.save.checkAchievements();
          this.toast(`${c.name} unlocked!`);
          this.game.refreshGarageCar();
          this.renderGarageCars();
          this.renderGaragePanel();
        } else {
          this.game.audio.play('click');
          this.toast('Not enough coins');
        }
      };
      wrap.appendChild(card);
    });
  }

  renderGaragePanel() {
    const panel = $('garage-panel');
    panel.innerHTML = '';
    const carId = this.save.data.cars.selected;
    const car = CARS.find((c) => c.id === carId);
    const stats = carStats(carId, this.save.data.upgrades);
    if (this.garageTab === 'upgrades') {
      const bars = document.createElement('div');
      bars.className = 'stat-bars';
      const pct = (v, max) => Math.min(100, (v / max) * 100);
      const up = this.save.data.upgrades;
      const next = carStats(carId, { ...up, engine: (up.engine || 0) + 1, turbo: (up.turbo || 0) + 1 });
      const gain = Math.round(next.power - stats.power);
      bars.innerHTML = `
        <div class="stat-bar"><label><span>POWER</span><span>${Math.round(stats.power)} hp${gain > 0 ? ` <em>+${gain}</em>` : ''}</span></label><div class="bar"><i style="width:${pct(stats.power, STAT_LIMITS.power)}%"></i></div></div>
        <div class="stat-bar"><label><span>GRIP</span><span>${Math.round(stats.grip * 100)}%</span></label><div class="bar"><i style="width:${pct(stats.grip, STAT_LIMITS.grip)}%"></i></div></div>
        <div class="stat-bar"><label><span>SUSPENSION</span><span>${Math.round(stats.suspension * 100)}%</span></label><div class="bar"><i style="width:${pct(stats.suspension, STAT_LIMITS.suspension)}%"></i></div></div>
        <div class="stat-bar"><label><span>FUEL</span><span>${Math.round(stats.fuel * 100)}%</span></label><div class="bar"><i style="width:${pct(stats.fuel, STAT_LIMITS.fuel)}%"></i></div></div>
        <div class="stat-bar"><label><span>STABILITY</span><span>${Math.round(stats.stability * 100)}%</span></label><div class="bar"><i style="width:${pct(stats.stability, STAT_LIMITS.stability)}%"></i></div></div>
        <div class="stat-drive">${stats.fourWD ? '● 4WD DRIVETRAIN' : '○ REAR-WHEEL DRIVE — buy 4WD in the list below'}</div>
      `;
      panel.appendChild(bars);
      UPGRADES.forEach((u) => {
        const lvl = this.save.data.upgrades[u.id] || 0;
        const maxed = lvl >= u.max;
        const cost = maxed ? 0 : u.costs[lvl];
        const row = document.createElement('div');
        row.className = 'upgrade-row';
        row.innerHTML = `
          <img src="${icon(u.icon)}" alt="" />
          <div class="upgrade-info">
            <b>${u.name}</b>
            <small>${u.desc}</small>
            <div class="pips">${Array.from({ length: u.max }, (_, i) => `<span class="pip${i < lvl ? ' on' : ''}"></span>`).join('')}</div>
          </div>
          <button class="btn btn-small ${maxed ? '' : 'btn-primary'} buy-btn" ${maxed || this.save.data.coins < cost ? 'disabled' : ''}>
            ${maxed ? 'MAX' : fmtMoney(cost)}
          </button>
        `;
        if (!maxed) row.querySelector('button').onclick = () => {
          if (this.save.spend(cost)) {
            this.save.data.upgrades[u.id] = lvl + 1;
            this.save.save();
            this.game.audio.play('levelup');
            this.save.checkAchievements();
            this.toast(`${u.name} upgraded to level ${lvl + 1}`);
            this.renderGaragePanel();
          }
        };
        panel.appendChild(row);
      });
    } else {
      const car = CARS.find((c) => c.id === carId);
      const paintTitle = document.createElement('h3');
      paintTitle.textContent = 'PAINT';
      paintTitle.style.margin = '6px 0 10px';
      panel.appendChild(paintTitle);
      const grid = document.createElement('div');
      grid.className = 'paint-grid';
      PAINTS.forEach((p) => {
        const owned = p.price === 0 || (this.save.data.cars.paints[carId] === p.hex) || this.save.data[`paint_${p.id}`];
        const el = document.createElement('div');
        el.className = 'paint-swatch' + (this.save.data.cars.paints[carId] === p.hex ? ' selected' : '');
        el.style.background = `linear-gradient(150deg, ${p.hex}, #0a141e)`;
        el.textContent = p.price === 0 ? p.name : owned ? p.name : `${p.name} · ${fmtMoney(p.price)}`;
        el.onclick = () => {
          if (this.save.data.cars.paints[carId] === p.hex) return;
          if (p.price === 0 || this.save.data[`paint_${p.id}`]) {
            this.save.data.cars.paints[carId] = p.hex;
            this.save.save();
            this.game.audio.play('click');
          } else if (this.save.spend(p.price)) {
            this.save.data[`paint_${p.id}`] = true;
            this.save.data.cars.paints[carId] = p.hex;
            this.save.save();
            this.game.audio.play('unlock');
            this.toast(`${p.name} paint unlocked`);
          } else {
            this.game.audio.play('click');
            this.toast('Not enough coins');
            return;
          }
          this.game.refreshGarageCar();
          this.renderGaragePanel();
          this.renderGarageCars();
        };
        grid.appendChild(el);
      });
      panel.appendChild(grid);
      const rimTitle = document.createElement('h3');
      rimTitle.textContent = 'RIMS';
      rimTitle.style.margin = '16px 0 10px';
      panel.appendChild(rimTitle);
      const rimRow = document.createElement('div');
      rimRow.className = 'rim-row';
      RIMS.forEach((r) => {
        const owned = r.price === 0 || this.save.data[`rim_${r.id}`];
        const cur = this.save.data.cars.rims[carId] || 'sport';
        const b = document.createElement('button');
        b.className = 'btn btn-small' + (cur === r.id ? ' btn-primary' : '');
        b.textContent = owned ? r.name : `${r.name} · ${fmtMoney(r.price)}`;
        b.onclick = () => {
          if (cur === r.id) return;
          if (owned) {
            this.save.data.cars.rims[carId] = r.id;
            this.save.save();
            this.game.audio.play('click');
          } else if (this.save.spend(r.price)) {
            this.save.data[`rim_${r.id}`] = true;
            this.save.data.cars.rims[carId] = r.id;
            this.save.save();
            this.game.audio.play('unlock');
          } else { this.toast('Not enough coins'); return; }
          this.game.refreshGarageCar();
          this.renderGaragePanel();
        };
        rimRow.appendChild(b);
      });
      panel.appendChild(rimRow);
      const info = document.createElement('p');
      info.className = 'muted';
      info.style.marginTop = '14px';
      info.textContent = `${car.name} — ${car.desc}`;
      panel.appendChild(info);
    }
  }

  /* ----------------------------------------------------------- settings */
  renderSettings() {
    const s = this.save.data.settings;
    const body = $('settings-body');
    body.innerHTML = '';
    const mkRow = (label, small, control) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.innerHTML = `<label>${label}<small>${small}</small></label>`;
      row.appendChild(control);
      body.appendChild(row);
      return row;
    };
    // quality
    const qseg = document.createElement('div');
    qseg.className = 'seg';
    QUALITY_PRESETS.forEach((q) => {
      const b = document.createElement('button');
      b.textContent = q.name;
      b.className = s.quality === q.id ? 'active' : '';
      b.onclick = () => {
        s.quality = q.id;
        this.game._autoLowered = false;
        this.save.save();
        this.game.applyQuality(q.id);
        this.game.audio.play('click');
        this.renderSettings();
      };
      qseg.appendChild(b);
    });
    mkRow('Graphics Quality', 'Higher presets enable more grass, shadows and draw distance.', qseg);
    // sliders
    const slider = (label, small, key, min = 0, max = 1) => {
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = 0.05;
      input.value = s[key];
      input.oninput = () => { s[key] = parseFloat(input.value); this.save.saveSoon(); this.game.audio.setVolumes(); };
      mkRow(label, small, input);
    };
    slider('Music Volume', 'Menu and world background music.', 'music');
    slider('Sound Effects', 'Engine, tires, weather and UI sounds.', 'sfx');
    slider('Engine Volume', 'Engine and drivetrain loudness.', 'engine');
    // toggles
    const toggle = (label, small, key, fn) => {
      const t = document.createElement('div');
      t.className = 'toggle' + (s[key] ? ' on' : '');
      t.onclick = () => {
        s[key] = !s[key];
        this.save.save();
        t.classList.toggle('on', s[key]);
        this.game.audio.play('click');
        fn && fn();
      };
      mkRow(label, small, t);
    };
    toggle('Camera Shake', 'Impact shake on landings and collisions.', 'shake');
    s.assist = s.assist !== false;
    toggle('Touch Buttons', 'Show on-screen pedals while driving.', 'touch');
    toggle('Show FPS & Draw Calls', 'Performance read-out on the HUD.', 'fps');
    toggle('Performance Guard', 'Automatically lower graphics if the frame rate drops.', 'autoQuality');
    const useg = document.createElement('div');
    useg.className = 'seg';
    [['kmh', 'km/h'], ['mph', 'mph']].forEach(([id, label]) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = s.units === id ? 'active' : '';
      b.onclick = () => { s.units = id; this.save.save(); this.game.audio.play('click'); this.renderSettings(); };
      useg.appendChild(b);
    });
    mkRow('Speed Units', 'Displayed on the dashboard.', useg);
    // camera
    const cseg = document.createElement('div');
    cseg.className = 'seg';
    [['hill', 'Hill (side)'], ['chase', 'Chase'], ['hood', 'Hood'], ['far', 'Cinematic']].forEach(([id, name]) => {
      const b = document.createElement('button');
      b.textContent = name;
      b.className = s.camera === id ? 'active' : '';
      b.onclick = () => { s.camera = id; this.save.save(); this.game.audio.play('click'); this.renderSettings(); };
      cseg.appendChild(b);
    });
    mkRow('Camera View', 'Hill view frames the climb from the side, classic Hill-Climb style.', cseg);
    toggle('Steering Assist', 'The car eases onto the winding road when you are not steering.', 'assist');
    toggle('Post Processing', 'HDR bloom, anti-aliasing and filmic output. Turn off if the picture looks wrong.', 'post', () => {
      if (this.game.runScene) this.game._setupPost();
    });
    toggle('Bloom & Light Glow', 'Sun and specular bloom (needs Post Processing on).', 'bloom', () => {
      if (this.game.runScene) this.game._setupPost();
    });
    // save management
    const row = document.createElement('div');
    row.className = 'row';
    const exportBtn = document.createElement('button');
    exportBtn.className = 'btn btn-small';
    exportBtn.textContent = 'Export Save';
    exportBtn.onclick = () => {
      const code = this.save.export();
      navigator.clipboard?.writeText(code).catch(() => {});
      this.toast('Save code copied to clipboard');
    };
    const importBtn = document.createElement('button');
    importBtn.className = 'btn btn-small';
    importBtn.textContent = 'Import Save';
    importBtn.onclick = () => {
      const code = prompt('Paste your BECETTI save code:');
      if (code && this.save.import(code.trim())) { this.toast('Save imported'); this.renderSettings(); }
      else if (code) this.toast('Invalid save code');
    };
    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn btn-small';
    resetBtn.textContent = 'Reset Progress';
    resetBtn.style.borderColor = 'var(--danger)';
    resetBtn.onclick = () => {
      if (confirm('Erase all BECETTI HILL ADVENTURE progress?')) { this.save.reset(); this.toast('Progress reset'); this.renderSettings(); }
    };
    row.append(exportBtn, importBtn, resetBtn);
    body.appendChild(row);
  }

  /* ------------------------------------------------------ achievements */
  renderAchievements() {
    const list = $('ach-list');
    list.innerHTML = '';
    const done = Object.keys(this.save.data.achievements).length;
    const head = document.createElement('div');
    head.className = 'muted';
    head.style.marginBottom = '8px';
    head.textContent = `${done} / ${ACHIEVEMENTS.length} unlocked`;
    list.appendChild(head);
    ACHIEVEMENTS.forEach((a) => {
      const got = this.save.data.achievements[a.id];
      const row = document.createElement('div');
      row.className = 'ach-row' + (got ? ' done' : '');
      row.innerHTML = `
        <img src="${icon(a.icon)}" alt="" style="${got ? '' : 'filter:grayscale(1);opacity:0.5'}" />
        <div class="ach-info"><b>${a.name}</b><small>${a.desc}</small>
        ${got ? `<div class="when">Unlocked ${new Date(got.when).toLocaleDateString()}</div>` : ''}</div>
        <div class="reward">${got ? '✓' : '+' + fmtMoney(a.reward)}</div>
      `;
      list.appendChild(row);
    });
  }

  /* ------------------------------------------------------------ stats */
  renderStats() {
    const d = this.save.data;
    const body = $('stats-body');
    const card = (label, value, sub = '') => {
      const el = document.createElement('div');
      el.className = 'stat-card';
      el.innerHTML = `<small>${label}</small><b>${value}</b><span>${sub}</span>`;
      body.appendChild(el);
    };
    card('Total Distance', `${fmtInt(d.totalDistance)} m`, `Best single run ${fmtInt(d.bestDistance || 0)} m`);
    card('Coins Collected', fmtInt(d.totalCoins), `Balance ${fmtMoney(d.coins)}`);
    card('Runs Completed', fmtInt(d.totalRuns), '');
    card('Top Speed', `${Math.round(d.bestSpeed * 3.6)} km/h`, '');
    card('Air Time', `${d.totalAirTime.toFixed(1)} s`, '');
    card('Best Flips', fmtInt(d.bestFlips), '');
    WORLDS.forEach((w) => {
      const p = d.progress[w.id];
      card(w.name, p ? `${fmtInt(p.best)} m` : '—', p ? `Stage ${p.stage} · ${p.runs} runs` : 'Not attempted');
    });
  }

  /* ------------------------------------------------------------ daily */
  renderDaily() {
    const list = $('daily-list');
    list.innerHTML = '';
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const head = document.createElement('div');
    head.className = 'muted';
    head.style.marginBottom = '8px';
    head.textContent = `Challenges reset daily · ${key}`;
    list.appendChild(head);
    const challenges = dailyChallenges(today);
    challenges.forEach((c) => {
      const done = this.save.data.dailies[c.id]?.done;
      const row = document.createElement('div');
      row.className = 'daily-row' + (done ? ' complete' : '');
      const progress = Math.min(1, (this.game.dailyProgress[c.id] || 0) / c.target);
      row.innerHTML = `
        <img src="${icon('crown')}" alt="" />
        <div style="flex:1">
          <b>${c.text}</b>
          <div class="daily-bar"><i style="width:${Math.round(progress * 100)}%"></i></div>
        </div>
        <div class="reward" style="color:var(--amber-2);font-weight:800">${done ? '✓ DONE' : '+' + fmtMoney(c.reward)}</div>
      `;
      list.appendChild(row);
    });
    const note = document.createElement('p');
    note.className = 'muted';
    note.style.marginTop = '10px';
    note.textContent = 'Progress is tracked automatically during runs.';
    list.appendChild(note);
  }

  /** Build a row of 5 star glyphs; `count` of them lit. */
  starRow(count, total = 5, cls = '') {
    const wrap = document.createElement('div');
    wrap.className = `stars ${cls}`.trim();
    for (let i = 1; i <= total; i++) {
      const img = document.createElement('img');
      img.src = icon('star');
      img.alt = '';
      img.className = i <= count ? 'on' : 'off';
      wrap.appendChild(img);
    }
    return wrap;
  }

  /** Brief star celebration in the HUD when a milestone is crossed. */
  showStar(n) {
    const el = $('hud-star-pop');
    if (!el) return;
    $('hud-star-pop-n').textContent = String(n);
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    clearTimeout(this._starPopTimer);
    this._starPopTimer = setTimeout(() => el.classList.remove('pop'), 1600);
  }

  /* -------------------------------------------------------------- HUD */
  updateHUD(run) {
    const d = this.game.save.data;
    const units = d.settings.units === 'mph' ? 2.23694 : 3.6;
    const uLabel = d.settings.units === 'mph' ? 'mph' : 'km/h';
    $('hud-speed').firstElementChild.textContent = Math.round(run.topSpeedDisplay * units);
    document.querySelector('.hud-speed small').textContent = uLabel;
    $('hud-distance').textContent = `${fmtInt(run.distance)} m`;
    $('hud-best').textContent = `${fmtInt(Math.max(run.best, run.distance))} m`;
    $('hud-coins').textContent = fmtInt(run.coins);
    const fuelPct = Math.max(0, Math.min(100, run.fuel));
    $('hud-fuel-fill').style.width = fuelPct + '%';
    const w = WORLDS.find((x) => x.id === run.world);
    $('hud-stage').textContent = `STAGE ${run.stage} · ${w.name.toUpperCase()}`;
    const prog = Math.min(1, run.distance / run.targetDistance);
    $('hud-progress-fill').style.width = prog * 100 + '%';
    $('hud-progress-marker').style.left = prog * 100 + '%';
    // star strip + milestone ticks on the progress bar
    if (this._hudStage !== `${run.world}:${run.stage}`) {
      this._hudStage = `${run.world}:${run.stage}`;
      const strip = $('hud-stars');
      strip.innerHTML = '';
      strip.appendChild(this.starRow(0, 5, 'hud'));
      const ticks = $('hud-progress-ticks');
      ticks.innerHTML = '';
      for (const mark of run.starMarks || []) {
        const t = document.createElement('i');
        t.style.left = `${Math.min(100, (mark / run.targetDistance) * 100)}%`;
        ticks.appendChild(t);
      }
      this._hudStarsShown = 0;
    }
    if (this._hudStarsShown !== run.stars) {
      this._hudStarsShown = run.stars;
      const strip = $('hud-stars');
      if (strip.firstChild) strip.innerHTML = '';
      strip.appendChild(this.starRow(run.stars, 5, 'hud'));
    }
    $('hud-air').classList.toggle('on', run.airborne && run.airTime > 0.25);
  }

  hudMessage(text) {
    const el = $('hud-msg');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  /* ---------------------------------------------------------- results */
  showResults(run) {
    const w = WORLDS.find((x) => x.id === run.world);
    $('results-title').textContent = run.won ? 'STAGE COMPLETE!' : run.crashed ? 'WRECKED!' : 'OUT OF FUEL';
    const starWrap = $('result-stars');
    starWrap.innerHTML = '';
    starWrap.appendChild(this.starRow(run.stars || 0, 5, 'big'));
    if (run.newStars > 0) {
      const note = document.createElement('span');
      note.className = 'result-stars-note';
      note.textContent = `+${run.newStars} new · ${this.save.totalStars()} ★ total`;
      starWrap.appendChild(note);
    }
    const body = $('results-body');
    body.innerHTML = '';
    const row = (label, value, cls = '') => {
      const el = document.createElement('div');
      el.className = 'result-row ' + cls;
      el.innerHTML = `<span>${label}</span><b>${value}</b>`;
      body.appendChild(el);
    };
    const units = this.save.data.settings.units === 'mph' ? 2.23694 : 3.6;
    row('World', w.name);
    row('Stage', run.stage);
    row('Distance', `${fmtInt(run.distance)} m`, run.newBest ? 'new-best' : '');
    if (run.newBest) row('★ New personal best!', '', 'new-best');
    row('Top Speed', `${Math.round(run.topSpeed * units)} ${this.save.data.settings.units === 'mph' ? 'mph' : 'km/h'}`);
    row('Air Time', `${run.airTime.toFixed(1)} s`);
    row('Flips', run.flips);
    row('Coins collected', `+${fmtInt(run.coins)}`);
    row('Stage reward', `+${fmtInt(run.rewardApplied || run.stageReward)}`);
    if (run.distanceBonus) row('Distance bonus', `+${fmtInt(run.distanceBonus)}`);
    if (run.airBonus) row('Air bonus', `+${fmtInt(run.airBonus)}`);
    if (run.flips) row(`Flips x${run.flips}`, `+${fmtInt(run.flips * 150)}`);
    row('TOTAL EARNED', `+${fmtInt(run.totalEarned)}`, 'total');
    $('btn-next-stage').style.display = run.nextStage && run.nextStage > run.stage ? '' : 'none';
    $('btn-next-stage').textContent = run.nextStage && run.nextStage > run.stage ? `NEXT STAGE · ${run.nextStage}` : 'NEXT STAGE';
    this.show('results');
  }
}
