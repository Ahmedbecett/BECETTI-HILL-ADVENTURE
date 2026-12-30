/**
 * BECETTI original 3D model library — procedural GLB assets.
 * Every model is built from sculpted primitives, never plain boxes alone:
 * displaced organic meshes, lathed profiles and extruded silhouettes.
 */
import * as THREE from 'three';
import { ModelBuilder, pbr, hexToRGBA, mulberry32 } from './glb.mjs';

export const VEHICLES = [
  {
    id: 'falcon', name: 'BECETTI Falcon', class: 'Rally Hatch', price: 0,
    paint: '#c8202c', paint2: '#8f1220', glass: '#9fd4e8',
    power: 920, grip: 1.0, suspension: 1.0, stability: 1.0, fuel: 1.0, mass: 1.0,
    body: { length: 3.7, width: 1.78, height: 0.95, cabin: 0.46, ride: 0.30, wheelR: 0.33, wheelW: 0.24, track: 1.46,
      cowl: 0.20, roofFront: 0.09, roofRear: -0.26, cabRear: -0.42, tail: 0.94, noseTop: 0.62 },
    desc: 'Balanced starter rally hatch. Forgiving and light.',
  },
  {
    id: 'stallion', name: 'BECETTI Stallion', class: 'Pickup Truck', price: 9000,
    paint: '#1d5fa8', paint2: '#123c6e', glass: '#b6e0f0',
    power: 1250, grip: 1.05, suspension: 1.1, stability: 1.15, fuel: 1.2, mass: 1.15,
    body: { length: 4.4, width: 1.95, height: 1.05, cabin: 0.58, ride: 0.38, wheelR: 0.40, wheelW: 0.30, track: 1.62, bed: true,
      cowl: 0.14, roofFront: 0.03, roofRear: -0.17, cabRear: -0.3, tail: 0.86, noseTop: 0.74 },
    desc: 'Heavy pickup with a long wheelbase and big torque.', starsReq: 3,
  },
  {
    id: 'rhino', name: 'BECETTI Rhino', class: 'Off-Road SUV', price: 22000,
    paint: '#e07b1c', paint2: '#9c4f0c', glass: '#a8dcec',
    power: 1500, grip: 1.15, suspension: 1.3, stability: 1.3, fuel: 1.3, mass: 1.3,
    body: { length: 4.3, width: 2.0, height: 1.14, cabin: 0.62, ride: 0.44, wheelR: 0.44, wheelW: 0.32, track: 1.66, roofRack: true,
      cowl: 0.16, roofFront: 0.05, roofRear: -0.30, cabRear: -0.43, tail: 0.93, noseTop: 0.78 },
    desc: 'Long-travel suspension SUV built for mountain climbs.', starsReq: 12,
  },
  {
    id: 'viper', name: 'BECETTI Viper', class: 'Dune Buggy', price: 38000,
    paint: '#2fa84f', paint2: '#15632c', glass: '#c8f0f8',
    power: 1900, grip: 1.05, suspension: 1.5, stability: 0.9, fuel: 1.0, mass: 0.85,
    body: { length: 3.4, width: 1.85, height: 0.98, cabin: 0.44, ride: 0.42, wheelR: 0.40, wheelW: 0.34, track: 1.6, cage: true,
      cowl: 0.10, roofFront: -0.01, roofRear: -0.2, cabRear: -0.33, tail: 0.88, noseTop: 0.66 },
    desc: 'Featherweight buggy with huge suspension travel and air time.', starsReq: 24,
  },
  {
    id: 'titan', name: 'BECETTI Titan', class: 'Monster Truck', price: 65000,
    paint: '#6a2fb0', paint2: '#3c1668', glass: '#d0b8f0',
    power: 2500, grip: 1.25, suspension: 1.7, stability: 1.2, fuel: 1.5, mass: 1.6,
    body: { length: 4.6, width: 2.2, height: 1.55, cabin: 0.56, ride: 0.62, wheelR: 0.62, wheelW: 0.44, track: 1.9, monster: true,
      cowl: 0.12, roofFront: 0.0, roofRear: -0.2, cabRear: -0.34, tail: 0.9, noseTop: 0.72 },
    desc: 'Monster truck with colossal tires and brutal power.', starsReq: 40,
  },
];

function vehicleMaterials(v, paintOverride) {
  const paint = paintOverride || v.paint;
  return [
    pbr('paint', hexToRGBA(paint), 0.28, 0.55),
    pbr('paintDark', hexToRGBA(v.paint2), 0.35, 0.4),
    pbr('glass', hexToRGBA(v.glass), 0.08, 0.1, [0, 0, 0], { doubleSided: true, transparent: true, opacity: 0.42 }),
    pbr('tire', [0.05, 0.05, 0.055, 1], 0.92, 0),
    pbr('rim', [0.78, 0.8, 0.84, 1], 0.22, 0.95),
    pbr('chrome', [0.85, 0.87, 0.9, 1], 0.12, 1),
    pbr('plastic', [0.09, 0.09, 0.1, 1], 0.6, 0.05),
    pbr('interior', [0.13, 0.13, 0.15, 1], 0.8, 0),
    pbr('steel', [0.42, 0.44, 0.47, 1], 0.45, 0.85),
    pbr('lightFront', [1, 0.97, 0.82, 1], 0.15, 0.1, [1, 0.92, 0.6]),
    pbr('lightRear', [0.9, 0.08, 0.08, 1], 0.2, 0.1, [0.9, 0.05, 0.05]),
    pbr('lampAmber', [1, 0.62, 0.1, 1], 0.25, 0.1, [1, 0.5, 0.05]),
    pbr('carbon', [0.08, 0.08, 0.09, 1], 0.35, 0.6),
  ];
}

/* --------------------------------------------------- shape helpers */
function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Side-view silhouette of the lower car body, drawn in profile space where
 * +x is toward the nose and +y is up (wheel-centre frame), with cut-outs for
 * both wheel arches. Heights are referenced to the ground so the bonnet, the
 * belt line and the tail read as three distinct levels per vehicle class.
 */
