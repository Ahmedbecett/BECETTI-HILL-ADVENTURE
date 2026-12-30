/**
 * BECETTI terrain — procedural mountain heightfield with a drivable corridor,
 * streamed chunks, PBR texture splats and surface classification.
 */
import * as THREE from 'three';
import { fbm2, ridge2, clamp, lerp, smoothstep } from './util.js';

export class Terrain {
  constructor(world, stage, quality) {
    this.world = world;
    this.stage = stage;
    this.cfg = world.terrain;
    this.quality = quality;
    this.seed = 1000 + world.id.length * 137 + stage.index * 61;
    this.chunkLen = 120;
    this.chunkWidth = 200;
    this.step = quality.lod >= 2 ? 4 : quality.lod === 1 ? 2.5 : 1.8;
    this.chunks = new Map();
    this.group = new THREE.Group();
    this.group.name = 'Terrain';
    this.distance = stage.distance;
    this._materials = null;
    this._tex = null;
    this._buildMaterials();
  }

  _buildMaterials() {
    const w = this.world;
    const load = (url, srgb = true) => {
      const t = new THREE.TextureLoader().load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this._tex = {
      albedo: load(`Assets/Terrain/${w.id}_albedo.png`),
      normal: load(`Assets/Terrain/${w.id}_normal.png`, false),
      rough: load(`Assets/Terrain/${w.id}_rough.png`, false),
    };
    const mat = new THREE.MeshStandardMaterial({
      map: this._tex.albedo,
      normalMap: this._tex.normal,
      roughnessMap: this._tex.rough,
      roughness: 1,
      metalness: 0.02,
      vertexColors: true,
      dithering: true,
    });
    this._materials = mat;
  }

  /** Raw terrain height — single source of truth for physics + meshes. */
  heightAt(x, z) {
    const c = this.cfg;
    const seed = this.seed;
    const hilliness = clamp(0.25 + (this.stage.index - 1) * 0.14, 0.25, 1) * (c.ridge * 0.6 + 0.4);
    const amp = c.amp * (0.55 + 0.45 * hilliness);
    const flat = c.flat;

    // long-profile: rolling climb with growing hills
    const big = (fbm2(x * c.freq * 0.55 + seed, seed * 0.7, 4) - 0.5) * 2 * amp * 1.9;
    const ridge = Math.pow(ridge2(x * c.freq * 1.6 + seed * 1.3, seed * 2.1, 4), 1.6) * amp * 1.15 * hilliness;
    const climb = x * (0.012 + 0.02 * hilliness);
    let base = big + ridge + climb;

    // keep the start area gentle and flat
    const startBlend = smoothstep(0, flat, x);
    base *= startBlend;

    // lateral wildness
    const az = Math.abs(z);
    const side = smoothstep(c.width * 0.32, c.width * 0.95, az);
    const sideHills = (fbm2(x * 0.006 + seed * 3, z * 0.006 + seed, 4) - 0.5) * 2 * amp * 2.4 * side;
    const sideRidge = Math.pow(ridge2(x * 0.01 + seed * 5, z * 0.01 + seed * 7, 4), 1.5) * amp * 3.2 * side;

    // roughness: strong off-road, smoothed on the corridor
    const roadMask = 1 - smoothstep(c.width * 0.30, c.width * 0.62, az);
    const roughAmp = c.rough * amp * 0.16;
    const rough = (fbm2(x * 0.09 + seed * 11, z * 0.09 + seed * 13, 4) - 0.5) * 2 * roughAmp;
    const micro = (fbm2(x * 0.5 + seed * 17, z * 0.5 + seed * 19, 2) - 0.5) * 2 * roughAmp * 0.18;

    // gentle road crown
    const crown = -Math.pow(clamp(az / (c.width * 0.5), 0, 1), 2) * 0.35;

    return base + sideHills + sideRidge + rough * (1 - roadMask * 0.72) + micro * (1 - roadMask * 0.85) + crown;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.2;
    const hL = this.heightAt(x - e, z), hR = this.heightAt(x + e, z);
    const hD = this.heightAt(x, z - e), hU = this.heightAt(x, z + e);
    out.set(hL - hR, 2 * e, hD - hU).normalize();
    return out;
  }

  slopeAt(x, z) {
    const n = this.normalAt(x, z, this._tmpN || (this._tmpN = new THREE.Vector3()));
    return 1 - n.y;
  }

  /** surface type for traction + dust + audio */
  surfaceAt(x, z) {
    const az = Math.abs(z);
    const c = this.cfg;
    if (az < c.width * 0.42) {
      const r = fbm2(x * 0.05 + this.seed, z * 0.05, 3);
      if (this.world.id === 'desert') return r > 0.62 ? 'sand' : 'dirt';
      if (this.world.id === 'snow') return 'snow';
      if (this.world.id === 'volcano') return r > 0.72 ? 'rock' : 'dirt';
      if (this.world.id === 'forest') return r > 0.55 ? 'mud' : 'dirt';
      if (this.world.id === 'countryside') return r > 0.6 ? 'mud' : 'dirt';
      return r > 0.66 ? 'grass' : 'dirt';
    }
    const r = fbm2(x * 0.08 + this.seed * 3, z * 0.08, 3);
    if (r > 0.82) return 'rock';                       // exposed outcrops everywhere
    if (this.world.id === 'desert') return 'sand';
    if (this.world.id === 'snow') return r > 0.6 ? 'snow' : 'ice';
    if (r > 0.74) return 'rock';
    if (this.world.id === 'forest' || this.world.id === 'greenhills' || this.world.id === 'countryside') return 'grass';
    return 'dirt';
  }

  tractionAt(x, z) {
    const s = this.surfaceAt(x, z);
    return this.world.traction[s] ?? 0.8;
  }

  /* ------------------------------------------------------------- chunks */
  ensureChunks(centerX) {
    const first = Math.floor((centerX - this.chunkLen) / this.chunkLen);
    const last = Math.floor((centerX + this.chunkLen * 4) / this.chunkLen);
    for (let i = first; i <= last; i++) {
      if (!this.chunks.has(i)) this._buildChunk(i);
    }
    for (const [i, ch] of this.chunks) {
      if (i < first - 1 || i > last + 1) {
        this.group.remove(ch.mesh);
        ch.mesh.geometry.dispose();
        this.chunks.delete(i);
      }
    }
  }

  _buildChunk(index) {
    const L = this.chunkLen, W = this.chunkWidth, step = this.step;
    const x0 = index * L;
    const nx = Math.ceil(L / step) + 1;
    const nz = Math.ceil(W / step) + 1;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    const colors = new Float32Array(nx * nz * 3);
    const n = new THREE.Vector3();
    const tile = 1 / 9;
    let p = 0, q = 0;
    for (let j = 0; j < nz; j++) {
      const z = -W / 2 + j * step;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * step;
        const y = this.heightAt(x, z);
        this.normalAt(x, z, n);
        positions[p] = x; positions[p + 1] = y; positions[p + 2] = z;
        normals[p] = n.x; normals[p + 1] = n.y; normals[p + 2] = n.z;
        p += 3;
        uvs[q] = x * tile; uvs[q + 1] = z * tile;
        q += 2;
        // vertex tint: dirt corridor + rock on steep + snow dusting
        const az = Math.abs(z);
        const corridor = 1 - smoothstep(this.cfg.width * 0.28, this.cfg.width * 0.5, az);
        const slope = 1 - n.y;
        let r = 1, g = 1, b = 1;
        const dust = this.world.dust;
        const dirtTint = [dust[0] * 0.9, dust[1] * 0.88, dust[2] * 0.85];
        r = lerp(r, dirtTint[0], corridor * 0.55);
        g = lerp(g, dirtTint[1], corridor * 0.55);
        b = lerp(b, dirtTint[2], corridor * 0.55);
        const rockAmt = smoothstep(0.16, 0.4, slope);
        r = lerp(r, 0.62, rockAmt * 0.7); g = lerp(g, 0.6, rockAmt * 0.7); b = lerp(b, 0.58, rockAmt * 0.7);
        // subtle patchiness
        const patch = fbm2(x * 0.02 + this.seed, z * 0.02, 2) * 0.16 - 0.08;
        r = clamp(r + patch, 0.72, 1.12); g = clamp(g + patch, 0.72, 1.12); b = clamp(b + patch, 0.72, 1.12);
        colors[p / 3 * 3] = r; colors[p / 3 * 3 + 1] = g; colors[p / 3 * 3 + 2] = b;
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this._materials);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.chunks.set(index, { mesh, geo });
  }

  dispose() {
    for (const [, ch] of this.chunks) {
      this.group.remove(ch.mesh);
      ch.geo.dispose();
    }
    this.chunks.clear();
    Object.values(this._tex).forEach((t) => t.dispose());
    this._materials.dispose();
  }
}
