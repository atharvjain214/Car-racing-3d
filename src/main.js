import * as THREE from 'three';
import './style.css';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { Track, ROAD_HALF, ROAD_Y } from './track.js';
import { buildCity } from './city.js';
import { createCar } from './car.js';
import { GradeShader, createRain } from './effects.js';
import {
  makeAsphaltTextures,
  makeNoiseTexture,
  makeCarPaintTextures,
  makeGlowTexture,
  makeShadowTexture,
  makeHeadlightPoolTexture,
} from './textures.js';

/* ------------------------------------------------------------------ */
/*  Constants + helpers                                                */
/* ------------------------------------------------------------------ */

const TOTAL_LAPS = 3;
const MAX_SPEED = 62.0;
const ENGINE_ACCEL = 23.5;
const BEST_KEY = 'midnight-mile-best-lap';
const ARC_START = -132;
const ARC_END = 132;
const GEAR_TOPS = [30, 58, 92, 130, 170, 250];
const CONTROL_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const SPEEDO_MAX = 260;

const clamp = THREE.MathUtils.clamp;
const $ = (id) => document.getElementById(id);

function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const c = Math.floor((t * 100) % 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

function loadBestLap() {
  try {
    const v = parseFloat(localStorage.getItem(BEST_KEY));
    if (Number.isFinite(v) && v > 8 && v < 900) return v;
  } catch {
    /* storage can be blocked in private windows */
  }
  return null;
}

function saveBestLap(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    /* ignore */
  }
}

const dom = {
  stage: $('stage'),
  hud: $('hud'),
  intro: $('intro'),
  introBest: $('intro-best'),
  startBtn: $('start-btn'),
  pauseOverlay: $('pause-overlay'),
  resumeBtn: $('resume-btn'),
  restartBtn: $('restart-btn'),
  finishOverlay: $('finish-overlay'),
  againBtn: $('again-btn'),
  finishTitle: $('finish-title'),
  finishCopy: $('finish-copy'),
  finishPosition: $('finish-position'),
  finishTotal: $('finish-total'),
  finishBest: $('finish-best'),
  finishTop: $('finish-top'),
  loading: $('loading'),
  rainToggle: $('rain-toggle'),
  gradeToggle: $('grade-toggle'),
  pauseBtn: $('pause-btn'),
  toast: $('toast'),
  countdown: $('countdown'),
  wrongWay: $('wrong-way'),
  lapCurrent: $('lap-current'),
  posCurrent: $('pos-current'),
  posSuffix: $('pos-suffix'),
  raceTime: $('race-time'),
  bestLap: $('best-lap'),
  speedValue: $('speed-value'),
  gearValue: $('gear-value'),
  rpmValue: $('rpm-value'),
  speedArc: $('speed-arc'),
  speedArcBg: $('speed-arc-bg'),
  speedTicks: $('speed-ticks'),
  needle: $('needle'),
};

/* ------------------------------------------------------------------ */
/*  Renderer, scene, city, cars, post processing                       */
/* ------------------------------------------------------------------ */

let W = window.innerWidth;
let H = window.innerHeight;
const PIXEL_RATIO = Math.min(window.devicePixelRatio || 1, 1.6);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(PIXEL_RATIO);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x03040c, 1);
renderer.domElement.setAttribute('tabindex', '0');
dom.stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 1400);
camera.position.set(40, 4, 116);

const track = new Track();

const asphalt = makeAsphaltTextures(31);
const noiseMap = makeNoiseTexture(77);
noiseMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const glowTex = makeGlowTexture();
const shadowTex = makeShadowTexture();
const poolTex = makeHeadlightPoolTexture();

function reflectionSize(w, h) {
  return [
    Math.min(1600, Math.max(256, Math.round(w * PIXEL_RATIO * 0.72))),
    Math.min(1000, Math.max(144, Math.round(h * PIXEL_RATIO * 0.72))),
  ];
}

const [initReflW, initReflH] = reflectionSize(W, H);
const city = buildCity(scene, renderer, track, { asphaltMap: asphalt.map, noiseMap }, [initReflW, initReflH]);

// Soft studio environment only for the glossy car paint / chrome / glass.
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const playerPaints = makeCarPaintTextures('#b52b18', 5);
const rivalPaints = makeCarPaintTextures('#137fd0', 21);
for (const set of [playerPaints, rivalPaints]) {
  for (const t of Object.values(set)) t.anisotropy = maxAniso;
}

const playerCar = createCar({
  paints: playerPaints,
  envMap: envTex,
  glowTex,
  shadowTex,
  poolTex,
  rimColor: 0xffc98a,
  name: 'player-car',
});
const rivalCar = createCar({
  paints: rivalPaints,
  envMap: envTex,
  glowTex,
  shadowTex,
  poolTex,
  rimColor: 0xa9ceff,
  name: 'rival-car',
});
scene.add(playerCar.root, rivalCar.root);

const rain = createRain(2800);
rain.uniforms.uPixelRatio.value = PIXEL_RATIO;
scene.add(rain.points);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(PIXEL_RATIO);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.46, 0.62, 0.62);
composer.addPass(bloomPass);

