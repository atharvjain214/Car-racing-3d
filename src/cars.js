/* ------------------------------------------------------------------ */
/*  Car roster, paints and stat helpers                                */
/*                                                                     */
/*  The four cars are original low-poly designs that follow the body    */
/*  shapes of real-world car classes (wedge supercar, muscle coupe,     */
/*  sports coupe, street tuner). They do not use any brand names,       */
/*  badges or copyrighted models.                                       */
/* ------------------------------------------------------------------ */

export const PAINTS = [
  { id: 'lava', name: 'Lava Orange', hex: '#b8320f', seed: 5, rim: 0xffc98a, swatch: '#ff6a2a' },
  { id: 'blue', name: 'Cobalt Blue', hex: '#0f4fb8', seed: 21, rim: 0xa9ceff, swatch: '#2c7bff' },
  { id: 'red', name: 'Rosso Red', hex: '#a80f1c', seed: 33, rim: 0xffb0a8, swatch: '#e3202f' },
  { id: 'yellow', name: 'Giallo Yellow', hex: '#d99a00', seed: 41, rim: 0xffe29a, swatch: '#ffc61a' },
  { id: 'white', name: 'Pearl Silver', hex: '#9aa2b0', seed: 52, rim: 0xb9c2d6, swatch: '#d5dbe6' },
  { id: 'green', name: 'Acid Green', hex: '#4f9a12', seed: 63, rim: 0xd6ff9a, swatch: '#86e024' },
  { id: 'violet', name: 'Midnight Violet', hex: '#4b24b0', seed: 74, rim: 0xcbb4ff, swatch: '#7a4bff' },
  { id: 'graphite', name: 'Graphite', hex: '#22262f', seed: 85, rim: 0xc6ccd8, swatch: '#454c5c' },
];

export const CAR_SPECS = [
  {
    id: 'falco',
    name: 'FALCO V12',
    body: 'wedge',
    tag: 'Italian wedge supercar · mid engine · big rear wing',
    topSpeed: 63.5,
    accel: 23.0,
    grip: 7.0,
    steer: 1.0,
    brake: 50,
    wheelRadius: 0.36,
    defaultPaint: 'lava',
  },
  {
    id: 'stallion',
    name: 'STALLION GT',
    body: 'muscle',
    tag: 'American muscle coupe · long hood · hood scoop',
    topSpeed: 62.2,
    accel: 24.4,
    grip: 6.6,
    steer: 0.95,
    brake: 48,
    wheelRadius: 0.38,
    defaultPaint: 'red',
  },
  {
    id: 'comet',
    name: 'COMET RS',
    body: 'coupe',
    tag: 'German sports coupe · round lamps · whale-tail spoiler',
    topSpeed: 60.8,
    accel: 23.3,
    grip: 7.7,
    steer: 1.1,
    brake: 51,
    wheelRadius: 0.35,
    defaultPaint: 'yellow',
  },
  {
    id: 'sakura',
    name: 'SAKURA SIX',
    body: 'japan',
    tag: 'Japanese street tuner · GT wing · four round tail lamps',
    topSpeed: 61.8,
    accel: 23.9,
    grip: 7.2,
    steer: 1.04,
    brake: 49,
    wheelRadius: 0.36,
    defaultPaint: 'blue',
  },
];

export const RIVAL_SETUP = { specId: 'sakura', paintId: 'blue' };

export function findSpec(id) {
  return CAR_SPECS.find((s) => s.id === id) || CAR_SPECS[0];
}

export function findPaint(id) {
  return PAINTS.find((p) => p.id === id) || PAINTS[0];
}

const RANGES = {
  speed: [Math.min(...CAR_SPECS.map((s) => s.topSpeed)), Math.max(...CAR_SPECS.map((s) => s.topSpeed))],
  accel: [Math.min(...CAR_SPECS.map((s) => s.accel)), Math.max(...CAR_SPECS.map((s) => s.accel))],
  grip: [Math.min(...CAR_SPECS.map((s) => s.grip)), Math.max(...CAR_SPECS.map((s) => s.grip))],
  handling: [Math.min(...CAR_SPECS.map((s) => s.steer)), Math.max(...CAR_SPECS.map((s) => s.steer))],
};

function relative(value, [min, max]) {
  if (max - min < 1e-6) return 0.7;
  return 0.25 + 0.7 * ((value - min) / (max - min));
}

/** Garage stat bars, each value between 0.25 and 0.95. */
export function carStatBars(spec) {
  return [
    ['SPEED', relative(spec.topSpeed, RANGES.speed)],
    ['ACCEL', relative(spec.accel, RANGES.accel)],
    ['GRIP', relative(spec.grip, RANGES.grip)],
    ['HANDLING', relative(spec.steer, RANGES.handling)],
  ];
}
