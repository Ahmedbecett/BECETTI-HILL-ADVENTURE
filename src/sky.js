/**
 * BECETTI sky & weather — gradient dome, dynamic sun + shadows, drifting
 * volumetric-feel clouds, rain/snow/ash particles and per-world atmosphere.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w; // push to far plane
  }
`;

const SKY_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uHaze;
  uniform float uTime;
  uniform float uStars;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uBottom, uTop, pow(h, 0.75));
    // sun disc + glow
    float s = max(0.0, dot(d, normalize(uSunDir)));
    col += uSunColor * (pow(s, 900.0) * 2.4 + pow(s, 24.0) * 0.28);
    // horizon haze band
    float band = exp(-abs(d.y) * 9.0);
    col = mix(col, uBottom * 1.06, band * uHaze);
    // subtle high cloud wisps
    float w = sin(d.x * 6.0 + uTime * 0.02) * cos(d.z * 5.0 - uTime * 0.013);
    col += vec3(0.02, 0.02, 0.025) * w * smoothstep(0.1, 0.6, d.y);
    // stars at night-ish (volcano dusk)
    if (uStars > 0.01) {
      vec2 sp = floor(d.xz * 220.0);
      float st = step(0.997, hash(sp));
      col += vec3(st) * uStars * smoothstep(0.15, 0.7, d.y);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Sky {
  constructor(scene, world, quality) {
    this.scene = scene;
    this.world = world;
    this.quality = quality;
    this.group = new THREE.Group();
    this.time = 0;

    // lights
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6b5a44, 0.85);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(new THREE.Color(...world.sky.sun), 2.6);
    this.sun.castShadow = quality.shadows > 0;
    const sm = quality.shadowMap;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 420;
    const ext = 90;
    this.sun.shadow.camera.left = -ext; this.sun.shadow.camera.right = ext;
    this.sun.shadow.camera.top = ext; this.sun.shadow.camera.bottom = -ext;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.35;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // sky dome
    this.uniforms = {
      uTop: { value: new THREE.Color(...world.sky.top.map((v) => v / 255)) },
      uBottom: { value: new THREE.Color(...world.sky.bottom.map((v) => v / 255)) },
      uSunDir: { value: new THREE.Vector3(...world.sky.sunPos).normalize() },
      uSunColor: { value: new THREE.Color(...world.sky.sun) },
      uHaze: { value: 0.5 },
      uTime: { value: 0 },
      uStars: { value: world.id === 'volcano' ? 0.5 : 0 },
    };
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(900, 28, 18),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
        side: THREE.BackSide, depthWrite: false, fog: false,
      })
    );
    dome.frustumCulled = false;
    this.dome = dome;
    this.group.add(dome);

    scene.fog = new THREE.FogExp2(new THREE.Color(...world.sky.fog.slice(1).map((v) => v / 255)), world.sky.fog[0]);
    this.baseFog = world.sky.fog[0];

    this._buildClouds();
    this._buildWeather();
  }

  _buildClouds() {
    const tex = new THREE.TextureLoader().load('Assets/Skyboxes/cloud.png');
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cloudGroup = new THREE.Group();
    const count = Math.round(26 * this.world.sky.clouds * (this.quality.lod >= 2 ? 0.5 : 1));
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    this.clouds = [];
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(mat.clone());
      const scale = 60 + Math.random() * 150;
      s.scale.set(scale, scale * (0.35 + Math.random() * 0.25), 1);
      s.position.set((Math.random() - 0.5) * 900, 90 + Math.random() * 140, (Math.random() - 0.5) * 900);
      s.material.opacity = 0.35 + Math.random() * 0.45;
      s.userData.speed = 0.7 + Math.random() * 1.6;
      this.cloudGroup.add(s);
      this.clouds.push(s);
    }
    this.group.add(this.cloudGroup);
  }

  _buildWeather() {
    const type = this.world.weather.type;
    const count = type === 'rain' ? 1400 : type === 'snow' ? 1200 : type === 'ash' ? 800 : 0;
    this.weatherType = type;
    this.weatherCount = count;
    if (!count) return;
    const tex = new THREE.TextureLoader().load(
      type === 'rain' ? 'Assets/Particles/rain.png' : type === 'snow' ? 'Assets/Particles/snowflake.png' : 'Assets/Particles/dirt.png'
    );
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seedArr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 55;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      seedArr[i] = Math.random();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uTex: { value: tex },
        uColor: { value: type === 'ash' ? new THREE.Color(0.45, 0.4, 0.38) : new THREE.Color(1, 1, 1) },
        uFall: { value: type === 'rain' ? 38 : type === 'snow' ? 6 : 2.2 },
        uSize: { value: type === 'rain' ? 1.5 : type === 'snow' ? 2.2 : 1.6 },
        uOpacity: { value: type === 'rain' ? 0.55 : 0.9 },
      },
      vertexShader: /* glsl */`
        attribute float aSeed;
        uniform float uTime; uniform float uFall; uniform float uSize;
        varying float vA;
        void main() {
          vec3 p = position;
          float fall = uTime * uFall * (0.7 + aSeed * 0.6);
          p.y = mod(p.y - fall, 55.0);
          p.x += sin(uTime * (0.6 + aSeed) + aSeed * 20.0) * ${(type === 'rain' ? '0.4' : '2.4')};
          p.z += cos(uTime * (0.5 + aSeed * 0.7) + aSeed * 13.0) * ${(type === 'rain' ? '0.4' : '2.0')};
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * (140.0 / max(1.0, -mv.z)) * (0.6 + aSeed * 0.8);
          vA = 0.5 + aSeed * 0.5;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex; uniform vec3 uColor; uniform float uOpacity;
        varying float vA;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(uColor * t.rgb, t.a * uOpacity * vA);
        }
      `,
    });
    this.weather = new THREE.Points(geo, mat);
    this.weather.frustumCulled = false;
    this.group.add(this.weather);
  }

  update(dt, carPos, camera) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    // sun follows car so shadows stay crisp
    const sp = this.uniforms.uSunDir.value;
    this.sun.position.set(carPos.x + sp.x * 180, carPos.y + sp.y * 180, carPos.z + sp.z * 180);
    this.sun.target.position.copy(carPos);
    this.sun.target.updateMatrixWorld();
    this.dome.position.set(carPos.x, 0, carPos.z);

    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 500) c.position.x = -500;
    }
    this.cloudGroup.position.set(carPos.x * 0.6, 0, carPos.z * 0.6);

    if (this.weather) {
      this.weather.position.set(carPos.x, carPos.y - 20, carPos.z);
      this.weather.material.uniforms.uTime.value = this.time;
      const target = this.world.weather.intensity;
      this.weather.material.uniforms.uOpacity.value = lerp(
        this.weather.material.uniforms.uOpacity.value,
        this.weatherType === 'rain' ? 0.55 * target * 2 : 0.9 * target,
        dt * 0.5);
    }
    // fog thickens with weather
    const fogTarget = this.baseFog * (1 + (this.world.weather.intensity || 0) * 2.2);
    this.scene.fog.density = lerp(this.scene.fog.density, fogTarget, dt * 0.6);
    // hemisphere dims in snow/rain
    const dim = 1 - (this.world.weather.intensity || 0) * 0.35;
    this.hemi.intensity = lerp(this.hemi.intensity, 0.85 * dim, dt * 0.5);
  }

  dispose() {
    this.scene.remove(this.sun, this.sun.target, this.hemi);
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); }
    });
  }
}