const gradePass = new ShaderPass(GradeShader);
composer.addPass(gradePass);

/* ------------------------------------------------------------------ */
/*  Speedometer dial construction                                      */
/* ------------------------------------------------------------------ */

function polar(angleDeg, radius) {
  const a = (angleDeg * Math.PI) / 180;
  return [130 + Math.sin(a) * radius, 130 - Math.cos(a) * radius];
}

function arcPath(radius) {
  const [sx, sy] = polar(ARC_START, radius);
  const [ex, ey] = polar(ARC_END, radius);
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius} ${radius} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

let arcLength = 0;

function buildSpeedometer() {
  const d = arcPath(111);
  dom.speedArcBg.setAttribute('d', d);
  dom.speedArc.setAttribute('d', d);
  dom.speedArcBg.style.strokeDasharray = 'none';
  arcLength = dom.speedArc.getTotalLength();
  dom.speedArc.style.strokeDasharray = `${arcLength}`;
  dom.speedArc.style.strokeDashoffset = `${arcLength}`;

  const ns = 'http://www.w3.org/2000/svg';
  for (let v = 0; v <= SPEEDO_MAX; v += 10) {
    const ang = ARC_START + (v / SPEEDO_MAX) * (ARC_END - ARC_START);
    const major = v % 20 === 0;
    const [x1, y1] = polar(ang, major ? 107 : 103.5);
    const [x2, y2] = polar(ang, major ? 95 : 99.5);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x1.toFixed(2));
    line.setAttribute('y1', y1.toFixed(2));
    line.setAttribute('x2', x2.toFixed(2));
    line.setAttribute('y2', y2.toFixed(2));
    line.setAttribute('class', major ? 'tick-major' : 'tick-minor');
    dom.speedTicks.appendChild(line);

    if (major) {
      const [lx, ly] = polar(ang, 81);
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('x', lx.toFixed(2));
      text.setAttribute('y', ly.toFixed(2));
      text.setAttribute('class', v >= 220 ? 'tick-label red' : 'tick-label');
      text.textContent = String(v);
      dom.speedTicks.appendChild(text);
    }
  }
  dom.needle.setAttribute('transform', `rotate(${ARC_START} 130 130)`);
}

buildSpeedometer();

/* ------------------------------------------------------------------ */
/*  Race state                                                         */
/* ------------------------------------------------------------------ */

const state = {
  mode: 'intro',
  pausedFrom: null,
  countdown: 3,
  countdownShown: 3,
  countdownHideAt: 0,
  raceTime: 0,
  position: 2,
  finalPosition: 1,
  bestLap: loadBestLap(),
  wetOn: true,
  wetTarget: 1,
  wet: 1,
  gradeOn: true,
  gradeTarget: 1,
  grade: 1,
  displaySpeed: 0,
  topSpeed: 0,
  toastUntil: 0,
  finishRevealAt: 0,
  finishShown: false,
  now: performance.now() / 1000,
};

function makeRacer(root) {
  return {
    root,
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    vLong: 0,
    vLat: 0,
    speed: 0,
    s: 0,
    lateral: 0,
    baseLane: 0,
    nearest: null,
    prevIndex: 0,
    lapsDone: 0,
    finished: false,
    finishTime: null,
    lapStartTime: 0,
    lastLap: null,
    bestLapThisRace: null,
    topSpeed: 0,
    wrongWayTime: 0,
    blockedTimer: 0,
    steerInput: 0,
    steerVisual: 0,
    throttleVis: 0,
    brakeVis: 0,
  };
}

const player = makeRacer(playerCar.root);
const rival = makeRacer(rivalCar.root);
state.player = player;
state.rival = rival;

/* ------------------------------------------------------------------ */
/*  Input                                                              */
/* ------------------------------------------------------------------ */

const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false, drift: false };

