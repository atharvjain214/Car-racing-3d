import { fmtTime, ordinal } from './util.js';

/* HUD text, overlays, countdown, toasts, weather toggles, mute button and gauges. */
export function createHud({ dom, state, player, audio, speedo, totalLaps, arcStart, arcEnd, speedoMax, gearTops, clamp }) {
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

  /* ---- sound mute ---------------------------------------------------- */

  function syncMuteUi() {
    const m = audio.isMuted();
    dom.muteBtn.classList.toggle('muted', m);
    dom.muteBtn.setAttribute('aria-pressed', String(m));
    dom.muteBtn.title = m ? 'Unmute sound (M)' : 'Mute sound (M)';
    dom.muteBtn.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
    dom.introMuteBtn.textContent = m ? 'SOUND OFF' : 'SOUND ON';
    dom.introMuteBtn.classList.toggle('active', !m);
    dom.introMuteBtn.setAttribute('aria-pressed', String(!m));
  }

  function toggleMute() {
    audio.unlock();
    const m = audio.toggleMuted();
    syncMuteUi();
    showToast(m ? 'SOUND OFF' : 'SOUND ON', 1.4);
  }

  function updateHud(dt) {
    const p = player;
    const racingLike = state.mode === 'racing' || state.mode === 'paused';
    const targetSpeed = racingLike ? Math.abs(p.vLong) * 3.6 : 0;
    const sdt = Math.max(dt, 0.0001);
    state.displaySpeed += (targetSpeed - state.displaySpeed) * (1 - Math.exp(-sdt * 10));

    const sv = clamp(state.displaySpeed, 0, speedoMax);
    const frac = sv / speedoMax;
    const angle = arcStart + (arcEnd - arcStart) * frac;
    dom.needle.setAttribute('transform', `rotate(${angle.toFixed(2)} 130 130)`);
    dom.speedArc.style.strokeDashoffset = `${speedo.arcLength * (1 - frac)}`;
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
          while (g < 6 && kmh > gearTops[g - 1]) g++;
          const lower = g === 1 ? 0 : gearTops[g - 2];
          const gf = clamp((kmh - lower) / (gearTops[g - 1] - lower), 0, 1);
          rpm = 1.8 + gf * 5.2;
          gear = String(g);
        }
      }
    }
    state.hudGear = gear;
    state.hudRpm = rpm;
    setText(dom.gearValue, gear);
    setText(dom.rpmValue, rpm.toFixed(1));

    // race numbers
    const lapNow = state.mode === 'intro' || state.mode === 'countdown' ? 1 : Math.min(p.lapsDone + 1, totalLaps);
    setText(dom.lapCurrent, String(lapNow));

    const pos = state.mode === 'finished' ? state.finalPosition : state.mode === 'intro' || state.mode === 'countdown' ? 2 : state.position;
    setText(dom.posCurrent, String(pos));
    setText(dom.posSuffix, ordinal(pos));

    const timeShown = state.mode === 'intro' || state.mode === 'countdown' ? 0 : state.raceTime;
    setText(dom.raceTime, fmtTime(timeShown));
    setText(dom.bestLap, fmtTime(state.bestLap));
  }

  return {
    setText,
    setOverlay,
    showToast,
    hideToast,
    setCountdown,
    hideCountdown,
    updateBestLapText,
    setRain,
    setGrade,
    setHudActive,
    syncMuteUi,
    toggleMute,
    updateHud,
  };
}
