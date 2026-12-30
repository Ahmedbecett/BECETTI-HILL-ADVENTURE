import './dom-stub.mjs';
const { WORLDS, stageList, carStats, QUALITY_PRESETS } = await import('../src/data.js');
const { Terrain } = await import('../src/terrain.js');
const { VehiclePhysics } = await import('../src/vehicle.js');
const w = WORLDS[0];
const t = new Terrain(w, stageList(w.id)[0], QUALITY_PRESETS[1]);
const p = new VehiclePhysics(t, carStats('rhino', {}));
p.reset(0, 0);
for (let i=0;i<600;i++){
  p.update(1/60, {throttle:1,brake:0,balance:0,steer:0}, w);
  if (i%30===0) console.log(i, 'pos', p.pos.toArray().map(v=>v.toFixed(2)).join(','), 'spd', p.speed.toFixed(2),
    'grounded', p.wheels.map(x=>x.grounded?1:0).join(''), 'comp', p.wheels.map(x=>x.comp.toFixed(2)).join(','), 'rpm', p.rpm.toFixed(2));
}
console.log('final x', p.pos.x.toFixed(1), 'topSpeed', (p.topSpeed*3.6).toFixed(1), 'km/h', 'crashed', p.crashed);