function readInput() {
  return {
    throttle: keys.has('KeyW') || keys.has('ArrowUp') || touch.gas ? 1 : 0,
    brake: keys.has('KeyS') || keys.has('ArrowDown') || touch.brake ? 1 : 0,
    steer:
      (keys.has('KeyD') || keys.has('ArrowRight') || touch.right ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') || touch.left ? 1 : 0),
    handbrake: keys.has('Space') || touch.drift,
  };
}

function resetTouch() {
  for (const k of Object.keys(touch)) touch[k] = false;
  document.querySelectorAll('.touch-btn.pressed').forEach((b) => b.classList.remove('pressed'));
}

document.querySelectorAll('.touch-btn').forEach((btn) => {
  const action = btn.dataset.action;
  const set = (on, e) => {
    if (e && e.cancelable) e.preventDefault();
    touch[action] = on;
    btn.classList.toggle('pressed', on);
  };
  btn.addEventListener('pointerdown', (e) => {
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* not fatal */
    }
    set(true, e);
  });
  btn.addEventListener('pointerup', (e) => set(false, e));
  btn.addEventListener('pointercancel', (e) => set(false, e));
  btn.addEventListener('lostpointercapture', () => set(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
});

/* ------------------------------------------------------------------ */
/*  HUD / overlays                                                     */
/* ------------------------------------------------------------------ */

function setText(el, value) {
  if (el && el.__last !== value) {
    el.textContent = value;
    el.__last = value;
  }
}

function setOverlay(el, show) {
  el.classList.toggle('hidden', !show);
}

function showToast(text, duration = 2.6) {
  dom.toast.textContent = text;
  dom.toast.classList.add('show');
  state.toastUntil = state.now + duration;
}

function hideToast() {
  dom.toast.classList.remove('show');
  state.toastUntil = 0;
}

function setCountdown(text, go, now) {
  dom.countdown.textContent = text;
  dom.countdown.classList.remove('show');
  void dom.countdown.offsetWidth;
  dom.countdown.classList.toggle('go', Boolean(go));
  dom.countdown.classList.add('show');
  state.countdownHideAt = go ? now + 0.95 : 0;
}

function hideCountdown() {
  dom.countdown.classList.remove('show');
  state.countdownHideAt = 0;
}

function updateBestLapText() {
  const txt = fmtTime(state.bestLap);
  setText(dom.bestLap, txt);
  setText(dom.introBest, txt);
}

function setRain(on, announce = true) {
  state.wetOn = on;
  state.wetTarget = on ? 1 : 0;
  dom.rainToggle.classList.toggle('active', on);
  dom.rainToggle.setAttribute('aria-pressed', String(on));
  if (announce) showToast(on ? 'RAIN ON · MIRROR TARMAC ACTIVE' : 'RAIN OFF · DRY TARMAC', 2.2);
}

function setGrade(on, announce = true) {
  state.gradeOn = on;
  state.gradeTarget = on ? 1 : 0;
  dom.gradeToggle.classList.toggle('active', on);
  dom.gradeToggle.setAttribute('aria-pressed', String(on));
  if (announce) showToast(on ? 'MOVIE GRADE ON' : 'COLOR GRADE NEUTRAL', 2.0);
}

function setHudActive(on) {
  dom.hud.classList.toggle('active', on);
}

function updateHud(dt) {
  const p = player;
  const racingLike = state.mode === 'racing' || state.mode === 'paused';
  const targetSpeed = racingLike ? Math.abs(p.vLong) * 3.6 : 0;
  const sdt = Math.max(dt, 0.0001);
  state.displaySpeed += (targetSpeed - state.displaySpeed) * (1 - Math.exp(-sdt * 10));

  const sv = clamp(state.displaySpeed, 0, SPEEDO_MAX);
  const frac = sv / SPEEDO_MAX;
  const angle = ARC_START + (ARC_END - ARC_START) * frac;
  dom.needle.setAttribute('transform', `rotate(${angle.toFixed(2)} 130 130)`);
  dom.speedArc.style.strokeDashoffset = `${arcLength * (1 - frac)}`;
  dom.speedArc.style.opacity = frac < 0.004 ? '0' : '1';

  setText(dom.speedValue, String(Math.round(sv)).padStart(3, '0'));

  // gear + rpm readout
  let gear = 'N';
  let rpm = 0.9;
  if (racingLike) {
    const kmh = Math.abs(p.vLong) * 3.6;
    if (kmh > 1.0) {
      if (p.vLong < -0.3) {
        gear = 'R';
        rpm = 1.2 + Math.min(1, kmh / 45) * 3.2;
      } else {
        let g = 1;
        while (g < 6 && kmh > GEAR_TOPS[g - 1]) g++;
        const lower = g === 1 ? 0 : GEAR_TOPS[g - 2];
        const gf = clamp((kmh - lower) / (GEAR_TOPS[g - 1] - lower), 0, 1);
        rpm = 1.8 + gf * 5.2;
        gear = String(g);
      }
    }
  }
  setText(dom.gearValue, gear);
  setText(dom.rpmValue, rpm.toFixed(1));

  // race numbers
  const lapNow = state.mode === 'intro' || state.mode === 'countdown' ? 1 : Math.min(p.lapsDone + 1, TOTAL_LAPS);
  setText(dom.lapCurrent, String(lapNow));

  const pos = state.mode === 'finished' ? state.finalPosition : state.mode === 'intro' || state.mode === 'countdown' ? 2 : state.position;
  setText(dom.posCurrent, String(pos));
  setText(dom.posSuffix, pos === 1 ? 'st' : 'nd');

  const timeShown = state.mode === 'intro' || state.mode === 'countdown' ? 0 : state.raceTime;
  setText(dom.raceTime, fmtTime(timeShown));
  setText(dom.bestLap, fmtTime(state.bestLap));
}

/* ------------------------------------------------------------------ */
/*  Camera                                                             */
/* ------------------------------------------------------------------ */

const cam = {
  pos: new THREE.Vector3(),
  look: new THREE.Vector3(),
  fov: 60,
};
let introOffset = false;

function applyIntroProjection() {
  camera.fov = 42;
  camera.aspect = W / H;
  if (W >= 960 && H >= 560) {
    // Shift the hero car to the right so the intro copy has clean space.
    const shift = W >= 1280 ? 0.15 : 0.2;
    camera.setViewOffset(W, H, -Math.round(W * shift), 0, W, H);
    camera.fov = 42;
    camera.updateProjectionMatrix();
    introOffset = true;
  } else {
    if (introOffset) {
      camera.clearViewOffset();
      introOffset = false;
    }
    camera.updateProjectionMatrix();
  }
}

function clearIntroProjection() {
  if (introOffset) {
    camera.clearViewOffset();
    introOffset = false;
  }
}

function updateIntroCamera(time) {
  const a = time * 0.105 + 0.58;
  const r = 8.2;
  const px = player.x;
  const pz = player.z;
  camera.position.set(
    px + Math.cos(a) * r,
    ROAD_Y + 2.0 + Math.sin(time * 0.27) * 0.3,
    pz + Math.sin(a) * r
  );
  camera.lookAt(px + 0.5, ROAD_Y + 0.72, pz + 0.08);
}

/** Keep the chase camera inside the street canyon so buildings never block it. */
function keepCameraOnRoad(pos) {
  const nd = track.nearest(pos.x, pos.z);
  const limit = ROAD_HALF - 0.55;
  if (Math.abs(nd.lateral) > limit) {
    const corr = Math.sign(nd.lateral) * limit - nd.lateral;
    pos.x += nd.normal.x * corr;
    pos.z += nd.normal.z * corr;
  }
}

function desiredChase(outPos, outLook) {
  const p = player;
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  const speedNorm = clamp(Math.abs(p.vLong) / MAX_SPEED, 0, 1);
  const back = 8.1 + speedNorm * 1.7;
  const height = 3.15 + speedNorm * 0.4;
  const side = p.steerVisual * 0.6;
  outPos.set(p.x - fx * back + rx * side, ROAD_Y + height, p.z - fz * back + rz * side);
  keepCameraOnRoad(outPos);
  outLook.set(p.x + fx * (5.2 + speedNorm * 5.0), ROAD_Y + 0.98, p.z + fz * (5.2 + speedNorm * 5.0));
}

function snapChaseCamera() {
  const dp = new THREE.Vector3();
  const dl = new THREE.Vector3();
  desiredChase(dp, dl);
  cam.pos.copy(dp);
  cam.look.copy(dl);
  cam.fov = 60;
  camera.position.copy(dp);
  camera.fov = 60;
  camera.lookAt(dl);
  camera.updateProjectionMatrix();
}

function updateChaseCamera(dt) {
  const dp = new THREE.Vector3();
  const dl = new THREE.Vector3();
  desiredChase(dp, dl);
  const kp = 1 - Math.exp(-Math.max(dt, 0.0001) * 4.8);
  const kl = 1 - Math.exp(-Math.max(dt, 0.0001) * 7.5);
  cam.pos.lerp(dp, kp);
  cam.look.lerp(dl, kl);
  keepCameraOnRoad(cam.pos);
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);

  const speedNorm = clamp(Math.abs(player.vLong) / MAX_SPEED, 0, 1);
  const targetFov = 60 + 13 * speedNorm;
  cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-Math.max(dt, 0.0001) * 3.2));
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/*  Race flow                                                          */
/* ------------------------------------------------------------------ */

