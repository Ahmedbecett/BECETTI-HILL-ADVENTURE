/**
 * BECETTI offline preview renderer.
 * A small software rasteriser (z-buffer, Lambert + Blinn, hemispheric ambient)
 * that loads the *real* GLB assets and writes PNG previews — used to eyeball
 * model geometry and to produce documentation shots without a browser.
 *
 *   node tools/render-preview.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
function loadGLB(file) {
  const buf = readFileSync(resolve(file));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((res, rej) => loader.parse(ab, '', res, rej));
}

/* --------------------------------------------------------- scene helpers */
function collect(root) {
  const tris = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const idx = g.index;
    const c = o.material.color || new THREE.Color(1, 1, 1);
    const rough = o.material.roughness ?? 0.7;
    const metal = o.material.metalness ?? 0;
    const em = o.material.emissive || new THREE.Color(0, 0, 0);
    const m = o.matrixWorld;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const n = idx ? idx.count : pos.count;
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const tri = { p: [], nx: [], c, rough, metal, em };
      for (let k = 0; k < 3; k++) {
        const j = idx ? idx.getX(i + k) : i + k;
        v.fromBufferAttribute(pos, j).applyMatrix4(m);
        nv.fromBufferAttribute(nor, j).applyMatrix3(nm).normalize();
        tri.p.push([v.x, v.y, v.z]);
        tri.nx.push([nv.x, nv.y, nv.z]);
      }
      tris.push(tri);
    }
  });
  return tris;
}