function bodyProfile(b, opts = {}) {
  const L = b.length;
  const yG = -b.wheelR;                        // ground plane
  const yBot = -b.ride + b.wheelR * 0.14;      // rocker / sill line
  const yBelt = yG + b.height;                 // shoulder line the doors end at
  const hood = yBot + (yBelt - yBot) * (opts.hood ?? 0.84);
  const tailTop = yBot + (yBelt - yBot) * (opts.tail ?? 0.92);
  const cowl = L * (opts.cowl ?? 0.18);
  const rA = b.wheelR * 1.18;                  // arch radius
  const archFront = L * 0.31, archRear = -L * 0.31;
  const nose = L * 0.5, tail = -L * 0.5;
  const s = new THREE.Shape();
  s.moveTo(tail, tailTop);
  s.lineTo(tail, yBot);
  // bottom edge rear -> front, arching over each wheel
  s.lineTo(archRear - rA, yBot);
  s.absarc(archRear, yBot, rA, Math.PI, 0, true);
  s.lineTo(archFront - rA, yBot);
  s.absarc(archFront, yBot, rA, Math.PI, 0, true);
  s.lineTo(nose, yBot);
  // short bumper face, rounded nose corner, then a bonnet that rises to the cowl
  const noseTop = yBot + (hood - yBot) * (opts.noseTop ?? 0.68);
  const rake = opts.pickup ? 0.12 : 0.16;               // front face leans back
  s.lineTo(nose - 0.02, yBot + (noseTop - yBot) * 0.2);
  s.quadraticCurveTo(nose - 0.05, noseTop - 0.04, nose - rake, noseTop);
  s.lineTo(cowl + 0.05, hood - 0.005);                             // bonnet
  s.lineTo(cowl, yBelt - (opts.pickup ? 0.0 : 0.005));             // cowl step up to the belt
  s.lineTo(tail * 0.94, yBelt);                              // belt line along the top
  s.lineTo(tail, tailTop);
  s.closePath();
  return s;
}

/** Greenhouse (glasshouse) silhouette sitting on the belt line. */
function cabinProfile(b) {
  const L = b.length, cab = b.cabin;
  const y0 = -b.wheelR + b.height * 0.97;    // A-pillar foot, at the belt
  const yTop = y0 + cab;                     // roof underside
  const cowl = L * (b.cowl ?? 0.18);
  const roofF = L * (b.roofFront ?? 0.24);
  const roofR = L * (b.roofRear ?? -0.22);
  const rear = L * (b.cabRear ?? -0.38);
  const s = new THREE.Shape();
  s.moveTo(cowl, y0);
  s.quadraticCurveTo(cowl + (roofF - cowl) * 0.45, y0 + cab * 0.5, roofF, yTop);  // windshield rake
  s.lineTo(roofR, yTop);                                                          // roof
  s.quadraticCurveTo(roofR + (rear - roofR) * 0.42, yTop - cab * 0.14, rear, y0); // rear glass
  s.closePath();
  s.userData = { y0, yTop, cowl, roofF, roofR, rear };
  return s;
}

/**
 * Car body — built from extruded side profiles with bevelled edges so the
 * silhouette reads as a real vehicle: tapered nose, cut-in wheel arches,
 * raked greenhouse, doors, light clusters and a visible interior.
 */
