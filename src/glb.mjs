import * as THREE from 'three';

/**
 * BECETTI original 3D asset pipeline.
 * ModelBuilder collects primitive "parts" (geometry + material index + transform)
 * which can either be assembled into a THREE.Group at runtime or packed into a
 * standards-compliant GLB 2.0 binary for the Assets/ library.
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRGBA(hex, a = 1) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}

export class ModelBuilder {
  constructor() {
    this.parts = [];
    this.materials = [];
  }

  material(m) {
    this.materials.push(m);
    return this.materials.length - 1;
  }

  _add(geometry, matIndex, matrix) {
    if (matrix) geometry = geometry.clone().applyMatrix4(matrix);
    this.parts.push({ geometry, matIndex });
    return this;
  }

  _mat(pos, rot, scale) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))),
      new THREE.Vector3(...(scale || [1, 1, 1]))
    );
  }

  box(pos, size, matIndex = 0, rot = [0, 0, 0], scale = [1, 1, 1]) {
    return this._add(new THREE.BoxGeometry(size[0], size[1], size[2]), matIndex,
      this._mat(pos, rot, scale));
  }

  /** radius may be a scalar or a [rx,ry,rz] triple; `scale` multiplies it. */
  sphere(pos, radius, matIndex = 0, detail = 2, scale = [1, 1, 1], rot = [0, 0, 0]) {
    const base = Array.isArray(radius) ? radius : [radius, radius, radius];
    const mul = Array.isArray(scale) ? scale : [scale, scale, scale];
    return this._add(new THREE.IcosahedronGeometry(1, detail), matIndex,
      this._mat(pos, rot, base.map((v, i) => v * (mul[i] ?? 1))));
  }

  cylinder(pos, rTop, rBottom, height, matIndex = 0, segments = 14, rot = [0, 0, 0]) {
    return this._add(new THREE.CylinderGeometry(rTop, rBottom, height, segments, 1), matIndex,
      this._mat(pos, rot));
  }

  torus(pos, radius, tube, matIndex = 0, rot = [0, 0, 0], radial = 10, tubular = 20, arc = Math.PI * 2) {
    return this._add(new THREE.TorusGeometry(radius, tube, radial, tubular, arc), matIndex,
      this._mat(pos, rot));
  }

  cone(pos, radius, height, matIndex = 0, segments = 12, rot = [0, 0, 0]) {
    return this._add(new THREE.ConeGeometry(radius, height, segments, 1), matIndex,
      this._mat(pos, rot));
  }

  extrude(shape, depth, matIndex = 0, pos = [0, 0, 0], rot = [0, 0, 0], bevel = 0.03) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 10,
    });
    g.translate(0, 0, -depth / 2);
    return this._add(g, matIndex, this._mat(pos, rot));
  }

  lathe(points, matIndex = 0, segments = 16, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const pts = points.map((p) => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, segments);
    return this._add(g, matIndex, this._mat(pos, rot));
  }

  displace(geometry, amp, freq, seed = 1, flattenY = 1) {
    const pos = geometry.attributes.position;
    const rnd = mulberry32(seed);
    const p0 = rnd() * 10, p1 = rnd() * 10, p2 = rnd() * 10;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n =
        Math.sin(v.x * freq + p0) * Math.cos(v.y * freq * 1.3 + p1) * 0.5 +
        Math.sin(v.z * freq * 1.7 + p2) * Math.cos(v.x * freq * 0.8 + p0) * 0.35 +
        Math.sin((v.x + v.y + v.z) * freq * 2.3 + p1) * 0.15;
      v.multiplyScalar(1 + n * amp);
      v.y *= flattenY;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Build a THREE.Group from model parts, grouping meshes by material. */
export function partsToGroup(builder, materialFactory, options = {}) {
  const group = new THREE.Group();
  group.name = options.name || 'Model';
  const cache = new Map();
  const matFor = (m) => {
    const key = m.name;
    if (!cache.has(key)) cache.set(key, materialFactory(m));
    return cache.get(key);
  };
  for (const part of builder.parts) {
    const g = part.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, matFor(builder.materials[part.matIndex]));
    mesh.castShadow = options.castShadow !== false;
    mesh.receiveShadow = options.receiveShadow !== false;
    group.add(mesh);
  }
  return group;
}

