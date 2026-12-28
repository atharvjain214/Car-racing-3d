import * as THREE from 'three';
import './style.css';
import './ui.css';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { Track, ROAD_HALF, ROAD_Y } from './track.js';
import { buildCity } from './city.js';
import { createCar } from './car.js';
import { GradeShader, createRain } from './effects.js';
import { CAR_SPECS, PAINTS, RIVAL_SETUP, findSpec, findPaint, carStatBars } from './cars.js';
import { createAudio } from './audio.js';
import { fmtTime, ordinal, loadStore, saveStore } from './util.js';
import { buildSpeedometer } from './speedo.js';
import { createMinimap } from './minimap.js';
import { createGarage } from './garage.js';
import { createOnline } from './online.js';
import { createHud } from './hud.js';
import { createChaseCamera } from './camera.js';
import { createPhysics } from './physics.js';
import { createControls } from './controls.js';
import { LEVELS, clampLevel, levelLabel } from './levels.js';
import {
  mulberry32,
  makeAsphaltTextures,
  makeNoiseTexture,
  makeCarPaintTextures,
  makeGlowTexture,
  makeShadowTexture,
  makeHeadlightPoolTexture,
} from './textures.js';

/* ------------------------------------------------------------------ */
/*  Fixed seed: the world is generated the same way on every load      */
/* ------------------------------------------------------------------ */

const WORLD_SEED = 20261228;
const realRandom = Math.random;
Math.random = mulberry32(WORLD_SEED);

/* ------------------------------------------------------------------ */
/*  Constants + helpers                                                */
/* ------------------------------------------------------------------ */

const LEVEL_KEY = 'midnight-mile-level';
const TOTAL_LAPS = 3;
const BEST_KEY = 'midnight-mile-best-lap';
const CAR_KEY = 'midnight-mile-car';
const PAINT_KEY = 'midnight-mile-paint';
const NAME_KEY = 'midnight-mile-name';
const ARC_START = -132;
const ARC_END = 132;
const GEAR_TOPS = [30, 58, 92, 130, 170, 250];
const SPEEDO_MAX = 260;

const clamp = THREE.MathUtils.clamp;
const $ = (id) => document.getElementById(id);

function loadBestLap() {
  const v = parseFloat(loadStore(BEST_KEY));
  if (Number.isFinite(v) && v > 8 && v < 900) return v;
  return null;
}

function saveBestLap(v) {
  saveStore(BEST_KEY, v);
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
  muteBtn: $('mute-btn'),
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
  minimapCanvas: $('minimap-canvas'),
  onlineChip: $('online-chip'),
  onlineChipText: $('online-text'),
  // intro secondary actions
  garageBtn: $('garage-btn'),
  garageBtnCar: $('garage-btn-car'),
  onlineBtn: $('online-btn'),
  introMuteBtn: $('intro-mute-btn'),
  // garage modal
  garageOverlay: $('garage-overlay'),
  garageCloseBtn: $('garage-close-btn'),
  carList: $('car-list'),
  paintList: $('paint-list'),
  carBlurb: $('car-blurb'),
  // online modal
  onlineOverlay: $('online-overlay'),
  onlineCloseBtn: $('online-close-btn'),
  hostBtn: $('host-btn'),
  joinBtn: $('join-btn'),
  joinCode: $('join-code'),
  racerName: $('racer-name'),
  onlineStatus: $('online-status'),
  lobbyBox: $('lobby-box'),
  lobbyCode: $('lobby-code'),
  lobbyList: $('lobby-list'),
  lobbyHint: $('lobby-hint'),
  copyCodeBtn: $('copy-code-btn'),
  leaveRoomBtn: $('leave-room-btn'),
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
const minimap = createMinimap(dom.minimapCanvas, track);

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

/* ---- car builds: paint sets are generated once per colour and cached -- */
const paintCache = new Map();
function getPaintSet(paintId) {
  const paint = findPaint(paintId);
  if (paintCache.has(paint.id)) return paintCache.get(paint.id);
  const set = makeCarPaintTextures(paint.hex, paint.seed);
  for (const t of Object.values(set)) t.anisotropy = maxAniso;
  paintCache.set(paint.id, set);
  return set;
}

function buildCar(spec, paintId, name) {
  const paint = findPaint(paintId);
  return createCar({
    spec,
    paints: getPaintSet(paint.id),
    envMap: envTex,
    glowTex,
    shadowTex,
    poolTex,
    rimColor: paint.rim,
    name,
  });
}

function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.dispose();
  });
}

