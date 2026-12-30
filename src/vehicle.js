/**
 * BECETTI vehicle system — custom raycast-wheel rigid body with real
 * suspension, tire friction model, surface-dependent traction, air control,
 * rollover detection, plus a fully articulated 3D visual (wheels, suspension,
 * steering, body vibration).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, lerp, damp, angleLerp, TAU } from './util.js';

const GRAV = 9.81;

/* --------------------------------------------------- vehicle GLB library */
const _loader = new GLTFLoader();
const _glbCache = new Map();

async function loadGLB(url) {
  if (!_glbCache.has(url)) _glbCache.set(url, _loader.loadAsync(url));
  const gltf = await _glbCache.get(url);
  return gltf.scene.clone(true);
}

export async function loadVehicleBody(carId) {
  return loadGLB(`Assets/Vehicles/${carId}_body.glb`);
}

export async function loadVehicleWheel(carId) {
  return loadGLB(`Assets/Vehicles/${carId}_wheel.glb`);
}

export class VehiclePhysics {
  constructor(terrain, stats) {
    this.terrain = terrain;
    this.setStats(stats);
    this.pos = new THREE.Vector3(0, 2, 0);
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.balance = 0;
    this.airborne = false;
    this.airTime = 0;
    this.groundedTime = 0;
    this.crashTimer = 0;
    this.crashed = false;
    this.flipCount = 0;
    this._flipAccum = 0;
    this.wheelSpin = 0;
    this.rpm = 0;
    this.speed = 0;
    this.topSpeed = 0;
    this.slip = 0;
    this.surface = 'dirt';
    this.lastGroundNormal = new THREE.Vector3(0, 1, 0);
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._tmpA = this._tmpA || new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._latAxis = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._tmpA = new THREE.Vector3();
    this._force = new THREE.Vector3();
    this._torque = new THREE.Vector3();
  }

  /**
   * Speed-sensitive steering: full lock at walking pace, a fraction of it at
   * 100 km/h. Without this a grippy tuned car answers a steering correction with
   * a 30 m/s slide off the road, which is the single biggest reason a 3D remake
   * of a 2D hill-climb game feels uncontrollable.
   */
  steerLimit() {
    return this.maxSteer * clamp(14 / Math.max(6, Math.abs(this.speed) + 5), 0.34, 1);
  }

  roadHalfForAssist() {
    return this.terrain.roadHalf || 6.5;
  }

  setStats(stats) {
    this.stats = stats;
    const b = stats.body;
    this.mass = 950 * stats.mass;
    // model/world frame: +X forward (driving axis), +Y up, +Z to the right
    const hh = b.height * 2.0, ww = b.width * 1.15, len = b.length * 1.05;
    this.inertia = new THREE.Vector3(
      (this.mass / 12) * (hh * hh + ww * ww),
      (this.mass / 12) * (len * len + ww * ww),
      (this.mass / 12) * (len * len + hh * hh)
    );
    this.wheelRadius = b.wheelR;
    this.wheelBase = b.length * 0.62;
    this.track = b.track;
    this.rideHeight = b.ride;
    this.springK = 34000 * stats.suspension * (0.9 + stats.mass * 0.1);
    this.damperC = 3400 * stats.suspension;
    this.travel = 0.42 * stats.suspension;
    this.gripBase = 1.05 * stats.grip;
    this.maxSteer = 0.62;
    // 4WD drivetrain upgrade: without it only the rear axle pulls, so buying it
    // is a real, measurable climb gain (Hill Climb Racing behaviour).
    this.fourWD = !!stats.fourWD;
    this.engineForce = stats.power * (this.fourWD ? 4.7 : 4.35);
    this.brakeForce = 26000 * stats.mass;
    this.stability = stats.stability;
    this.assist = stats.assist !== false;
    this.assistSteer = 0;
    const frontDrive = this.fourWD;
    this.wheels = [
      { local: new THREE.Vector3(this.wheelBase / 2, -this.rideHeight, this.track / 2), steer: true, drive: frontDrive, spin: 0, comp: 0, grounded: false, slip: 0 },
      { local: new THREE.Vector3(this.wheelBase / 2, -this.rideHeight, -this.track / 2), steer: true, drive: frontDrive, spin: 0, comp: 0, grounded: false, slip: 0 },
      { local: new THREE.Vector3(-this.wheelBase / 2, -this.rideHeight, this.track / 2), steer: false, drive: true, spin: 0, comp: 0, grounded: false, slip: 0 },
      { local: new THREE.Vector3(-this.wheelBase / 2, -this.rideHeight, -this.track / 2), steer: false, drive: true, spin: 0, comp: 0, grounded: false, slip: 0 },
    ];
    if (this.wheelRadius) {
      for (const w of this.wheels) {
        w.local.y = -this.rideHeight;
      }
    }
  }