/* ------------------------------------------------------------- rasterizer */
function render({ tris, width, height, eye, target, fov = 32, lights, bg }) {
  const color = Buffer.alloc(width * height * 4);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const forward = new THREE.Vector3().subVectors(target, eye).normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tan = Math.tan((fov * Math.PI) / 360);
  const aspect = width / height;
  const near = 0.1;

  const project = (p) => {
    const x = p[0] - eye.x, y = p[1] - eye.y, z = p[2] - eye.z;
    const cz = x * forward.x + y * forward.y + z * forward.z;
    const cx = x * right.x + y * right.y + z * right.z;
    const cy = x * up.x + y * up.y + z * up.z;
    return { x: cx, y: cy, z: cz };
  };
  const toScreen = (v, w) => ({
    sx: (0.5 + 0.5 * (v.x / (w * tan * aspect))) * width,
    sy: (0.5 - 0.5 * (v.y / (w * tan))) * height,
  });

  for (const t of tris) {
    let A = project(t.p[0]), B = project(t.p[1]), C = project(t.p[2]);
    if (A.z < near && B.z < near && C.z < near) continue;
    // cheap near clip: skip triangles that straddle the plane
    if (A.z < near || B.z < near || C.z < near) continue;
    const sa = toScreen(A, A.z), sb = toScreen(B, B.z), sc = toScreen(C, C.z);
    const minX = Math.max(0, Math.floor(Math.min(sa.sx, sb.sx, sc.sx)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(sa.sx, sb.sx, sc.sx)));
    const minY = Math.max(0, Math.floor(Math.min(sa.sy, sb.sy, sc.sy)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(sa.sy, sb.sy, sc.sy)));
    if (minX > maxX || minY > maxY) continue;
    const d = (sb.sy - sc.sy) * (sa.sx - sc.sx) + (sc.sx - sb.sx) * (sa.sy - sc.sy);
    if (Math.abs(d) < 1e-9) continue;
    const n = new THREE.Vector3();
    const e1 = new THREE.Vector3(t.p[1][0] - t.p[0][0], t.p[1][1] - t.p[0][1], t.p[1][2] - t.p[0][2]);
    const e2 = new THREE.Vector3(t.p[2][0] - t.p[0][0], t.p[2][1] - t.p[0][1], t.p[2][2] - t.p[0][2]);
    n.crossVectors(e1, e2).normalize();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        let w0 = ((sb.sy - sc.sy) * (px - sc.sx) + (sc.sx - sb.sx) * (py - sc.sy)) / d;
        let w1 = ((sc.sy - sa.sy) * (px - sc.sx) + (sa.sx - sc.sx) * (py - sc.sy)) / d;
        let w2 = 1 - w0 - w1;
        if (d < 0) { w0 = -w0; w1 = -w1; w2 = -w2; }   // accept both windings
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * A.z + w1 * B.z + w2 * C.z;
        const di = y * width + x;
        if (z <= depth[di]) continue;
        depth[di] = z;
        const wp = [
          w0 * t.p[0][0] + w1 * t.p[1][0] + w2 * t.p[2][0],
          w0 * t.p[0][1] + w1 * t.p[1][1] + w2 * t.p[2][1],
          w0 * t.p[0][2] + w1 * t.p[1][2] + w2 * t.p[2][2],
        ];
        let nn = n;
        const viewDir = new THREE.Vector3(eye.x - wp[0], eye.y - wp[1], eye.z - wp[2]).normalize();
        if (nn.dot(viewDir) < 0) nn = nn.clone().negate();
        let r = 0, g = 0, b = 0;
        // hemispheric ambient
        const sky = 0.5 + 0.5 * nn.y;
        r += t.c.r * (0.18 + 0.34 * sky); g += t.c.g * (0.22 + 0.4 * sky); b += t.c.b * (0.26 + 0.3 * sky);
        for (const L of lights) {
          const ld = new THREE.Vector3(L.dir[0], L.dir[1], L.dir[2]).normalize();
          const ndl = Math.max(0, nn.dot(ld));
          const diff = ndl * L.i;
          const hv = ld.clone().add(viewDir).normalize();
          const spec = Math.pow(Math.max(0, nn.dot(hv)), 8 + (1 - t.rough) * 90) * (0.12 + (1 - t.rough) * 0.7) * L.i;
          const lr = L.c[0], lg = L.c[1], lb = L.c[2];
          r += (t.c.r * (1 - t.metal * 0.7) * diff * lr + spec * lr) * (1 - t.metal * 0.4);
          g += (t.c.g * (1 - t.metal * 0.7) * diff * lg + spec * lg) * (1 - t.metal * 0.4);
          b += (t.c.b * (1 - t.metal * 0.7) * diff * lb + spec * lb) * (1 - t.metal * 0.4);
        }
        r += t.em.r; g += t.em.g; b += t.em.b;
        // filmic-ish tonemap + gamma
        const tm = (v) => Math.pow(Math.min(1, v / (1 + v) * 1.18), 1 / 2.2);
        const o = di * 4;
        color[o] = tm(r) * 255; color[o + 1] = tm(g) * 255; color[o + 2] = tm(b) * 255; color[o + 3] = 255;
      }
    }
  }

  // background gradient where nothing was drawn
  for (let y = 0; y < height; y++) {
    const f = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const di = (y * width + x) * 4;
      if (color[di + 3] === 255) continue;
      const mix = Math.pow(f, 0.7);
      color[di] = (bg[0][0] + (bg[1][0] - bg[0][0]) * mix) * 255;
      color[di + 1] = (bg[0][1] + (bg[1][1] - bg[0][1]) * mix) * 255;
      color[di + 2] = (bg[0][2] + (bg[1][2] - bg[0][2]) * mix) * 255;
      color[di + 3] = 255;
    }
  }
  const png = new PNG({ width, height });
  png.data = color;
  return PNG.sync.write(png);
}

/* ------------------------------------------------------------ model prep */
function groupFromGltf(scene, rotY = 0) {
  const g = new THREE.Group();
  g.add(scene);
  g.rotation.y = rotY;
  g.updateMatrixWorld(true);
  return g;
}

function addWheels(scene, body) {
  const b = body;
  const gltf = scene;
  return gltf;
}