export function buildVehicleBody(variantIndex, paintOverride) {
  const v = VEHICLES[variantIndex];
  const b = v.body;
  const m = new ModelBuilder();
  const mats = vehicleMaterials(v, paintOverride);
  const M = {
    paint: 0, paintDark: 1, glass: 2, tire: 3, rim: 4, chrome: 5, plastic: 6,
    interior: 7, steel: 8, lightFront: 9, lightRear: 10, lampAmber: 11, carbon: 12,
  };
  m.materials = mats;

  const L = b.length, W = b.width, H = b.height, cab = b.cabin;
  const halfW = W / 2;
  const yAxle = -b.ride;                       // wheel centre line
  const yG = -b.wheelR;                        // ground plane in the same frame
  const yBelt = yG + H;                        // belt / shoulder line
  const isSuv = !!b.roofRack, isTruck = !!b.bed, isBuggy = !!b.cage, isMonster = !!b.monster;
  const openTop = isBuggy;

  function yBotSill() { return -b.ride + b.wheelR * 0.14; }

  /* ------------------------------------------------ main body shell */
  const profile = bodyProfile(b, { pickup: isTruck, tail: b.tail ?? 0.92, cowl: b.cowl, noseTop: b.noseTop });
  m.extrude(profile, W * 0.94, M.paint, [0, 0, 0], [0, -Math.PI / 2, 0], 0.055);
  // rockers / lower cladding
  m.box([halfW * 0.92, yBotSill() + 0.02, 0], [0.09, 0.12, L * 0.44], M.plastic);
  m.box([-halfW * 0.92, yBotSill() + 0.02, 0], [0.09, 0.12, L * 0.44], M.plastic);
  // floor pan + rear diffuser block
  m.box([0, yAxle - b.wheelR * 0.1, -L * 0.04], [W * 0.54, 0.07, L * 0.46], M.plastic);
  m.box([0, yAxle - b.wheelR * 0.14, -L * 0.4], [W * 0.44, 0.1, L * 0.12], M.carbon);
  // hood bulge + shut lines
  m.box([0, yG + H * 0.99, L * 0.2], [W * 0.5, 0.05, L * 0.16], M.paint);
  m.box([0, yG + H * 0.72, L * 0.09], [W * 0.9, 0.012, 0.02], M.paintDark);
  m.box([0, yG + H * 0.72, -L * 0.3], [W * 0.88, 0.012, 0.02], M.paintDark);

  /* ------------------------------------------------ greenhouse */
  if (!openTop) {
    // glass shell (slightly narrower than the body so the pillars stand out)
    const cab2 = cabinProfile(b);
    m.extrude(cab2, W * 0.8, M.glass, [0, 0, 0], [0, -Math.PI / 2, 0], 0.02);
    const CG = cab2.userData;
    const cabMid = (CG.roofF + CG.roofR) / 2;
    // roof skin: a panel sitting on top of the greenhouse so the glass stays visible
    m.box([0, CG.yTop + 0.045, cabMid], [W * 0.88, 0.09, CG.roofF - CG.roofR + 0.08], M.paint);
    m.box([0, CG.yTop + 0.1, cabMid], [W * 0.62, 0.03, CG.roofF - CG.roofR - 0.04], M.paintDark);
    // A / B / C pillars
    for (const sx of [1, -1]) {
      m.box([sx * W * 0.4, (CG.y0 + CG.yTop) / 2, (CG.cowl + CG.roofF) / 2],
        [0.075, 0.075, Math.hypot(CG.roofF - CG.cowl, cab) * 1.06], M.paintDark, [Math.atan2(-cab, CG.roofF - CG.cowl), 0, 0]);
      m.box([sx * W * 0.4, (CG.y0 + CG.yTop) / 2, cabMid], [0.06, cab * 0.98, 0.06], M.paintDark);
      m.box([sx * W * 0.4, (CG.y0 + CG.yTop) / 2, (CG.roofR + CG.rear) / 2],
        [0.085, 0.085, Math.hypot(CG.rear - CG.roofR, cab) * 1.06], M.paintDark, [Math.atan2(cab, CG.rear - CG.roofR), 0, 0]);
    }
    // gutter rails
    m.box([halfW * 0.82, CG.yTop + 0.01, cabMid], [0.04, 0.04, CG.roofF - CG.roofR], M.chrome);
    m.box([-halfW * 0.82, CG.yTop + 0.01, cabMid], [0.04, 0.04, CG.roofF - CG.roofR], M.chrome);
  }

  /* ------------------------------------------------ doors */
  for (const sx of [1, -1]) {
    const door = roundedRect(L * 0.3, H * 0.72, 0.05);
    m.extrude(door, 0.05, M.paint, [sx * (halfW + 0.005), yG + H * 0.55, -L * 0.02], [0, -sx * Math.PI / 2, 0], 0.015);
    // window frame + handle + hinge crease
    m.box([sx * (halfW + 0.02), yG + H * 0.94, -L * 0.02], [0.02, 0.025, L * 0.28], M.paintDark);
    m.box([sx * (halfW + 0.045), yG + H * 0.62, L * 0.07], [0.05, 0.05, 0.16], M.chrome);
    m.box([sx * (halfW + 0.018), yBotSill() + 0.05, -L * 0.05], [0.02, 0.02, L * 0.36], M.paintDark);
    // side mirror on a stalk
    m.box([sx * (halfW + 0.15), yBelt + cab * 0.26, L * (b.cowl ?? 0.18) - 0.02], [0.13, 0.11, 0.06], M.paintDark);
    m.box([sx * (halfW + 0.05), yBelt + cab * 0.26, L * (b.cowl ?? 0.18) - 0.02], [0.14, 0.03, 0.03], M.plastic);
  }

  /* ------------------------------------------------ front end */
  // bumper (rounded bar across the car)
  m.extrude(roundedRect(0.15, H * 0.26, 0.07), W * 0.92, M.plastic, [0, yG + H * 0.24, L * 0.483], [0, Math.PI / 2, 0], 0.03);
  m.box([0, yG + H * 0.18, L * 0.505], [W * 0.42, 0.09, 0.07], M.steel);
  // grille + badge
  m.box([0, yG + H * 0.56, L * 0.486], [W * 0.44, H * 0.13, 0.035], M.chrome);
  m.box([0, yG + H * 0.56, L * 0.5], [W * 0.4, H * 0.1, 0.02], M.plastic);
  m.box([0, yG + H * 0.8, L * 0.502], [0.16, 0.09, 0.02], M.chrome);
  // headlight clusters: housing + two lenses each
  for (const sx of [1, -1]) {
    m.extrude(roundedRect(0.09, H * 0.16, 0.04), W * 0.28, M.plastic, [sx * W * 0.315, yG + H * 0.6, L * 0.484], [0, Math.PI / 2, 0], 0.02);
    for (let k = 0; k < 2; k++) {
      m.sphere([sx * W * (0.26 + k * 0.15), yG + H * 0.6, L * 0.494], 0.055, M.lightFront, 2, [1, 1, 0.55]);
      m.cylinder([sx * W * (0.26 + k * 0.15), yG + H * 0.6, L * 0.5], 0.045, 0.05, 0.02, M.chrome, 12, [Math.PI / 2, 0, 0]);
    }
    m.box([sx * halfW * 0.94, yG + H * 0.5, L * 0.47], [0.06, 0.07, 0.05], M.lampAmber);
    // fog lamp
    m.cylinder([sx * W * 0.3, yG + H * 0.22, L * 0.505], 0.05, 0.05, 0.03, M.lightFront, 12, [Math.PI / 2, 0, 0]);
  }

  /* ------------------------------------------------ rear end */
  m.extrude(roundedRect(0.13, H * 0.24, 0.06), W * 0.92, M.plastic, [0, yG + H * 0.26, -L * 0.483], [0, Math.PI / 2, 0], 0.03);
  for (const sx of [1, -1]) {
    m.extrude(roundedRect(0.09, H * 0.26, 0.035), W * 0.26, M.paintDark, [sx * W * 0.3, yG + H * 0.66, -L * 0.492], [0, Math.PI / 2, 0], 0.02);
    m.box([sx * W * 0.3, yG + H * 0.7, -L * 0.503], [W * 0.2, H * 0.12, 0.025], M.lightRear);
    m.box([sx * W * 0.3, yG + H * 0.5, -L * 0.503], [W * 0.12, H * 0.06, 0.025], M.lampAmber);
  }
  m.box([0, yG + H * 0.44, -L * 0.5], [W * 0.24, H * 0.1, 0.03], M.lightRear);
  // exhaust tips + licence shelf
  for (const sx of [1, -1]) {
    m.cylinder([sx * W * 0.28, yAxle + 0.06, -L * 0.5], 0.05, 0.045, 0.16, M.chrome, 12, [Math.PI / 2, 0, 0]);
  }
  m.box([0, yG + H * 0.3, -L * 0.502], [W * 0.3, H * 0.16, 0.02], M.plastic);

  /* ------------------------------------------------ wheel arch flares */
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      m.torus([sx * halfW * 0.93, yAxle, sz * L * 0.31], b.wheelR * 1.14, 0.055, M.plastic, [0, Math.PI / 2, 0], 6, 14, Math.PI);
      // brake disc + caliper ride on the axle, visible through the arch
      m.cylinder([sx * halfW * 0.62, yAxle, sz * L * 0.31], b.wheelR * 0.5, b.wheelR * 0.5, 0.04, M.steel, 18, [Math.PI / 2, 0, 0]);
      m.box([sx * halfW * 0.62, yAxle + b.wheelR * 0.28, sz * L * 0.31 - 0.05], [0.07, 0.14, 0.12], M.lightRear);
    }
  }
  // A-arms / suspension wishbones so the running gear is visible under the car
  for (const sz of [1, -1]) {
    for (const sx of [1, -1]) {
      m.cylinder([sx * halfW * 0.5, yAxle + b.wheelR * 0.55, sz * L * 0.31], 0.035, 0.035, halfW * 0.9, M.steel, 8, [0, 0, Math.PI / 2]);
      m.cylinder([sx * halfW * 0.5, yAxle + b.wheelR * 0.2, sz * L * 0.31], 0.03, 0.03, halfW * 0.85, M.steel, 8, [0, 0, Math.PI / 2]);
      m.cylinder([sx * halfW * 0.72, yAxle + b.wheelR * 0.85, sz * L * 0.31], 0.045, 0.045, b.wheelR * 1.15, M.chrome, 10);
      for (let k = 0; k < 5; k++) {
        m.torus([sx * halfW * 0.72, yAxle + b.wheelR * (0.45 + k * 0.16), sz * L * 0.31], 0.06, 0.016, M.steel, [Math.PI / 2, 0, 0], 5, 10);
      }
    }
  }

  /* ------------------------------------------------ interior */
  if (!openTop) {
    for (const sz of [1, -0.4]) {
      m.extrude(roundedRect(L * 0.16, cab * 0.7, 0.05), W * 0.22, M.interior, [W * 0.2, yG + H * 0.95, -L * 0.06 * sz], [0, -Math.PI / 2, 0], 0.02);
      m.box([W * 0.2, yBelt + cab * 0.6, -L * 0.12], [W * 0.2, cab * 0.34, 0.06], M.interior);
    }
    m.box([-W * 0.2, yG + H * 0.95, -L * 0.06], [W * 0.2, cab * 0.6, L * 0.16], M.interior);
  }
  m.box([0, yG + H * 1.02, L * 0.1], [W * 0.68, H * 0.16, L * 0.07], M.plastic);
  m.box([0, yG + H * 1.06, L * 0.11], [W * 0.5, H * 0.05, 0.03], M.interior);
  m.torus([W * 0.2, yG + H * 1.05, L * 0.09], 0.12, 0.022, M.plastic, [-0.55, 0, 0], 6, 16);
  m.cylinder([W * 0.2, yG + H * 0.96, L * 0.12], 0.03, 0.03, 0.16, M.plastic, 8, [-0.55, 0, 0]);

  /* ------------------------------------------------ variant specifics */
  if (isTruck) {
    m.box([0, yG + H * 0.92, -L * 0.3], [W * 0.82, 0.06, L * 0.34], M.plastic);
    for (const sx of [1, -1]) m.box([sx * W * 0.42, yG + H * 1.06, -L * 0.3], [0.07, 0.26, L * 0.34], M.paint);
    m.box([0, yG + H * 1.06, -L * 0.47], [W * 0.86, 0.26, 0.07], M.paint);
    m.box([0, yG + H * 0.98, -L * 0.47], [W * 0.6, 0.05, 0.04], M.chrome);
    // roll bar behind the cab
    for (const sx of [1, -1]) m.cylinder([sx * W * 0.32, yBelt + cab * 0.7, -L * 0.18], 0.04, 0.04, cab * 1.1, M.steel, 10);
    m.cylinder([0, yBelt + cab * 1.24, -L * 0.18], 0.04, 0.04, W * 0.66, M.steel, 10, [0, 0, Math.PI / 2]);
    // roof-mounted lamps
    for (const sx of [-0.24, 0, 0.24]) m.box([sx * W, yBelt + cab * 1.06, L * 0.02], [0.14, 0.06, 0.07], M.lampAmber);
  }
  if (isSuv || isMonster) {
    m.box([0, yBelt + cab * 0.92, -L * 0.06], [W * 0.56, 0.05, L * 0.32], M.steel);
    for (const sx of [1, -1]) m.box([sx * W * 0.26, yBelt + cab * 0.85, -L * 0.06], [0.045, 0.1, L * 0.3], M.steel);
    m.extrude(roundedRect(L * 0.2, 0.16, 0.05), W * 0.5, M.plastic, [0, yBelt + cab * 1.02, -L * 0.06], [0, -Math.PI / 2, 0], 0.03);
    // snorkel intake
    m.cylinder([halfW * 0.92, yG + H * 1.1, L * 0.16], 0.07, 0.07, cab * 1.5, M.plastic, 12);
    m.box([halfW * 0.92, yBelt + cab * 1.2, L * 0.16], [0.18, 0.14, 0.2], M.plastic);
  }
  if (isBuggy) {
    for (const sx of [1, -1]) {
      m.cylinder([sx * W * 0.33, yBelt + cab * 0.7, -L * 0.08], 0.04, 0.04, cab * 1.9, M.steel, 10, [0.22 * sx, 0, 0]);
      m.cylinder([sx * W * 0.3, yBelt + cab * 0.35, L * 0.16], 0.035, 0.035, cab * 1.2, M.steel, 10, [0.6, 0, 0]);
    }
    m.cylinder([0, yBelt + cab * 1.6, -L * 0.08], 0.04, 0.04, W * 0.7, M.steel, 10, [0, 0, Math.PI / 2]);
    m.cylinder([0, yBelt + cab * 1.2, -L * 0.3], 0.04, 0.04, W * 0.66, M.steel, 10, [0, 0, Math.PI / 2]);
    m.box([0, yG + H * 1.04, L * 0.24], [W * 0.66, 0.05, L * 0.12], M.carbon);
    for (const sx of [-0.2, 0.2]) m.box([sx * W, yG + H * 0.72, -L * 0.34], [0.1, 0.5, 0.08], M.steel);
  }
  if (isMonster) {
    for (const sx of [1, -1]) {
      m.cylinder([sx * W * 0.42, yG + H * 0.8, L * 0.28], 0.06, 0.06, 0.42, M.chrome, 12);
      m.box([sx * W * 0.46, yG + H * 0.62, L * 0.28], [0.12, 0.36, 0.12], M.steel);
    }
    m.extrude(roundedRect(L * 0.5, 0.1, 0.04), W * 0.9, M.chrome, [0, yG + H * 1.08, L * 0.1], [0, Math.PI / 2, 0], 0.02);
    for (let k = -2; k <= 2; k++) m.box([k * W * 0.16, yG + H * 1.16, L * 0.1], [0.1, 0.06, 0.06], M.lightFront);
  }
  // spoilers
  if (variantIndex === 0 || variantIndex === 3) {
    m.extrude(roundedRect(L * 0.1, 0.05, 0.02), W * 0.66, M.carbon, [0, yBelt + cab * 0.62, -L * 0.4], [0, Math.PI / 2, 0], 0.015);
    for (const sx of [1, -1]) m.box([sx * W * 0.26, yBelt + cab * 0.42, -L * 0.4], [0.05, 0.22, 0.09], M.carbon);
  }
  // badges / decals strip along the doors
  for (const sx of [1, -1]) m.box([sx * (halfW + 0.03), yG + H * 0.78, -L * 0.02], [0.01, 0.09, L * 0.2], M.paintDark);
  return m;
}

