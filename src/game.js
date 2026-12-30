/**
 * BECETTI HILL ADVENTURE — game orchestration.
 * Owns the renderer, the garage showroom scene, the run scene, the camera,
 * the HUD wiring and the whole run state machine.
 */
import * as THREE from 'three';
import { WORLDS, CARS, QUALITY_PRESETS, stageList, carStats, dailyChallenges, PAINTS, RIMS, starsForDistance, MAX_STAGE } from './data.js';
import { SaveSystem } from './save.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { Terrain } from './terrain.js';
import { Sky } from './sky.js';
import { VehiclePhysics, VehicleView, loadVehicleBody, loadVehicleWheel } from './vehicle.js';
import { DustSystem, TrackSystem } from './particles.js';
import { GrassField, TreeField, RockField, BushField, PropField, Collectibles, RoadDressing } from './scenery.js';
import { UI } from './ui.js';
import { clamp, lerp, damp, fmtInt } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);

/* ============================================================ environment */
function gradientEnvTexture(world, renderer) {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const norm = (a) => (a.some((v) => v > 1.5) ? a.map((v) => v / 255) : a);
  const top = new THREE.Color(...norm(world.sky.top));
  const bot = new THREE.Color(...norm(world.sky.bottom));
  const sun = new THREE.Color(...norm(world.sky.sun));
  const c = new THREE.Color();
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    c.copy(bot).lerp(top, Math.pow(v, 0.65));
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      // fake sun blob for specular highlights
      const d = Math.hypot((u - 0.32) * 2, (v - 0.72) * 3);
      const glow = Math.max(0, 1 - d) ** 3 * 0.8;
      const i = (y * size + x) * 4;
      data[i] = clamp(c.r * 255 + glow * sun.r * 200, 0, 255);
      data[i + 1] = clamp(c.g * 255 + glow * sun.g * 200, 0, 255);
      data[i + 2] = clamp(c.b * 255 + glow * sun.b * 200, 0, 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  tex.dispose();
  return env;
}

/* ================================================================= game */
export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.save = new SaveSystem();
    this.save.load();
    this.audio = new AudioEngine(this.save);
    this.input = new Input();
    this.quality = QUALITY_PRESETS.find((q) => q.id === this.save.data.settings.quality) || QUALITY_PRESETS[2];
    this.mode = 'boot';
    this.clock = new THREE.Clock();
    this.dailyProgress = {};
    this.time = 0;
    this.fps = 60;
    this._frames = 0; this._fpsAcc = 0; this._slowFor = 0; this._autoLowered = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: this.quality.shadows > 0, powerPreference: 'high-performance', stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.quality.shadows > 0;
    this.renderer.shadowMap.type = this.quality.shadows > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

    this.save.onUnlock = (ach) => {
      this.audio.play('achievement', 1);
      this.ui.toast(`ACHIEVEMENT · ${ach.name} (+${fmtInt(ach.reward)})`);
    };
    this.ui = new UI(this);
    window.addEventListener('resize', () => this.onResize());
    this.onResize();
  }

  /* ------------------------------------------------------------- boot */
  async boot() {
    const steps = [
      ['Starting renderer…', async () => { this.audio.init(); }],
      ['Loading BECETTI sound library…', async () => { this.audio.loadSFX(); await this.sleep(60); }],
      ['Building garage…', async () => this.buildGarage()],
      ['Loading vehicle…', async () => { await this.garageView.loaded; }],
      ['Ready.'],
    ];
    for (let i = 0; i < steps.length; i++) {
      this.setLoading(i / steps.length, steps[i][0]);
      if (steps[i][1]) await steps[i][1]();
    }
    this.setLoading(1, 'Welcome to BECETTI HILL ADVENTURE');
    this.mode = 'menu';
    this.audio.playMusic('menu_theme');
    setTimeout(() => {
      this.ui.show('main');
      this.ui.renderGarageCars();
      this.ui.renderGaragePanel();
      this.toMenu();
    }, 260);
  }

  setLoading(p, text) {
    const f = document.getElementById('loading-fill');
    if (f) f.style.width = `${Math.round(p * 100)}%`;
    const t = document.getElementById('loading-text');
    if (t && text) t.textContent = text;
  }

  sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) {
      try { this.composer.setSize(w, h); } catch (e) { this.composer = null; }
    }
    if (this.garageCamera) { this.garageCamera.aspect = w / h; this.garageCamera.updateProjectionMatrix(); }
  }

  applyQuality(id) {
    const q = QUALITY_PRESETS.find((x) => x.id === id) || QUALITY_PRESETS[2];
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows > 0;
    this.renderer.shadowMap.type = q.shadows > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.needsRebuild = true;
    if (this.mode === 'run') { const r = this.run; this.startRun(r.world, r.stage, true); }
    else if (this.mode === 'menu' || this.mode === 'garage') { this.disposeGarage(); this.buildGarage(); }
  }

  /* ---------------------------------------------------------- garage */
  buildGarage() {
    const scene = new THREE.Scene();
    this.garageScene = scene;
    const cam = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);
    this.garageCamera = cam;
    this.garageOrbit = { theta: 0.72, phi: 1.16, radius: 9.2, target: new THREE.Vector3(0, 0.9, 0), auto: 0.16 };

    scene.fog = new THREE.Fog(0x0a1420, 26, 90);
    scene.background = new THREE.Color(0x070f18);

    // studio environment
    const envWorld = { sky: { top: [70, 120, 180], bottom: [28, 44, 62], sun: [1, 0.94, 0.82] } };
    scene.environment = gradientEnvTexture(envWorld, this.renderer);

    const hemi = new THREE.HemisphereLight(0x9fc4ff, 0x30240f, 0.6);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0d8, 3.1);
    key.position.set(6, 9, 5);
    key.castShadow = this.quality.shadows > 0;
    key.shadow.mapSize.set(this.quality.shadowMap, this.quality.shadowMap);
    key.shadow.camera.near = 1; key.shadow.camera.far = 40;
    key.shadow.camera.left = -8; key.shadow.camera.right = 8;
    key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x6fd0ff, 2.2);
    rim.position.set(-7, 5, -6);
    scene.add(rim);
    const fill = new THREE.PointLight(0xffb457, 40, 22, 2);
    fill.position.set(0, 3.4, 3.6);
    scene.add(fill);

    // floor
    const floorTex = new THREE.TextureLoader().load('Assets/Materials/metal_albedo.png');
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(10, 10);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floorNorm = new THREE.TextureLoader().load('Assets/Materials/metal_normal.png');
    floorNorm.wrapS = floorNorm.wrapT = THREE.RepeatWrapping;
    floorNorm.repeat.set(10, 10);
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(13, 13, 0.5, 64),
      new THREE.MeshStandardMaterial({ map: floorTex, normalMap: floorNorm, normalScale: new THREE.Vector2(0.4, 0.4), color: 0x2c343d, metalness: 0.85, roughness: 0.42 })
    );
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    scene.add(floor);

    const turntable = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 0.22, 72),
      new THREE.MeshStandardMaterial({ color: 0x14313f, metalness: 0.7, roughness: 0.35, emissive: 0x0b2430 })
    );
    turntable.position.y = 0.02;
    turntable.receiveShadow = true;
    scene.add(turntable);
    this.turntable = turntable;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.62, 0.07, 10, 84),
      new THREE.MeshBasicMaterial({ color: 0xffb03a })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    scene.add(ring);
    this.garageRing = ring;

    // backdrop wall + BECETTI logo panel
    const wallTex = new THREE.TextureLoader().load('Assets/Skyboxes/gradient_default.png');
    wallTex.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(15, 15, 16, 40, 1, true, Math.PI * 0.15, Math.PI * 1.7),
      new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.BackSide, color: 0x16283a, fog: false })
    );
    wall.position.y = 7;
    scene.add(wall);

    new THREE.TextureLoader().load('Assets/UI/logo.png', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(7.4, 4.05),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: 0xdfeaff })
      );
      panel.position.set(0, 5.2, -8.2);
      panel.rotation.x = 0.06;
      scene.add(panel);
      this.logoPanel = panel;
    });

    // car
    const carId = this.save.data.cars.selected;
    const def = CARS.find((c) => c.id === carId) || CARS[0];
    const paint = this.save.data.cars.paints[carId] || def.paint;
    const rimIdx = Math.max(0, RIMS.findIndex((r) => r.id === (this.save.data.cars.rims[carId] || 'sport')));
    this.garageView = new VehicleView(scene, def, paint, rimIdx < 0 ? 0 : rimIdx);
    this.garageView.group.position.set(0, 0.14, 0);
    this._garageCarId = carId;
    this._bindGarageControls();
  }

  _bindGarageControls() {
    if (this._garageBound) return;
    this._garageBound = true;
    const el = this.canvas;
    let dragging = false, lastX = 0, lastY = 0, idle = 0;
    const down = (e) => {
      if (!['garage', 'menu'].includes(this.mode)) return;
      dragging = true; lastX = e.clientX; lastY = e.clientY; idle = 0;
      this.garageOrbit.auto = 0;
    };
    const move = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      this.garageOrbit.theta -= dx * 0.008;
      this.garageOrbit.phi = clamp(this.garageOrbit.phi - dy * 0.006, 0.35, 1.52);
      idle = 0;
    };
    const up = () => { dragging = false; };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('wheel', (e) => {
      if (!['garage', 'menu'].includes(this.mode)) return;
      e.preventDefault();
      this.garageOrbit.radius = clamp(this.garageOrbit.radius + e.deltaY * 0.006, 4.5, 16);
    }, { passive: false });
    this._garageIdle = () => { idle += 1; if (idle > 180) this.garageOrbit.auto = 0.16; };
  }

  refreshGarageCar() {
    if (!this.garageView) return;
    const carId = this.save.data.cars.selected;
    const paint = this.save.data.cars.paints[carId] || (CARS.find((c) => c.id === carId) || CARS[0]).paint;
    const rimIdx = Math.max(0, RIMS.findIndex((r) => r.id === (this.save.data.cars.rims[carId] || 'sport')));
    if (carId !== this._garageCarId) {
      const scene = this.garageScene;
      scene.remove(this.garageView.group);
      const def = CARS.find((c) => c.id === carId);
      this.garageView = new VehicleView(scene, def, paint, rimIdx);
      this.garageView.group.position.set(0, 0.14, 0);
      this._garageCarId = carId;
    } else {
      this.garageView.applyPaint(paint);
      this.garageView.applyRim(rimIdx);
    }
  }

  updateGarage(dt) {
    const o = this.garageOrbit;
    if (o.auto) o.theta += o.auto * dt;
    if (this._garageIdle) this._garageIdle();
    const target = this.garageView?.group;
    if (target) {
      target.rotation.y = damp(target.rotation.y, 0, 4, dt);
      if (this.turntable) this.turntable.rotation.y += dt * (o.auto ? 0.18 : 0.02);
    }
    if (this.garageRing) this.garageRing.material.color.setHSL(0.09, 0.9, 0.5 + Math.sin(this.time * 2) * 0.12);
    const r = o.radius;
    this.garageCamera.position.set(
      o.target.x + Math.sin(o.theta) * Math.sin(o.phi) * r,
      o.target.y + Math.cos(o.phi) * r,
      o.target.z + Math.cos(o.theta) * Math.sin(o.phi) * r
    );
    this.garageCamera.lookAt(o.target);
    if (this.garageView) this.garageView.update(IDLE_PHYS, dt, 0);
  }

  toMenu() {
    this.mode = 'menu';
    this.audio.stopEngine();
    this.audio.stopAmbient();
    this.audio.playMusic('menu_theme');
    this.garageOrbit.auto = 0.16;
    this.ui.refreshWallet();
  }

  enterGarage() {
    this.mode = 'garage';
    this.garageOrbit.auto = 0.32;
    this.audio.init();
    this.audio.resume();
  }

  /* ------------------------------------------------------------ run */
  async startRun(worldId, stageIndex, soft = false) {
    this.audio.init();
    this.audio.resume();
    this.ui.show('loading');
    this.setLoading(0.08, `Generating ${WORLDS.find((w) => w.id === worldId).name}…`);
    this.disposeRun();

    const world = WORLDS.find((w) => w.id === worldId);
    const stage = stageList(worldId).find((s) => s.index === stageIndex) || stageList(worldId)[0];
    const quality = this.quality;
    const scene = new THREE.Scene();
    this.runScene = scene;
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, quality.drawDistance * 3.2);
    this.runCamPos = new THREE.Vector3(-10, 6, 0);
    this.runCamLook = new THREE.Vector3();
    this.shake = 0;

    scene.environment = gradientEnvTexture(world, this.renderer);
    this.sky = new Sky(scene, world, quality);
    this.terrain = new Terrain(world, stage, quality);
    scene.add(this.terrain.group);
    this.terrain.ensureChunks(0);

    const stats = carStats(this.save.data.cars.selected, this.save.data.upgrades);
    stats.assist = this.save.data.settings.assist !== false;
    this.carDef = CARS.find((c) => c.id === this.save.data.cars.selected);
    this.physics = new VehiclePhysics(this.terrain, stats);
    this.physics.reset(0, 0);
    const paint = this.save.data.cars.paints[this.carDef.id] || this.carDef.paint;
    const rimIdx = Math.max(0, RIMS.findIndex((r) => r.id === (this.save.data.cars.rims[this.carDef.id] || 'sport')));
    this.view = new VehicleView(scene, this.carDef, paint, rimIdx);
    this.view.loaded.then(() => this.view.update(this.physics, 0, 0));

    this.setLoading(0.35, 'Growing vegetation…');
    // scenery
    this.grass = new GrassField(scene, this.terrain, world, quality.grass);
    this.trees = new TreeField(scene, this.terrain, world, quality.trees);
    this.rocks = new RockField(scene, this.terrain, world, quality.rocks);
    this.bushes = new BushField(scene, this.terrain, world, Math.round(quality.trees * 0.8));
    this.props = new PropField(scene, this.terrain, world);
    this.dressing = new RoadDressing(scene, this.terrain, world, stage);
    this.collectibles = new Collectibles(scene, this.terrain, world, stage);

    const shadowTex = new THREE.TextureLoader().load('Assets/Particles/shadow.png');
    this.contact = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, color: 0x000000, opacity: 0.55, depthWrite: false })
    );
    this.contact.renderOrder = -1;
    this.contact.matrixAutoUpdate = true;
    scene.add(this.contact);
    this._cNormal = new THREE.Vector3(); this._cFwd = new THREE.Vector3();
    this._cRight = new THREE.Vector3(); this._cBasis = new THREE.Matrix4();
    this.wheelR = this.carDef.body.wheelR;

    this.dust = new DustSystem(scene, Math.round(1400 * quality.particles));
    this.dust.setDustColor(world.dust);
    this.tracks = new TrackSystem(scene, this.terrain, Math.round(2600 * quality.particles));

    this.setLoading(0.55, 'Placing coins and checkpoints…');
    this.run = {
      world: worldId,
      stage: stage.index,
      targetDistance: stage.distance,
      stageReward: stage.reward,
      distance: 0,
      maxX: 0,
      coins: 0,
      fuel: 100,
      fuelMax: stats.fuel,
      timeMs: 0,
      airTime: 0,
      bestAir: 0,
      flips: 0,
      topSpeed: 0,
      topSpeedDisplay: 0,
      checkpoints: 0,
      crashed: false,
      won: false,
      over: false,
      started: false,
      countdown: 2.6,
      best: this.save.bestFor(worldId),
      newBest: false,
      totalEarned: 0,
      rolloverPlayed: false,
      gatesPassed: new Set(),
      stageDef: stage,
      stars: 0,
      starMarks: stage.stars || [],
      starFlash: 0,
      nextStar: (stage.stars || [])[0] || stage.distance,
    };

    // warm up the scene before the first frame
    await Promise.all([
      this.grass.build().catch(() => {}),
      this.trees.build().catch(() => {}),
      this.rocks.build().catch(() => {}),
      this.bushes.build().catch(() => {}),
      this.props.build().catch(() => {}),
      this.dressing.build().catch(() => {}),
      this.collectibles.build().catch(() => {}),
    ]);
    await this._setupPost();
    this.setLoading(1, 'GO!');
    this.audio.startEngine(this.carDef.id);
    this.audio.startAmbient(world.ambient);
    this.audio.playMusic(`${worldId}_loop`);
    this.mode = 'run';
    this.ui.show('hud');
    this.ui.refreshWallet();
    this.ui.hudMessage(`STAGE ${stage.index}`);
  }

  restartRun() {
    const r = this.run;
    this.ui.hideAll();
    this.startRun(r.world, r.stage);
  }

  nextStage() {
    const r = this.run;
    const next = Math.min(MAX_STAGE, r.stage + 1);
    if (!this.save.stageUnlocked(r.world, next)) {
      this.ui.toast('Earn at least one star on this stage first');
      return;
    }
    this.ui.hideAll();
    this.startRun(r.world, next);
  }

  quitToMenu() {
    this.disposeRun();
    this.ui.hideAll();
    this.toMenu();
    this.ui.show('main');
  }

  pause() {
    if (this.mode !== 'run') return;
    this.mode = 'paused';
    this.ui.show('pause');
    this.audio.setEngine(0, 0, 0);
    this.audio.setSkid(0);
    this.audio.setWind(0, false);
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.ui.show('hud');
    this.mode = 'run';
  }

  /* ------------------------------------------------------ per-frame run */
  updateRun(dt) {
    const run = this.run, phys = this.physics, world = WORLDS.find((w) => w.id === run.world);
    const input = this.input.update();
    run.timeMs += dt * 1000;

    if (run.countdown > 0) {
      const before = Math.ceil(run.countdown);
      run.countdown -= dt;
      const after = Math.ceil(run.countdown);
      if (after !== before) {
        if (after > 0) this.audio.play('count', 0.9, 1 + (3 - after) * 0.1);
        else { this.audio.play('count', 1, 0.85); this.ui.hudMessage('GO!'); }
      }
      input.throttle = 0; input.brake = 0;
    }

    const prevAir = phys.airborne;
    const prevAirTime = phys.airTime;
    const speedBefore = phys.speed;
    phys.update(Math.min(dt, 1 / 40), input, world);
    const pos = phys.pos;

    // keep the car inside the valley walls
    const limit = world.terrain.width * 1.4;
    if (Math.abs(pos.z) > limit) {
      pos.z = Math.sign(pos.z) * limit;
      phys.vel.z *= -0.25;
    }
    const groundY = this.terrain.heightAt(pos.x, pos.z);
    if (pos.y < groundY - 6) { // fell off the world / fell backwards into a pit
      this.endRun('fell');
      return;
    }

    run.maxX = Math.max(run.maxX, pos.x);
    run.distance = Math.max(0, run.maxX);
    // five-star milestones along the stage
    const stars = starsForDistance(run.distance, run.stageDef);
    if (stars > run.stars) {
      run.stars = stars;
      run.starFlash = 1.6;
      this.audio.play('achievement', 0.55, 1.25);
      this.ui.showStar(stars);
    }
    run.nextStar = (run.stageDef.stars || [])[run.stars] || run.targetDistance;
    run.topSpeed = Math.max(run.topSpeed, phys.speed);
    run.topSpeedDisplay = Math.max(run.topSpeedDisplay || 0, phys.speed);
    if (phys.airborne) { run.airTime += dt; run.bestAir = Math.max(run.bestAir, phys.airTime); }
    if (phys.flipCount > run.flips) {
      run.flips = phys.flipCount;
      this.audio.play('flip', 1);
      this.ui.hudMessage(`FLIP x${run.flips}!`);
      run.coins += 15;
      this.save.data.totalCoins += 15;
    }

    // landings
    if (prevAir && !phys.airborne) {
      const drop = clamp(prevAirTime * 9, 0, 1);
      this.audio.play('land', 0.6 + drop * 0.5, 0.9 + Math.random() * 0.2);
      this.addShake(0.25 + drop * 0.8);
      for (let i = 0; i < 16 * this.quality.particles; i++) {
        const w = phys.wheels[i % 4];
        const wp = w.local.clone().applyQuaternion(phys.quat).add(pos);
        this.dust.spawn(wp.x, this.terrain.heightAt(wp.x, wp.z) + 0.1, wp.z,
          (Math.random() - 0.5) * 4, Math.random() * 3.2, (Math.random() - 0.5) * 4,
          { size: 1.1 + Math.random() * 1.6, life: 0.8 + Math.random() * 0.7 });
      }
    }
    if (!prevAir && phys.airborne && phys.vel.y > 2.5) this.audio.play('jump', 0.8);

    // rollover / crash
    const upY = phys.up(new THREE.Vector3()).y;
    if (upY < 0.15 && !run.rolloverPlayed && phys.groundedTime > 0.1) {
      run.rolloverPlayed = true;
      this.audio.play('rollover', 1);
      this.ui.hudMessage('ROLLED OVER!');
    }
    if (upY > 0.5) run.rolloverPlayed = false;
    if (phys.crashed && !run.crashed) { this.endRun('crashed'); return; }
    if (phys.bodyHit && speedBefore > 6) this.addShake(0.25);

    // collectibles
    const got = this.collectibles.check(pos);
    if (got.coins) {
      run.coins += got.coins;
      this.save.data.totalCoins += got.coins;
      this.audio.play('coin', 0.85, 1 + Math.min(0.5, got.coins * 0.05));
      for (let i = 0; i < 6; i++) {
        this.dust.spawn(pos.x, pos.y + 0.6, pos.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3,
          { size: 0.5, life: 0.45, color: new THREE.Color(1, 0.78, 0.2) });
      }
    }
    if (got.fuel) {
      run.fuel = Math.min(100, run.fuel + 26);
      this.audio.play('fuel', 1);
      this.ui.hudMessage('+ FUEL');
    }
    // checkpoints
    for (const g of this.collectibles.gates) {
      if (!run.gatesPassed.has(g.x) && pos.x > g.x) {
        run.gatesPassed.add(g.x);
        run.checkpoints++;
        run.fuel = Math.min(100, run.fuel + 12);
        this.audio.play('checkpoint', 0.9);
        this.ui.hudMessage(`CHECKPOINT ${run.checkpoints}`);
        this.save.data.coins += 25;
      }
    }

    // fuel consumption
    const burn = (0.55 + input.throttle * 2.0 + phys.speed * 0.022) * world.fuelDrain / run.fuelMax;
    run.fuel -= burn * dt * 1.35;
    if (run.fuel <= 0) { run.fuel = 0; this.endRun('fuel'); return; }

    // stage complete
    if (run.distance >= run.targetDistance) { this.endRun('won'); return; }

    /* ---- visuals & feedback ---- */
    this.terrain.ensureChunks(pos.x);
    this.grass.update(pos.x);
    this.trees.update(pos.x);
    this.rocks.update(pos.x);
    this.bushes.update(pos.x);
    this.props.update(pos.x);
    this.dressing.update(pos.x);
    this.collectibles.animate(dt);
    this.sky.update(dt, pos, this.camera);
    this.view.update(phys, dt, this.shake);
    this._updateContact(dt);

    // dust from wheels
    if (this.quality.particles > 0.4) {
      for (let i = 0; i < 4; i++) {
        const w = phys.wheels[i];
        if (!w.grounded) continue;
        const intensity = clamp(w.slip * 0.7 + phys.speed * 0.03, 0, 1);
        if (Math.random() > intensity * 0.9) continue;
        const wp = w.local.clone().applyQuaternion(phys.quat).add(pos);
        const gy = this.terrain.heightAt(wp.x, wp.z);
        const back = phys.forward(new THREE.Vector3()).multiplyScalar(-1);
        this.dust.spawn(wp.x, gy + 0.1, wp.z,
          back.x * phys.speed * 0.18 + (Math.random() - 0.5) * 1.6,
          0.7 + Math.random() * 1.8,
          back.z * phys.speed * 0.18 + (Math.random() - 0.5) * 1.6,
          { size: 0.7 + Math.random() * 0.8, life: 0.7 + Math.random() * 0.5 });
      }
    }
    // tire tracks
    const right = phys.right(new THREE.Vector3());
    for (let i = 0; i < 4; i++) {
      const w = phys.wheels[i];
      if (!w.grounded) continue;
      const wp = w.local.clone().applyQuaternion(phys.quat).add(pos);
      const surface = this.terrain.surfaceAt(wp.x, wp.z);
      if (surface === 'rock') continue;
      this.tracks.addWheel(i, wp.x, wp.z, right.x, right.z, this.carDef.body.wheelW * 0.95,
        clamp(0.35 + w.slip * 0.5 + phys.speed * 0.01, 0, 1), surface);
    }
    this.dust.update(dt, this.camera);

    // audio
    const load = clamp(input.throttle * 0.8 + phys.slip * 0.4, 0, 1);
    this.audio.setEngine(phys.rpm, load, phys.speed, phys.airborne);
    this.audio.setSkid(clamp(phys.slip - 0.35, 0, 1.4), phys.surface);
    this.audio.setWind(phys.speed, phys.airborne);

    this.updateCamera(dt, pos, phys);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.updateDaily(dt, run, pos, phys);
    this.ui.updateHUD(run);
  }

  /** Draw with the post chain when it is available, otherwise directly. */
  _draw(scene, cam) {
    if (this.composer && cam === this.camera) {
      try { this.composer.render(); return; } catch (err) {
        console.warn('BECETTI: post-processing disabled', err);
        this.composer = null;
      }
    }
    this.renderer.render(scene, cam);
  }

  /**
   * Optional post chain (HDR bloom + SMAA + filmic output). Everything is wrapped
   * so a GPU/driver that dislikes it silently falls back to direct rendering.
   */
  async _setupPost() {
    if (this.composer) { this._disposePost(); }
    const s = this.save.data.settings;
    if (!s.post) return;
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { SMAAPass }] = await Promise.all([
        import('three/examples/jsm/postprocessing/EffectComposer.js'),
        import('three/examples/jsm/postprocessing/RenderPass.js'),
        import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
        import('three/examples/jsm/postprocessing/OutputPass.js'),
        import('three/examples/jsm/postprocessing/SMAAPass.js'),
      ]);
      const w = window.innerWidth, h = window.innerHeight;
      const c = new EffectComposer(this.renderer);
      c.addPass(new RenderPass(this.runScene, this.camera));
      if (s.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.62, 0.94));
      c.addPass(new SMAAPass(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio()));
      c.addPass(new OutputPass());
      c.setSize(w, h);
      this.composer = c;
    } catch (err) {
      this.composer = null;
      console.warn('BECETTI: post-processing unavailable', err);
    }
  }

  _disposePost() {
    try { this.composer?.dispose?.(); } catch (e) { /* already gone */ }
    this.composer = null;
  }

  /** Soft contact shadow that grounds the car even where the sun is blocked. */
  _updateContact(dt) {
    const c = this.contact;
    if (!c || !this.physics) return;
    const pos = this.physics.pos;
    const gy = this.terrain.heightAt(pos.x, pos.z);
    const air = clamp((pos.y - this.wheelR - gy) / 2.4, 0, 1);
    c.visible = air < 0.985;
    c.position.set(pos.x, gy + 0.035, pos.z);
    const n = this.terrain.normalAt(pos.x, pos.z, this._cNormal);
    const fwd = this.physics.forward(this._cFwd);
    fwd.addScaledVector(n, -fwd.dot(n));
    if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0);
    fwd.normalize();
    this._cRight.crossVectors(n, fwd).normalize();
    this._cBasis.makeBasis(fwd, this._cRight, n);
    c.quaternion.setFromRotationMatrix(this._cBasis);
    const b = this.carDef.body;
    const spread = 1 + air * 0.55;
    c.scale.set(b.length * 0.62 * spread, b.width * 0.78 * spread, 1);
    c.material.opacity = 0.62 * (1 - air) * (1 - air * 0.35);
  }

  addShake(v) {
    if (!this.save.data.settings.shake) return;
    this.shake = Math.min(1.4, this.shake + v);
  }

  updateCamera(dt, pos, phys) {
    const mode = this.save.data.settings.camera || 'hill';
    const fwd = phys.forward(new THREE.Vector3());
    const up = phys.up(new THREE.Vector3());
    let desired = new THREE.Vector3();
    let look = new THREE.Vector3().copy(pos).addScaledVector(fwd, 5).addScaledVector(up, 0.6);
    const speedT = clamp(phys.speed / 34, 0, 1);
    if (mode === 'hood') {
      desired.copy(pos).addScaledVector(up, 0.65).addScaledVector(fwd, 0.9);
      look = new THREE.Vector3().copy(pos).addScaledVector(fwd, 22).addScaledVector(up, 1.5);
    } else if (mode === 'far') {
      desired.copy(pos).addScaledVector(fwd, -13).addScaledVector(up, 5.2 + speedT * 1.6);
      look.copy(pos).addScaledVector(fwd, 3);
    } else if (mode === 'hill') {
      // Hill Climb Racing framing: long-lens side view of the car on the road,
      // car sitting left of centre so the climb ahead stays in frame.
      const side = 11.4 + speedT * 2.6;
      desired.set(pos.x - 2.2 - speedT * 2.2, pos.y + 2.5 + speedT * 0.5, pos.z + side);
      look.set(pos.x + 3.4 + speedT * 3.2, pos.y - 0.1, pos.z);
      const g = this.terrain.heightAt(desired.x, desired.z) + 2.2;
      if (desired.y < g) desired.y = g;
    } else {
      desired.copy(pos).addScaledVector(fwd, -(8.2 + speedT * 3.4)).addScaledVector(up, 3.1 + speedT * 0.9);
      look.copy(pos).addScaledVector(fwd, 4.2).addScaledVector(up, 0.5);
    }
    // never let the camera sink into the terrain
    const gy = this.terrain.heightAt(desired.x, desired.z) + 1.4;
    if (desired.y < gy) desired.y = gy;
    const k = mode === 'hood' ? 22 : 6.5;
    this.runCamPos.lerp(desired, clamp(dt * k, 0, 1));
    this.runCamLook.lerp(look, clamp(dt * (mode === 'hood' ? 26 : 9), 0, 1));
    this.camera.position.copy(this.runCamPos);
    if (this.shake > 0.001) {
      const s = this.shake * 0.32;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.camera.up.copy(mode === 'hill' ? UP : up.clone().lerp(UP, 0.65).normalize());
    this.camera.lookAt(this.runCamLook);
    if (this.shake > 0.001) this.camera.rotation.z += (Math.random() - 0.5) * this.shake * 0.03;
    const fovTarget = mode === 'hill' ? 36 : mode === 'hood' ? 66 : 54 + speedT * 12;
    this.camera.fov = lerp(this.camera.fov, fovTarget, dt * 2.6);
    this.camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------- daily/achievements */
  updateDaily(dt, run, pos, phys) {
    const challenges = dailyChallenges(new Date());
    for (const c of challenges) {
      if (this.save.data.dailies[c.id]?.done) continue;
      let value = 0;
      if (c.type === 'distance') value = run.distance;
      else if (c.type === 'coins') value = run.coins;
      else if (c.type === 'speed') value = phys.topSpeed * 3.6;
      else if (c.type === 'airtime') value = run.airTime;
      else if (c.type === 'world') value = run.world === c.world ? run.distance : 0;
      else if (c.type === 'fuel') value = run.fuel;
      const prev = this.dailyProgress[c.id] || 0;
      this.dailyProgress[c.id] = Math.max(prev, value);
      if (this.dailyProgress[c.id] >= c.target) {
        this.save.completeDaily(c.id, c.reward);
        this.audio.play('achievement', 1);
        this.ui.toast(`Daily challenge complete · +${fmtInt(c.reward)}`);
      }
    }
  }

  /* --------------------------------------------------------- run end */
  endRun(reason) {
    const run = this.run;
    if (run.over) return;
    run.over = true;
    run.won = reason === 'won';
    run.crashed = reason === 'crashed' || reason === 'fell';
    this.mode = 'results';
    this.audio.stopEngine();
    this.audio.setSkid(0);
    this.audio.setWind(0, false);
    this.audio.stopAmbient();

    const stage = stageList(run.world).find((s) => s.index === run.stage);
    const fuelLeft = Math.max(0, Math.round(run.fuel));
    let reward = run.won ? stage.reward : Math.round(stage.reward * 0.15);
    const distanceBonus = Math.round(run.distance * 0.35);
    const speedBonus = run.won ? Math.round(run.topSpeed * 3.6 * 0.5) : 0;
    const airBonus = Math.round(run.airTime * 12);
    const flipBonus = run.flips * 150;
    run.totalEarned = run.coins + reward + distanceBonus + speedBonus + airBonus + flipBonus;

    const prevBest = this.save.bestFor(run.world);
    run.newBest = run.distance > prevBest;
    run.stars = starsForDistance(run.distance, stage);
    run.prevStars = this.save.stageStars(run.world, run.stage);
    run.newStars = Math.max(0, run.stars - run.prevStars);

    this.save.recordRun({
      world: run.world, distance: run.distance, coins: run.coins + reward + distanceBonus + speedBonus + airBonus + flipBonus,
      timeMs: run.timeMs, topSpeed: run.topSpeed, airTime: run.airTime, flips: run.flips,
      fuelLeft, stage: run.stage, won: run.won,
    });
    this.save.checkAchievements();
    run.nextStage = this.save.stageUnlocked(run.world, Math.min(MAX_STAGE, run.stage + 1))
      ? Math.min(MAX_STAGE, run.stage + 1) : null;
    run.starsTotalAfter = this.save.totalStars();

    if (run.won) {
      this.audio.play('unlock', 1);
      this.ui.toast('Achievements checked · stage unlocked');
    } else if (run.crashed) {
      this.audio.play('crash', 1);
    } else {
      this.audio.play('gameover', 1);
    }
    // results numbers
    run.stageReward = reward;
    run.rewardApplied = reward;
    run.distanceBonus = distanceBonus;
    run.bonusTotal = reward + distanceBonus + speedBonus + airBonus + flipBonus;
    this.ui.showResults(run);
  }

  /* -------------------------------------------------------- teardown */
  disposeRun() {
    this._disposePost();
    if (this.contact) {
      this.contact.geometry.dispose();
      this.contact.material.map?.dispose();
      this.contact.material.dispose();
      this.contact = null;
    }
    if (this.grass) this.grass.dispose();
    if (this.trees) this.trees.dispose();
    if (this.rocks) this.rocks.dispose();
    if (this.bushes) this.bushes.dispose();
    if (this.props) this.props.dispose();
    if (this.dressing) this.dressing.dispose();
    if (this.collectibles) this.collectibles.dispose();
    if (this.dust) this.dust.dispose(this.runScene);
    if (this.tracks) this.tracks.dispose(this.runScene);
    if (this.view) this.view.dispose();
    if (this.sky) this.sky.dispose();
    if (this.terrain) this.terrain.dispose();
    this.grass = this.trees = this.rocks = this.bushes = this.props = this.dressing = null;
    this.collectibles = this.dust = this.tracks = this.view = this.sky = this.terrain = this.physics = null;
    if (this.runScene) {
      this.runScene.environment?.dispose?.();
      this.runScene.clear();
      this.runScene = null;
    }
    this.run = null;
  }

  disposeGarage() {
    if (!this.garageScene) return;
    if (this.garageView) this.garageView.dispose();
    this.garageScene.environment?.dispose?.();
    this.garageScene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose(); });
    });
    this.garageScene.clear();
    this.garageScene = null;
    this.garageView = null;
  }

  /* ------------------------------------------------------------- loop */
  _reportFps() {
    const el = document.getElementById('hud-fps');
    if (!el) return;
    const on = this.save.data.settings.fps && (this.mode === 'run' || this.mode === 'paused');
    el.classList.toggle('on', !!on);
    if (!on) return;
    el.textContent = `${this.fps} FPS · ${this.renderer.info.render.triangles.toLocaleString()} tri · ${this.renderer.info.render.calls} calls`;
    el.classList.toggle('warn', this.fps < 50 && this.fps >= 34);
    el.classList.toggle('bad', this.fps < 34);
  }

  /** keep mid-range phones smooth by stepping the preset down when frames drop */
  _autoQuality() {
    if (this.mode !== 'run') { this._slowFor = 0; return; }
    const s = this.save.data.settings;
    if (s.autoQuality === false || this._autoLowered) return;
    this._slowFor = this.fps < 34 ? this._slowFor + 0.5 : 0;
    if (this._slowFor < 4) return;
    const idx = QUALITY_PRESETS.findIndex((q) => q.id === s.quality);
    if (idx <= 0) return;
    const next = QUALITY_PRESETS[idx - 1];
    this._autoLowered = true;
    this._slowFor = 0;
    s.quality = next.id;
    this.save.save();
    this.applyQuality(next.id);
    this.ui.toast(`Performance guard: graphics set to ${next.name}`);
    if (this.ui.screen === 'settings') this.ui.renderSettings();
  }

  start() {
    const loop = () => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.time += dt;
      this._frames++; this._fpsAcc += dt;
      if (this._fpsAcc >= 0.5) {
        this.fps = Math.round(this._frames / this._fpsAcc);
        this._frames = 0; this._fpsAcc = 0;
        this._reportFps();
        this._autoQuality();
      }
      try {
        if (this.mode === 'run') {
          this.updateRun(dt);
          this._draw(this.runScene, this.camera);
        } else if (this.mode === 'paused' || this.mode === 'results') {
          if (this.runScene) {
            this.sky?.update(dt * 0.25, this.physics?.pos || new THREE.Vector3(), this.camera);
            this.dust?.update(dt * 0.3, this.camera);
            this._draw(this.runScene, this.camera);
          } else if (this.garageScene) {
            this.updateGarage(dt);
            this.renderer.render(this.garageScene, this.garageCamera);
          }
        } else if (this.garageScene && this.garageCamera) {
          this.updateGarage(dt);
          this.renderer.render(this.garageScene, this.garageCamera);
        }
      } catch (err) {
        if (err !== this._lastErr) { this._lastErr = err; console.error('BECETTI frame error', err); }
      }
    };
    loop();
  }
}

/* static pose used to keep garage wheels settled */
const IDLE_PHYS = {
  pos: new THREE.Vector3(0, 0.14, 0),
  quat: new THREE.Quaternion(),
  wheels: [
    { local: new THREE.Vector3(1.15, -0.35, 0.75), comp: 0.35, steer: true },
    { local: new THREE.Vector3(1.15, -0.35, -0.75), comp: 0.35, steer: true },
    { local: new THREE.Vector3(-1.15, -0.35, 0.75), comp: 0.35, steer: false },
    { local: new THREE.Vector3(-1.15, -0.35, -0.75), comp: 0.35, steer: false },
  ],
  vibration: 0,
  steer: 0,
  wheelSpin: 0,
};
