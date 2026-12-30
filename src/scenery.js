/**
 * BECETTI scenery — streamed GPU-instanced vegetation, rocks, props,
 * collectible coins, fuel cans and checkpoint gates.
 * All placement is deterministic (hash of world position) so the world is
 * identical on every run and no runtime randomness is needed.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2, hash3, clamp, lerp, smoothstep, fbm2 } from './util.js';
import { TREE_TYPES } from './models.js';

const gltfLoader = new GLTFLoader();
const geoCache = new Map();

function paintHex(color) {
  return new THREE.Color(color[0], color[1], color[2]);
}

/** Lateral distance of a point from the winding road centre line. */
export function roadDist(terrain, x, z) {
  return Math.abs(z - terrain.roadCenterAt(x));
}

/**
 * Deterministic extra clearance a piece of scenery needs beside the graded
 * track, so verges stay natural instead of leaving a dead concrete band.
 */
export function roadClearance(terrain, x, z, base, spread, rnd) {
  return roadDist(terrain, x, z) > terrain.roadHalf + base + rnd * spread;
}

/** Load a GLB and merge every mesh into one geometry with baked vertex colors. */
export async function loadMerged(url, materialOptions = {}) {
  const key = url + JSON.stringify(materialOptions);
  if (geoCache.has(key)) return geoCache.get(key);
  const gltf = await gltfLoader.loadAsync(url);
  const geos = [];
  const color = new THREE.Color();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const c = (o.material && o.material.color) ? o.material.color.clone() : new THREE.Color(1, 1, 1);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    // drop incompatible attributes so merge succeeds
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    geos.push(g);
  });
  const merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: materialOptions.roughness ?? 0.85,
    metalness: materialOptions.metalness ?? 0,
    side: materialOptions.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: false,
  });
  const out = { geometry: merged, material: mat };
  geoCache.set(key, out);
  return out;
}

