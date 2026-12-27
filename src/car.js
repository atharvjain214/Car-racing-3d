import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeBeamGeometry, createBeamMaterial } from './effects.js';

/* ------------------------------------------------------------------ */
/*  Shared helpers                                                     */
/* ------------------------------------------------------------------ */

function taperedCabinGeometry(w, h, d, topX, topZ, shiftZ, radius = 0.15) {
  const geo = new RoundedBoxGeometry(w, h, d, 4, radius);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.smoothstep(y, -h / 2, h / 2);
    pos.setX(i, pos.getX(i) * THREE.MathUtils.lerp(1, topX, t));
    pos.setZ(i, pos.getZ(i) * THREE.MathUtils.lerp(1, topZ, t) + shiftZ * t);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function makeWheel(rimMat, tireMat, brakeMat, discMat, side, R) {
  const s = R / 0.36;
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const width = 0.3 * s;
  const half = width / 2;
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(R, R, width, 28, 1), tireMat);
  tire.rotation.z = Math.PI / 2;
  spin.add(tire);

  // five-spoke alloys on both faces, with a visible brake disc behind
  const ringGeo = new THREE.TorusGeometry(0.228 * s, 0.022 * s, 8, 26);
  const discGeo = new THREE.CylinderGeometry(0.185 * s, 0.185 * s, 0.018, 22);
  const spokeGeo = new THREE.BoxGeometry(0.034 * s, 0.2 * s, 0.058 * s);
  for (const face of [-1, 1]) {
    const xFace = face * (half + 0.002);

    const ring = new THREE.Mesh(ringGeo, rimMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = xFace + face * 0.012 * s;
    spin.add(ring);

    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = xFace + face * 0.004 * s;
    spin.add(disc);

    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      const a = (k / 5) * Math.PI * 2;
      spoke.position.set(xFace + face * 0.026 * s, Math.cos(a) * 0.108 * s, Math.sin(a) * 0.108 * s);
      spoke.rotation.x = a;
      spin.add(spoke);
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 0.032 * s, 16), rimMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = xFace + face * 0.03 * s;
    spin.add(hub);
  }

  // coloured brake caliper peeking through the spokes
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.075 * s, 0.16 * s, 0.065 * s), brakeMat);
  caliper.position.set(side * (half + 0.016 * s), 0.03 * s, -0.13 * s);
  spin.add(caliper);

  return { pivot, spin };
}

/* ------------------------------------------------------------------ */
/*  Body builders. Each one adds meshes to the body group and returns  */
/*  lamp positions for glow sprites, beams and the wheels layout.      */
/* ------------------------------------------------------------------ */