let selectedCarId = findSpec(loadStore(CAR_KEY) || '').id;
let selectedPaintId = loadStore(PAINT_KEY) || findSpec(selectedCarId).defaultPaint;
if (!PAINTS.some((p) => p.id === selectedPaintId)) selectedPaintId = findSpec(selectedCarId).defaultPaint;

let playerCar = buildCar(findSpec(selectedCarId), selectedPaintId, 'player-car');
let rivalCar = buildCar(findSpec(RIVAL_SETUP.specId), RIVAL_SETUP.paintId, 'rival-car');
scene.add(playerCar.root, rivalCar.root);

const audio = createAudio();

const rain = createRain(2800);
rain.uniforms.uPixelRatio.value = PIXEL_RATIO;
scene.add(rain.points);

// The world is built; gameplay and online codes use normal randomness again.
Math.random = realRandom;

const composer = new EffectComposer(renderer);
composer.setPixelRatio(PIXEL_RATIO);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.46, 0.62, 0.62);
composer.addPass(bloomPass);

const gradePass = new ShaderPass(GradeShader);
composer.addPass(gradePass);

// LEVEL 4+: ground truth ambient occlusion, rendered at half size from the
// depth and normal buffers.
const gtaoPass = new GTAOPass(scene, camera, Math.round(W * 0.5), Math.round(H * 0.5));
gtaoPass.output = GTAOPass.OUTPUT.Default;
gtaoPass.blendIntensity = 0.85;
gtaoPass.updateGtaoMaterial({
  radius: 1.1,
  distanceExponent: 1.6,
  thickness: 1.2,
  scale: 1.0,
  samples: 12,
  distanceFallOff: 1.0,
  screenSpaceRadius: false,
});
let gtaoOn = false;

// LEVEL 3+: one cool key light from above and behind, so the cars stand out
// from the street behind them.
const rimLight = new THREE.DirectionalLight(0x9fb6ff, 0);
rimLight.position.set(-24, 34, -18);
scene.add(rimLight);

const speedo = buildSpeedometer(dom, { arcStart: ARC_START, arcEnd: ARC_END, max: SPEEDO_MAX });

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
  level: clampLevel(loadStore(LEVEL_KEY) ?? 9),
  now: performance.now() / 1000,
  hudRpm: 0.95,
  hudGear: 'N',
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

const hud = createHud({
  dom,
  state,
  player,
  audio,
  speedo,
  totalLaps: TOTAL_LAPS,
  arcStart: ARC_START,
  arcEnd: ARC_END,
  speedoMax: SPEEDO_MAX,
  gearTops: GEAR_TOPS,
  clamp,
});

let remotes = new Map();

const physics = createPhysics({
  track,
  state,
  player,
  rival,
  getRemotes: () => remotes,
  roadHalf: ROAD_HALF,
  roadY: ROAD_Y,
  totalLaps: TOTAL_LAPS,
  getSpec: () => findSpec(selectedCarId),
  showToast: hud.showToast,
});

const garage = createGarage({
  dom,
  carSpecs: CAR_SPECS,
  paints: PAINTS,
  findSpec,
  findPaint,
  carStatBars,
  onSelectCar: (id) => setCar(id),
  onSelectPaint: (id) => setPaint(id),
});

const online = createOnline({
  dom,
  scene,
  track,
  roadHalf: ROAD_HALF,
  roadY: ROAD_Y,
  findSpec,
  findPaint,
  paints: PAINTS,
  buildCar,
  disposeObject,
  loadName: () => loadStore(NAME_KEY) || '',
  saveName: (n) => saveStore(NAME_KEY, n),
  getSelection: () => ({ car: selectedCarId, paint: selectedPaintId }),
  getMode: () => state.mode,
  onRemoteStart: () => startRace(false),
  onRoomClosed: (reason) => {
    if (reason === 'host') hud.showToast('HOST LEFT · ROOM CLOSED', 2.6);
    if (state.mode === 'racing') state.position = physics.rankOfYou();
  },
});
remotes = online.remotes;
const mp = online.mp;