/* ------------------------------------------------------------------ grass */
export class GrassField {
  constructor(scene, terrain, world, capacity) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.capacity = capacity;
    this.cell = 1.5;
    this.range = { x0: -25, x1: 95, z: 78 };
    this.center = new THREE.Vector2(1e9, 1e9);
    this.ready = false;
    this._built = false;
    // thinner cell at high quality so the meadow reads as continuous turf
    this.cell = capacity > 24000 ? 1.15 : capacity > 10000 ? 1.5 : 2.2;
    this.densityScale = Math.max(0.3, Math.min(1.25, capacity / 24000));
  }

  async build() {
    const near = await loadMerged('Assets/Grass/grass_tuft.glb', { roughness: 0.9, doubleSided: true });
    const far = await loadMerged('Assets/Grass/grass_tuft_short.glb', { roughness: 0.9, doubleSided: true });
    // two LOD bands of the same clump: full blades near the car, cheap ones beyond 30 m
    this.mesh = new THREE.InstancedMesh(near.geometry, near.material, this.capacity);
    this.lodMesh = new THREE.InstancedMesh(far.geometry, far.material, this.capacity);
    for (const m of [this.mesh, this.lodMesh]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = false;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.scene.add(m);
    }
    this.lodDistance = 30;    this._built = true;
  }

  update(carX) {
    if (!this._built) return;
    const cx = Math.floor(carX / 24);
    if (cx === this.center.x) return;
    this.center.x = cx;
    const cell = this.cell;
    const x0 = Math.floor((carX + this.range.x0) / cell);
    const x1 = Math.floor((carX + this.range.x1) / cell);
    const z1 = Math.floor(this.range.z / cell);
    let n = 0, nf = 0;
    const lod2 = this.lodDistance;
    const density = this.world.vegetation.grass;
    const cfg = this.world.terrain;
    for (let gz = -z1; gz <= z1 && n < this.capacity; gz++) {
      for (let gx = x0; gx <= x1 && n < this.capacity; gx++) {
        const r = hash2(gx, gz);
        if (r > density * 0.62 * this.densityScale) continue;
        const wx = gx * cell + r * cell;
        const wz = gz * cell + hash2(gx + 7, gz + 3) * cell;
        const az = roadDist(this.terrain, wx, wz);
        // nothing grows on the graded track; the verge stays grassy and thick
        if (az < this.terrain.roadHalf * 0.92) continue;
        if (az < this.terrain.roadHalf * 1.6 && r > 0.52) continue;
        const h = this.terrain.heightAt(wx, wz);
        const sc = 0.7 + hash3(gx, gz, 1) * 0.9;
        const rot = hash3(gx, gz, 2) * Math.PI * 2;
        const lean = (hash3(gx, gz, 3) - 0.5) * 0.35;
        this._e.set(lean, rot, lean * 0.6);
        this._q.setFromEuler(this._e);
        this._m4.compose(this._v.set(wx, h - 0.02, wz), this._q, this._s.set(sc, sc * (0.8 + hash3(gx, gz, 4) * 0.6), sc));
        const near = wx - carX < lod2 && wx - carX > -lod2 * 0.6 && Math.abs(wz) < lod2;
        const target = near ? this.mesh : this.lodMesh;
        const idx = near ? n++ : nf++;
        if (idx >= this.capacity) { if (near) n--; else nf--; continue; }
        target.setMatrixAt(idx, this._m4);
        const g = 0.75 + hash3(gx, gz, 5) * 0.5;
        this._c.setRGB(g * 0.9, g * 1.05, g * 0.75);
        target.setColorAt(idx, this._c);
      }
    }
    this.mesh.count = n;
    this.lodMesh.count = nf;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.lodMesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.lodMesh.instanceColor) this.lodMesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    if (!this._built) return;
    for (const m of [this.mesh, this.lodMesh]) { this.scene.remove(m); }
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/* ------------------------------------------------------------------ trees */
export class TreeField {
  constructor(scene, terrain, world, capacity) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.capacity = capacity;
    this.cell = 13;
    this.types = world.vegetation.trees;
    this.center = new THREE.Vector2(1e9, 1e9);
    this.meshes = [];
    this._built = false;
  }

  async build() {
    this.meshes = [];
    for (const ti of this.types) {
      const t = TREE_TYPES[ti];
      const { geometry, material } = await loadMerged(`Assets/Trees/${t.id}.glb`, { roughness: 0.88, doubleSided: true });
      const mat = material.clone();
      mat.roughness = 0.9;
      const mesh = new THREE.InstancedMesh(geometry, mat, Math.ceil(this.capacity / this.types.length) + 4);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push({ mesh, typeIndex: ti });
    }
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._built = true;
  }

  update(carX) {
    if (!this._built) return;
    const cx = Math.floor(carX / 30);
    if (cx === this.center.x) return;
    this.center.x = cx;
    const cell = this.cell;
    const x0 = Math.floor((carX - 90) / cell), x1 = Math.floor((carX + 150) / cell);
    const z1 = Math.floor(95 / cell);
    const counts = new Array(this.meshes.length).fill(0);
    const density = this.world.vegetation.density;
    const capEach = Math.ceil(this.capacity / this.meshes.length) + 4;
    for (let gz = -z1; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const r = hash2(gx * 3 + 11, gz * 5 + 7);
        if (r > density * 0.36) continue;
        const wx = gx * cell + hash2(gx, gz) * cell;
        const wz = gz * cell + hash2(gx + 13, gz + 5) * cell;
        if (!roadClearance(this.terrain, wx, wz, 5, 17, hash3(gx, gz, 11))) continue;
        const ti = this.types[Math.floor(hash3(gx, gz, 6) * this.types.length) % this.types.length];
        const mi = this.meshes.findIndex((m) => m.typeIndex === ti);
        if (mi < 0 || counts[mi] >= capEach) continue;
        const h = this.terrain.heightAt(wx, wz);
        const sc = 0.75 + hash3(gx, gz, 8) * 0.9;
        const rot = hash3(gx, gz, 9) * Math.PI * 2;
        this._e.set((hash3(gx, gz, 10) - 0.5) * 0.1, rot, (hash3(gx, gz, 11) - 0.5) * 0.1);
        this._q.setFromEuler(this._e);
        this._m4.compose(this._v.set(wx, h - 0.15, wz), this._q, this._s.set(sc, sc * (0.9 + hash3(gx, gz, 12) * 0.4), sc));
        this.meshes[mi].mesh.setMatrixAt(counts[mi], this._m4);
        const g = 0.85 + hash3(gx, gz, 13) * 0.3;
        this._c.setRGB(g, g, g);
        this.meshes[mi].mesh.setColorAt(counts[mi], this._c);
        counts[mi]++;
      }
    }
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].mesh.count = counts[i];
      this.meshes[i].mesh.instanceMatrix.needsUpdate = true;
      if (this.meshes[i].mesh.instanceColor) this.meshes[i].mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    if (!this._built) return;
    for (const m of this.meshes) { this.scene.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.material.dispose(); }
  }
}