/** FALCO V12 — low mid-engine wedge supercar (Italian V12 class). */
function buildWedge(add, M) {
  /* body shell */
  add(new RoundedBoxGeometry(1.94, 0.5, 4.34, 4, 0.18), M.paint, 0, 0.58, 0);
  add(new RoundedBoxGeometry(1.8, 0.24, 1.5, 3, 0.12), M.paint, 0, 0.81, 1.34, 0.05);
  add(new RoundedBoxGeometry(1.86, 0.23, 0.9, 3, 0.11), M.paint, 0, 0.82, -1.69, -0.028);
  add(new RoundedBoxGeometry(1.76, 0.2, 0.52, 3, 0.09), M.paint, 0, 0.67, 2.02, 0.08);

  /* cabin glass + painted roof */
  add(taperedCabinGeometry(1.66, 0.53, 2.15, 0.78, 0.62, -0.14), M.glass, 0, 1.02, -0.28);
  add(new RoundedBoxGeometry(1.16, 0.09, 1.22, 3, 0.055), M.paint, 0, 1.295, -0.42);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.075, 0.08, 1.3, 2, 0.03), M.paint, s * 0.665, 1.245, -0.42);
    // mirrors
    add(new RoundedBoxGeometry(0.2, 0.1, 0.16, 2, 0.045), M.paint, s * 1.03, 0.97, 0.34);
    add(new RoundedBoxGeometry(0.14, 0.05, 0.08, 2, 0.02), M.carbon, s * 0.94, 0.945, 0.34);
  }

  /* aero: splitter, skirts, diffuser */
  add(new RoundedBoxGeometry(2.02, 0.05, 0.5, 2, 0.025), M.carbon, 0, 0.32, 2.1);
  add(new RoundedBoxGeometry(1.9, 0.1, 0.22, 2, 0.04), M.carbon, 0, 0.4, 2.2);
  add(new RoundedBoxGeometry(1.96, 0.07, 0.44, 2, 0.03), M.carbon, 0, 0.37, -2.12);
  add(new RoundedBoxGeometry(0.12, 0.16, 2.58, 2, 0.045), M.carbon, 0.98, 0.34, 0);
  add(new RoundedBoxGeometry(0.12, 0.16, 2.58, 2, 0.045), M.carbon, -0.98, 0.34, 0);

  /* hood vents + twin stripes over hood and rear deck */
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.34, 0.018, 0.46, 2, 0.008), M.carbon, s * 0.45, 0.958, 1.61, 0.05);
    add(new RoundedBoxGeometry(0.11, 0.022, 1.42, 2, 0.008), M.carbon, s * 0.21, 0.955, 1.38, 0.05);
    add(new RoundedBoxGeometry(0.11, 0.022, 0.82, 2, 0.008), M.carbon, s * 0.21, 0.952, -1.69, -0.028);
  }

  /* big rear wing */
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.075, 0.34, 0.15, 2, 0.025), M.carbon, s * 0.58, 1.05, -1.92);
    add(new RoundedBoxGeometry(0.055, 0.25, 0.5, 2, 0.02), M.carbon, s * 0.93, 1.18, -1.95);
  }
  add(new RoundedBoxGeometry(1.86, 0.07, 0.46, 2, 0.03), M.paint, 0, 1.2, -1.95, -0.13);

  /* exhausts + rear valance */
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.066, 0.075, 0.26, 12), M.chrome, s * 0.4, 0.36, -2.18, Math.PI / 2);
  }
  add(new RoundedBoxGeometry(1.74, 0.24, 0.08, 2, 0.035), M.carbon, 0, 0.58, -2.195);
  for (const fx of [-0.52, -0.18, 0.18, 0.52]) {
    add(new RoundedBoxGeometry(0.055, 0.15, 0.36, 2, 0.02), M.carbon, fx, 0.34, -2.12);
  }
  add(new RoundedBoxGeometry(0.48, 0.145, 0.03, 2, 0.012), M.plate, 0, 0.59, -2.25);

  /* lamps */
  const heads = [-0.61, 0.61];
  for (const s of heads) {
    add(new RoundedBoxGeometry(0.5, 0.16, 0.08, 2, 0.035), M.carbon, s, 0.76, 2.15);
    add(new RoundedBoxGeometry(0.4, 0.095, 0.07, 2, 0.03), M.head, s, 0.78, 2.2);
  }
  add(new RoundedBoxGeometry(1.8, 0.2, 0.07, 2, 0.035), M.carbon, 0, 0.8, -2.165);
  add(new RoundedBoxGeometry(1.68, 0.05, 0.04, 2, 0.018), M.tail, 0, 0.8, -2.225);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.5, 0.115, 0.06, 2, 0.03), M.tail, s * 0.55, 0.8, -2.225);
  }

  return {
    headGlows: [-0.61, 0.61].map((x) => [x, 0.79, 2.25]),
    tailGlows: [-0.56, 0.56].map((x) => [x, 0.8, -2.26]),
    beams: [-0.61, 0.61].map((x) => [x, 0.78, 2.22]),
  };
}

