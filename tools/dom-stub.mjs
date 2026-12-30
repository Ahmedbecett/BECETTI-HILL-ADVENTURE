/* ------------------------------------------------------- minimal DOM stub */
class FakeCtx2D {
  constructor(c) { this.canvas = c; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { return this.createImageData(w, h); }
  putImageData() {}
  clearRect() {} fillRect() {} drawImage() {} beginPath() {} arc() {} fill() {} stroke() {}
  save() {} restore() {} translate() {} scale() {} rotate() {} fillText() {} measureText() { return { width: 0 }; }
  set fillStyle(v) {} get fillStyle() { return '#000'; }
}
function makeCanvas() {
  const c = { width: 1, height: 1, style: {}, nodeType: 1 };
  c.getContext = () => new FakeCtx2D(c);
  c.addEventListener = () => {}; c.removeEventListener = () => {};
  c.toDataURL = () => 'data:,';
  return c;
}
class FakeImage {
  constructor() { this.width = 1; this.height = 1; this.complete = true; }
  set src(v) { this._src = v; setTimeout(() => this.onerror && this.onerror({ target: this }), 0); }
  get src() { return this._src; }
  addEventListener() {} removeEventListener() {}
}
global.document = {
  createElement: (t) => (t === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, addEventListener() {} }),
  createElementNS: (ns, tag) => (tag === 'img' ? new FakeImage() : makeCanvas()),
  addEventListener() {}, removeEventListener() {},
  body: { appendChild() {}, style: {} },
  documentElement: { style: {} },
};
global.window = global;
global.self = global;
if (!global.navigator) Object.defineProperty(global, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 0, getGamepads: () => [] }, configurable: true });
global.HTMLCanvasElement = function () {};
global.ImageBitmap = function () {};
global.OffscreenCanvas = function () { return makeCanvas(); };
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
global.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8), json: async () => ({}) });
global.performance = global.performance || { now: () => Date.now() };
global.addEventListener = () => {};
global.removeEventListener = () => {};


export {};