function placeRacer(racer, s, lateral) {
  const fr = track.frameAt(s);
  racer.s = track.wrapS(s);
  racer.lateral = lateral;
  racer.baseLane = lateral;
  racer.x = fr.x + fr.nx * lateral;
  racer.z = fr.z + fr.nz * lateral;
  racer.yaw = fr.yaw;
  racer.root.position.set(racer.x, ROAD_Y, racer.z);
  racer.root.rotation.y = racer.yaw;
  const nd = track.nearest(racer.x, racer.z);
  racer.nearest = nd;
  racer.prevIndex = nd.index;
}

function resetRacer(racer, startS, lateral) {
  Object.assign(racer, {
    vx: 0,
    vz: 0,
    vLong: 0,
    vLat: 0,
    speed: 0,
    lapsDone: 0,
    finished: false,
    finishTime: null,
    lapStartTime: 0,
    lastLap: null,
    bestLapThisRace: null,
    topSpeed: 0,
    wrongWayTime: 0,
    blockedTimer: 0,
    steerInput: 0,
    steerVisual: 0,
    throttleVis: 0,
    brakeVis: 0,
    indexFloat: 0,
  });
  placeRacer(racer, startS, lateral);
}

function resetRaceObjects() {
  resetRacer(player, 14, 2.1);
  resetRacer(rival, 24, -2.0);
  state.raceTime = 0;
  state.position = 2;
  state.displaySpeed = 0;
  state.topSpeed = 0;
  state.pausedFrom = null;
  state.finishShown = false;
  state.finishRevealAt = 0;
  player.lapStartTime = 0;
  dom.wrongWay.classList.remove('show');
  updateBestLapText();
  updateHud(0.016);
}

function startRace() {
  keys.delete('Backspace');
  resetTouch();
  setOverlay(dom.intro, false);
  setOverlay(dom.pauseOverlay, false);
  setOverlay(dom.finishOverlay, false);
  setHudActive(true);
  clearIntroProjection();
  hideToast();
  hideCountdown();
  state.mode = 'countdown';
  resetRaceObjects();
  state.countdown = 3.0;
  state.countdownShown = 3;
  state.now = performance.now() / 1000;
  lastT = state.now;
  setCountdown('3', false, state.now);
  snapChaseCamera();
  renderer.domElement.focus({ preventScroll: true });
}