const chaseCam = createChaseCamera({
  camera,
  player,
  track,
  roadHalf: ROAD_HALF,
  roadY: ROAD_Y,
  getSpec: () => findSpec(selectedCarId),
});

const controls = createControls({
  dom,
  audio,
  state,
  hud,
  actions: {
    startRace: () => startRace(),
    pauseGame: () => pauseGame(),
    resumeGame: () => resumeGame(),
    resetCarOnTrack: () => resetCarOnTrack(),
    setLevel: (n) => setLevel(n),
    openGarage: () => {
      renderGarage();
      hud.setOverlay(dom.garageOverlay, true);
    },
  },
});

/* ------------------------------------------------------------------ */
/*  LEVEL 0..9: every visual upgrade sits behind one number            */
/* ------------------------------------------------------------------ */

function applyLevel(announce = true) {
  const lv = state.level;

  // 4: ambient occlusion pass
  const wantGtao = lv >= 4;
  if (wantGtao && !gtaoOn) {
    composer.insertPass(gtaoPass, 1);
    gtaoOn = true;
  } else if (!wantGtao && gtaoOn) {
    composer.removePass(gtaoPass);
    gtaoOn = false;
  }

  // 3: cool key light
  rimLight.intensity = lv >= 3 ? 0.85 : 0;

  // 6: stronger emissive bloom
  bloomPass.strength = lv >= 6 ? 0.62 : 0.46;
  bloomPass.radius = lv >= 6 ? 0.72 : 0.62;

  // 7: thicker night mist
  scene.fog.density = lv >= 7 ? 0.0092 : 0.0068;

  // 8: camera shake at speed, rain leans more with speed
  chaseCam.setShake(lv >= 8);
  rain.uniforms.uLean.value = lv >= 8 ? 0.11 : 0.075;

  // 9: lens color fringe in the corners
  gradePass.uniforms.uFringe.value = lv >= 9 ? 1 : 0;

  if (announce) hud.showToast(levelLabel(lv), 1.8);
}

function setLevel(v) {
  const lv = clampLevel(v);
  const changed = lv !== state.level;
  state.level = lv;
  saveStore(LEVEL_KEY, lv);
  applyLevel(true);
  return changed;
}

/* ------------------------------------------------------------------ */
/*  Garage (car + paint select)                                        */
/* ------------------------------------------------------------------ */

function renderGarage() {
  garage.render(selectedCarId, selectedPaintId);
}

function applyPlayerCar() {
  saveStore(CAR_KEY, selectedCarId);
  saveStore(PAINT_KEY, selectedPaintId);
  const fresh = buildCar(findSpec(selectedCarId), selectedPaintId, 'player-car');
  scene.remove(playerCar.root);
  disposeObject(playerCar.root);
  playerCar = fresh;
  scene.add(playerCar.root);
  player.root = playerCar.root;
  player.root.position.set(player.x, ROAD_Y, player.z);
  player.root.rotation.y = player.yaw;
  dom.garageBtnCar.textContent = findSpec(selectedCarId).name;
}

function setCar(id) {
  const spec = findSpec(id);
  selectedCarId = spec.id;
  applyPlayerCar();
  renderGarage();
}

function setPaint(id) {
  selectedPaintId = findPaint(id).id;
  applyPlayerCar();
  renderGarage();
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
  hud.updateBestLapText();
  hud.updateHud(0.016);
}

function startRace(broadcast = true) {
  controls.keys.delete('Backspace');
  controls.resetTouch();
  audio.unlock();
  hud.setOverlay(dom.intro, false);
  hud.setOverlay(dom.pauseOverlay, false);
  hud.setOverlay(dom.finishOverlay, false);
  hud.setOverlay(dom.garageOverlay, false);
  hud.setOverlay(dom.onlineOverlay, false);
  hud.setHudActive(true);
  chaseCam.clearIntroProjection();
  hud.hideToast();
  hud.hideCountdown();
  state.mode = 'countdown';
  resetRaceObjects();
  online.resetPlacement();
  state.countdown = 3.0;
  state.countdownShown = 3;
  state.now = performance.now() / 1000;
  lastT = state.now;
  hud.setCountdown('3', false, state.now);
  audio.countdownTone(false);
  chaseCam.snap();
  renderer.domElement.focus({ preventScroll: true });
  if (broadcast && mp.role === 'host') mp.broadcastStart();
}