export function buildVehicleWheel(variantIndex) {
  const v = VEHICLES[variantIndex];
  const b = v.body;
  const m = new ModelBuilder();
  const R = b.wheelR, Wd = b.wheelW;
  m.materials = [
    pbr('tire', [0.045, 0.045, 0.05, 1], 0.93, 0),
    pbr('rim', [0.8, 0.82, 0.86, 1], 0.2, 0.95),
    pbr('steel', [0.4, 0.42, 0.45, 1], 0.4, 0.85),
    pbr('brake', [0.25, 0.25, 0.27, 1], 0.5, 0.7),
  ];
  const T = 0, RIM = 1, STEEL = 2, BRAKE = 3;
  // Tire: torus for rounded shoulder + cylinder carcass
  m.cylinder([0, 0, 0], R, R, Wd * 0.86, T, 26, [0, 0, Math.PI / 2]);
  m.torus([0, 0, 0], R * 0.9, R * 0.2, T, [0, Math.PI / 2, 0], 12, 26);
  // Rim barrel + face
  m.cylinder([0, 0, 0], R * 0.62, R * 0.62, Wd * 0.9, RIM, 22, [0, 0, Math.PI / 2]);
  m.cylinder([Wd * 0.44, 0, 0], R * 0.58, R * 0.58, 0.03, RIM, 22, [0, 0, Math.PI / 2]);
  // Spokes
  const spokes = 6;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    m.box([Wd * 0.42, Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3], [0.05, R * 0.62, 0.09], RIM,
      [a, 0, 0]);
  }
  m.sphere([Wd * 0.46, 0, 0], R * 0.14, RIM, 2);
  // Brake disc
  m.cylinder([0, 0, 0], R * 0.44, R * 0.44, 0.04, BRAKE, 20, [0, 0, Math.PI / 2]);
  // Tread blocks
  const blocks = 22;
  for (let i = 0; i < blocks; i++) {
    const a = (i / blocks) * Math.PI * 2;
    m.box([0, Math.cos(a) * R, Math.sin(a) * R], [Wd * 0.9, 0.05, 0.09], T, [a, 0, 0]);
  }
  return m;
}