/* ------------------------------------------------------------------ rocks */
export class RockField {
  constructor(scene, terrain, world, capacity) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.capacity = capacity; this.cell = 8;
    this.center = new THREE.Vector2(1e9, 1e9);
    this.meshes = [];
    this._built = false;
  }

  async build() {
    this.meshes = [];
    for (let i = 0; i < 4; i++) {
      const { geometry, material } = await loadMerged(`Assets/Rocks/rock_${i}.glb`, { roughness: 0.92 });
      const mesh = new THREE.InstancedMesh(geometry, material, Math.ceil(this.capacity / 4) + 2);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._built = true;
  }

  update(carX) {
    if (!this._built) return;
    const cx = Math.floor(carX / 26);
    if (cx === this.center.x) return;
    this.center.x = cx;
    const cell = this.cell;
    const x0 = Math.floor((carX - 70) / cell), x1 = Math.floor((carX + 130) / cell);
    const z1 = Math.floor(90 / cell);
    const counts = [0, 0, 0, 0];
    const capEach = Math.ceil(this.capacity / 4) + 2;
    const density = this.world.vegetation.rocks;
    for (let gz = -z1; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const r = hash2(gx * 7 + 3, gz * 11 + 5);
        if (r > density * 0.3) continue;
        const wx = gx * cell + hash2(gx, gz) * cell;
        const wz = gz * cell + hash2(gx + 5, gz + 2) * cell;
        const az = roadDist(this.terrain, wx, wz);
        const onRoad = az < this.terrain.roadHalf;
        if (onRoad && r > density * 0.06) continue; // rare small stones on the road
        const i = Math.floor(hash3(gx, gz, 2) * 4) % 4;
        if (counts[i] >= capEach) continue;
        const h = this.terrain.heightAt(wx, wz);
        const sc = (0.5 + hash3(gx, gz, 3) * 1.5) * (onRoad ? 0.4 : 1);
        this._e.set(hash3(gx, gz, 4) * 3, hash3(gx, gz, 5) * 3, hash3(gx, gz, 6) * 3);
        this._q.setFromEuler(this._e);
        this._m4.compose(this._v.set(wx, h - sc * 0.25, wz), this._q, this._s.set(sc, sc * 0.8, sc));
        this.meshes[i].setMatrixAt(counts[i], this._m4);
        counts[i]++;
      }
    }
    for (let i = 0; i < 4; i++) {
      this.meshes[i].count = counts[i];
      this.meshes[i].instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    if (!this._built) return;
    for (const m of this.meshes) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  }
}