function pauseGame() {
  if (state.mode !== 'racing' && state.mode !== 'countdown') return;
  state.pausedFrom = state.mode;
  state.mode = 'paused';
  controls.keys.clear();
  controls.resetTouch();
  hud.setOverlay(dom.pauseOverlay, true);
}

function resumeGame() {
  if (state.mode !== 'paused') return;
  state.mode = state.pausedFrom || 'racing';
  state.pausedFrom = null;
  state.now = performance.now() / 1000;
  lastT = state.now;
  hud.setOverlay(dom.pauseOverlay, false);
  renderer.domElement.focus({ preventScroll: true });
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
  hud.updateBestLapText();

  p.lapStartTime = state.raceTime;
  p.lapsDone++;

  if (p.lapsDone >= TOTAL_LAPS) {
    finishRace(now);
    return;
  }

  if (isAllTimeBest) hud.showToast(`BEST LAP · ${fmtTime(lapTime)}`, 3.0);
  else if (p.lapsDone === TOTAL_LAPS - 1) hud.showToast(`FINAL LAP · ${fmtTime(lapTime)}`, 3.0);
  else hud.showToast(`LAP ${Math.floor(p.lapsDone + 1)} · ${fmtTime(lapTime)}`, 2.6);
}

function finishRace(now) {
  const p = player;
  p.finished = true;
  p.finishTime = state.raceTime;
  state.mode = 'finished';

  const pos = physics.rankOfYou();
  state.finalPosition = pos;
  state.position = pos;

  dom.wrongWay.classList.remove('show');
  hud.hideCountdown();
  hud.hideToast();

  p.vx = 0;
  p.vz = 0;
  p.vLong = 0;
  p.speed = 0;
  p.brakeVis = 1;
  p.throttleVis = 0;

  const suffix = ordinal(pos).toUpperCase();
  hud.setText(dom.finishTitle, pos === 1 ? 'YOU WIN' : `${pos}${suffix} PLACE`);
  hud.setText(
    dom.finishCopy,
    pos === 1
      ? 'Three clean laps through Neon City. The night is yours.'
      : pos === 2
        ? 'Your rival found the line first this time. Run it back and take the win.'
        : `You crossed the line in ${pos}${ordinal(pos)}. Run it back and take the win.`
  );
  hud.setText(dom.finishPosition, `${pos}${suffix}`);
  hud.setText(dom.finishTotal, fmtTime(state.raceTime));
  hud.setText(dom.finishBest, fmtTime(p.bestLapThisRace ?? state.bestLap));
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
  chaseCam.snap();
  hud.showToast('CAR RESET', 1.4);
}

function stepRace(dt, input, now) {
  const p = player;
  const r = rival;
  state.raceTime += dt;
  const prevIndex = p.prevIndex;

  physics.updatePlayerMotion(p, dt, input);
  physics.updateRivalMotion(r, dt, state.raceTime);
  physics.collideCars(p, r);

  const nd = physics.clampPlayerToTrack(p);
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

  if (state.mode === 'racing') state.position = physics.rankOfYou();
}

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
  gtaoPass.setSize(Math.max(64, Math.round(W * PIXEL_RATIO * 0.5)), Math.max(64, Math.round(H * PIXEL_RATIO * 0.5)));
  chaseCam.setSize(W, H);
  if (state.mode === 'intro') chaseCam.applyIntroProjection();
  else {
    chaseCam.clearIntroProjection();
    camera.updateProjectionMatrix();
  }
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ------------------------------------------------------------------ */
/*  Boot                                                               */
/* ------------------------------------------------------------------ */