/** STALLION GT — long-hood American muscle coupe. */
function buildMuscle(add, M) {
  /* long body tub + hood + deck */
  add(new RoundedBoxGeometry(1.96, 0.6, 4.62, 4, 0.14), M.paint, 0, 0.64, 0);
  add(new RoundedBoxGeometry(1.86, 0.2, 2.0, 3, 0.09), M.paint, 0, 0.985, 1.28, 0.03);
  add(new RoundedBoxGeometry(1.84, 0.34, 0.4, 3, 0.1), M.paint, 0, 0.72, 2.2);
  add(new RoundedBoxGeometry(1.9, 0.2, 1.2, 3, 0.09), M.paint, 0, 0.98, -1.68, -0.02);

  /* cabin + roof */
  add(taperedCabinGeometry(1.7, 0.52, 1.9, 0.84, 0.5, -0.2), M.glass, 0, 1.2, -0.28);
  add(new RoundedBoxGeometry(1.26, 0.09, 1.12, 3, 0.05), M.paint, 0, 1.48, -0.42);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.07, 0.09, 1.3, 2, 0.03), M.paint, s * 0.72, 1.42, -0.42);
    // mirrors
    add(new RoundedBoxGeometry(0.2, 0.1, 0.16, 2, 0.045), M.paint, s * 1.04, 1.12, 0.5);
    // twin racing stripes over the long hood and roof
    add(new RoundedBoxGeometry(0.17, 0.022, 2.0, 2, 0.008), M.carbon, s * 0.3, 1.095, 1.28, 0.03);
    add(new RoundedBoxGeometry(0.17, 0.022, 1.12, 2, 0.008), M.carbon, s * 0.3, 1.532, -0.42);
    // rocker stripes
    add(new RoundedBoxGeometry(0.03, 0.1, 3.3, 2, 0.012), M.carbon, s * 0.985, 0.76, 0.05);
  }

  /* hood scoop with dark intake slot */
  add(new RoundedBoxGeometry(0.68, 0.14, 1.0, 3, 0.06), M.paint, 0, 1.11, 1.38);
  add(new RoundedBoxGeometry(0.46, 0.06, 0.14, 2, 0.025), M.carbon, 0, 1.18, 1.87, 0.12);

  /* front: grille, brake ducts, splitter, round lamps */
  add(new RoundedBoxGeometry(1.12, 0.26, 0.08, 2, 0.03), M.carbon, 0, 0.72, 2.4);
  add(new RoundedBoxGeometry(1.98, 0.06, 0.46, 2, 0.025), M.carbon, 0, 0.36, 2.24);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.34, 0.12, 0.1, 2, 0.03), M.carbon, s * 0.74, 0.5, 2.36);
    add(new THREE.CylinderGeometry(0.155, 0.155, 0.12, 20), M.carbon, s * 0.67, 0.86, 2.33, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.118, 0.118, 0.07, 20), M.head, s * 0.67, 0.86, 2.385, Math.PI / 2);
  }

  /* rear: black panel with tri-bar lamps, ducktail, diffuser */
  add(new RoundedBoxGeometry(1.88, 0.34, 0.08, 2, 0.03), M.carbon, 0, 0.86, -2.31);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      add(new RoundedBoxGeometry(0.078, 0.19, 0.05, 2, 0.018), M.tail, s * (0.44 + k * 0.135), 0.86, -2.352);
    }
  }
  add(new RoundedBoxGeometry(1.74, 0.06, 0.34, 2, 0.025), M.paint, 0, 1.09, -2.16, -0.24);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.08, 0.12, 0.16, 2, 0.03), M.carbon, s * 0.6, 1.03, -2.14);
    add(new THREE.CylinderGeometry(0.072, 0.084, 0.24, 12), M.chrome, s * 0.45, 0.36, -2.36, Math.PI / 2);
  }
  add(new RoundedBoxGeometry(1.74, 0.22, 0.1, 2, 0.035), M.carbon, 0, 0.4, -2.33);
  add(new RoundedBoxGeometry(0.5, 0.15, 0.03, 2, 0.012), M.plate, 0, 0.62, -2.365);

  return {
    headGlows: [-0.67, 0.67].map((x) => [x, 0.86, 2.44]),
    tailGlows: [-0.56, 0.56].map((x) => [x, 0.86, -2.38]),
    beams: [-0.67, 0.67].map((x) => [x, 0.86, 2.4]),
  };
}

