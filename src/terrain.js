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
    this._road = null;
    this._roadMeshes = new Map();
    this._tex = null;
    // graded single-track dimensions (metres from the road centre line)
    this.roadHalf = 6.1 + (stage.wind?.amp ? Math.min(1.9, stage.wind.amp * 0.05) : 0);
    this.shoulder = this.roadHalf + 3.1;
    this._buildMaterials();
  }

  /* --------------------------------------------------------------- road */
  /**
   * Centre line of the winding road: a deterministic meander that eases in
   * after the start so the run always begins straight, exactly like the
   * single-track roads of Hill Climb Racing.
   */
  roadCenterAt(x) {
    const w = this.stage.wind || { amp: 9, freq: 0.006, wobble: 0.4 };
    const seed = this.seed;
    const ease = smoothstep(18, 110, x);
    const limit = this.cfg.width * 0.34;
    const a = Math.sin(x * w.freq + seed * 0.37) * w.amp
      + Math.sin(x * w.freq * 2.3 + seed * 1.13) * w.amp * 0.42 * w.wobble
      + Math.sin(x * w.freq * 0.41 + seed * 2.7) * w.amp * 0.55;
    return clamp(a * ease, -limit, limit);
  }

  /** Tangent direction of the centre line, used to square the road ribbon. */
  roadHeadingAt(x) {
    const e = 2;
    return Math.atan2(this.roadCenterAt(x + e) - this.roadCenterAt(x - e), 2 * e);
  }

  /** 1 on the tarmac, 0 outside the shoulder. */
  roadMaskAt(x, z) {
    const dz = Math.abs(z - this.roadCenterAt(x));
    return 1 - smoothstep(this.roadHalf, this.shoulder * 1.9, dz);
  }

  /** Height of the road surface on the centre line — the line the car drives. */
  roadHeightAt(x) {
    return this.heightAt(x, this.roadCenterAt(x));
  }

  /** 0..1 how far off the graded track the point is (adds rolling resistance). */
  offRoadAt(x, z) {
    const dz = Math.abs(z - this.roadCenterAt(x));
    return smoothstep(this.roadHalf, this.shoulder + 5, dz);
  }

  /**
   * Ramps, whoops and crests built into the road itself (Hill Climb Racing
   * jumps). Localised gaussian humps along x, faded out across the shoulder so
   * the surrounding terrain keeps its natural shape.
   */
  roadFeaturesAt(x) {
    const cached = this._featureCache;
    if (cached && cached.x === x) return cached.v;
    const density = this.stage.ramps ?? 1;
    let v = 0;
    const spacing = 175 / Math.max(0.45, density);
    const k0 = Math.floor(x / spacing) - 2;
    for (let i = k0; i <= k0 + 4; i++) {
      const h = this._hash(i);
      if (h < 0.22) continue;                       // some stretches are plain
      const cx = i * spacing + h * spacing * 0.6;
      const d = (x - cx) / (17 + h * 26);
      const kind = this._hash(i + 9117);
      let shape;
      if (kind > 0.66) {
        // kicker: fast rise, sharp drop-off — the classic launch ramp
        shape = Math.exp(-d * d) * (1 + 0.5 * Math.tanh(-d));
      } else if (kind > 0.33) {
        // tabletop: two crests with a flat between
        shape = Math.exp(-d * d) - 0.45 * Math.exp(-(((x - cx - 18) / 14) ** 2));
      } else {
        // whoop series
        shape = Math.exp(-d * d) * Math.cos(d * 1.5);
      }
      // ramps switch on only after the flat start box, then grow with the stage
      const startFade = smoothstep(this.cfg.flat * 0.55, this.cfg.flat * 1.5, x);
      const amp = (0.7 + h * 1.05) * (0.5 + 0.62 * (this.stage.hilliness ?? 0.5)) * startFade;
      v += shape * amp;
    }
    this._featureCache = { x, v };
    return v;
  }

  _hash(i) {
    let h = (i * 374761393 + this.seed * 668265263) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0; h = (h * 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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
    const roadTile = (t, repeat) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, repeat);
      t.anisotropy = 16;
      return t;
    };
    this._tex = {
      albedo: load(`Assets/Terrain/${w.id}_albedo.png`),
      normal: load(`Assets/Terrain/${w.id}_normal.png`, false),
      rough: load(`Assets/Terrain/${w.id}_rough.png`, false),
      roadAlbedo: roadTile(load('Assets/Materials/road_albedo.png'), 1),
      roadNormal: roadTile(load('Assets/Materials/road_normal.png', false), 1),
      roadRough: roadTile(load('Assets/Materials/road_rough.png', false), 1),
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

    // The graded track is its own surface: compacted gravel/dirt coloured to the
    // biome, with rut detail from the road texture set.
    const d = w.palette.dirt;
    this._roadMaterial = new THREE.MeshStandardMaterial({
      map: this._tex.roadAlbedo,
      normalMap: this._tex.roadNormal,
      roughnessMap: this._tex.roadRough,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: new THREE.Color(d[0] / 255 * 1.12, d[1] / 255 * 1.1, d[2] / 255 * 1.08),
      roughness: 1,
      metalness: 0.01,
      vertexColors: true,
      dithering: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }

  /** Raw terrain height — single source of truth for physics + meshes. */
  heightAt(x, z) {
    return this._heightAt(x, z);
  }

  _heightAt(x, z) {
    const c = this.cfg;
    const seed = this.seed;
    const hilliness = clamp(0.25 + (this.stage.index - 1) * 0.14, 0.25, 1) * (c.ridge * 0.6 + 0.4);
    const amp = c.amp * (0.55 + 0.45 * hilliness);
    const flat = c.flat;

    // long-profile: rolling climb with growing hills
    const big = (fbm2(x * c.freq * 0.46 + seed, seed * 0.7, 4) - 0.5) * 2 * amp * 1.55;
    const ridge = Math.pow(ridge2(x * c.freq * 1.6 + seed * 1.3, seed * 2.1, 4), 1.6) * amp * 1.15 * hilliness;
    const climb = x * (0.012 + 0.06 * (c.maxSlope ?? 0.5) * hilliness);
    let base = big + climb;
    // the graded track rolls with the big profile but sheds the harsh high-frequency
    // ridges; the surrounding country keeps all of its drama
    const nearRoad = 1 - smoothstep(this.roadHalf * 1.1, this.cfg.width * 0.5, Math.abs(z - this.roadCenterAt(x)));
    base += ridge * (1 - nearRoad * (0.52 + 0.42 * (c.maxSlope ?? 0.5)));

    // keep the start area gentle and flat
    const startBlend = smoothstep(0, flat, x);
    base *= startBlend;

    // lateral wildness, measured from the winding road centre line
    const cz = this.roadCenterAt(x);
    const az = Math.abs(z - cz);
    // graded bench: the wild country is held back from the shoulder so a car that
    // slides off the line lands on an apron it can claw back from, not a cliff
    const side = smoothstep(c.width * (0.62 + 0.5 * (c.maxSlope ?? 0.5)), c.width * 1.9, az);
    const sideHills = (fbm2(x * 0.006 + seed * 3, z * 0.006 + seed, 4) - 0.5) * 2 * amp * 2.6 * side;
    const sideRidge = Math.pow(ridge2(x * 0.01 + seed * 5, z * 0.01 + seed * 7, 4), 1.5) * amp * (2.6 + 3.2 * (c.ridge ?? 0.4)) * side;

    // roughness: strong off-road, smoothed on the corridor
    const roadMask = 1 - smoothstep(this.shoulder * 1.15, c.width * 0.72, az);
    const roughAmp = c.rough * amp * 0.16;
    const rough = (fbm2(x * 0.09 + seed * 11, z * 0.09 + seed * 13, 4) - 0.5) * 2 * roughAmp;
    const micro = (fbm2(x * 0.5 + seed * 17, z * 0.5 + seed * 19, 2) - 0.5) * 2 * roughAmp * 0.18;

    // graded road: crowned surface, smoothed roughness, plus built-in ramps
    const crown = -Math.pow(clamp(az / this.roadHalf, 0, 1), 2) * 0.24;
    const features = this.roadFeaturesAt(x) * roadMask;

    return base + sideHills + sideRidge + rough * (1 - roadMask * 0.92) + micro * (1 - roadMask * 0.97) + crown * roadMask + features;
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
    const az = Math.abs(z - this.roadCenterAt(x));
    const c = this.cfg;
    if (az < this.roadHalf * 1.15) return 'road';          // the graded track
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
        const road = this._roadMeshes.get(i);
        if (road) { this.group.remove(road); road.geometry.dispose(); this._roadMeshes.delete(i); }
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
        const az = Math.abs(z - this.roadCenterAt(x));
        const corridor = 1 - smoothstep(this.roadHalf * 1.4, this.cfg.width * 0.5, az);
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
    this._buildRoad(index);
    this.chunks.set(index, { mesh, geo });
  }

  /**
   * Graded road ribbon: a strip that follows the meander and the hills, sampled
   * from the very same heightAt() the physics uses, so tyres and tarmac can
   * never disagree. Cross-section is crowned and darkens into the verge.
   */
  _buildRoad(index) {
    const L = this.chunkLen, step = Math.max(1.8, this.step * 0.9);
    const x0 = index * L;
    const nx = Math.ceil(L / step) + 1;
    const cols = [-1.32, -1.0, -0.62, -0.22, 0, 0.22, 0.62, 1.0, 1.32];
    const nz = cols.length;
    const half = this.roadHalf + 0.9;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    const colors = new Float32Array(nx * nz * 3);
    const nrm = new THREE.Vector3();
    let p = 0, q = 0;
    let vAcc = 0, prevX = x0, prevZ = this.roadCenterAt(x0);
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step;
      const h = this.roadHeadingAt(x);
      const cz = this.roadCenterAt(x);
      vAcc += Math.hypot(x - prevX, cz - prevZ);
      prevX = x; prevZ = cz;
      const v = vAcc / 5.5;
      for (let j = 0; j < nz; j++) {
        const s = cols[j] * half;
        const px = x - Math.sin(h) * s;
        const pz = cz + Math.cos(h) * s;
        positions[p] = px; positions[p + 1] = this.heightAt(px, pz) + 0.018; positions[p + 2] = pz;
        this.normalAt(px, pz, nrm);
        normals[p] = nrm.x; normals[p + 1] = nrm.y; normals[p + 2] = nrm.z;
        p += 3;
        uvs[q] = (cols[j] * 0.5 + 0.5) * 0.9 + 0.05; uvs[q + 1] = v;
        q += 2;
        // verge darkening + faint wheel-track shading in the centre
        const edge = smoothstep(0.62, 1.32, Math.abs(cols[j]));
        const rut = 1 - Math.exp(-(((Math.abs(cols[j]) - 0.34) / 0.14) ** 2)) * 0.12;
        const c = (1 - edge * 0.34) * rut;
        colors[p / 3 * 3 - 3] = c; colors[p / 3 * 3 - 2] = c * 0.985; colors[p / 3 * 3 - 1] = c * 0.96;
      }
    }
    const idx = [];
    for (let i = 0; i < nx - 1; i++) {
      for (let j = 0; j < nz - 1; j++) {
        const a = i * nz + j, b = a + 1, c = a + nz, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this._roadMaterial);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.name = `road_${index}`;
    this.group.add(mesh);
    this._roadMeshes.set(index, mesh);
  }

  dispose() {
    for (const [, ch] of this.chunks) {
      this.group.remove(ch.mesh);
      ch.geo.dispose();
    }
    for (const [, m] of this._roadMeshes) { this.group.remove(m); m.geometry.dispose(); }
    this._roadMeshes.clear();
    this.chunks.clear();
    Object.values(this._tex).forEach((t) => t.dispose());
    this._materials.dispose();
    this._roadMaterial.dispose();
  }
}