function pauseGame() {
  if (state.mode !== 'racing' && state.mode !== 'countdown') return;
  state.pausedFrom = state.mode;
  state.mode = 'paused';
  keys.clear();
  resetTouch();
  setOverlay(dom.pauseOverlay, true);
}

function resumeGame() {
  if (state.mode !== 'paused') return;
  state.mode = state.pausedFrom || 'racing';
  state.pausedFrom = null;
  state.now = performance.now() / 1000;
  lastT = state.now;
  setOverlay(dom.pauseOverlay, false);
  renderer.domElement.focus({ preventScroll: true });
}

function updatePlayerMotion(p, dt, input) {
  let fx = Math.sin(p.yaw);
  let fz = Math.cos(p.yaw);
  let rx = Math.cos(p.yaw);
  let rz = -Math.sin(p.yaw);
  let vLong = p.vx * fx + p.vz * fz;
  const vLat = p.vx * rx + p.vz * rz;
  const startSpeed = Math.abs(vLong);
  const handbrake = input.handbrake && startSpeed > 1.4;

  // --- engine / brakes -------------------------------------------
  let dv = 0;
  if (input.throttle > 0) {
    if (vLong < -0.3) {
      dv += 27 * input.throttle;
    } else {
      const t = clamp(vLong / MAX_SPEED, 0, 1);
      dv += ENGINE_ACCEL * (1 - t * 0.74) * input.throttle;
    }
  }
  if (input.brake > 0) {
    if (vLong > 0.35) dv -= 50 * input.brake;
    else dv -= 13.5 * input.brake;
  }
  vLong += dv * dt;

  const drag = 0.0008 * vLong * Math.abs(vLong) + 0.06 * vLong + 0.55 * Math.tanh(vLong * 2);
  vLong -= drag * dt;

  if (handbrake) {
    const hb = 10.5 * dt;
    if (Math.abs(vLong) <= hb) vLong = 0;
    else vLong -= Math.sign(vLong) * hb;
  }
  if (input.throttle === 0 && input.brake === 0) {
    const roll = 0.7 * dt;
    if (Math.abs(vLong) <= roll) vLong = 0;
    else vLong -= Math.sign(vLong) * roll;
  }
  vLong = clamp(vLong, -12.5, MAX_SPEED);

  // --- steering ---------------------------------------------------
  const sp = Math.abs(vLong);
  const steerFactor = Math.min(1, sp / 7.0) * (1 - Math.min(1, sp / MAX_SPEED) * 0.44) * (handbrake ? 1.28 : 1.0);
  const yawRate = input.steer * 2.15 * steerFactor * (vLong >= 0 ? 1 : -1);
  p.yaw += yawRate * dt;

  // --- keep world velocity so the rear can slide -----------------
  let wx = fx * vLong + rx * vLat;
  let wz = fz * vLong + rz * vLat;

  fx = Math.sin(p.yaw);
  fz = Math.cos(p.yaw);
  rx = Math.cos(p.yaw);
  rz = -Math.sin(p.yaw);
  let nLong = wx * fx + wz * fz;
  let nLat = wx * rx + wz * rz;
  const grip = handbrake ? 1.3 : 7.0;
  nLat *= Math.exp(-grip * dt);

  p.vx = fx * nLong + rx * nLat;
  p.vz = fz * nLong + rz * nLat;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.vLong = nLong;
  p.vLat = nLat;
  p.speed = Math.abs(nLong);

  // --- visuals ----------------------------------------------------
  const steerVisTarget = clamp(input.steer * (0.35 + 0.11 * Math.min(1, sp / 32)), -0.46, 0.46);
  p.steerVisual += (steerVisTarget - p.steerVisual) * Math.min(1, dt * 10);
  p.steerInput = input.steer;
  p.throttleVis += ((input.throttle > 0 ? 1 : 0) - p.throttleVis) * Math.min(1, dt * 8);
  const brakeTarget = Math.max(input.brake, handbrake ? 0.7 : 0);
  p.brakeVis += (brakeTarget - p.brakeVis) * Math.min(1, dt * 12);
}

function clampPlayerToTrack(p) {
  const nd = track.nearest(p.x, p.z);
  const limit = ROAD_HALF - 1.05;
  if (Math.abs(nd.lateral) > limit) {
    const target = Math.sign(nd.lateral) * limit;
    const corr = target - nd.lateral;
    p.x += nd.normal.x * corr;
    p.z += nd.normal.z * corr;
    p.vx *= 0.93;
    p.vz *= 0.93;
    return track.nearest(p.x, p.z);
  }
  return nd;
}

