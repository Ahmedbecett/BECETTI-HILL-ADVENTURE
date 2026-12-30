import './dom-stub.mjs';
const m = await import('../src/models.js');
const seen = new Set();
for (const [name, fn] of Object.entries(m)) {
  if (!name.startsWith('build') || seen.has(name)) continue;
  seen.add(name);
  try {
    let b;
    if (name === 'buildRock') b = fn(1, 1.2);
    else if (name === 'buildTree') b = fn(0, 1);
    else if (name === 'buildVehicleBody' || name === 'buildVehicleWheel') b = fn(0);
    else b = fn();
    const v = b.parts.reduce((s, p) => s + p.geometry.attributes.position.count, 0);
    console.log(name.padEnd(20), String(b.parts.length).padStart(4), 'parts', String(v).padStart(6), 'verts');
  } catch (e) { console.log(name, 'ERR', e.message); }
}