  reset(x = 0, z = 0) {
    const y = this.terrain.heightAt(x, z) + this.wheelRadius + this.travel + this.rideHeight + 0.2;
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.quat.identity();
    // align to slope
    const n = this.terrain.normalAt(x, z);
    const up = new THREE.Vector3(0, 1, 0);
    this.quat.setFromUnitVectors(up, n);
    this.crashed = false;
    this.crashTimer = 0;
    this.airTime = 0;
    this._flipAccum = 0;
    this.flipCount = 0;
  }

  /** forward unit vector in world space — the terrain corridor runs along +X */
  forward(out = new THREE.Vector3()) {
    return out.set(1, 0, 0).applyQuaternion(this.quat);
  }

  /** right-hand unit vector in world space */
  right(out = new THREE.Vector3()) {
    return out.set(0, 0, 1).applyQuaternion(this.quat);
  }

  up(out = new THREE.Vector3()) {
    return out.set(0, 1, 0).applyQuaternion(this.quat);
  }

  get speedKmh() { return this.vel.length() * 3.6; }

  update(dt, input, world) {
    const sub = 3;
    const sdt = dt / sub;
    for (let i = 0; i < sub; i++) this._step(sdt, input, world);
    this.speed = this.vel.length();
    if (this.speed > this.topSpeed) this.topSpeed = this.speed;
    this._updateDerived(dt, input);
  }

