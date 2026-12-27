/* ------------------------------------------------------------------ */
/*  Online play UI + remote 3D cars.                                   */
/*                                                                     */
/*  Wraps the room-code multiplayer module: status panel, lobby list,  */
/*  host/join buttons, name tags and the 3D cars of online racers.     */
/* ------------------------------------------------------------------ */

import * as THREE from 'three';
import { createMultiplayer, cleanCode } from './multiplayer.js';

export function createOnline({
  dom,
  scene,
  track,
  roadHalf,
  roadY,
  findSpec,
  findPaint,
  paints,
  buildCar,
  disposeObject,
  loadName,
  saveName,
  getSelection,
  getMode,
  onRemoteStart,
  onRoomClosed,
}) {
  /** id -> { id, name, car, tag, paintId, placed, x, z, yaw, s, lat, sp, lap, fin, ft, prog } */
  const remotes = new Map();

  const mp = createMultiplayer({
    onStatus({ state: st, message }) {
      setOnlineStatus(st, message);
    },
    onLobby(players, info) {
      renderLobby(players, info);
    },
    onStart() {
      dom.onlineOverlay.classList.add('hidden');
      if (onRemoteStart) onRemoteStart();
    },
    onGuestJoined(peerId) {
      // a friend joined while the host is already on the grid or racing
      const m = getMode();
      if (m === 'racing' || m === 'countdown') mp.sendStartTo(peerId);
    },
    onRoomClosed(reason) {
      handleRoomClosed(reason);
    },
  });

  function setOnlineStatus(st, message) {
    dom.onlineStatus.textContent = message || 'NOT CONNECTED';
    dom.onlineStatus.classList.toggle('ok', st === 'hosting' || st === 'joined');
    dom.onlineStatus.classList.toggle('err', st === 'error');
    updateOnlineControls();
  }

  function updateOnlineControls() {
    const active = mp.role !== 'offline';
    dom.leaveRoomBtn.classList.toggle('hidden', !active);
    dom.lobbyBox.classList.toggle('hidden', !(active && dom.lobbyList.children.length > 0));
    dom.hostBtn.disabled = active;
    dom.joinBtn.disabled = active;
    dom.joinCode.disabled = active;
    dom.racerName.disabled = active;
  }

  function renderLobby(players, info) {
    const list = Array.isArray(players) ? players : [];
    dom.lobbyCode.textContent = (info && info.code) || mp.code || '-----';
    dom.lobbyList.innerHTML = '';
    for (const p of list) {
      const li = document.createElement('li');
      li.textContent = `${p.name}${p.id === mp.selfId ? ' (YOU)' : ''} · ${findSpec(p.car).name}`;
      dom.lobbyList.appendChild(li);
    }
    const isHost = Boolean(info && info.role === 'host');
    dom.lobbyHint.textContent = isHost
      ? 'Close this window and press START RACE. Friends join with this code.'
      : 'Connected. The race starts when the host presses START RACE.';
    updateOnlineControls();
  }

  function handleRoomClosed(reason) {
    for (const rc of remotes.values()) {
      scene.remove(rc.car.root, rc.tag);
      disposeObject(rc.car.root);
      disposeObject(rc.tag);
    }
    remotes.clear();
    dom.lobbyList.innerHTML = '';
    dom.lobbyCode.textContent = '-----';
    dom.lobbyHint.textContent = '';
    updateOnlineControls();
    if (onRoomClosed) onRoomClosed(reason);
  }

  function racerNameValue() {
    const n = (dom.racerName.value || '').trim().replace(/\s+/g, ' ').slice(0, 12).toUpperCase() || 'RACER';
    dom.racerName.value = n;
    saveName(n);
    return n;
  }

  function openModal() {
    if (!dom.racerName.value) dom.racerName.value = loadName() || '';
    updateOnlineControls();
    dom.onlineOverlay.classList.remove('hidden');
  }

  function closeModal() {
    dom.onlineOverlay.classList.add('hidden');
  }

  function doHost() {
    if (mp.role !== 'offline') return;
    const name = racerNameValue();
    setOnlineStatus('connecting', 'Creating room...');
    mp.host({ name, ...getSelection() });
    updateOnlineControls();
  }

  function doJoin() {
    if (mp.role !== 'offline') return;
    const name = racerNameValue();
    const code = cleanCode(dom.joinCode.value).slice(0, 5);
    dom.joinCode.value = code;
    if (code.length !== 5) {
      setOnlineStatus('error', 'Enter the 5-character room code.');
      dom.joinCode.focus();
      return;
    }
    if (mp.join(code, { name, ...getSelection() }) === false) return;
    updateOnlineControls();
  }

  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function makeNameTag(text) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const g = c.getContext('2d');
    const label = String(text || 'RACER').slice(0, 12).toUpperCase();
    g.font = '800 44px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.min(480, g.measureText(label).width + 58);
    g.fillStyle = 'rgba(6, 10, 22, 0.72)';
    roundRectPath(g, 256 - w / 2, 14, w, 66, 33);
    g.fill();
    g.strokeStyle = 'rgba(150, 200, 255, 0.55)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillText(label, 256, 49);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(4.6, 0.86, 1);
    sp.renderOrder = 30;
    return sp;
  }

  /** Create, update and remove the 3D cars of online racers from network data. */
  function syncRemoteCars() {
    const list = mp.racers;
    const seen = new Set();
    for (const r of list) {
      seen.add(r.id);
      let rc = remotes.get(r.id);
      if (!rc) {
        const spec = findSpec(r.car);
        const paintId = paints.some((p) => p.id === r.paint) ? r.paint : spec.defaultPaint;
        const car = buildCar(spec, paintId, `remote-${r.id}`);
        const tag = makeNameTag(r.name);
        scene.add(car.root, tag);
        rc = { id: r.id, name: r.name, car, tag, paintId, placed: false, x: 0, z: 0, yaw: 0, s: 0, lat: 0, sp: 0, lap: 0, fin: false, ft: null, prog: 0 };
        remotes.set(r.id, rc);
      }
      rc.s = Math.max(0, Math.min(track.length, Number(r.s) || 0));
      rc.lat = Math.max(-roadHalf + 1, Math.min(roadHalf - 1, Number(r.lat) || 0));
      rc.sp = Math.max(0, Math.min(90, Number(r.sp) || 0));
      rc.lap = Math.floor(Math.max(0, Math.min(20, Number(r.lap) || 0)));
      rc.fin = Boolean(r.fin);
      rc.ft = r.ft !== null && Number.isFinite(Number(r.ft)) ? Number(r.ft) : null;
      rc.prog = Number.isFinite(Number(r.prog)) ? Number(r.prog) : rc.lap * track.length + rc.s;
    }
    for (const [id, rc] of remotes) {
      if (seen.has(id)) continue;
      scene.remove(rc.car.root, rc.tag);
      disposeObject(rc.car.root);
      disposeObject(rc.tag);
      remotes.delete(id);
    }
  }

  function updateRemoteCars(dt, now, wetness) {
    for (const rc of remotes.values()) {
      const fr = track.frameAt(rc.s);
      const tx = fr.x + fr.nx * rc.lat;
      const tz = fr.z + fr.nz * rc.lat;
      if (!rc.placed) {
        rc.x = tx;
        rc.z = tz;
        rc.yaw = fr.yaw;
        rc.placed = true;
      }
      const k = 1 - Math.exp(-Math.max(dt, 0.001) * 9);
      rc.x += (tx - rc.x) * k;
      rc.z += (tz - rc.z) * k;
      let dy = fr.yaw - rc.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      rc.yaw += dy * k;
      rc.car.root.position.set(rc.x, roadY, rc.z);
      rc.car.root.rotation.y = rc.yaw;
      rc.car.update(
        dt,
        {
          speed: rc.sp,
          steer: Math.max(-0.35, Math.min(0.35, dy * 1.5)),
          throttle: rc.sp > 2 ? 1 : 0,
          braking: 0,
        },
        now,
        wetness
      );
      rc.tag.position.set(rc.x, roadY + 2.45, rc.z);
    }
  }

  let chipAcc = 0;

  function updateChip(dt) {
    chipAcc += dt;
    if (chipAcc <= 0.3) return;
    chipAcc = 0;
    const online = mp.role !== 'offline';
    dom.onlineChip.classList.toggle('hidden', !online);
    if (online && mp.code) {
      dom.onlineChipText.textContent = `ONLINE · ROOM ${mp.code} · ${mp.racers.length + 1} RACERS`;
    }
  }

  function resetPlacement() {
    for (const rc of remotes.values()) rc.placed = false;
  }

  /** Per-frame: sync 3D cars, send our state, refresh the HUD chip. */
  function tick(dt, now, wetness, localState) {
    syncRemoteCars();
    updateRemoteCars(dt, now, wetness);
    mp.publish(dt, localState);
  }

  /* ---------------- events ------------------------------------------ */
  dom.onlineBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    openModal();
  });
  dom.onlineCloseBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    closeModal();
  });
  dom.hostBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    doHost();
  });
  dom.joinBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    doJoin();
  });
  dom.joinCode.addEventListener('input', () => {
    const c = cleanCode(dom.joinCode.value).slice(0, 5);
    if (dom.joinCode.value !== c) dom.joinCode.value = c;
  });
  dom.joinCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      doJoin();
    }
  });
  dom.racerName.addEventListener('input', () => {
    const v = dom.racerName.value.toUpperCase().slice(0, 12);
    if (dom.racerName.value !== v) dom.racerName.value = v;
  });
  dom.leaveRoomBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    mp.leave();
  });
  dom.copyCodeBtn.addEventListener('click', async () => {
    const code = dom.lobbyCode.textContent.trim();
    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      try {
        const range = document.createRange();
        range.selectNodeContents(dom.lobbyCode);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        ok = document.execCommand('copy');
        sel.removeAllRanges();
      } catch {
        ok = false;
      }
    }
    dom.copyCodeBtn.textContent = ok ? 'COPIED' : code;
    setTimeout(() => {
      dom.copyCodeBtn.textContent = 'COPY';
    }, 1500);
  });
  dom.onlineOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === dom.onlineOverlay) closeModal();
  });

  setOnlineStatus('idle', 'NOT CONNECTED');

  return { mp, remotes, openModal, closeModal, leave: () => mp.leave(), resetPlacement, tick, updateChip };
}
