/* Keyboard, touch and button wiring: driving input plus all HUD/menu events. */
const CONTROL_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export function createControls({ dom, audio, state, hud, actions }) {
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

  /* ---------------- DOM events -------------------------------------- */

  // Any press unlocks the audio context. Every button click plays a short blip.
  document.addEventListener(
    'pointerdown',
    (e) => {
      audio.unlock();
      const btn = e.target instanceof Element ? e.target.closest('button') : null;
      if (btn && !btn.disabled && !btn.classList.contains('touch-btn')) audio.click();
    },
    true
  );

  dom.startBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    actions.startRace();
  });
  dom.againBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    actions.startRace();
  });
  dom.restartBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    actions.startRace();
  });
  dom.resumeBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    actions.resumeGame();
  });
  dom.rainToggle.addEventListener('click', (e) => {
    e.currentTarget.blur();
    hud.setRain(!state.wetOn);
  });
  dom.gradeToggle.addEventListener('click', (e) => {
    e.currentTarget.blur();
    hud.setGrade(!state.gradeOn);
  });
  dom.pauseBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (state.mode === 'paused') actions.resumeGame();
    else actions.pauseGame();
  });
  dom.muteBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    hud.toggleMute();
  });
  dom.introMuteBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    hud.toggleMute();
  });

  /* ---- garage modal ---- */
  dom.garageBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    actions.openGarage();
  });
  dom.garageCloseBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    hud.setOverlay(dom.garageOverlay, false);
  });
  dom.garageOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === dom.garageOverlay) hud.setOverlay(dom.garageOverlay, false);
  });

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    const target = e.target instanceof HTMLElement ? e.target.tagName : '';
    const inField = target === 'INPUT' || target === 'TEXTAREA';
    if (inField) {
      if (code === 'Escape') {
        if (e.target === dom.joinCode || e.target === dom.racerName) {
          hud.setOverlay(dom.onlineOverlay, false);
          e.target.blur();
        }
      }
      return;
    }

    audio.unlock();

    if (CONTROL_CODES.has(code)) {
      e.preventDefault();
      if (!e.repeat && (state.mode === 'racing' || state.mode === 'countdown')) keys.add(code);
      return;
    }
    if (e.repeat) return;

    // LEVEL switch: keys 0..9 change the realism level live
    if (code.startsWith('Digit') || code.startsWith('Numpad')) {
      const digit = Number(code.slice(-1));
      if (Number.isInteger(digit)) {
        e.preventDefault();
        actions.setLevel(digit);
        return;
      }
    }

    if (code === 'KeyM') {
      e.preventDefault();
      hud.toggleMute();
    } else if (code === 'KeyR') {
      e.preventDefault();
      hud.setRain(!state.wetOn);
    } else if (code === 'KeyG') {
      e.preventDefault();
      hud.setGrade(!state.gradeOn);
    } else if (code === 'KeyP' || code === 'Escape') {
      if (state.mode === 'paused') actions.resumeGame();
      else if (state.mode === 'racing' || state.mode === 'countdown') actions.pauseGame();
      else if (!dom.garageOverlay.classList.contains('hidden')) hud.setOverlay(dom.garageOverlay, false);
      else if (!dom.onlineOverlay.classList.contains('hidden')) hud.setOverlay(dom.onlineOverlay, false);
    } else if (code === 'Enter') {
      if (state.mode === 'intro' || state.mode === 'finished') {
        e.preventDefault();
        actions.startRace();
      }
    } else if (code === 'Backspace') {
      if (state.mode === 'racing') {
        e.preventDefault();
        actions.resetCarOnTrack();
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
    if (document.hidden && state.mode === 'racing') actions.pauseGame();
  });

  return { keys, readInput, resetTouch };
}