function treeMaterials(leafColor, trunkColor, seed) {
  const rnd = mulberry32(seed);
  const leaf = leafColor.map((c) => c * (0.85 + rnd() * 0.3));
  return [
    pbr('trunk', trunkColor, 0.9, 0),
    pbr('leaf', leaf, 0.85, 0, undefined, { doubleSided: true }),
    pbr('leafDark', leaf.map((c) => c * 0.7), 0.9, 0, undefined, { doubleSided: true }),
  ];
}

export const TREE_TYPES = [
  { id: 'oak', name: 'Oak', leaf: [74, 132, 54], trunk: [84, 64, 44] },
  { id: 'pine', name: 'Pine', leaf: [34, 92, 62], trunk: [72, 54, 38] },
  { id: 'birch', name: 'Birch', leaf: [122, 168, 62], trunk: [222, 218, 208] },
  { id: 'palm', name: 'Palm', leaf: [58, 142, 66], trunk: [128, 104, 72] },
  { id: 'autumn', name: 'Autumn', leaf: [206, 118, 40], trunk: [76, 58, 42] },
  { id: 'dead', name: 'Dead', leaf: [92, 84, 74], trunk: [64, 58, 52] },
];

export function buildTree(typeIndex, seed = 1) {
  const t = TREE_TYPES[typeIndex];
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 7919 + typeIndex * 131);
  m.materials = treeMaterials(t.leaf, t.trunk, seed + typeIndex);
  const TR = 0, LF = 1, LD = 2;
  const h = 5 + rnd() * 3;

  if (t.id === 'pine') {
    m.cylinder([0, h * 0.5, 0], 0.16, 0.34, h, TR, 10);
    const layers = 6;
    for (let i = 0; i < layers; i++) {
      const f = i / layers;
      const y = h * 0.3 + f * h * 0.72;
      const r = (1 - f) * 2.2 + 0.5;
      m.cone([0, y, 0], r, 2.2, i % 2 ? LF : LD, 12);
    }
    m.cone([0, h * 1.02, 0], 0.5, 1.2, LF, 10);
  } else if (t.id === 'palm') {
    const lean = (rnd() - 0.5) * 0.5;
    for (let i = 0; i < 5; i++) {
      const f = i / 5;
      m.cylinder([lean * f * f * 2, h * 0.5 * (i + 0.5) / 5 * 2 * 0.5 + h * 0.1, 0], 0.2 - f * 0.08, 0.24 - f * 0.08, h / 5 + 0.2, TR, 10,
        [0, 0, lean * f]);
    }
    const topX = lean * 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      m.box([topX + Math.cos(a) * 1.5, h + 0.1, Math.sin(a) * 1.5], [2.4, 0.05, 0.5], LF,
        [0, -a + Math.PI / 2, 0.5]);
    }
    m.sphere([topX, h - 0.1, 0], 0.3, TR, 1);
  } else if (t.id === 'dead') {
    m.cylinder([0, h * 0.55, 0], 0.1, 0.3, h * 1.1, TR, 9);
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2;
      const y = h * (0.4 + rnd() * 0.55);
      m.cylinder([Math.cos(a) * 0.7, y, Math.sin(a) * 0.7], 0.03, 0.09, 1.6, TR, 7,
        [rnd() * 0.9 - 0.45, 0, rnd() * 0.9 - 0.45]);
    }
  } else {
    m.cylinder([0, h * 0.5, 0], 0.2, 0.42, h, TR, 11);
    const blobs = 5 + Math.floor(rnd() * 3);
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * Math.PI * 2 + rnd();
      const r = 1.1 + rnd() * 1.2;
      const x = Math.cos(a) * r * 0.9;
      const z = Math.sin(a) * r * 0.9;
      const y = h * 0.86 + (rnd() - 0.4) * 1.6;
      const s = new THREE.IcosahedronGeometry(1, 2);
      m.displace(s, 0.42, 2.2 + rnd(), seed * 13 + i);
      m._add(s, i % 2 ? LF : LD, m._mat([x, y, z], [0, 0, 0], [1.5 + rnd(), 1.1 + rnd() * 0.6, 1.5 + rnd()]));
    }
    m.sphere([0, h * 1.05, 0], 1.5, LF, 2, [1.8, 1.3, 1.8]);
  }
  return m;
}