/* ------------------------------------------------------- bushes & flowers */
export class BushField {
  constructor(scene, terrain, world, capacity) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.capacity = capacity; this.cell = 6;
    this.center = new THREE.Vector2(1e9, 1e9);
    this.meshes = []; this._built = false;
  }
  async build() {
    const defs = [
      ['Assets/Environments/bush.glb', [0.3, 0.5, 0.22]],
      ['Assets/Environments/bush_dry.glb', [0.4, 0.32, 0.16]],
    ];
    this.meshes = [];
    for (const [url] of defs) {
      const { geometry, material } = await loadMerged(url, { roughness: 0.9, doubleSided: true });
      const mesh = new THREE.InstancedMesh(geometry, material, Math.ceil(this.capacity / 2) + 2);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    // flowers use billboard sprites for cheap density
    const ftex = new THREE.TextureLoader().load('Assets/Particles/flower_sprite.png');
    const fmat = new THREE.SpriteMaterial({ map: ftex, transparent: true, depthWrite: false, alphaTest: 0.1 });
    this.flowers = [];
    const fcount = Math.min(400, Math.round(capacity * 0.5));
    for (let i = 0; i < fcount; i++) {
      const s = new THREE.Sprite(fmat);
      s.scale.set(0.5, 0.5, 1);
      this.scene.add(s);
      this.flowers.push(s);
    }
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._built = true;
  }
  update(carX) {
    if (!this._built) return;
    const cx = Math.floor(carX / 22);
    if (cx === this.center.x) return;
    this.center.x = cx;
    const cell = this.cell;
    const x0 = Math.floor((carX - 60) / cell), x1 = Math.floor((carX + 110) / cell);
    const z1 = Math.floor(85 / cell);
    const counts = [0, 0];
    const capEach = Math.ceil(this.capacity / 2) + 2;
    const density = this.world.vegetation.bushes;
    const flowerCount = Math.min(this.flowers.length, Math.round(this.world.vegetation.flowers * 260));
    for (let gz = -z1; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const r = hash2(gx * 5 + 9, gz * 3 + 4);
        if (r > density * 0.28) continue;
        const wx = gx * cell + hash2(gx, gz) * cell;
        const wz = gz * cell + hash2(gx + 4, gz + 8) * cell;
        if (!roadClearance(this.terrain, wx, wz, 3.2, 11, hash3(gx, gz, 12))) continue;
        const i = r > density * 0.16 ? 0 : 1;
        if (counts[i] >= capEach) continue;
        const h = this.terrain.heightAt(wx, wz);
        const sc = 0.7 + hash3(gx, gz, 1) * 1.1;
        this._e.set(0, hash3(gx, gz, 2) * 3, 0);
        this._q.setFromEuler(this._e);
        this._m4.compose(this._v.set(wx, h - 0.05, wz), this._q, this._s.set(sc, sc * 0.85, sc));
        this.meshes[i].setMatrixAt(counts[i], this._m4);
        counts[i]++;
      }
    }
    for (let i = 0; i < 2; i++) { this.meshes[i].count = counts[i]; this.meshes[i].instanceMatrix.needsUpdate = true; }
    // flowers: place a deterministic subset
    let fi = 0;
    for (let gz = -z1; gz <= z1 && fi < flowerCount; gz++) {
      for (let gx = x0; gx <= x1 && fi < flowerCount; gx++) {
        if (hash2(gx * 9 + 1, gz * 7 + 6) > 0.22) continue;
        const wx = gx * 4 + hash2(gx, gz) * 4;
        const wz = gz * 4 + hash2(gx + 2, gz + 9) * 4;
        if (!roadClearance(this.terrain, wx, wz, 1.8, 7, hash3(gx, gz, 13))) continue;
        const h = this.terrain.heightAt(wx, wz);
        const s = this.flowers[fi++];
        s.position.set(wx, h + 0.25, wz);
        const sc = 0.35 + hash3(gx, gz, 3) * 0.4;
        s.scale.set(sc, sc, 1);
      }
    }
    for (let i = fi; i < this.flowers.length; i++) this.flowers[i].position.set(0, -100, 0);
  }
  dispose() {
    if (!this._built) return;
    for (const m of this.meshes) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    for (const f of this.flowers) this.scene.remove(f);
  }
}

/* ------------------------------------------------------------------ props */
export class PropField {
  constructor(scene, terrain, world) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.props = [];
    this.cell = 34;
    this.center = new THREE.Vector2(1e9, 1e9);
    this._built = false;
  }

  async build() {
    const kinds = this.world.props.map((p) => {
      const url = { fence: 'fence.glb', barn: 'barn.glb', hay: 'hay_bale.glb', windmill: 'windmill.glb', tractor: 'tractor.glb', cactus: 'cactus.glb', barrel: 'barrel.glb', flag: 'flag.glb' }[p];
      return { kind: p, url: `Assets/Environments/${url}` };
    });
    this.templates = [];
    for (const k of kinds) {
      const { geometry, material } = await loadMerged(k.url, { roughness: 0.85 });
      this.templates.push({ ...k, geometry, material });
    }
    this._built = true;
  }

  update(carX) {
    if (!this._built) return;
    const cx = Math.floor(carX / this.cell);
    if (cx === this.center.x) return;
    this.center.x = cx;
    // clear old
    for (const p of this.props) this.scene.remove(p.mesh);
    this.props = [];
    const x0 = Math.floor((carX - 60) / this.cell), x1 = Math.floor((carX + 140) / this.cell);
    const z1 = Math.floor(80 / this.cell);
    for (let gz = -z1; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const r = hash2(gx * 13 + 17, gz * 7 + 3);
        if (r > 0.34) continue;
        const kind = this.world.props[Math.floor(hash3(gx, gz, 1) * this.world.props.length) % this.world.props.length];
        const tpl = this.templates.find((t) => t.kind === kind);
        if (!tpl) continue;
        const wx = gx * this.cell + hash2(gx + 21, gz + 5) * this.cell;
        const wz = gz * this.cell + hash2(gx + 9, gz + 19) * this.cell;
        if (!roadClearance(this.terrain, wx, wz, 7, 22, hash3(gx, gz, 14))) continue;
        const h = this.terrain.heightAt(wx, wz);
        const mesh = new THREE.Mesh(tpl.geometry, tpl.material);
        mesh.position.set(wx, h - 0.05, wz);
        mesh.rotation.y = hash3(gx, gz, 2) * Math.PI * 2;
        const sc = 0.8 + hash3(gx, gz, 3) * 0.5;
        mesh.scale.setScalar(sc);
        mesh.castShadow = true; mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.props.push({ mesh, key: `${gx},${gz}` });
      }
    }
  }

  dispose() {
    if (!this._built) return;
    for (const p of this.props) this.scene.remove(p.mesh);
    for (const t of this.templates) { t.geometry.dispose(); t.material.dispose(); }
  }
}

