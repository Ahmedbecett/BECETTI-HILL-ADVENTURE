/**
 * BECETTI procedural audio engine.
 * Engine tone is synthesized from RPM + load per vehicle, layered with
 * skid, wind, surface noise and ambience. SFX/music stream from Assets/.
 */
export class AudioEngine {
  constructor(save) {
    this.save = save;
    this.ctx = null;
    this.ready = false;
    this.engineNodes = null;
    this.ambientNodes = null;
    this.music = null;
    this.sfx = {};
    this._sfxPromises = {};
    this.currentMusic = null;
    this.muted = false;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 1;
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.engineBus = this.ctx.createGain();
    this.ambientBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.engineBus.connect(this.master);
    this.ambientBus.connect(this.master);
    this._applyVolumes();
    this._noiseBuffer = this._makeNoiseBuffer(2);
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const s = this.save.data.settings;
    this.sfxBus.gain.value = s.sfx;
    this.musicBus.gain.value = s.music;
    this.engineBus.gain.value = s.engine;
    this.ambientBus.gain.value = s.sfx * 0.8;
  }

  setVolumes() { this._applyVolumes(); }

  _makeNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _noiseSource(loop = true) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = loop;
    return src;
  }

  /* ------------------------------------------------------------- engine */
  startEngine(carId) {
    if (!this.ready) return;
    this.stopEngine();
    const ctx = this.ctx;
    const car = carId || 'falcon';
    const base = { falcon: 58, stallion: 44, rhino: 40, viper: 66, titan: 34 }[car] || 50;

    const gain = ctx.createGain(); gain.gain.value = 0;
    const lowpass = ctx.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 900; lowpass.Q.value = 0.8;
    const highpass = ctx.createBiquadFilter(); highpass.type = 'highpass'; highpass.frequency.value = 25;

    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
    const osc2 = ctx.createOscillator(); osc2.type = 'square';
    const osc3 = ctx.createOscillator(); osc3.type = 'sine';
    const sub = ctx.createOscillator(); sub.type = 'sine';

    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    const g3 = ctx.createGain(); g3.gain.value = 0.3;
    const gs = ctx.createGain(); gs.gain.value = 0.55;

    // exhaust noise
    const n = this._noiseSource();
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.7;
    const ng = ctx.createGain(); ng.gain.value = 0.16;

    osc1.connect(g1); osc2.connect(g2); osc3.connect(g3); sub.connect(gs);
    [g1, g2, g3, gs].forEach((g) => g.connect(highpass));
    highpass.connect(lowpass);
    n.connect(nf); nf.connect(ng); ng.connect(lowpass);
    lowpass.connect(gain); gain.connect(this.engineBus);

    [osc1, osc2, osc3, sub, n].forEach((o) => o.start());
    this.engineNodes = { gain, lowpass, osc1, osc2, osc3, sub, noise: n, g1, g2, g3, gs, nf, ng, base };
    this.setEngine(0, 0, 0);
  }

  /** rpm 0..1, load 0..1, speed m/s */
  setEngine(rpm, load, speed, airborne = false) {
    const e = this.engineNodes;
    if (!e) return;
    const t = this.ctx.currentTime;
    const f = e.base * (1 + rpm * 3.4) * (airborne ? 1.06 : 1);
    e.osc1.frequency.setTargetAtTime(f, t, 0.03);
    e.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    e.osc3.frequency.setTargetAtTime(f * 1.5, t, 0.03);
    e.sub.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    const vol = 0.14 + rpm * 0.2 + load * 0.12;
    e.gain.gain.setTargetAtTime(Math.min(0.6, vol), t, 0.05);
    e.lowpass.frequency.setTargetAtTime(500 + rpm * 3200 + load * 900, t, 0.05);
    e.nf.frequency.setTargetAtTime(300 + rpm * 900, t, 0.05);
    e.ng.gain.setTargetAtTime(0.06 + rpm * 0.2 + load * 0.1, t, 0.05);
  }

  stopEngine() {
    const e = this.engineNodes;
    if (!e) return;
    const t = this.ctx.currentTime;
    try {
      e.gain.gain.setTargetAtTime(0, t, 0.05);
      setTimeout(() => {
        [e.osc1, e.osc2, e.osc3, e.sub, e.noise].forEach((o) => { try { o.stop(); } catch (_) {} });
        try { e.gain.disconnect(); } catch (_) {}
      }, 220);
    } catch (_) {}
    this.engineNodes = null;
  }

  /* -------------------------------------------------------------- skid */
  setSkid(amount, surface) {
    if (!this.ready) return;
    if (!this._skid) {
      const n = this._noiseSource();
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
      const g = this.ctx.createGain(); g.gain.value = 0;
      n.connect(f); f.connect(g); g.connect(this.ambientBus);
      n.start();
      this._skid = { g, f, n };
    }
    const a = Math.min(1, Math.max(0, amount));
    const cutoff = { snow: 1800, mud: 500, dirt: 900, grass: 700, sand: 1200, rock: 1500 }[surface] || 900;
    this._skid.g.gain.setTargetAtTime(a * 0.22, this.ctx.currentTime, 0.05);
    this._skid.f.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.1);
  }

  setWind(speed, airborne) {
    if (!this.ready) return;
    if (!this._wind) {
      const n = this._noiseSource();
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 0.5;
      const g = this.ctx.createGain(); g.gain.value = 0;
      n.connect(f); f.connect(g); g.connect(this.ambientBus);
      n.start();
      this._wind = { g, f, n };
    }
    const v = Math.min(1, speed / 45);
    this._wind.g.gain.setTargetAtTime(v * 0.14 + (airborne ? 0.05 : 0), this.ctx.currentTime, 0.2);
    this._wind.f.frequency.setTargetAtTime(300 + v * 900, this.ctx.currentTime, 0.2);
  }

  startAmbient(type) {
    if (!this.ready) return;
    this.stopAmbient();
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.ambientBus);
    const nodes = { out, layers: [] };
    const addNoiseLayer = (freq, q, gain, rate = 1) => {
      const n = this._noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      n.playbackRate.value = rate;
      n.connect(f); f.connect(g); g.connect(out); n.start();
      nodes.layers.push({ n, f, g });
      return { f, g };
    };
    if (type === 'wind') {
      addNoiseLayer(260, 0.4, 0.5); addNoiseLayer(900, 0.6, 0.18);
      out.gain.setTargetAtTime(0.5, ctx.currentTime, 1.5);
    } else if (type === 'rain') {
      addNoiseLayer(1400, 0.3, 0.5); addNoiseLayer(3200, 0.4, 0.3);
      out.gain.setTargetAtTime(0.6, ctx.currentTime, 1.5);
    } else if (type === 'snow') {
      addNoiseLayer(400, 0.4, 0.3);
      out.gain.setTargetAtTime(0.4, ctx.currentTime, 1.5);
    } else if (type === 'forest' || type === 'birds') {
      addNoiseLayer(500, 0.5, 0.12);
      out.gain.setTargetAtTime(0.5, ctx.currentTime, 1.5);
      // bird chirps scheduled
      nodes.birdTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running') return;
        if (Math.random() < 0.55) this._chirp();
      }, 2600);
    } else if (type === 'volcano') {
      addNoiseLayer(140, 0.5, 0.5, 0.6); addNoiseLayer(700, 0.5, 0.12);
      out.gain.setTargetAtTime(0.55, ctx.currentTime, 1.5);
    }
    this.ambientNodes = nodes;
  }

  _chirp() {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain();
    const t = ctx.currentTime;
    const f0 = 2200 + Math.random() * 2200;
    o.frequency.setValueAtTime(f0, t);
    const steps = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < steps; i++) {
      o.frequency.setValueAtTime(f0 * (0.8 + Math.random() * 0.5), t + i * 0.07);
    }
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < steps; i++) {
      g.gain.linearRampToValueAtTime(0.06, t + i * 0.07 + 0.02);
      g.gain.linearRampToValueAtTime(0.0, t + i * 0.07 + 0.055);
    }
    o.connect(g); g.connect(this.ambientBus);
    o.start(t); o.stop(t + steps * 0.07 + 0.1);
  }

  stopAmbient() {
    const a = this.ambientNodes;
    if (!a) return;
    if (a.birdTimer) clearInterval(a.birdTimer);
    a.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    setTimeout(() => {
      a.layers.forEach((l) => { try { l.n.stop(); } catch (_) {} });
      try { a.out.disconnect(); } catch (_) {}
    }, 900);
    this.ambientNodes = null;
  }

  /* ---------------------------------------------------------------- sfx */
  loadSFX() {
    const files = ['coin', 'click', 'crash', 'jump', 'land', 'checkpoint', 'fuel', 'unlock',
      'achievement', 'gameover', 'count', 'flip', 'levelup', 'skid', 'rollover'];
    for (const f of files) {
      if (this._sfxPromises[f]) continue;
      this._sfxPromises[f] = fetch(`Assets/Sounds/${f}.wav`)
        .then((r) => r.arrayBuffer())
        .then((ab) => this.ctx.decodeAudioData(ab))
        .then((buf) => { this.sfx[f] = buf; })
        .catch(() => { this._sfxPromises[f] = null; });
    }
  }

  play(name, volume = 1, rate = 1) {
    if (!this.ready || !this.sfx[name]) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.sfx[name];
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g); g.connect(this.sfxBus);
    src.start();
  }

  /* -------------------------------------------------------------- music */
  playMusic(id, loop = true) {
    if (!this.ready) return;
    if (this.currentMusic === id && this.music) return;
    this.stopMusic();
    fetch(`Assets/Music/${id}.wav`)
      .then((r) => r.arrayBuffer())
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => {
        if (this.currentMusic !== id) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buf; src.loop = loop;
        const g = this.ctx.createGain(); g.gain.value = 1;
        src.connect(g); g.connect(this.musicBus);
        src.start();
        this.music = { src, g, id };
        this.currentMusic = id;
      })
      .catch(() => {});
  }

  stopMusic() {
    this.currentMusic = null;
    if (!this.music) return;
    const m = this.music;
    this.music = null;
    try {
      m.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      setTimeout(() => { try { m.src.stop(); } catch (_) {} }, 700);
    } catch (_) {}
  }
}

export const audio = { engine: null };