async function main() {
  mkdirSync('previews', { recursive: true });
  const lights = [
    { dir: [0.5, 0.9, 0.4], i: 1.5, c: [1, 0.97, 0.9] },
    { dir: [-0.7, 0.4, -0.5], i: 0.55, c: [0.55, 0.72, 1] },
    { dir: [0.1, -0.6, 0.8], i: 0.25, c: [1, 0.8, 0.5] },
  ];
  const bg = [[0.1, 0.17, 0.25], [0.03, 0.05, 0.08]];
  const W = 1000, H = 700;

  /* ---- 1. hero car (body + 4 wheels, exactly as VehicleView assembles them) */
  const carIds = ['falcon', 'stallion', 'rhino', 'viper', 'titan'];
  for (const id of carIds) {
    const bodyGltf = await loadGLB(`Assets/Vehicles/${id}_body.glb`);
    const wheelGltf = await loadGLB(`Assets/Vehicles/${id}_wheel.glb`);
    const models = await import('../src/models.js');
    const def = models.VEHICLES.find((v) => v.id === id);
    const b = def.body;
    const root = new THREE.Group();
    const shell = new THREE.Group();
    shell.add(bodyGltf.scene);
    root.add(shell);
    // asset-library frame: X = width (wheel axle), Z = length (nose at +Z)
    const lat = Math.max(b.track / 2, b.width / 2 - b.wheelW * 0.55);
    const positions = [
      [lat, -b.ride, b.length * 0.31], [-lat, -b.ride, b.length * 0.31],
      [lat, -b.ride, -b.length * 0.31], [-lat, -b.ride, -b.length * 0.31],
    ];
    for (const p of positions) {
      const wg = new THREE.Group();
      wg.add(wheelGltf.scene.clone(true));
      wg.position.set(p[0], p[1], p[2]);
      root.add(wg);
    }
    root.position.y = b.ride + b.wheelR;   // drop the tyres onto the floor plane
    const baseTris = collect(root);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 64),
      new THREE.MeshStandardMaterial({ color: 0x2b323b, roughness: 0.5, metalness: 0.3 })
    );
    floor.rotation.x = -Math.PI / 2;
    const froot = new THREE.Group(); froot.add(floor); froot.updateMatrixWorld(true);
    const floorTris = collect(froot);
    const png = render({
      tris: [...floorTris, ...baseTris], width: W, height: H,
      eye: new THREE.Vector3(b.length * 2.1, b.wheelR + b.height * 1.5, -b.length * 2.25),
      target: new THREE.Vector3(0, b.wheelR + b.height * 0.5, 0), fov: 17, lights, bg,
    });
    writeFileSync(`previews/car_${id}.png`, png);
    console.log(`car_${id}.png  ${baseTris.length} triangles`);
  }

  /* ---- 2. nature strip: tree + rock + grass tufts + bush */
  const oak = await loadGLB('Assets/Trees/oak.glb');
  const rock = await loadGLB('Assets/Rocks/rock_1.glb');
  const tuft = await loadGLB('Assets/Grass/grass_tuft.glb');
  const bush = await loadGLB('Assets/Environments/bush.glb');
  const nature = new THREE.Group();
  const oakG = new THREE.Group(); oakG.add(oak.scene); oakG.position.set(-2.2, 0, -1.2); nature.add(oakG);
  const rockG = new THREE.Group(); rockG.add(rock.scene); rockG.position.set(2.6, 0.1, 1.4); rockG.scale.setScalar(0.5); nature.add(rockG);
  const bushG = new THREE.Group(); bushG.add(bush.scene); bushG.position.set(1.1, 0, 2.2); nature.add(bushG);
  for (let i = 0; i < 220; i++) {
    const g = new THREE.Group();
    g.add(tuft.scene.clone(true));
    const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 4.4;
    g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    g.rotation.y = Math.random() * 6.28;
    g.scale.setScalar(0.8 + Math.random() * 0.9);
    nature.add(g);
  }
  // ground disc
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9, 48),
    new THREE.MeshStandardMaterial({ color: 0x4a6b32, roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  nature.add(ground);
  nature.updateMatrixWorld(true);
  const nTris = collect(nature);
  writeFileSync('previews/nature.png', render({
    tris: nTris, width: W, height: H, eye: new THREE.Vector3(11.5, 4.4, 12.5),
    target: new THREE.Vector3(0, 2.6, 0), fov: 30, lights,
    bg: [[0.34, 0.55, 0.83], [0.78, 0.86, 0.9]],
  }));
  console.log(`nature.png  ${nTris.length} triangles`);

  /* ---- 3. wheel close-up (tread + rim detail) */
  const wheel = await loadGLB('Assets/Vehicles/rhino_wheel.glb');
  const wg = groupFromGltf(wheel.scene, 0.5);
  wg.rotation.x = 0.1;
  wg.updateMatrixWorld(true);
  writeFileSync('previews/wheel.png', render({
    tris: collect(wg), width: 700, height: 700, eye: new THREE.Vector3(2.4, 1.1, 2.6),
    target: new THREE.Vector3(0, 0, 0), fov: 26, lights, bg,
  }));
  console.log('wheel.png');

  if (existsSync('previews')) console.log('Previews written to previews/');
}

main().catch((e) => { console.error(e); process.exit(1); });