/** COMET RS — German rear-engine sports coupe with a fastback roof. */
function buildCoupe(add, M) {
  /* centre tub, nose, front fender humps */
  add(new RoundedBoxGeometry(1.88, 0.56, 4.2, 4, 0.2), M.paint, 0, 0.6, 0);
  add(new RoundedBoxGeometry(1.7, 0.2, 0.5, 3, 0.1), M.paint, 0, 0.66, 1.98, 0.06);
  add(new RoundedBoxGeometry(1.0, 0.12, 1.3, 3, 0.06), M.paint, 0, 0.86, 1.35, 0.05);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.44, 0.26, 1.55, 3, 0.12), M.paint, s * 0.72, 0.86, 1.22);
    // wide rear haunches
    add(new RoundedBoxGeometry(0.52, 0.32, 1.7, 3, 0.14), M.paint, s * 0.7, 0.86, -1.1);
  }
  add(new RoundedBoxGeometry(1.86, 0.22, 0.86, 3, 0.1), M.paint, 0, 0.88, -1.72, -0.03);

  /* fastback cabin + roof */
  add(taperedCabinGeometry(1.58, 0.56, 2.75, 0.7, 0.36, -0.46), M.glass, 0, 1.08, -0.34);
  add(new RoundedBoxGeometry(1.06, 0.08, 1.25, 3, 0.05), M.paint, 0, 1.385, -0.44);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.07, 0.08, 1.35, 2, 0.03), M.paint, s * 0.6, 1.33, -0.44);
    // mirrors
    add(new RoundedBoxGeometry(0.2, 0.09, 0.15, 2, 0.04), M.paint, s * 1.0, 1.02, 0.5);
  }

  /* iconic round headlamps with chrome rings, angled forward */
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 22), M.carbon, s * 0.7, 0.89, 1.98, Math.PI / 2 - 0.28);
    add(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 22), M.head, s * 0.7, 0.89, 2.045, Math.PI / 2 - 0.28);
    add(new THREE.TorusGeometry(0.15, 0.024, 8, 24), M.chrome, s * 0.7, 0.9, 2.085, -0.28);
  }

  /* full-width tail light bar + whale-tail spoiler */
  add(new RoundedBoxGeometry(1.78, 0.24, 0.08, 2, 0.03), M.carbon, 0, 0.86, -2.1);
  add(new RoundedBoxGeometry(1.62, 0.07, 0.05, 2, 0.02), M.tail, 0, 0.86, -2.15);
  add(new RoundedBoxGeometry(1.66, 0.07, 0.46, 3, 0.03), M.paint, 0, 1.02, -1.96, -0.16);
  add(new RoundedBoxGeometry(1.66, 0.035, 0.12, 2, 0.012), M.carbon, 0, 1.075, -2.16, -0.16);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.09, 0.16, 0.16, 2, 0.03), M.carbon, s * 0.55, 0.94, -1.93);
    // front bumper intakes + round exhausts
    add(new RoundedBoxGeometry(0.36, 0.14, 0.08, 2, 0.03), M.carbon, s * 0.66, 0.52, 2.16);
    add(new THREE.CylinderGeometry(0.06, 0.07, 0.24, 12), M.chrome, s * 0.36, 0.38, -2.12, Math.PI / 2);
  }
  add(new RoundedBoxGeometry(1.86, 0.07, 0.4, 2, 0.03), M.carbon, 0, 0.34, 2.08);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.1, 0.14, 2.0, 2, 0.04), M.carbon, s * 0.95, 0.35, 0);
  }
  add(new RoundedBoxGeometry(0.46, 0.14, 0.03, 2, 0.012), M.plate, 0, 0.6, -2.16);

  return {
    headGlows: [-0.7, 0.7].map((x) => [x, 0.9, 2.13]),
    tailGlows: [-0.5, 0.5].map((x) => [x, 0.86, -2.19]),
    beams: [-0.7, 0.7].map((x) => [x, 0.89, 2.1]),
  };
}