function updateRivalMotion(r, dt, raceTime) {
  const L = track.length;
  let target = track.aiSpeedAt(r.s + 6) * 0.985;

  if (r.finished) {
    target *= 0.6;
  } else {
    const playerProg = player.lapsDone * L + player.s;
    const rivalProg = r.lapsDone * L + r.s;
    const gap = playerProg - rivalProg; // positive = player is ahead
    target *= 1 + clamp(gap / 1100, -0.035, 0.06);
  }
  if (r.blockedTimer > 0) target *= 0.86;

  const rate = target > r.speed ? 8.5 : 18.0;
  r.speed += clamp(target - r.speed, -rate * dt, rate * dt);
  if (r.speed < 0) r.speed = 0;

  const laneTarget = r.baseLane + Math.sin(r.s * 0.012 + 1.3) * 0.35;
  r.lateral += clamp(laneTarget - r.lateral, -1.8 * dt, 1.8 * dt);

  const oldS = r.s;
  r.s = track.wrapS(r.s + r.speed * dt);
  if (r.s < oldS && oldS > L * 0.65 && !r.finished) {
    r.lapsDone++;
    if (r.lapsDone >= TOTAL_LAPS) {
      r.finished = true;
      r.finishTime = raceTime;
      if (state.mode === 'racing') showToast('RIVAL FINISHED · PUSH TO THE LINE', 3.0);
    }
  }

  const fr = track.frameAt(r.s);
  r.x = fr.x + fr.nx * r.lateral;
  r.z = fr.z + fr.nz * r.lateral;
  r.yaw = fr.yaw;
  r.root.position.set(r.x, ROAD_Y, r.z);
  r.root.rotation.y = r.yaw;

  const ahead = track.frameAt(r.s + 5).yaw;
  let dyaw = ahead - fr.yaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  const steerTarget = clamp(dyaw * 1.9, -0.4, 0.4);
  r.steerVisual += (steerTarget - r.steerVisual) * Math.min(1, dt * 8);
  r.throttleVis = target > r.speed ? 1 : 0.18;
  const brakeT = r.speed > target + 0.9 ? 1 : 0;
  r.brakeVis += (brakeT - r.brakeVis) * Math.min(1, dt * 10);
  r.blockedTimer = Math.max(0, r.blockedTimer - dt);
}

function collideCars(p, r) {
  const pf = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
  const rf = { x: Math.sin(r.yaw), z: Math.cos(r.yaw) };
  const R = 1.92;
  let best = 0;
  let nx = 0;
  let nz = 0;

  for (const a of [-1.32, 0, 1.32]) {
    for (const b of [-1.32, 0, 1.32]) {
      const dx = p.x + pf.x * a - (r.x + rf.x * b);
      const dz = p.z + pf.z * a - (r.z + rf.z * b);
      const d = Math.hypot(dx, dz);
      const pen = R - d;
      if (pen > best) {
        best = pen;
        if (d > 0.0001) {
          nx = dx / d;
          nz = dz / d;
        } else {
          nx = -pf.x;
          nz = -pf.z;
        }
      }
    }
  }
  if (best <= 0) return;

  p.x += nx * best;
  p.z += nz * best;
  const vn = p.vx * nx + p.vz * nz;
  if (vn < 0) {
    p.vx -= nx * vn * 0.55;
    p.vz -= nz * vn * 0.55;
  }
  p.vx *= 0.92;
  p.vz *= 0.92;
  r.speed *= 0.93;
  r.blockedTimer = 0.55;

  // nudge the rival sideways so both cars can keep racing
  const fr = track.frameAt(r.s);
  const away = clamp(p.lateral - r.lateral, -1, 1);
  r.lateral = clamp(r.lateral - away * Math.min(1, best) * 0.5, -ROAD_HALF + 1.25, ROAD_HALF - 1.25);
  r.x = fr.x + fr.nx * r.lateral;
  r.z = fr.z + fr.nz * r.lateral;
  r.root.position.set(r.x, ROAD_Y, r.z);
}

function completePlayerLap(now) {
  const p = player;
  const lapTime = state.raceTime - p.lapStartTime;
  p.lastLap = lapTime;
  p.bestLapThisRace = p.bestLapThisRace === null ? lapTime : Math.min(p.bestLapThisRace, lapTime);

  const isAllTimeBest = state.bestLap === null || lapTime < state.bestLap;
  if (isAllTimeBest) {
    state.bestLap = lapTime;
    saveBestLap(lapTime);
  }
  updateBestLapText();

  p.lapStartTime = state.raceTime;
  p.lapsDone++;

  if (p.lapsDone >= TOTAL_LAPS) {
    finishRace(now);
    return;
  }

  if (isAllTimeBest) showToast(`BEST LAP · ${fmtTime(lapTime)}`, 3.0);
  else if (p.lapsDone === TOTAL_LAPS - 1) showToast(`FINAL LAP · ${fmtTime(lapTime)}`, 3.0);
  else showToast(`LAP ${Math.floor(p.lapsDone + 1)} · ${fmtTime(lapTime)}`, 2.6);
}

