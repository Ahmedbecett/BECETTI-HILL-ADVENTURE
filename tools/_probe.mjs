import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
const html = readFileSync('index.html', 'utf8');
const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
const classes = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
let bad = 0;
for (const f of readdirSync('src')) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync('src/' + f, 'utf8');
  for (const m of src.matchAll(/\$\('([\w-]+)'\)|getElementById\('([\w-]+)'\)/g)) {
    const id = m[1] || m[2];
    if (!ids.has(id)) { console.log(`MISSING id #${id}  (${f})`); bad++; }
  }
  for (const m of src.matchAll(/querySelector\('\.([\w-]+)'\)/g)) {
    if (!classes.has(m[1])) { console.log(`MISSING class .${m[1]}  (${f})`); bad++; }
  }
  for (const m of src.matchAll(/['"`](Assets\/[^'"`$]+)['"`]/g)) {
    const p = m[1];
    if (p.includes('${')) continue;
    if (!existsSync(resolve(p))) { console.log(`MISSING asset ${p}  (${f})`); bad++; }
  }
}
// template-literal asset paths: expand known identifiers
const expand = [];
for (const f of readdirSync('src')) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync('src/' + f, 'utf8');
  for (const m of src.matchAll(/`(Assets\/[^`]+)`/g)) expand.push([f, m[1]]);
}
const worlds = ['greenhills', 'desert', 'snow', 'forest', 'volcano', 'countryside'];
const cars = ['falcon', 'stallion', 'rhino', 'viper', 'titan'];
const trees = ['oak', 'pine', 'birch', 'palm', 'autumn', 'dead'];
const sfx = ['coin','click','crash','jump','land','checkpoint','fuel','unlock','achievement','gameover','count','flip','levelup','skid','rollover'];
const music = [...worlds.map((w) => w + '_loop'), 'menu_theme'];
let miss = 0;
for (const [f, tpl] of expand) {
  const combos = [];
  if (tpl.includes('world.id') || tpl.includes('${w.id}') || tpl.includes('${worldId}')) for (const x of worlds) combos.push(tpl.replace(/\$\{[^}]+\}/g, x));
  else if (tpl.includes('carId') || tpl.includes('this.def.id') || tpl.includes('c.id')) for (const x of cars) combos.push(tpl.replace(/\$\{[^}]+\}/g, x));
  else if (tpl.includes('t.id')) for (const x of trees) combos.push(tpl.replace(/\$\{[^}]+\}/g, x));
  else if (tpl.includes('f}') ) for (const x of sfx) combos.push(tpl.replace(/\$\{[^}]+\}/g, x));
  else if (tpl.includes('id}')) for (const x of music) combos.push(tpl.replace(/\$\{[^}]+\}/g, x));
  for (const p of combos) if (!existsSync(resolve(p))) { console.log(`MISSING (tpl) ${p} (${f})`); miss++; }
}
console.log(`\nDOM ids in html: ${ids.size}, template paths checked: ${expand.length}, problems: ${bad + miss}`);