/** SAKURA SIX — boxy Japanese street tuner with a big GT wing. */
function buildJapan(add, M) {
  /* boxy body, hood, trunk, bumpers */
  add(new RoundedBoxGeometry(1.9, 0.56, 4.46, 4, 0.12), M.paint, 0, 0.62, 0);
  add(new RoundedBoxGeometry(1.82, 0.16, 1.5, 3, 0.07), M.paint, 0, 0.93, 1.38, 0.02);
  add(new RoundedBoxGeometry(1.86, 0.14, 1.0, 3, 0.06), M.paint, 0, 0.92, -1.68, -0.02);
  add(new RoundedBoxGeometry(1.88, 0.3, 0.4, 3, 0.08), M.paint, 0, 0.72, 2.1);

  /* cabin + roof rails */
  add(taperedCabinGeometry(1.68, 0.58, 2.05, 0.86, 0.68, -0.08), M.glass, 0, 1.16, -0.28);
  add(new RoundedBoxGeometry(1.3, 0.09, 1.32, 3, 0.05), M.paint, 0, 1.47, -0.34);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.075, 0.09, 1.42, 2, 0.03), M.paint, s * 0.67, 1.41, -0.34);
    // mirrors
    add(new RoundedBoxGeometry(0.2, 0.1, 0.16, 2, 0.045), M.paint, s * 1.02, 1.08, 0.42);
    // hood vents + fender vents
    add(new RoundedBoxGeometry(0.28, 0.025, 0.36, 2, 0.008), M.carbon, s * 0.46, 1.018, 1.44, 0.02);
    add(new RoundedBoxGeometry(0.03, 0.11, 0.26, 2, 0.012), M.carbon, s * 0.955, 0.8, 0.95);
  }

  /* hood bulge */
  add(new RoundedBoxGeometry(0.5, 0.07, 0.85, 3, 0.03), M.paint, 0, 1.025, 1.3);

  /* front: rectangular headlamps, grille, splitter, intakes */
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.52, 0.17, 0.08, 2, 0.035), M.carbon, s * 0.62, 0.82, 2.27);
    add(new RoundedBoxGeometry(0.42, 0.1, 0.06, 2, 0.028), M.head, s * 0.62, 0.82, 2.31);
    add(new RoundedBoxGeometry(0.34, 0.16, 0.08, 2, 0.03), M.carbon, s * 0.72, 0.54, 2.28);
    add(new RoundedBoxGeometry(0.1, 0.15, 2.3, 2, 0.045), M.carbon, s * 0.96, 0.34, 0);
  }
  add(new RoundedBoxGeometry(0.5, 0.13, 0.06, 2, 0.025), M.carbon, 0, 0.8, 2.3);
  add(new RoundedBoxGeometry(1.94, 0.06, 0.44, 2, 0.025), M.carbon, 0, 0.35, 2.16);

  /* rear: black panel with four round tail lamps */
  add(new RoundedBoxGeometry(1.86, 0.24, 0.07, 2, 0.03), M.carbon, 0, 0.84, -2.21);
  for (const s of [-1, 1]) {
    for (const k of [0.42, 0.68]) {
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 18), M.tail, s * k, 0.84, -2.255, Math.PI / 2);
    }
  }

  /* big GT wing */
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.07, 0.44, 0.14, 2, 0.025), M.carbon, s * 0.6, 1.13, -1.95);
    add(new RoundedBoxGeometry(0.05, 0.28, 0.54, 2, 0.02), M.carbon, s * 0.94, 1.34, -2.0, -0.1);
  }
  add(new RoundedBoxGeometry(1.92, 0.06, 0.44, 2, 0.025), M.paint, 0, 1.36, -2.0, -0.1);

  /* diffuser, single big exhaust, plate */
  add(new RoundedBoxGeometry(1.74, 0.22, 0.1, 2, 0.035), M.carbon, 0, 0.4, -2.22);
  add(new THREE.CylinderGeometry(0.09, 0.1, 0.26, 14), M.chrome, -0.5, 0.36, -2.27, Math.PI / 2);
  add(new RoundedBoxGeometry(0.5, 0.15, 0.03, 2, 0.012), M.plate, 0, 0.62, -2.27);

  return {
    headGlows: [-0.62, 0.62].map((x) => [x, 0.82, 2.35]),
    tailGlows: [-0.55, 0.55].map((x) => [x, 0.84, -2.31]),
    beams: [-0.62, 0.62].map((x) => [x, 0.82, 2.33]),
  };
}