function finishRace(now) {
  const p = player;
  const r = rival;
  p.finished = true;
  p.finishTime = state.raceTime;
  state.mode = 'finished';

  const rivalAhead = r.finished && (r.finishTime ?? Infinity) <= p.finishTime + 0.0001;
  state.finalPosition = rivalAhead ? 2 : 1;
  state.position = state.finalPosition;

  dom.wrongWay.classList.remove('show');
  hideCountdown();
  hideToast();

  p.vx = 0;
  p.vz = 0;
  p.vLong = 0;
  p.speed = 0;
  p.brakeVis = 1;
  p.throttleVis = 0;

  setText(dom.finishTitle, state.finalPosition === 1 ? 'YOU WIN' : '2ND PLACE');
  setText(
    dom.finishCopy,
    state.finalPosition === 1
      ? 'Three clean laps through Neon City. The night is yours.'
      : 'Your rival found the line first this time. Run it back and take the win.'
  );
  setText(dom.finishPosition, state.finalPosition === 1 ? '1ST' : '2ND');
  setText(dom.finishTotal, fmtTime(state.raceTime));
  setText(dom.finishBest, fmtTime(p.bestLapThisRace ?? state.bestLap));
  dom.finishTop.innerHTML = `${Math.round(state.topSpeed)} <small>KM/H</small>`;

  state.finishShown = false;
  state.finishRevealAt = now + 0.55;
}

function resetCarOnTrack() {
  if (state.mode !== 'racing') return;
  const p = player;
  const nd = track.nearest(p.x, p.z);
  const fr = track.frameAt(nd.s);
  p.x = fr.x;
  p.z = fr.z;
  p.yaw = fr.yaw;
  p.root.position.set(p.x, ROAD_Y, p.z);
  p.root.rotation.y = p.yaw;
  p.vx = 0;
  p.vz = 0;
  p.vLong = 0;
  p.vLat = 0;
  p.speed = 0;
  p.steerInput = 0;
  p.steerVisual = 0;
  p.throttleVis = 0;
  p.brakeVis = 0;
  p.wrongWayTime = 0;
  const nd2 = track.nearest(p.x, p.z);
  p.nearest = nd2;
  p.prevIndex = nd2.index;
  p.s = nd2.s;
  p.lateral = nd2.lateral;
  dom.wrongWay.classList.remove('show');
  snapChaseCamera();
  showToast('CAR RESET', 1.4);
}

function stepRace(dt, input, now) {
  const p = player;
  const r = rival;
  state.raceTime += dt;
  const prevIndex = p.prevIndex;

  updatePlayerMotion(p, dt, input);
  updateRivalMotion(r, dt, state.raceTime);
  collideCars(p, r);

  const nd = clampPlayerToTrack(p);
  p.nearest = nd;
  p.s = nd.s;
  p.lateral = nd.lateral;
  p.vLong = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw);
  p.speed = Math.abs(p.vLong);
  p.root.position.set(p.x, ROAD_Y, p.z);
  p.root.rotation.y = p.yaw;
  p.topSpeed = Math.max(p.topSpeed, p.speed * 3.6);
  state.topSpeed = Math.max(state.topSpeed, p.speed * 3.6);

  // wrong-way check
  const headingDot = Math.sin(p.yaw) * nd.tangent.x + Math.cos(p.yaw) * nd.tangent.z;
  if (headingDot < -0.3 && p.speed > 3) p.wrongWayTime += dt;
  else p.wrongWayTime = Math.max(0, p.wrongWayTime - dt * 2.0);
  dom.wrongWay.classList.toggle('show', p.wrongWayTime > 0.4);

  // lap crossing (finish line sits at track index 0, cars start just past it)
  const crossed = prevIndex > track.N * 0.78 && nd.index < track.N * 0.22;
  if (crossed && !p.finished) completePlayerLap(now);
  p.prevIndex = nd.index;

  if (state.mode === 'racing') {
    if (r.finished) {
      state.position = 2;
    } else {
      const pp = p.lapsDone * track.length + p.s;
      const rp = r.lapsDone * track.length + r.s;
      state.position = pp >= rp ? 1 : 2;
    }
  }
}

/* ------------------------------------------------------------------ */
/*  DOM events                                                         */
/* ------------------------------------------------------------------ */

dom.startBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  startRace();
});
dom.againBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  startRace();
});
dom.restartBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  startRace();
});
dom.resumeBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  resumeGame();
});
dom.rainToggle.addEventListener('click', (e) => {
  e.currentTarget.blur();
  setRain(!state.wetOn);
});
dom.gradeToggle.addEventListener('click', (e) => {
  e.currentTarget.blur();
  setGrade(!state.gradeOn);
});
dom.pauseBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (state.mode === 'paused') resumeGame();
  else pauseGame();
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (CONTROL_CODES.has(code)) {
    e.preventDefault();
    if (!e.repeat) keys.add(code);
    return;
  }
  if (e.repeat) return;

  if (code === 'KeyR') {
    e.preventDefault();
    setRain(!state.wetOn);
  } else if (code === 'KeyG') {
    e.preventDefault();
    setGrade(!state.gradeOn);
  } else if (code === 'KeyP' || code === 'Escape') {
    if (state.mode === 'paused') resumeGame();
    else if (state.mode === 'racing' || state.mode === 'countdown') pauseGame();
  } else if (code === 'Enter') {
    if (state.mode === 'intro' || state.mode === 'finished') {
      e.preventDefault();
      startRace();
    }
  } else if (code === 'Backspace') {
    if (state.mode === 'racing') {
      e.preventDefault();
      resetCarOnTrack();
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  resetTouch();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'racing') pauseGame();
});

