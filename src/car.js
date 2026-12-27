import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeBeamGeometry, createBeamMaterial } from './effects.js';

const WHEEL_RADIUS = 0.36;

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

function makeWheel(rimMat, tireMat, brakeMat, discMat, side) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const width = 0.3;
  const half = width / 2;
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, width, 28, 1), tireMat);
  tire.rotation.z = Math.PI / 2;
  spin.add(tire);

  // five-spoke alloys on both faces, with a visible brake disc behind
  const ringGeo = new THREE.TorusGeometry(0.228, 0.022, 8, 26);
  const discGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.018, 22);
  const spokeGeo = new THREE.BoxGeometry(0.034, 0.2, 0.058);
  for (const face of [-1, 1]) {
    const xFace = face * (half + 0.002);

    const ring = new THREE.Mesh(ringGeo, rimMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = xFace + face * 0.012;
    spin.add(ring);

    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = xFace + face * 0.004;
    spin.add(disc);

    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      const a = (k / 5) * Math.PI * 2;
      spoke.position.set(xFace + face * 0.026, Math.cos(a) * 0.108, Math.sin(a) * 0.108);
      spoke.rotation.x = a;
      spin.add(spoke);
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.032, 16), rimMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = xFace + face * 0.03;
    spin.add(hub);
  }

  // red brake caliper peeking through the spokes
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.16, 0.065), brakeMat);
  caliper.position.set(side * (half + 0.016), 0.03, -0.13);
  spin.add(caliper);

  return { pivot, spin };
}

/**
 * A full 3D race car. The paint uses procedural PBR maps:
 * albedo + roughness + metalness + normal (rust, scratches, clear coat).
 */
