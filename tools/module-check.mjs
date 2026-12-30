/**
 * Headless import check for every runtime module.
 *
 * The browser is the only place WebGL exists, but almost every other class of
 * runtime break (bad import specifier, missing export, typo in a top-level
 * const, DOM id that the UI reaches for at construction time) shows up as soon
 * as the module is evaluated. So evaluate all of them under the same DOM stub
 * the smoke test uses, and report. `node tools/module-check.mjs`.
 */
import './dom-stub.mjs';

const mkEl = (tag = 'div') => {
  const el = {
    tagName: String(tag).toUpperCase(), style: {}, dataset: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); },
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    focus() {}, blur() {}, click() {}, remove() {},
    querySelector: () => mkEl(), querySelectorAll: () => [],
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 1280, height: 720, top: 0, left: 0 }),
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html || ''; },
    set textContent(v) { this._text = v; }, get textContent() { return this._text || ''; },
    set onclick(_v) {}, get onclick() { return null; },
    get firstChild() { return null; },
  };
  if (String(tag).toLowerCase() === 'canvas') {
    el.width = 1; el.height = 1; el.getContext = () => null; el.toDataURL = () => 'data:,';
  }
  return el;
};
global.document.getElementById = () => mkEl();
global.document.createElement = mkEl;
global.document.querySelector = () => mkEl();
global.document.querySelectorAll = () => [];
global.document.body = mkEl('body');
global.window.addEventListener = () => {};
global.matchMedia = () => ({ matches: false, addEventListener() {} });

// `main.js` boots a WebGLRenderer, which cannot exist in Node — everything else can.
const MODULES = ['util.js', 'data.js', 'save.js', 'input.js', 'textures.js', 'models.js', 'glb.mjs',
  'terrain.js', 'vehicle.js', 'scenery.js', 'particles.js', 'audio.js', 'sky.js', 'ui.js', 'game.js'];

let bad = 0;
for (const m of MODULES) {
  try {
    const mod = await import(`../src/${m}`);
    const named = Object.keys(mod).length;
    console.log(`  ✓ src/${m} — ${named} export${named === 1 ? '' : 's'}`);
    if (named === 0) { bad++; console.log(`  ✗ src/${m} exports nothing`); }
  } catch (e) {
    bad++;
    console.log(`  ✗ src/${m} — ${e.message}`);
  }
}
console.log(bad ? `module check: ${bad} failure(s)` : `module check: all ${MODULES.length} modules evaluate cleanly`);
process.exit(bad ? 1 : 0);