const BODIES = {
  wedge: { wheelZ: 1.39, wheelX: 0.99, build: buildWedge },
  muscle: { wheelZ: 1.5, wheelX: 1.0, build: buildMuscle },
  coupe: { wheelZ: 1.32, wheelX: 0.95, build: buildCoupe },
  japan: { wheelZ: 1.38, wheelX: 0.98, build: buildJapan },
};

/* ------------------------------------------------------------------ */
/*  Car factory                                                        */
/* ------------------------------------------------------------------ */

/**
 * A full 3D race car. The paint uses procedural PBR maps:
 * albedo + roughness + metalness + normal (wear, scratches, clear coat).
 * `spec` comes from cars.js and picks the body shape, paint set and stats.
 */
export function createCar({
  spec,
  paints,
  envMap,
  glowTex,
  shadowTex,
  poolTex,
  rimColor = 0xd0d8e8,
  name = 'car',
}) {
  const root = new THREE.Group();
  root.name = name;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyKey = spec && BODIES[spec.body] ? spec.body : 'wedge';
  const cfg = BODIES[bodyKey];
  const wheelR = (spec && spec.wheelRadius) || 0.36;

  /* ---------------- materials ---------------------------------- */
  const paintMat = new THREE.MeshStandardMaterial({
    map: paints.map,
    roughnessMap: paints.roughnessMap,
    metalnessMap: paints.metalnessMap,
    normalMap: paints.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 1.0,
    metalness: 1.0,
    envMap,
    envMapIntensity: 0.8,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d13,
    roughness: 0.42,
    metalness: 0.62,
    envMap,
    envMapIntensity: 0.8,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x05080f,
    roughness: 0.06,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMap,
    envMapIntensity: 1.25,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.24,
    metalness: 1.0,
    envMap,
    envMapIntensity: 1.15,
  });

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0b0f, roughness: 0.93, metalness: 0.0 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7a151d, roughness: 0.5, metalness: 0.4 });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x39404e,
    roughness: 0.34,
    metalness: 0.9,
    envMap,
    envMapIntensity: 0.85,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b5,
    roughness: 0.22,
    metalness: 1.0,
    envMap,
    envMapIntensity: 1.1,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d5c6, roughness: 0.55, metalness: 0.15 });

  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.4, 3.1, 2.6) });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 0.18, 0.12) });

  const M = {
    paint: paintMat,
    carbon: carbonMat,
    glass: glassMat,
    rim: rimMat,
    tire: tireMat,
    brake: brakeMat,
    disc: discMat,
    chrome: chromeMat,
    head: headMat,
    tail: tailMat,
    plate: plateMat,
  };

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    bodyGroup.add(mesh);
    return mesh;
  };

  /* ---------------- body shell --------------------------------- */
  const lamps = cfg.build(add, M);

  /* ---------------- wheels ------------------------------------- */
  const wheels = [];
  const corners = [
    { x: cfg.wheelX, z: cfg.wheelZ, front: true, side: 1 },
    { x: -cfg.wheelX, z: cfg.wheelZ, front: true, side: -1 },
    { x: cfg.wheelX, z: -cfg.wheelZ, front: false, side: 1 },
    { x: -cfg.wheelX, z: -cfg.wheelZ, front: false, side: -1 },
  ];
  for (const c of corners) {
    const w = makeWheel(rimMat, tireMat, brakeMat, discMat, c.side, wheelR);
    w.pivot.position.set(c.x, wheelR, c.z);
    w.front = c.front;
    root.add(w.pivot);
    wheels.push(w);
  }

  /* ---------------- soft shadow + light pools ------------------ */
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.9, 6.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
    })
  );
  shadow.position.y = 0.048;
  shadow.renderOrder = 4;
  root.add(shadow);

  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(6.0, 12.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: new THREE.Color().setRGB(0.92, 0.76, 0.52),
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  pool.position.set(0, 0.06, 8.2);
  pool.renderOrder = 5;
  root.add(pool);

  /* ---------------- volumetric headlight beams ----------------- */
  const beamMat = createBeamMaterial(new THREE.Color().setRGB(1.0, 0.85, 0.64), {
    intensity: 0.18,
    opacity: 1.0,
  });
  const beamGeo = makeBeamGeometry(15.0, 1.9, 'forward', 0.062);
  for (const [bx, by, bz] of lamps.beams) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, by, bz);
    beam.renderOrder = 3;
    bodyGroup.add(beam);
  }

  /* ---------------- glow sprites ------------------------------- */
  const makeGlow = (color, scale, opacity) => {
    const m = new THREE.SpriteMaterial({
      map: glowTex,
      color,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(m);
    sp.scale.setScalar(scale);
    sp.renderOrder = 6;
    return sp;
  };
  const headGlowColor = new THREE.Color().setRGB(1.6, 1.35, 0.9);
  for (const [gx, gy, gz] of lamps.headGlows) {
    const g = makeGlow(headGlowColor, 0.95, 0.6);
    g.position.set(gx, gy, gz);
    bodyGroup.add(g);
  }
  const tailGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color().setRGB(1.5, 0.1, 0.07),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
    toneMapped: false,
  });
  for (const [gx, gy, gz] of lamps.tailGlows) {
    const g = new THREE.Sprite(tailGlowMat);
    g.scale.setScalar(1.15);
    g.position.set(gx, gy, gz);
    g.renderOrder = 6;
    bodyGroup.add(g);
  }

  /* ---------------- animation state ---------------------------- */
  let spinAngle = 0;
  let roll = 0;
  let pitch = 0;
  let brakeLevel = 0;

  function update(dt, state, time, wetness) {
    const speed = state.speed || 0;
    const steer = state.steer || 0;
    const throttle = state.throttle || 0;
    const braking = state.braking || 0;

    spinAngle += (speed / wheelR) * dt;
    for (const w of wheels) {
      w.spin.rotation.x = spinAngle;
      if (w.front) w.pivot.rotation.y = steer;
    }

    // steer > 0 turns left, so the body leans right (outward) in a left turn
    const rollTarget = steer * Math.min(1, Math.abs(speed) / 52) * 0.06;
    const pitchTarget = -throttle * 0.016 + braking * 0.03;
    const k = 1 - Math.exp(-dt * 7);
    roll += (rollTarget - roll) * k;
    pitch += (pitchTarget - pitch) * k;
    bodyGroup.rotation.z = roll;
    bodyGroup.rotation.x = pitch;

    const bk = 1 - Math.exp(-dt * 14);
    brakeLevel += (Math.min(1, braking) - brakeLevel) * bk;
    tailMat.color.setRGB(2.2 + 3.2 * brakeLevel, 0.18 + 0.45 * brakeLevel, 0.12 + 0.24 * brakeLevel);
    tailGlowMat.color.setRGB(1.5 + 2.4 * brakeLevel, 0.1 + 0.28 * brakeLevel, 0.07 + 0.16 * brakeLevel);

    beamMat.uniforms.uTime.value = time;
    beamMat.uniforms.uWetness.value = wetness;
  }

  return { root, bodyGroup, wheels, beamMat, tailMat, tailGlowMat, update, spec, bodyKey };
}

export { makeWheel };