  _step(dt, input, world) {
    const force = this._force.set(0, 0, 0);
    const torque = this._torque.set(0, 0, 0);
    const up = this.up(this._v);
    const fwd = this.forward(this._v2);
    const right = this._v3.crossVectors(fwd, up).normalize();

    // gravity
    force.y -= this.mass * GRAV;

    let groundedCount = 0;
    let avgNormal = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const tmp2 = new THREE.Vector3();

    for (const w of this.wheels) {
      // wheel mount world position
      const mount = tmp.copy(w.local).applyQuaternion(this.quat).add(this.pos);
      const groundY = this.terrain.heightAt(mount.x, mount.z);
      const normal = this.terrain.normalAt(mount.x, mount.z, new THREE.Vector3());
      const restWheelY = mount.y + up.y * (-this.travel);
      const penetration = (groundY + this.wheelRadius) - restWheelY;
      w.grounded = penetration > 0 && penetration < this.travel + this.wheelRadius + 0.35;
      w.comp = clamp(penetration / this.travel, 0, 1.25);
      if (!w.grounded) { w.slip = 0; continue; }
      groundedCount++;
      avgNormal.add(normal);

      // suspension spring along car up
      const relVel = this.vel.clone().add(tmp2.crossVectors(this.angVel, mount.clone().sub(this.pos)));
      const springVel = relVel.dot(up);
      let springF = this.springK * penetration - this.damperC * springVel;
      springF = clamp(springF, 0, this.springK * this.travel * 3.2);
      const nForce = up.clone().multiplyScalar(springF);
      force.add(nForce);
      torque.add(new THREE.Vector3().crossVectors(mount.clone().sub(this.pos), nForce));

      // tire forces in ground plane
      const gFwd = fwd.clone().add(normal.clone().multiplyScalar(-fwd.dot(normal))).normalize();
      let gRight = new THREE.Vector3().crossVectors(gFwd, normal).normalize();
      const contactVel = relVel.clone().add(normal.clone().multiplyScalar(-relVel.dot(normal)));
      const vLong = contactVel.dot(gFwd);
      const vLat = contactVel.dot(gRight);

      // steering rotates the tire's forward axis about the ground normal
      if (w.steer && Math.abs(this.steer) > 0.001) {
        gFwd.applyAxisAngle(normal, -this.steer * this.steerLimit());
        gRight = new THREE.Vector3().crossVectors(gFwd, normal).normalize();
      }

      const surface = world.traction[this.terrain.surfaceAt(mount.x, mount.z)] ?? 0.8;
      // soft, broken ground away from the graded track costs grip and speed
      const off = this.terrain.offRoadAt ? this.terrain.offRoadAt(mount.x, mount.z) : 0;
      const grip = this.gripBase * surface * (0.55 + 0.45 * clamp(w.comp, 0, 1)) * (1 - off * 0.15);
      const load = springF / this.mass;

      // longitudinal: engine / brake
      let driveF = 0;
      if (w.drive) {
        const speedAbs = Math.abs(this.speed);
        const powerFalloff = clamp(1 - speedAbs / 25, 0.05, 1);
        driveF = input.throttle * this.engineForce * powerFalloff / 4;
        if (input.brake > 0) {
          const bf = clamp(-Math.sign(vLong) * this.brakeForce * input.brake / 4, -grip * load * this.mass * 9, grip * load * this.mass * 9);
          driveF += bf;
        }
      } else if (input.brake > 0) {
        driveF = clamp(-Math.sign(vLong) * this.brakeForce * input.brake / 4, -grip * load * this.mass * 9, grip * load * this.mass * 9);
      }
      // rolling resistance + drag (much higher off the graded road)
      driveF -= vLong * 9 * (1 + (1 - grip) * 4 + off * 4.5);

      const maxTraction = grip * load * this.mass * 3.7;
      driveF = clamp(driveF, -maxTraction, maxTraction);
      const fLong = gFwd.clone().multiplyScalar(driveF);

      // lateral (cornering) force
      let latF = -vLat * grip * load * this.mass * 3.6;
      latF = clamp(latF, -maxTraction, maxTraction);
      const fLat = gRight.clone().multiplyScalar(latF);

      const tireF = fLong.add(fLat);
      force.add(tireF);
      torque.add(new THREE.Vector3().crossVectors(mount.clone().sub(this.pos), tireF));

      w.slip = clamp(Math.abs(vLat) / 9 + Math.abs(driveF) / (maxTraction + 1) * 0.6, 0, 2);
      w.contactLong = vLong;
    }

    this.airborne = groundedCount === 0;
    if (groundedCount > 0) {
      avgNormal.divideScalar(groundedCount);
      this.lastGroundNormal.lerp(avgNormal, 0.25).normalize();
      this.groundedTime += dt;
      this.airTime = 0;
    } else {
      this.airTime += dt;
    }

    // anti-roll bar: resist roll relative to ground
    if (groundedCount >= 2) {
      const targetUp = this.lastGroundNormal;
      const rollAxis = new THREE.Vector3().crossVectors(up, targetUp);
      const rollAngle = rollAxis.length();
      if (rollAngle > 0.0001) {
        const k = 15000 * clamp(this.stability, 0.7, 1.3);
        torque.add(rollAxis.normalize().multiplyScalar(rollAngle * k));
        // damp the roll rate, or the bar becomes an undamped spring that can
        // catapult the body sideways through a landing
        const rollRate = this.angVel.dot(this.right(this._tmpA));
        torque.add(this.right(this._tmpA).clone().multiplyScalar(-rollRate * 9000));
      }
    }

    // air balance control — pitch about the lateral (vehicle X) axis
    if (this.airborne) {
      const pitchTorque = -input.balance * 26000 * (0.7 + 0.3 * this.stability);
      torque.add(this.right(this._tmpA).clone().multiplyScalar(pitchTorque));
      // slight angular damping in air
      torque.add(this.angVel.clone().multiplyScalar(-900));
    }

    // yaw damping keeps the car tracking straight instead of spinning out
    const yawRate = this.angVel.dot(this.right(this._tmpA));
    torque.add(this.right(this._tmpA).clone().multiplyScalar(-yawRate * 5200 * (0.5 + this.stability)));

    // angular damping
    torque.add(this.angVel.clone().multiplyScalar(-2600 * (0.6 + this.stability * 0.5)));

    // aerodynamic drag
    const dragK = 0.42 * 1.2;
    force.add(this.vel.clone().multiplyScalar(-dragK * this.speed));

    // chassis ground collision (body corners) — must be gathered BEFORE integration
    // so the response reaches the solver: the old order added it to a force sum that
    // had already been consumed, and an upside-down car tunnelled through the terrain.
    this._collideBody(dt, force, torque);

    // integrate linear
    this.vel.add(force.clone().multiplyScalar(dt / this.mass));
    this.pos.add(this.vel.clone().multiplyScalar(dt));

    // integrate angular
    const wLocal = this.angVel.clone().applyQuaternion(this.quat.clone().invert());
    const tLocal = torque.clone().applyQuaternion(this.quat.clone().invert());
    wLocal.x += (tLocal.x / this.inertia.x) * dt;
    wLocal.y += (tLocal.y / this.inertia.y) * dt;
    wLocal.z += (tLocal.z / this.inertia.z) * dt;
    this.angVel.copy(wLocal.applyQuaternion(this.quat));
    const wLen = this.angVel.length();
    if (wLen > 0.0001) {
      this._q.setFromAxisAngle(this.angVel.clone().normalize(), wLen * dt);
      this.quat.premultiply(this._q).normalize();
    }

    // Lane grip. On the ground the assist also removes the sideways component of
    // the car's momentum relative to the road, hardest when the car is furthest off
    // its line. A 2D original can never leave its track; this is the 3D equivalent —
    // a bad landing costs momentum and a wobble, not the whole run.
    if (this.assist && !this.airborne && this.terrain.roadHeadingAt && this.terrain.roadCenterAt) {
      const h = this.terrain.roadHeadingAt(this.pos.x);
      this._latAxis.set(-Math.sin(h), 0, Math.cos(h));
      const lat = this.vel.dot(this._latAxis);
      if (Math.abs(lat) > 0.05) {
        const off = clamp(Math.abs(this.pos.z - this.terrain.roadCenterAt(this.pos.x)) / (this.terrain.shoulder || 9), 0, 1);
        const rate = clamp((1.1 + 3.4 * off) * dt, 0, 0.6);
        this.vel.addScaledVector(this._latAxis, -lat * rate);
      }
    }

    // Anti-tunnel guard: the body centre can never end up below the ground surface,
    // whatever the suspension and collision solve produced this step.
    const floorY = this.terrain.heightAt(this.pos.x, this.pos.z) + this.stats.body.height * 0.30;
    if (this.pos.y < floorY) {
      this.pos.y = floorY;
      if (this.vel.y < 0) this.vel.y *= -0.22;
      this.vel.x *= 0.93;
      this.vel.z *= 0.93;
    }


    // Arcade air control. A 3D port of a 2D hill-climb game inherits a problem the
    // original never had: while the car is flying there is no tyre on the ground,
    // so a big jump carries it sideways off the winding road and the run dies in
    // the hills. With assist on, the airborne car is nudged back onto the line —
    // a kinematic yaw/velocity correction rather than a torque, which is what
    // makes it stable instead of tumbling. Player steering in the air still works
    // normally through the balance input.
    if (this.airborne && this.assist && this.airTime > 0.12 && this.terrain.roadCenterAt) {
      const look = 9 + Math.abs(this.speed) * 0.5;
      const cAhead = this.terrain.roadCenterAt(this.pos.x + look);
      const yawNow = Math.atan2(this.forward(this._tmpA).z, this.forward(this._tmpA).x);
      const yawWant = Math.atan2(cAhead - this.pos.z, look);
      let dYaw = yawWant - yawNow;
      while (dYaw > Math.PI) dYaw -= TAU;
      while (dYaw < -Math.PI) dYaw += TAU;
      const rate = clamp(Math.abs(this.speed) / 18, 0.35, 1) * 1.5;
      const nudge = clamp(dYaw, -rate, rate) * dt * 2.3;
      if (Math.abs(nudge) > 1e-5) {
        this._q.setFromAxisAngle(this._tmpB.set(0, 1, 0), nudge);
        this.quat.premultiply(this._q).normalize();
      }
      // bleed the sideways component of the flight path away from the road
      const nose = this.forward(this._tmpC);
      nose.y = 0;
      if (nose.lengthSq() > 1e-6) {
        nose.normalize();
        const side = this._tmpD.set(-nose.z, 0, nose.x);
        const latSpeed = this.vel.dot(side);
        const grip = clamp(2.4 * dt, 0, 0.5);
        this.vel.addScaledVector(side, -latSpeed * grip);
      }
    }


    // crash detection: roof touching ground or excessive roll
    const upY = this.up(this._v).y;
    if (upY < 0.28) {
      this.crashTimer += dt;
      if (this.crashTimer > 1.1 && !this.crashed) this.crashed = true;
    } else {
      this.crashTimer = Math.max(0, this.crashTimer - dt * 2);
    }

    // flip detection (accumulated pitch rotation)
    if (this.airborne) {
      this._flipAccum += Math.abs(this.angVel.dot(this.right(this._tmpA))) * dt;
      if (this._flipAccum > TAU * 0.95) {
        this.flipCount++;
        this._flipAccum = 0;
      }
    } else if (this.groundedTime > 0.2) {
      this._flipAccum = 0;
    }
  }

