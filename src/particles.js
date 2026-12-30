/**
 * BECETTI particle & decal systems — tire dust, landing bursts, tire tracks
 * on dirt/mud/snow, and splash effects. All GPU-driven, zero per-frame allocs.
 */
import * as THREE from 'three';
import { clamp } from './util.js';

const DUST_VERT = /* glsl */`
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vA; varying vec3 vC;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * (160.0 / max(1.0, -mv.z));
    vA = aAlpha; vC = aColor;
  }
`;
const DUST_FRAG = /* glsl */`
  uniform sampler2D uTex; varying float vA; varying vec3 vC;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(vC * t.rgb, t.a * vA);
  }
`;

export class DustSystem {
  constructor(scene, max = 1400) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.cursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    const tex = new THREE.TextureLoader().load('Assets/Particles/dirt.png');
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex } },
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.dustColor = new THREE.Color(0.6, 0.5, 0.38);
    this.wind = new THREE.Vector3();
  }

  setDustColor(rgb) { this.dustColor.setRGB(rgb[0], rgb[1], rgb[2]); }

  spawn(x, y, z, vx, vy, vz, opts = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = 0;
    this.maxLife[i] = opts.life || 0.9;
    this.size[i] = opts.size || 1.2;
    const c = opts.color || this.dustColor;
    this.color[i * 3] = c.r; this.color[i * 3 + 1] = c.g; this.color[i * 3 + 2] = c.b;
    this.alpha[i] = 0;
  }

  update(dt, camera) {
    const n = this.max;
    for (let i = 0; i < n; i++) {
      if (this.maxLife[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] += dt;
      const t = this.life[i] / this.maxLife[i];
      if (t >= 1) { this.maxLife[i] = 0; this.alpha[i] = 0; continue; }
      const k = i * 3;
      this.vel[k] *= 1 - dt * 1.6;
      this.vel[k + 1] += dt * 1.2;
      this.vel[k + 2] *= 1 - dt * 1.6;
      this.pos[k] += this.vel[k] * dt + this.wind.x * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt + this.wind.z * dt;
      this.size[i] += dt * 1.5;
      this.alpha[i] = (1 - t) * 0.55 * clamp(this.size[i] * 0.4, 0, 1);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
  }

  dispose(scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

/** Tire track decals on the terrain surface, ring-buffer ribbon. */
export class TrackSystem {
  constructor(scene, terrain, maxQuads = 2600) {
    this.terrain = terrain;
    this.max = maxQuads;
    this.cursor = 0;
    this.positions = new Float32Array(maxQuads * 4 * 3);
    this.uvs = new Float32Array(maxQuads * 4 * 2);
    this.alphas = new Float32Array(maxQuads * 4);
    this.last = new Map(); // wheelKey -> {x,z,lat}
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    const idx = new Uint32Array(maxQuads * 6);
    for (let i = 0; i < maxQuads; i++) {
      const v = i * 4, o = i * 6;
      idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
      idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uColor: { value: new THREE.Color(0.16, 0.13, 0.1) }, uOpacity: { value: 0.55 } },
      vertexShader: /* glsl */`
        attribute float aAlpha; varying float vA;
        void main() { vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uOpacity; varying float vA;
        void main() { gl_FragColor = vec4(uColor, vA * uOpacity); }
      `,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this._uvRow = 0;
  }

  /** call per wheel per frame */
  addWheel(key, x, z, rightX, rightZ, width, strength, surface) {
    const last = this.last.get(key);
    if (!last) { this.last.set(key, { x, z, rightX, rightZ }); return; }
    const dx = x - last.x, dz = z - last.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.12 || dist > 2.2) { last.x = x; last.z = z; last.rightX = rightX; last.rightZ = rightZ; return; }
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const y1 = this.terrain.heightAt(x, z) + 0.03;
    const y2 = this.terrain.heightAt(last.x, last.z) + 0.03;
    const o = i * 12;
    const w = width / 2;
    const ax = x + rightX * w, az = z + rightZ * w;
    const bx = x - rightX * w, bz = z - rightZ * w;
    const cx = last.x + last.rightX * w, cz = last.z + last.rightZ * w;
    const dx2 = last.x - last.rightX * w, dz2 = last.z - last.rightZ * w;
    this.positions[o] = ax; this.positions[o + 1] = y1; this.positions[o + 2] = az;
    this.positions[o + 3] = bx; this.positions[o + 4] = y1; this.positions[o + 5] = bz;
    this.positions[o + 6] = cx; this.positions[o + 7] = y2; this.positions[o + 8] = cz;
    this.positions[o + 9] = dx2; this.positions[o + 10] = y2; this.positions[o + 11] = dz2;
    const uo = i * 8;
    const u = (this._uvRow = (this._uvRow + 0.5) % 512);
    this.uvs[uo] = 0; this.uvs[uo + 1] = u;
    this.uvs[uo + 2] = 1; this.uvs[uo + 3] = u;
    this.uvs[uo + 4] = 0; this.uvs[uo + 5] = u + 0.5;
    this.uvs[uo + 6] = 1; this.uvs[uo + 7] = u + 0.5;
    const ao = i * 4;
    const a = clamp(strength, 0, 1) * (surface === 'snow' ? 0.85 : surface === 'mud' ? 0.8 : 0.5);
    this.alphas[ao] = a; this.alphas[ao + 1] = a; this.alphas[ao + 2] = a; this.alphas[ao + 3] = a;
    last.x = x; last.z = z; last.rightX = rightX; last.rightZ = rightZ;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.alphas.fill(0);
    this.last.clear();
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}
