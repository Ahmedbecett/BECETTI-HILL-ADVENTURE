/** BECETTI input — keyboard, touch and gamepad unified into one control state. */

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { throttle: 0, brake: 0, balance: 0, steer: 0 };
    this.gamepadIndex = null;
    this.state = { throttle: 0, brake: 0, balance: 0, steer: 0, pause: false, reset: false, camera: false };
    this.onPause = null;
    this.onReset = null;
    this.onCamera = null;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === 'escape' || k === 'p') this.onPause && this.onPause();
      if (k === 'r') this.onReset && this.onReset();
      if (k === 'c') this.onCamera && this.onCamera();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', (e) => { this.gamepadIndex = e.gamepad.index; });
    window.addEventListener('gamepaddisconnected', () => { this.gamepadIndex = null; });
  }

  setTouch(name, value) {
    this.touch[name] = value;
  }

  update() {
    const k = this.keys;
    const up = k.has('arrowup') || k.has('w');
    const down = k.has('arrowdown') || k.has('s');
    const left = k.has('arrowleft') || k.has('a');
    const right = k.has('arrowright') || k.has('d');

    let throttle = up ? 1 : 0;
    let brake = down ? 1 : 0;
    let balance = (left ? -1 : 0) + (right ? 1 : 0);
    let steer = balance;

    // gamepad
    if (this.gamepadIndex !== null) {
      const gp = navigator.getGamepads?.()[this.gamepadIndex];
      if (gp) {
        const ax = gp.axes[0] || 0;
        if (Math.abs(ax) > 0.12) steer = ax;
        const rt = gp.buttons[7]?.value || 0;
        const lt = gp.buttons[6]?.value || 0;
        if (rt > 0.05) throttle = Math.max(throttle, rt);
        if (lt > 0.05) brake = Math.max(brake, lt);
        if (gp.buttons[0]?.pressed) brake = 1;
        if (gp.buttons[1]?.pressed) this.onPause && this.onPause();
        const lx = gp.buttons[14]?.pressed ? -1 : gp.buttons[15]?.pressed ? 1 : 0;
        if (lx) balance = lx;
      }
    }

    throttle = Math.max(throttle, this.touch.throttle);
    brake = Math.max(brake, this.touch.brake);
    if (this.touch.balance) balance = this.touch.balance;
    if (this.touch.steer) steer = this.touch.steer;

    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.balance = Math.max(-1, Math.min(1, balance));
    this.state.steer = Math.max(-1, Math.min(1, steer));
    return this.state;
  }
}