export function buildRock(seed = 1, scale = 1) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 331 + 7);
  m.materials = [
    pbr('rock', [0.42, 0.4, 0.38, 1], 0.9, 0.02),
    pbr('rockLight', [0.58, 0.56, 0.53, 1], 0.85, 0.02),
    pbr('moss', [0.24, 0.34, 0.18, 1], 0.95, 0),
  ];
  const g = new THREE.IcosahedronGeometry(1, 3);
  m.displace(g, 0.5, 1.6 + rnd(), seed, 0.72);
  m._add(g, 0, m._mat([0, 0.2, 0], [rnd() * 0.4, rnd() * 3, rnd() * 0.4], [scale, scale * 0.8, scale]));
  const g2 = new THREE.IcosahedronGeometry(0.5, 2);
  m.displace(g2, 0.6, 2.4, seed + 5, 0.7);
  m._add(g2, 1, m._mat([scale * 0.7, 0.05, scale * 0.4], [0.3, rnd() * 3, 0.2], [scale * 0.7, scale * 0.5, scale * 0.7]));
  if (rnd() > 0.4) {
    m.sphere([-scale * 0.5, scale * 0.12, scale * 0.5], scale * 0.35, 2, 1, [1, 0.5, 1]);
  }
  return m;
}

/** Grass tuft: tapered blades, alpha-free geometry. */
/** A single bent, tapered grass blade (2 verts per row, `segs` rows). */
function bladeGeometry(w, h, segs = 3, bend = 0.45, twist = 0.3) {
  const rows = segs + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const nor = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  for (let r = 0; r < rows; r++) {
    const f = r / segs;
    const y = f * h;
    const z = f * f * bend * h;                 // forward curve
    const halfW = w * 0.5 * (1 - f * f * 0.92); // taper to a point
    const roll = Math.sin(f * Math.PI) * twist * w;
    for (let k = 0; k < 2; k++) {
      const i = (r * 2 + k) * 3;
      const sx = (k === 0 ? -1 : 1) * halfW;
      pos[i] = sx * Math.cos(f * twist); pos[i + 1] = y - roll * 0.25; pos[i + 2] = z + sx * Math.sin(f * twist) * 0.5;
      const nx = -Math.sin(f * twist) * 0.6, ny = 1, nlen = Math.hypot(nx, ny);
      nor[i] = nx / nlen; nor[i + 1] = ny / nlen; nor[i + 2] = 0;
      const t = (r * 2 + k) * 2;
      uv[t] = k; uv[t + 1] = 1 - f;
    }
  }
  const idx = [];
  for (let r = 0; r < segs; r++) {
    const a = r * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Grass tuft — a dense clump of individually modelled blades at varied
 * height, lean, twist and colour, plus a couple of dried stalks.
 */
export function buildGrassTuft(seed = 1, blades = 11, height = 0.6) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 97 + 3);
  m.materials = [
    pbr('grassA', [0.2, 0.44, 0.13, 1], 0.8, 0, [0, 0, 0], { doubleSided: true }),
    pbr('grassB', [0.36, 0.62, 0.2, 1], 0.8, 0, [0, 0, 0], { doubleSided: true }),
    pbr('grassC', [0.14, 0.33, 0.11, 1], 0.85, 0, [0, 0, 0], { doubleSided: true }),
    pbr('grassD', [0.52, 0.55, 0.24, 1], 0.9, 0, [0, 0, 0], { doubleSided: true }),
    pbr('seed', [0.72, 0.66, 0.34, 1], 0.9, 0, [0, 0, 0], { doubleSided: true }),
  ];
  const mats = [0, 1, 2, 1, 0, 3];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rnd() * 0.9;
    const r = rnd() * 0.07;
    const h = height * (0.5 + rnd() * 0.7);
    const w = 0.028 + rnd() * 0.026;
    const bend = 0.18 + rnd() * 0.3;
    const g = bladeGeometry(w, h, 3, bend, 0.2 + rnd() * 0.5);
    m._add(g, mats[i % mats.length], m._mat([Math.cos(a) * r, 0, Math.sin(a) * r], [rnd() * 0.2 - 0.1, a, (rnd() - 0.5) * 0.5]));
  }
  // two dried seed stalks for silhouette variety
  for (let i = 0; i < 2; i++) {
    const a = rnd() * Math.PI * 2;
    const h = height * (1.05 + rnd() * 0.4);
    m._add(bladeGeometry(0.016, h, 3, 0.3 + rnd() * 0.25, 0.1), 4,
      m._mat([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], [0, a, (rnd() - 0.5) * 0.4]));
  }
  return m;
}

