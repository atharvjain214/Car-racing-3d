import * as THREE from 'three';

/* Player physics, AI rival, car-to-car contact and race position ranking. */
export function createPhysics({ track, state, player, rival, getRemotes, roadHalf, roadY, totalLaps, getSpec, showToast }) {
  const clamp = THREE.MathUtils.clamp;

  function updatePlayerMotion(p, dt, input) {
    const spec = getSpec();
    const maxSpeed = spec.topSpeed;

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
        const t = clamp(vLong / maxSpeed, 0, 1);
        dv += spec.accel * (1 - t * 0.74) * input.throttle;
      }
    }
    if (input.brake > 0) {
      if (vLong > 0.35) dv -= spec.brake * input.brake;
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
    vLong = clamp(vLong, -12.5, maxSpeed);

    // --- steering ---------------------------------------------------
    // +x is the driver's LEFT when the car faces +z, so a positive yaw rate
    // turns left. input.steer is +1 for right (D / ArrowRight) and -1 for
    // left (A / ArrowLeft), so the yaw rate takes the opposite sign.
    // The car turns from walking pace, and the yaw rate falls with speed so
    // full lock at top speed is calm. Normal steering is a grip turn: the
    // nose follows the front wheels and the car does not slide. Only the
    // handbrake (Space) drops the grip and lets the rear drift.
    const sp = Math.abs(vLong);
    const steerFactor = Math.min(1, sp / 3.5) * (1 - Math.min(1, sp / maxSpeed) * 0.66) * (handbrake ? 1.25 : 1.0);
    const yawRate = -input.steer * 1.05 * spec.steer * steerFactor * (vLong >= 0 ? 1 : -1);
    p.yaw += yawRate * dt;

    // --- velocity follows the nose strongly (handbrake: rear slides) --
    let wx = fx * vLong + rx * vLat;
    let wz = fz * vLong + rz * vLat;

    fx = Math.sin(p.yaw);
    fz = Math.cos(p.yaw);
    rx = Math.cos(p.yaw);
    rz = -Math.sin(p.yaw);
    const nLong = wx * fx + wz * fz;
    let nLat = wx * rx + wz * rz;
    const grip = handbrake ? 1.3 : spec.grip * 2.3;
    nLat *= Math.exp(-grip * dt);

    p.vx = fx * nLong + rx * nLat;
    p.vz = fz * nLong + rz * nLat;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.vLong = nLong;
    p.vLat = nLat;
    p.speed = Math.abs(nLong);

    // --- visuals ----------------------------------------------------
    // Negative steerVisual turns the front wheels (and the body roll) right.
    const steerVisTarget = clamp(-input.steer * (0.35 + 0.11 * Math.min(1, sp / 32)), -0.46, 0.46);
    p.steerVisual += (steerVisTarget - p.steerVisual) * Math.min(1, dt * 10);
    p.steerInput = input.steer;
    p.throttleVis += ((input.throttle > 0 ? 1 : 0) - p.throttleVis) * Math.min(1, dt * 8);
    const brakeTarget = Math.max(input.brake, handbrake ? 0.7 : 0);
    p.brakeVis += (brakeTarget - p.brakeVis) * Math.min(1, dt * 12);
  }

  function clampPlayerToTrack(p) {
    const nd = track.nearest(p.x, p.z);
    const limit = roadHalf - 1.05;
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
      if (r.lapsDone >= totalLaps) {
        r.finished = true;
        r.finishTime = raceTime;
        if (state.mode === 'racing') showToast('RIVAL FINISHED · PUSH TO THE LINE', 3.0);
      }
    }

    const fr = track.frameAt(r.s);
    r.x = fr.x + fr.nx * r.lateral;
    r.z = fr.z + fr.nz * r.lateral;
    r.yaw = fr.yaw;
    r.root.position.set(r.x, roadY, r.z);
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
    r.lateral = clamp(r.lateral - away * Math.min(1, best) * 0.5, -roadHalf + 1.25, roadHalf - 1.25);
    r.x = fr.x + fr.nx * r.lateral;
    r.z = fr.z + fr.nz * r.lateral;
    r.root.position.set(r.x, roadY, r.z);
  }

  /** 1-based race position for the player across the rival and online racers. */
  function rankOfYou() {
    const L = track.length;
    const me = { prog: player.lapsDone * L + player.s, fin: player.finished, ft: player.finishTime };
    let rank = 1;
    const ahead = (o) => {
      if (me.fin && o.fin) return (o.ft ?? Infinity) < (me.ft ?? Infinity);
      if (o.fin) return true;
      if (me.fin) return false;
      return o.prog > me.prog + 0.01;
    };
    if (ahead({ prog: rival.lapsDone * L + rival.s, fin: rival.finished, ft: rival.finishTime })) rank++;
    for (const rc of getRemotes().values()) if (ahead(rc)) rank++;
    return rank;
  }

  return { updatePlayerMotion, clampPlayerToTrack, updateRivalMotion, collideCars, rankOfYou };
}