  _collideBody(dt, force, torque) {
    const b = this.stats.body;
    const half = new THREE.Vector3(b.length * 0.42, b.height * 0.5, b.width * 0.42);
    const corners = [
      [1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1],
      [1, -1, 1], [-1, -1, 1], [1, -1, -1], [-1, -1, -1],
    ];
    let hit = false;
    const tmp = new THREE.Vector3();
    for (const c of corners) {
      const local = new THREE.Vector3(c[0] * half.x, c[1] * half.y + this.rideHeight * 0.2, c[2] * half.z);
      const world = local.clone().applyQuaternion(this.quat).add(this.pos);
      const g = this.terrain.heightAt(world.x, world.z);
      const pen = Math.min(g - world.y, 0.55);
      if (pen > 0) {
        hit = true;
        const n = this.terrain.normalAt(world.x, world.z, new THREE.Vector3());
        const push = n.clone().multiplyScalar(pen * 900 * this.mass * 0.02);
        force.add(push);
        torque.add(new THREE.Vector3().crossVectors(world.clone().sub(this.pos), push));
        const vInto = this.vel.dot(n);
        if (vInto < 0) {
          force.add(n.clone().multiplyScalar(-vInto * this.mass * 0.9));
        }
      }
    }
    this.bodyHit = hit;
  }