export function buildBush(seed = 1, leaf = [48, 96, 40]) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 53 + 11);
  m.materials = [
    pbr('leaf', leaf, 0.88, 0, undefined, { doubleSided: true }),
    pbr('leafDark', leaf.map((c) => c * 0.66), 0.92, 0, undefined, { doubleSided: true }),
  ];
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.5;
    const s = new THREE.IcosahedronGeometry(0.5 + rnd() * 0.4, 2);
    m.displace(s, 0.5, 2.5, seed + i, 0.75);
    m._add(s, i % 2, m._mat([Math.cos(a) * r, 0.35 + rnd() * 0.4, Math.sin(a) * r], [0, rnd() * 3, 0],
      [0.8 + rnd() * 0.6, 0.6 + rnd() * 0.4, 0.8 + rnd() * 0.6]));
  }
  return m;
}

export function buildFlower(seed = 1) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 29 + 5);
  const petals = [
    [0.86, 0.32, 0.5], [0.95, 0.78, 0.2], [0.92, 0.92, 0.92], [0.62, 0.42, 0.86], [0.95, 0.45, 0.25],
  ][Math.floor(rnd() * 5)];
  m.materials = [
    pbr('stem', [0.24, 0.42, 0.16, 1], 0.85, 0),
    pbr('petal', petals, 0.7, 0, undefined, { doubleSided: true }),
    pbr('core', [0.98, 0.82, 0.2, 1], 0.6, 0),
  ];
  const h = 0.3 + rnd() * 0.3;
  m.cylinder([0, h / 2, 0], 0.012, 0.02, h, 0, 6);
  m.sphere([0, h, 0], 0.05, 2, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    m.sphere([Math.cos(a) * 0.07, h, Math.sin(a) * 0.07], 0.045, 1, 1, [1.6, 0.35, 0.7], [0, -a, 0.3]);
  }
  return m;
}

export function buildCactus(seed = 1) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 41 + 9);
  m.materials = [pbr('cactus', [0.26, 0.5, 0.26, 1], 0.8, 0), pbr('cactusDark', [0.2, 0.42, 0.2, 1], 0.85, 0)];
  const h = 1.6 + rnd() * 1.2;
  m.cylinder([0, h / 2, 0], 0.22, 0.26, h, 0, 12);
  for (let i = 0; i < 3; i++) {
    const side = i % 2 ? 1 : -1;
    const y = h * (0.35 + rnd() * 0.4);
    m.cylinder([side * 0.3, y, 0], 0.13, 0.15, 0.5, 1, 10, [0, 0, side * 1.2]);
    m.cylinder([side * 0.52, y + 0.25, 0], 0.12, 0.13, 0.6, 0, 10);
  }
  m.sphere([0, h, 0], 0.2, 1, 1);
  return m;
}

export function buildCoin() {
  const m = new ModelBuilder();
  m.materials = [
    pbr('gold', [0.95, 0.72, 0.16, 1], 0.25, 1, [0.25, 0.16, 0.02]),
    pbr('goldEdge', [0.78, 0.55, 0.1, 1], 0.35, 1),
  ];
  m.cylinder([0, 0, 0], 0.42, 0.42, 0.08, 0, 28, [Math.PI / 2, 0, 0]);
  m.torus([0, 0, 0], 0.34, 0.045, 1, [0, 0, 0], 8, 28);
  return m;
}

export function buildFuelCan() {
  const m = new ModelBuilder();
  m.materials = [
    pbr('canRed', [0.78, 0.16, 0.12, 1], 0.45, 0.5),
    pbr('canDark', [0.12, 0.12, 0.13, 1], 0.6, 0.3),
    pbr('label', [0.95, 0.9, 0.7, 1], 0.7, 0),
  ];
  m.box([0, 0.24, 0], [0.34, 0.48, 0.22], 0);
  m.box([0, 0.49, 0], [0.2, 0.06, 0.14], 1);
  m.cylinder([0.1, 0.52, 0], 0.035, 0.035, 0.08, 1, 8);
  m.box([0, 0.3, 0.115], [0.26, 0.22, 0.01], 2);
  return m;
}

export function buildFence(seed = 1) {
  const m = new ModelBuilder();
  const rnd = mulberry32(seed * 17 + 2);
  m.materials = [pbr('wood', [0.5, 0.36, 0.22, 1], 0.9, 0), pbr('woodDark', [0.36, 0.26, 0.16, 1], 0.92, 0)];
  for (let i = 0; i < 4; i++) {
    const x = i * 1.6;
    m.box([x, 0.5, 0], [0.12, 1.0, 0.12], i % 2);
  }
  m.box([2.4, 0.72, 0.02], [5.0, 0.1, 0.06], 0, [0, 0, 0.02]);
  m.box([2.4, 0.38, -0.02], [5.0, 0.1, 0.06], 1, [0, 0, -0.02]);
  return m;
}