hud.setRain(true, false);
hud.setGrade(true, false);
hud.syncMuteUi();
applyLevel(false);
renderGarage();
resetRaceObjects();
dom.hud.classList.remove('active');
hud.setOverlay(dom.intro, true);
hud.setOverlay(dom.pauseOverlay, false);
hud.setOverlay(dom.finishOverlay, false);
hud.setOverlay(dom.garageOverlay, false);
hud.setOverlay(dom.onlineOverlay, false);
chaseCam.setSize(W, H);
chaseCam.applyIntroProjection();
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

  const frameInput = controls.readInput();

  // smooth weather + grade transitions
  state.wet += (state.wetTarget - state.wet) * (1 - Math.exp(-dt * 0.85));
  state.grade += (state.gradeTarget - state.grade) * (1 - Math.exp(-dt * 6));

  // countdown -> go
  if (state.mode === 'countdown') {
    state.countdown -= dt;
    const n = Math.ceil(state.countdown);
    if (n !== state.countdownShown && n > 0) {
      state.countdownShown = n;
      hud.setCountdown(String(n), false, now);
      audio.countdownTone(false);
    }
    if (state.countdown <= 0) {
      state.mode = 'racing';
      state.pausedFrom = null;
      state.raceTime = 0;
      player.lapStartTime = 0;
      state.countdownShown = 0;
      hud.setCountdown('GO!', true, now);
      audio.countdownTone(true);
    }
  } else if (state.mode === 'racing') {
    // Sub-step physics so slow frames still simulate real time cleanly.
    const input = frameInput;
    let remaining = dt;
    let guard = 0;
    while (remaining > 0.0001 && guard < 60 && state.mode === 'racing') {
      const step = Math.min(remaining, 1 / 45);
      stepRace(step, input, now);
      remaining -= step;
      guard++;
    }
  }

  if (state.countdownHideAt > 0 && now > state.countdownHideAt) hud.hideCountdown();
  if (state.toastUntil > 0 && now > state.toastUntil) hud.hideToast();

  if (state.mode === 'finished' && !state.finishShown && now >= state.finishRevealAt) {
    state.finishShown = true;
    hud.setOverlay(dom.finishOverlay, true);
  }

  // online racers: sync 3D cars from network data and share our state
  online.tick(dt, now, state.wet, {
    s: player.s,
    lat: player.lateral,
    sp: Math.abs(player.vLong),
    lap: player.lapsDone,
    fin: player.finished,
    ft: player.finishTime,
    prog: player.lapsDone * track.length + player.s,
  });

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
    chaseCam.updateIntro(now);
  } else {
    chaseCam.update(dt);
  }

  // environment
  city.update(now, state.wet, camera.position);
  rain.uniforms.uTime.value = now;
  rain.uniforms.uAmount.value = state.wet;
  rain.uniforms.uCenter.value.set(camera.position.x, 0, camera.position.z);
  rain.points.visible = state.wet > 0.015;

  gradePass.uniforms.uTime.value = now;
  gradePass.uniforms.uGrade.value = state.grade;

  hud.updateHud(dt);
  minimap.draw(now, { player, rival, remotes, paintOf: (id) => findPaint(id).swatch });

  // procedural sound: engine, tire drift, rain, countdown and UI
  let audioRpm = state.hudRpm;
  let audioLoad = 0;
  if (state.mode === 'racing') {
    audioLoad = frameInput.throttle;
  } else if (state.mode === 'countdown') {
    audioRpm = 1.0 + frameInput.throttle * 4.4; // rev the engine on the grid
    audioLoad = frameInput.throttle;
  } else if (state.mode === 'finished') {
    audioRpm = 0.95;
  }
  let drift = 0;
  if (state.mode === 'racing') {
    const speedNow = Math.abs(p.vLong);
    drift = clamp((Math.abs(p.vLat) - 0.9) / 5.0, 0, 1) * clamp(speedNow / 9, 0, 1);
    if (frameInput.handbrake && speedNow > 2) drift = Math.max(drift, 0.8);
  }
  audio.update(dt, {
    rpm: audioRpm,
    load: audioLoad,
    drift,
    wet: state.wet,
    engineOn: state.mode === 'racing' || state.mode === 'countdown' || state.mode === 'finished',
  });

  online.updateChip(dt);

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
  setRain: hud.setRain,
  setGrade: hud.setGrade,
  setCar,
  setPaint,
  audio,
  mp,
  get level() {
    return state.level;
  },
  setLevel,
  levels: LEVELS,
  get gtaoOn() {
    return gtaoOn;
  },
  get remotes() {
    return remotes;
  },
  get selectedCarId() {
    return selectedCarId;
  },
  get selectedPaintId() {
    return selectedPaintId;
  },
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
  get playerCar() {
    return playerCar;
  },
  get rivalCar() {
    return rivalCar;
  },
};

requestAnimationFrame(frame);