/* ------------------------------------------------------------------ */
/*  Resize                                                             */
/* ------------------------------------------------------------------ */

function onResize() {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setPixelRatio(PIXEL_RATIO);
  renderer.setSize(W, H);
  composer.setPixelRatio(PIXEL_RATIO);
  composer.setSize(W, H);
  const [rw, rh] = reflectionSize(W, H);
  city.resize(rw, rh);
  rain.uniforms.uPixelRatio.value = PIXEL_RATIO;
  camera.aspect = W / H;
  if (state.mode === 'intro') applyIntroProjection();
  else {
    clearIntroProjection();
    camera.updateProjectionMatrix();
  }
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ------------------------------------------------------------------ */
/*  Boot                                                               */
/* ------------------------------------------------------------------ */

for (const set of [playerPaints, rivalPaints]) {
  for (const t of Object.values(set)) t.anisotropy = maxAniso;
}
setRain(true, false);
setGrade(true, false);
resetRaceObjects();
dom.hud.classList.remove('active');
setOverlay(dom.intro, true);
setOverlay(dom.pauseOverlay, false);
setOverlay(dom.finishOverlay, false);
applyIntroProjection();
onResize();

let lastT = performance.now() / 1000;
let firstFrame = true;

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  state.now = now;
  let dt = now - lastT;
  lastT = now;
  if (!(dt > 0)) dt = 0.016;
  if (dt > 1.0) dt = 1.0;

  // smooth weather + grade transitions
  state.wet += (state.wetTarget - state.wet) * (1 - Math.exp(-dt * 0.85));
  state.grade += (state.gradeTarget - state.grade) * (1 - Math.exp(-dt * 6));

  // countdown -> go
  if (state.mode === 'countdown') {
    state.countdown -= dt;
    const n = Math.ceil(state.countdown);
    if (n !== state.countdownShown && n > 0) {
      state.countdownShown = n;
      setCountdown(String(n), false, now);
    }
    if (state.countdown <= 0) {
      state.mode = 'racing';
      state.pausedFrom = null;
      state.raceTime = 0;
      player.lapStartTime = 0;
      state.countdownShown = 0;
      setCountdown('GO!', true, now);
    }
  } else if (state.mode === 'racing') {
    // Sub-step physics so slow frames still simulate real time cleanly.
    const input = readInput();
    let remaining = dt;
    let guard = 0;
    while (remaining > 0.0001 && guard < 60 && state.mode === 'racing') {
      const step = Math.min(remaining, 1 / 45);
      stepRace(step, input, now);
      remaining -= step;
      guard++;
    }
  }

  if (state.countdownHideAt > 0 && now > state.countdownHideAt) hideCountdown();
  if (state.toastUntil > 0 && now > state.toastUntil) hideToast();

  if (state.mode === 'finished' && !state.finishShown && now >= state.finishRevealAt) {
    state.finishShown = true;
    setOverlay(dom.finishOverlay, true);
  }

  // car animation (wheels, body roll, brake lights, beam flicker)
  const p = player;
  const r = rival;
  const showPlayerSpeed = state.mode === 'racing' || state.mode === 'paused' ? p.vLong : 0;
  const showRivalSpeed = state.mode === 'racing' || state.mode === 'paused' ? r.speed : 0;
  playerCar.update(
    dt,
    {
      speed: showPlayerSpeed,
      steer: state.mode === 'intro' || state.mode === 'countdown' ? 0 : p.steerVisual,
      throttle: state.mode === 'racing' ? p.throttleVis : 0,
      braking: state.mode === 'racing' ? p.brakeVis : state.mode === 'finished' ? 1 : 0,
    },
    now,
    state.wet
  );
  rivalCar.update(
    dt,
    {
      speed: showRivalSpeed,
      steer: state.mode === 'intro' || state.mode === 'countdown' ? 0 : r.steerVisual,
      throttle: state.mode === 'racing' ? r.throttleVis : 0,
      braking: state.mode === 'racing' ? r.brakeVis : 0,
    },
    now,
    state.wet
  );

  // camera
  if (state.mode === 'intro') {
    updateIntroCamera(now);
  } else {
    updateChaseCamera(dt);
  }

  // environment
  city.update(now, state.wet, camera.position);
  rain.uniforms.uTime.value = now;
  rain.uniforms.uAmount.value = state.wet;
  rain.uniforms.uCenter.value.set(camera.position.x, 0, camera.position.z);
  rain.points.visible = state.wet > 0.015;

  gradePass.uniforms.uTime.value = now;
  gradePass.uniforms.uGrade.value = state.grade;

  updateHud(dt);
  composer.render();

  if (firstFrame) {
    firstFrame = false;
    setTimeout(() => dom.loading.classList.add('done'), 140);
  }
}

window.__midnightMile = {
  get state() {
    return state;
  },
  track,
  startRace,
  setRain,
  setGrade,
  post: { bloomPass, gradePass, composer },
  renderer,
  scene,
  city,
  get player() {
    return player;
  },
  get rival() {
    return rival;
  },
};

requestAnimationFrame(frame);