export function buildGate(seed = 1) {
  const m = new ModelBuilder();
  m.materials = [
    pbr('steel', [0.5, 0.52, 0.55, 1], 0.35, 0.9),
    pbr('banner', [0.9, 0.62, 0.1, 1], 0.6, 0.1, [0.2, 0.12, 0.0]),
    pbr('dark', [0.1, 0.1, 0.11, 1], 0.6, 0.2),
  ];
  m.box([0, 2.2, 0], [0.28, 4.4, 0.28], 0);
  m.box([8, 2.2, 0], [0.28, 4.4, 0.28], 0);
  m.box([4, 4.2, 0], [8.6, 0.7, 0.1], 1);
  m.box([4, 4.2, 0.08], [7.4, 0.42, 0.02], 2);
  for (let i = 0; i < 5; i++) m.box([1.2 + i * 1.5, 4.2, 0.1], [0.5, 0.3, 0.02], 0);
  return m;
}

export function buildBarrel() {
  const m = new ModelBuilder();
  m.materials = [pbr('metal', [0.55, 0.2, 0.16, 1], 0.4, 0.8), pbr('metalTop', [0.7, 0.7, 0.72, 1], 0.3, 0.9)];
  m.cylinder([0, 0.45, 0], 0.3, 0.3, 0.9, 0, 16);
  m.cylinder([0, 0.9, 0], 0.3, 0.3, 0.04, 1, 16);
  m.torus([0, 0.6, 0], 0.3, 0.02, 1, [Math.PI / 2, 0, 0], 6, 16);
  m.torus([0, 0.3, 0], 0.3, 0.02, 1, [Math.PI / 2, 0, 0], 6, 16);
  return m;
}

export function buildBarn(seed = 1) {
  const m = new ModelBuilder();
  m.materials = [
    pbr('wood', [0.52, 0.2, 0.14, 1], 0.85, 0),
    pbr('woodDark', [0.36, 0.14, 0.1, 1], 0.9, 0),
    pbr('roof', [0.42, 0.42, 0.45, 1], 0.4, 0.8),
    pbr('trim', [0.9, 0.88, 0.84, 1], 0.7, 0),
  ];
  m.box([0, 1.5, 0], [6, 3, 8], 0);
  const roof = new THREE.Shape();
  roof.moveTo(-3.4, 0); roof.lineTo(3.4, 0); roof.lineTo(0, 2.2); roof.closePath();
  m.extrude(roof, 8.4, 2, [0, 3.0, 0], [0, 0, 0], 0.02);
  m.box([0, 1.1, 4.02], [2.2, 2.2, 0.1], 1);
  m.box([0, 2.1, 4.04], [2.6, 0.14, 0.12], 3);
  m.box([0, 1.1, -4.02], [2.2, 2.2, 0.1], 1);
  for (const sx of [1, -1]) m.box([sx * 2.2, 1.2, 4.04], [0.8, 0.8, 0.1], 1);
  return m;
}

export function buildHayBale() {
  const m = new ModelBuilder();
  m.materials = [pbr('hay', [0.78, 0.64, 0.3, 1], 0.95, 0), pbr('twine', [0.4, 0.32, 0.2, 1], 0.9, 0)];
  m.cylinder([0, 0.7, 0], 0.7, 0.7, 1.2, 0, 18, [0, 0, Math.PI / 2]);
  for (const dx of [-0.35, 0.35]) m.torus([dx, 0.7, 0], 0.7, 0.025, 1, [0, 0, 0], 6, 18);
  return m;
}

export function buildWindmill(seed = 1) {
  const m = new ModelBuilder();
  m.materials = [pbr('steel', [0.72, 0.74, 0.78, 1], 0.4, 0.85), pbr('dark', [0.2, 0.2, 0.22, 1], 0.6, 0.3)];
  m.cylinder([0, 6, 0], 0.2, 1.1, 12, 0, 8);
  m.box([0, 12.1, 0.4], [0.5, 0.5, 1.2], 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    m.box([Math.cos(a) * 2.6, 12.1 + Math.sin(a) * 2.6, 0.9], [0.22, 3.2, 0.08], 0, [0, 0, a + Math.PI / 2]);
  }
  return m;
}

/** Tractor-ish farm prop for countryside world. */
export function buildTractor(seed = 1) {
  const m = new ModelBuilder();
  m.materials = [
    pbr('body', [0.2, 0.5, 0.24, 1], 0.4, 0.5),
    pbr('tire', [0.05, 0.05, 0.05, 1], 0.9, 0),
    pbr('rim', [0.75, 0.7, 0.3, 1], 0.35, 0.8),
    pbr('glass', [0.6, 0.8, 0.9, 1], 0.1, 0.1),
    pbr('dark', [0.1, 0.1, 0.1, 1], 0.7, 0.2),
  ];
  m.box([0, 1.0, 0], [1.6, 0.8, 2.6], 0);
  m.box([0, 1.9, -0.2], [1.4, 1.0, 1.4], 2);
  m.box([0, 2.45, -0.2], [1.5, 0.1, 1.5], 0);
  m.cylinder([0, 2.6, 0.6], 0.08, 0.08, 1.2, 3, 8);
  for (const sx of [1, -1]) {
    m.cylinder([sx * 0.85, 0.75, 1.2], 0.5, 0.5, 0.3, 1, 14, [0, 0, Math.PI / 2]);
    m.cylinder([sx * 0.85, 0.75, 1.2], 0.2, 0.2, 0.32, 2, 12, [0, 0, Math.PI / 2]);
    m.cylinder([sx * 0.85, 0.75, -1.1], 0.7, 0.7, 0.35, 1, 14, [0, 0, Math.PI / 2]);
    m.cylinder([sx * 0.85, 0.75, -1.1], 0.28, 0.28, 0.37, 2, 12, [0, 0, Math.PI / 2]);
  }
  return m;
}

/** Camera drone prop for menu/garage ambience. */
export function buildFlag(seed = 1, color = [0.9, 0.6, 0.1]) {
  const m = new ModelBuilder();
  m.materials = [pbr('pole', [0.75, 0.76, 0.8, 1], 0.35, 0.9), pbr('cloth', color, 0.7, 0, undefined, { doubleSided: true })];
  m.cylinder([0, 1.6, 0], 0.03, 0.05, 3.2, 0, 8);
  m.box([0.5, 2.8, 0], [1.0, 0.6, 0.02], 1, [0, 0, 0.08]);
  return m;
}