/** Pack model parts into a GLB 2.0 binary. */
export function buildGLB(builder) {
  const chunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];

  const pushAccessor = (typedArray, componentType, type, count, min, max, target) => {
    const bytes = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    const bvIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length, target });
    chunks.push(bytes, Buffer.alloc(pad));
    byteOffset += bytes.length + pad;
    const acc = { bufferView: bvIndex, componentType, count, type };
    if (min) acc.min = min;
    if (max) acc.max = max;
    accessors.push(acc);
    return accessors.length - 1;
  };

  for (const part of builder.parts) {
    const g = part.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const uv = g.attributes.uv ? g.attributes.uv.array : new Float32Array((pos.length / 3) * 2);
    const idx = g.index ? g.index.array : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    const count = pos.length / 3;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (pos[i + k] < min[k]) min[k] = pos[i + k];
        if (pos[i + k] > max[k]) max[k] = pos[i + k];
      }
    }
    const idxArray = count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
    const POS = pushAccessor(new Float32Array(pos), 5126, 'VEC3', count, min, max, 34962);
    const NOR = pushAccessor(new Float32Array(nor), 5126, 'VEC3', count, null, null, 34962);
    const UV = pushAccessor(new Float32Array(uv), 5126, 'VEC2', count, null, null, 34962);
    const IDX = pushAccessor(idxArray, count > 65535 ? 5125 : 5123, 'SCALAR', idxArray.length, null, null, 34963);
    meshes.push({ primitives: [{ attributes: { POSITION: POS, NORMAL: NOR, TEXCOORD_0: UV }, indices: IDX, material: part.matIndex }] });
    nodes.push({ mesh: meshes.length - 1, name: `part_${meshes.length - 1}` });
  }

  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'BECETTI Original Asset Pipeline' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials: builder.materials.map((m) => ({
      name: m.name || 'Material',
      pbrMetallicRoughness: {
        baseColorFactor: m.transparent
          ? [m.color?.[0] ?? 1, m.color?.[1] ?? 1, m.color?.[2] ?? 1, m.opacity ?? 0.45]
          : (m.color || [1, 1, 1, 1]),
        metallicFactor: m.metallic ?? 0,
        roughnessFactor: m.roughness ?? 0.8,
      },
      ...(m.transparent ? { alphaMode: 'BLEND' } : {}),
      emissiveFactor: m.emissive || [0, 0, 0],
      doubleSided: !!m.doubleSided,
    })),
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors,
  };

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (json.length % 4)) % 4;
  json = Buffer.concat([json, Buffer.alloc(jsonPad, 0x20)]);
  const total = 12 + 8 + json.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(json.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, json, binHeader, bin]);
}

/**
 * PBR material descriptor for the BECETTI pipeline.
 * Accepts either 0..1 or 0..255 RGB(A) and always emits a legal glTF
 * baseColorFactor (RGBA, 0..1) so loaders never see undefined alpha or
 * out-of-range values (which render as white).
 */
export function pbr(name, color, roughness = 0.7, metallic = 0, emissive = [0, 0, 0], extra = {}) {
  let rgba = Array.isArray(color) ? (color.length === 4 ? color.slice() : [...color, 1]) : [1, 1, 1, 1];
  while (rgba.length < 4) rgba.push(1);
  if (rgba.slice(0, 3).some((c) => c > 1.5)) rgba = [rgba[0] / 255, rgba[1] / 255, rgba[2] / 255, rgba[3]];
  let em = emissive || [0, 0, 0];
  if (em.slice(0, 3).some((c) => c > 1.5)) em = [em[0] / 255, em[1] / 255, em[2] / 255];
  return { name, color: rgba.map((v) => Math.max(0, Math.min(1, v))), roughness, metallic, emissive: em, ...extra };
}