export function createCar({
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

  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.4, 3.1, 2.6) });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 0.18, 0.12) });

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = bodyGroup) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  /* ---------------- body shell --------------------------------- */
  add(new RoundedBoxGeometry(1.94, 0.5, 4.34, 4, 0.18), paintMat, 0, 0.58, 0);
  // hood (front slopes down a little)
  add(new RoundedBoxGeometry(1.8, 0.24, 1.5, 3, 0.12), paintMat, 0, 0.81, 1.34, 0.05);
  // rear deck (short enough to show the rear glass)
  add(new RoundedBoxGeometry(1.86, 0.23, 0.9, 3, 0.11), paintMat, 0, 0.82, -1.69, -0.028);
  // aggressive front nose
  add(new RoundedBoxGeometry(1.76, 0.2, 0.52, 3, 0.09), paintMat, 0, 0.67, 2.02, 0.08);

  // cabin glass + painted roof
  add(taperedCabinGeometry(1.66, 0.53, 2.15, 0.78, 0.62, -0.14), glassMat, 0, 1.02, -0.28);
  add(new RoundedBoxGeometry(1.16, 0.09, 1.22, 3, 0.055), paintMat, 0, 1.295, -0.42);
  // roof rails
  add(new RoundedBoxGeometry(0.075, 0.08, 1.3, 2, 0.03), paintMat, 0.665, 1.245, -0.42);
  add(new RoundedBoxGeometry(0.075, 0.08, 1.3, 2, 0.03), paintMat, -0.665, 1.245, -0.42);

  // mirrors
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.2, 0.1, 0.16, 2, 0.045), paintMat, s * 1.03, 0.97, 0.34);
    add(new RoundedBoxGeometry(0.14, 0.05, 0.08, 2, 0.02), carbonMat, s * 0.94, 0.945, 0.34);
  }

  // front splitter, side skirts, diffuser
  add(new RoundedBoxGeometry(2.02, 0.05, 0.5, 2, 0.025), carbonMat, 0, 0.32, 2.1);
  add(new RoundedBoxGeometry(1.9, 0.1, 0.22, 2, 0.04), carbonMat, 0, 0.4, 2.2);
  add(new RoundedBoxGeometry(1.96, 0.07, 0.44, 2, 0.03), carbonMat, 0, 0.37, -2.12);
  add(new RoundedBoxGeometry(0.12, 0.16, 2.58, 2, 0.045), carbonMat, 0.98, 0.34, 0, 0, 0, 0);
  add(new RoundedBoxGeometry(0.12, 0.16, 2.58, 2, 0.045), carbonMat, -0.98, 0.34, 0, 0, 0, 0);

  // hood vents + racing stripes
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.34, 0.018, 0.46, 2, 0.008), carbonMat, s * 0.45, 0.958, 1.61, 0.05);
    add(new RoundedBoxGeometry(0.11, 0.022, 1.42, 2, 0.008), carbonMat, s * 0.21, 0.955, 1.38, 0.05);
  }
  // rear deck stripes
  add(new RoundedBoxGeometry(0.11, 0.022, 0.82, 2, 0.008), carbonMat, 0.21, 0.952, -1.69, -0.028);
  add(new RoundedBoxGeometry(0.11, 0.022, 0.82, 2, 0.008), carbonMat, -0.21, 0.952, -1.69, -0.028);

  // rear wing
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.075, 0.34, 0.15, 2, 0.025), carbonMat, s * 0.58, 1.05, -1.92);
    add(new RoundedBoxGeometry(0.055, 0.25, 0.5, 2, 0.02), carbonMat, s * 0.93, 1.18, -1.95);
  }
  add(new RoundedBoxGeometry(1.86, 0.07, 0.46, 2, 0.03), paintMat, 0, 1.2, -1.95, -0.13);

  // exhausts + rear valance
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.066, 0.075, 0.26, 12), chromeMat, s * 0.4, 0.36, -2.18, Math.PI / 2);
  }
  add(new RoundedBoxGeometry(1.74, 0.24, 0.08, 2, 0.035), carbonMat, 0, 0.58, -2.195);
  for (const fx of [-0.52, -0.18, 0.18, 0.52]) {
    add(new RoundedBoxGeometry(0.055, 0.15, 0.36, 2, 0.02), carbonMat, fx, 0.34, -2.12);
  }
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d5c6, roughness: 0.55, metalness: 0.15 });
  add(new RoundedBoxGeometry(0.48, 0.145, 0.03, 2, 0.012), plateMat, 0, 0.59, -2.25);

  /* ---------------- lamps -------------------------------------- */
  const headOffsets = [-0.61, 0.61];
  for (const s of headOffsets) {
    add(new RoundedBoxGeometry(0.5, 0.16, 0.08, 2, 0.035), carbonMat, s, 0.76, 2.15);
    add(new RoundedBoxGeometry(0.4, 0.095, 0.07, 2, 0.03), headMat, s, 0.78, 2.2);
  }
  // dark housing so the red tail lamps read clearly
  add(new RoundedBoxGeometry(1.8, 0.2, 0.07, 2, 0.035), carbonMat, 0, 0.8, -2.165);
  // full-width tail bar + blocks
  add(new RoundedBoxGeometry(1.68, 0.05, 0.04, 2, 0.018), tailMat, 0, 0.8, -2.225);
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.5, 0.115, 0.06, 2, 0.03), tailMat, s * 0.55, 0.8, -2.225);
  }

  /* ---------------- wheels ------------------------------------- */
  const wheels = [];
  const axleZ = 1.39;
  const axleX = 0.99;
  const corners = [
    { x: axleX, z: axleZ, front: true, side: 1 },
    { x: -axleX, z: axleZ, front: true, side: -1 },
    { x: axleX, z: -axleZ, front: false, side: 1 },
    { x: -axleX, z: -axleZ, front: false, side: -1 },
  ];
  for (const c of corners) {
    const w = makeWheel(rimMat, tireMat, brakeMat, discMat, c.side);
    w.pivot.position.set(c.x, WHEEL_RADIUS, c.z);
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
  for (const s of headOffsets) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(s, 0.78, 2.22);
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
  for (const s of headOffsets) {
    const g = makeGlow(headGlowColor, 0.95, 0.6);
    g.position.set(s, 0.79, 2.25);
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
  for (const s of [-0.56, 0.56]) {
    const g = new THREE.Sprite(tailGlowMat);
    g.scale.setScalar(1.15);
    g.position.set(s, 0.8, -2.26);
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

    spinAngle += (speed / WHEEL_RADIUS) * dt;
    for (const w of wheels) {
      w.spin.rotation.x = spinAngle;
      if (w.front) w.pivot.rotation.y = steer;
    }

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

  return { root, bodyGroup, wheels, beamMat, tailMat, tailGlowMat, update };
}

export { WHEEL_RADIUS };