  _updateDerived(dt, input) {
    // RPM: throttle + wheel speed, per-gear-ish curve
    const wheelRpm = Math.abs(this.wheels[2]?.contactLong || 0) / Math.max(0.1, this.wheelRadius);
    const target = clamp(0.18 + input.throttle * 0.7 + wheelRpm * 0.05, 0, 1.05);
    this.rpm = damp(this.rpm, target, 6, dt);
    this.slip = Math.max(...this.wheels.map((w) => w.slip || 0), 0);
    this.surface = this.terrain.surfaceAt(this.pos.x, this.pos.z);
    let wanted = input.steer || 0;
    // Steering assist — a pure-pursuit lane keeper. Hill Climb Racing drives one
    // lane and the player only manages throttle, so a 3D port needs something that
    // holds that lane for them: aim at a point on the road a look-ahead distance
    // ahead (further away the faster we go), steer toward it, and hold the command
    // steady for a moment after a landing so the suspension bounce cannot snap the
    // car sideways. Player steering always overrides it.
    if (this.assist && Math.abs(wanted) < 0.05 && this.terrain.roadCenterAt) {
      const spd = Math.abs(this.speed);
      if (this.groundedTime > 0.18 || this.airborne) {
        const look = clamp(7 + spd * 0.62, 7, 24);
        const tx = this.pos.x + look;
        const tz = this.terrain.roadCenterAt(tx);
        const nose = this.forward(this._tmpA);
        const yawNow = Math.atan2(nose.z, nose.x);
        let dYaw = Math.atan2(tz - this.pos.z, look) - yawNow;
        while (dYaw > Math.PI) dYaw -= TAU;
        while (dYaw < -Math.PI) dYaw += TAU;
        // lateral error term keeps the car in the middle of its own lane
        const centre = this.terrain.roadCenterAt(this.pos.x);
        const cross = clamp((centre - this.pos.z) / (this.roadHalfForAssist() * 1.35), -1, 1) * 0.4;
        const gain = this.airborne ? 0.9 : 1.75;
        const cap = this.airborne ? 0.45 : 0.62;
        let want = clamp((dYaw * gain + cross) * clamp(spd / 4, 0.3, 1), -cap, cap);
        if (!this.airborne && spd > 12) want *= clamp(14 / spd, 0.5, 1);
        this.assistSteer = damp(this.assistSteer, want, this.airborne ? 3.5 : 9, dt);
      }
      wanted = this.assistSteer;
    } else {
      this.assistSteer = damp(this.assistSteer, 0, 6, dt);
    }
    this.steer = damp(this.steer, wanted, 12, dt);
    this.wheelSpin += (this.wheels[2]?.contactLong || 0) / Math.max(0.1, this.wheelRadius) * dt;
    // body vibration from roughness + speed
    this.vibration = this.airborne ? 0 : clamp(this.speed / 40, 0, 1) * (0.4 + this.slip * 0.6);
  }
}