/* --------------------------------------------------- road dressing */
/**
 * Marker posts, reflector piles and tyre stacks along the track edge. These are
 * what make a 3D road read as a road: they give the eye the curvature before the
 * car reaches it, and a scale reference for speed. Built procedurally (no GLB)
 * so it streams with the same window as the rest of the scenery.
 */
export class RoadDressing {
  constructor(scene, terrain, world, stage) {
    this.scene = scene; this.terrain = terrain; this.world = world; this.stage = stage;
    this.spacing = 18;
    this.window = 260;
    this._built = false;
  }

  async build() {
    // post: tapered cylinder with a reflective band, vertex-coloured
    const post = new THREE.CylinderGeometry(0.055, 0.075, 0.85, 7, 1);
    const band = new THREE.BoxGeometry(0.17, 0.14, 0.05);
    const pc = new Float32Array(post.attributes.position.count * 3).fill(0.92);
    post.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    const bc = new Float32Array(band.attributes.position.count * 3);
    for (let i = 0; i < band.attributes.position.count; i++) { bc[i * 3] = 0.86; bc[i * 3 + 1] = 0.12; bc[i * 3 + 2] = 0.1; }
    band.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    band.translate(0, 0.3, 0.045);
    const geo = BufferGeometryUtils.mergeGeometries([post, band], false);

    const cap = Math.min(Math.ceil((this.stage.distance + 400) / this.spacing) * 2, 620);
    this.capacity = cap;
    this.tyreCapacity = 120;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.62, metalness: 0.05,
    }), cap);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.scene.add(this.mesh);

    // tyre stacks on the outside of the tighter bends
    const tyre = new THREE.TorusGeometry(0.42, 0.16, 7, 14);
    const tc = new Float32Array(tyre.attributes.position.count * 3);
    for (let i = 0; i < tyre.attributes.position.count; i++) { tc[i * 3] = 0.09; tc[i * 3 + 1] = 0.09; tc[i * 3 + 2] = 0.1; }
    tyre.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    this.tyreMesh = new THREE.InstancedMesh(tyre, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.94, metalness: 0,
    }), 120);
    this.tyreMesh.castShadow = true;
    this.tyreMesh.frustumCulled = false;
    this.tyreMesh.count = 0;
    this.scene.add(this.tyreMesh);

    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._built = true;
    this.lastX = -1e9;
  }

  update(carX) {
    if (!this._built) return;
    const cell = this.spacing;
    const gx = Math.floor(carX / cell);
    if (gx === this.lastX) return;
    this.lastX = gx;
    const half = this.terrain.roadHalf;
    let n = 0, nt = 0;
    const from = Math.floor((carX - 60) / cell), to = Math.floor((carX + this.window) / cell);
    for (let i = from; i <= to; i++) {
      const x = i * cell + (i % 3) * 1.4;
      const heading = this.terrain.roadHeadingAt(x);
      const ahead = this.terrain.roadHeadingAt(x + 40);
      const bend = Math.abs(ahead - heading);
      for (const side of [1, -1]) {
        const off = half + 1.35 + (i % 4) * 0.09;
        const px = x - Math.sin(heading) * side * off;
        const pz = this.terrain.roadCenterAt(x) + Math.cos(heading) * side * off;
        const py = this.terrain.heightAt(px, pz);
        if (n < this.capacity) {
          this._e.set(0, -heading + (side > 0 ? 0 : Math.PI), 0);
          this._q.setFromEuler(this._e);
          this._m4.compose(this._v.set(px, py + 0.4, pz), this._q, this._s.set(1, 0.9 + (i % 5) * 0.06, 1));
          this.mesh.setMatrixAt(n++, this._m4);
        }
        // stack tyres where the road turns hardest — the classic corner guard
        if (bend > 0.042 && side === Math.sign(ahead - heading)) {
          const stack = bend > 0.09 ? 3 : 2;
          for (let k = 0; k < stack && nt < this.tyreCapacity; k++) {
            this._e.set(Math.PI / 2, 0, 0);
            this._q.setFromEuler(this._e);
            this._m4.compose(this._v.set(px - Math.sin(heading) * 0.1, py + 0.16 + k * 0.3, pz + Math.cos(heading) * 0.1),
              this._q, this._s.set(1, 1, 1));
            this.tyreMesh.setMatrixAt(nt++, this._m4);
          }
        }
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tyreMesh.count = nt;
    this.tyreMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    if (this.tyreMesh) { this.scene.remove(this.tyreMesh); this.tyreMesh.geometry.dispose(); this.tyreMesh.material.dispose(); }
    this.mesh = this.tyreMesh = null;
    this._built = false;
  }
}

/* -------------------------------------------------------------- collectibles */
export class Collectibles {
  constructor(scene, terrain, world, stage) {
    this.scene = scene; this.terrain = terrain; this.world = world; this.stage = stage;
    this.coins = [];
    this.fuel = [];
    this.gates = [];
    this._coinMesh = null; this._fuelMesh = null;
    this._built = false;
    this.collected = new Set();
    this.fuelCollected = new Set();
    this.nextGate = 0;
  }

  async build() {
    const coin = await loadMerged('Assets/Environments/coin.glb', { roughness: 0.3, metalness: 1 });
    this.coinGeo = coin.geometry; this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xf0b020, metalness: 1, roughness: 0.28, emissive: 0x40260a, vertexColors: false,
    });
    const cap = Math.min(500, Math.ceil(this.stage.distance / 13) + 10);
    this._coinMesh = new THREE.InstancedMesh(this.coinGeo, this.coinMat, cap);
    this._coinMesh.frustumCulled = false;
    this.scene.add(this._coinMesh);

    const fuelG = await loadMerged('Assets/Environments/fuel_can.glb', { roughness: 0.5 });
    this._fuelMesh = new THREE.InstancedMesh(fuelG.geometry, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.5, metalness: 0.3, vertexColors: true,
    }), 40);
    this._fuelMesh.frustumCulled = false;
    this.scene.add(this._fuelMesh);

    const gateG = await loadMerged('Assets/Environments/gate.glb', { roughness: 0.5, metalness: 0.7 });
    this.gateGeo = gateG.geometry; this.gateMat = gateG.material;
    this.gateMeshes = [];

    // coin layout
    let ci = 0;
    const seed = this.stage.index * 977 + this.world.id.length * 131;
    for (let x = 42; x < this.stage.distance - 20 && ci < cap; x += 13) {
      const pattern = hash2(x * 0.01 + seed, seed);
      const count = 3 + Math.floor(pattern * 4);
      // strings of coins lie along the road so the driving line is rewarded
      const baseZ = this.terrain.roadCenterAt(x) + (hash2(x, seed * 2) - 0.5) * this.terrain.roadHalf * 1.1;
      for (let k = 0; k < count && ci < cap; k++) {
        const cx = x + k * 1.9;
        const arc = Math.sin(k / Math.max(1, count - 1) * Math.PI) * 1.6;
        const cz = this.terrain.roadCenterAt(cx) + (baseZ - this.terrain.roadCenterAt(x)) + (hash2(cx, k + seed) - 0.5) * 1.0;
        const cy = this.terrain.heightAt(cx, cz) + 1.15 + arc;
        this.coins.push({ x: cx, y: cy, z: cz, i: ci });
        ci++;
      }
      x += Math.floor(hash2(x * 0.3, seed) * 26);
    }
    // fuel cans
    let fi = 0;
    for (let x = 90; x < this.stage.distance - 40 && fi < 40; x += 115 + Math.floor(hash2(x, seed * 3) * 60)) {
      const side = hash2(x * 2.3, seed) > 0.5 ? 1 : -1;
      const cz = this.terrain.roadCenterAt(x) + side * this.terrain.roadHalf * 0.62;
      const cy = this.terrain.heightAt(x, cz) + 0.8;
      this.fuel.push({ x, y: cy, z: cz, i: fi });
      fi++;
    }
    // gates
    const gateCount = Math.floor(this.stage.distance / 250);
    for (let g = 1; g <= gateCount; g++) {
      const gx = g * 250;
      const gz = this.terrain.roadCenterAt(gx);
      const gy = this.terrain.heightAt(gx, gz);
      const mesh = new THREE.Mesh(this.gateGeo, this.gateMat);
      mesh.position.set(gx, gy, gz);
      mesh.rotation.y = Math.PI / 2 - this.terrain.roadHeadingAt(gx);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.gateMeshes.push(mesh);
      this.gates.push({ x: gx, mesh });
    }
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._built = true;
    this.refreshCoins();
    this.refreshFuel();
  }

  refreshCoins() {
    if (!this._built) return;
    let n = 0;
    const t = performance.now() * 0.001;
    for (const c of this.coins) {
      if (this.collected.has(c.i)) continue;
      this._e.set(0, t * 2.4 + c.i * 0.4, 0.15);
      this._q.setFromEuler(this._e);
      this._m4.compose(this._v.set(c.x, c.y, c.z), this._q, this._s.set(1, 1, 1));
      this._coinMesh.setMatrixAt(n++, this._m4);
    }
    this._coinMesh.count = n;
    this._coinMesh.instanceMatrix.needsUpdate = true;
  }

  refreshFuel() {
    if (!this._built) return;
    let n = 0;
    for (const f of this.fuel) {
      if (this.fuelCollected.has(f.i)) continue;
      this._e.set(0, 0.6, 0);
      this._q.setFromEuler(this._e);
      this._m4.compose(this._v.set(f.x, f.y, f.z), this._q, this._s.set(1, 1, 1));
      this._fuelMesh.setMatrixAt(n++, this._m4);
    }
    this._fuelMesh.count = n;
    this._fuelMesh.instanceMatrix.needsUpdate = true;
  }

  /** returns {coins, fuel} collected this frame */
  check(pos) {
    let got = 0, fuelGot = false;
    for (const c of this.coins) {
      if (this.collected.has(c.i)) continue;
      const dx = c.x - pos.x, dy = c.y - pos.y, dz = c.z - pos.z;
      if (dx * dx + dz * dz < 2.6 && Math.abs(dy) < 2.4) {
        this.collected.add(c.i);
        got++;
      }
    }
    for (const f of this.fuel) {
      if (this.fuelCollected.has(f.i)) continue;
      const dx = f.x - pos.x, dy = f.y - pos.y, dz = f.z - pos.z;
      if (dx * dx + dz * dz < 3.2 && Math.abs(dy) < 2.6) {
        this.fuelCollected.add(f.i);
        fuelGot = true;
      }
    }
    if (got) this.refreshCoins();
    if (fuelGot) this.refreshFuel();
    return { coins: got, fuel: fuelGot };
  }

  /** distance to next un-passed gate */
  gateInfo(pos) {
    let next = null;
    for (const g of this.gates) {
      if (g.x > pos.x - 2) { next = g; break; }
    }
    return next;
  }

  animate(dt) {
    if (!this._built) return;
    this._coinSpin = (this._coinSpin || 0) + dt * 2.4;
    let n = 0;
    for (const c of this.coins) {
      if (this.collected.has(c.i)) continue;
      this._e.set(0, this._coinSpin + c.i * 0.4, 0.15);
      this._q.setFromEuler(this._e);
      this._m4.compose(this._v.set(c.x, c.y, c.z), this._q, this._s.set(1, 1, 1));
      this._coinMesh.setMatrixAt(n++, this._m4);
    }
    this._coinMesh.count = n;
    this._coinMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    if (!this._built) return;
    this.scene.remove(this._coinMesh, this._fuelMesh);
    this._coinMesh.geometry.dispose(); this._coinMesh.material.dispose();
    this._fuelMesh.geometry.dispose(); this._fuelMesh.material.dispose();
    for (const g of this.gateMeshes) this.scene.remove(g);
    this.gateGeo.dispose(); this.gateMat.dispose();
  }
}
