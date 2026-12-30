/** BECETTI HILL ADVENTURE — entry point. */
import { Game } from './game.js';

const canvas = document.getElementById('game-canvas');
const game = new Game(canvas);
window.BECETTI = game;

// global pause / restart / camera hotkeys
game.input.onPause = () => {
  if (game.mode === 'run') game.pause();
  else if (game.mode === 'paused') game.resume();
};
game.input.onReset = () => { if (game.mode === 'run') game.restartRun(); };
game.input.onCamera = () => {
  const order = ['chase', 'hood', 'far'];
  const s = game.save.data.settings;
  s.camera = order[(order.indexOf(s.camera) + 1) % order.length];
  game.save.save();
  game.ui.toast(`Camera: ${s.camera.toUpperCase()}`);
};

// audio needs a user gesture on mobile browsers
const unlock = () => {
  game.audio.init();
  game.audio.resume();
  game.audio.setVolumes();
  if (game.mode === 'menu' && !game.audio.music) game.audio.playMusic('menu_theme');
};
window.addEventListener('pointerdown', unlock, { once: false });
window.addEventListener('keydown', unlock, { once: false });

window.addEventListener('error', (e) => console.error('[BECETTI]', e.message));
window.addEventListener('beforeunload', () => game.save.save());

game.start();
game.boot();