/** 3D visual: body + 4 independent wheels with visible suspension travel. */
export class VehicleView {
  constructor(scene, carDef, paintHex, rimIndex) {
    this.scene = scene;
    this.def = carDef;
    this.group = new THREE.Group();
    this.group.name = `Vehicle_${carDef.id}`;
    this.wheels = [];
    this.loaded = this._load(loadVehicleBody, loadVehicleWheel, paintHex, rimIndex);
    scene.add(this.group);
  }

  async _load(bodyLoader, wheelLoader, paintHex, rimIndex) {
    try {
      const body = await bodyLoader(this.def.id);
      body.traverse((o) => {
        if (o.isMesh && o.material && o.material.name === 'glass') {
          o.material = o.material.clone();
          o.material.transparent = true;
          o.material.opacity = Math.min(o.material.opacity ?? 0.42, 0.55);
          o.material.depthWrite = false;
          o.material.side = THREE.DoubleSide;
          o.renderOrder = 2;
        }
      });
      this.body = body;
      this.bodyGroup = new THREE.Group();
      this.bodyGroup.add(body);
      // car models face +Z while the physics frame drives along +X
      this.modelContainer = new THREE.Group();
      this.modelContainer.rotation.y = Math.PI / 2;
      this.modelContainer.add(this.bodyGroup);
      this.group.add(this.modelContainer);
      if (paintHex) this.applyPaint(paintHex);
      const wheelGLB = await wheelLoader(this.def.id);
      const b = this.def.body;
      // outer tyre faces sit flush with the body sides
      const lat = Math.max(b.track / 2, b.width / 2 - b.wheelW * 0.75);
      const positions = [
        [b.length * 0.31, -b.ride, lat], [b.length * 0.31, -b.ride, -lat],
        [-b.length * 0.31, -b.ride, lat], [-b.length * 0.31, -b.ride, -lat],
      ];
      positions.forEach((p, i) => {
        const w = new THREE.Group();
        const mesh = wheelGLB.clone(); // baked with the axle on the model's X axis
        w.add(mesh);
        w.rotation.y = Math.PI / 2; // model +Z nose -> physics +X forward
        w.position.set(p[0], p[1], p[2]);
        w.userData.steer = i < 2;
        w.userData.baseY = p[1];
        this.group.add(w);
        this.wheels.push(w);
      });
      // visible coil-over suspension: one strut per wheel, compresses with travel
      const steel = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.95, roughness: 0.25 });
      const coilMat = new THREE.MeshStandardMaterial({ color: 0xe0a92a, metalness: 0.75, roughness: 0.35 });
      const canMat = new THREE.MeshStandardMaterial({ color: 0x24272c, metalness: 0.6, roughness: 0.5 });
      const rest = b.wheelR * 1.5;
      this.strutRest = rest;
      this.struts = positions.map((wp, si) => {
        const g = new THREE.Group();
        g.rotation.y = Math.PI / 2; // model faces +Z, physics faces +X
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, rest, 10), steel);
        shaft.position.y = -rest / 2;
        g.add(shaft);
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, rest * 0.45, 12), canMat);
        can.position.y = -rest * 0.78;
        g.add(can);
        for (let k = 0; k < 6; k++) {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.021, 6, 16), coilMat);
          coil.rotation.x = Math.PI / 2;
          coil.position.y = -rest * (0.12 + k * 0.1);
          g.add(coil);
        }
        g.position.set(si < 2 ? b.length * 0.31 : -b.length * 0.31, -b.ride + rest, (si === 0 || si === 3) ? lat : -lat);
        g.userData.top = -b.ride + rest;
        this.group.add(g);
        return g;
      });
      this.rimIndex = rimIndex || 0;
      this.applyRim(this.rimIndex);
    } catch (e) {
      console.warn('vehicle load failed', e);
    }
  }

  applyPaint(hex) {
    if (!this.body) return;
    this.body.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'paint') {
        o.material = o.material.clone();
        o.material.color.set(hex);
        o.material.roughness = 0.24;
        o.material.metalness = 0.6;
      }
    });
  }

  applyRim(index) {
    if (!this.wheels.length) return;
    const styles = [
      { color: 0xcfd3d8, rough: 0.22, metal: 0.95 },
      { color: 0x8a8f96, rough: 0.4, metal: 0.85 },
      { color: 0xd8c48a, rough: 0.28, metal: 0.9 },
      { color: 0x3c4046, rough: 0.18, metal: 1.0 },
    ];
    const s = styles[index % styles.length];
    this.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'rim') {
        o.material = o.material.clone();
        o.material.color.setHex(s.color);
        o.material.roughness = s.rough;
        o.material.metalness = s.metal;
      }
    });
  }

  update(phys, dt, cameraShake = 0) {
    this.group.position.copy(phys.pos);
    this.group.quaternion.copy(phys.quat);
    if (!this.wheels.length) return;
    const vib = phys.vibration || 0;
    this.bodyGroup.position.set(
      (Math.random() - 0.5) * vib * 0.03,
      (Math.random() - 0.5) * vib * 0.05,
      (Math.random() - 0.5) * vib * 0.03
    );
    this.bodyGroup.rotation.z = (Math.random() - 0.5) * vib * 0.02;
    phys.wheels.forEach((w, i) => {
      const view = this.wheels[i];
      if (!view) return;
      const comp = clamp(w.comp || 0, 0, 1.15);
      view.position.y = view.userData.baseY + (comp - 0.35) * 0.42 * this.def.body.wheelR;
      const strut = this.struts && this.struts[i];
      if (strut) {
        const len = Math.max(0.25, strut.userData.top - (view.position.y + this.def.body.wheelR * 0.15));
        strut.scale.y = clamp(len / this.strutRest, 0.45, 1.25);
      }
      view.rotation.y = Math.PI / 2 + (w.steer ? phys.steer * 0.5 : 0);
      view.children[0].rotation.x = phys.wheelSpin + (i * 1.7);
    });
  }

  setVisible(v) { this.group.visible = v; }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); }
    });
  }
}
