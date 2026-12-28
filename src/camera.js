import * as THREE from 'three';

/* Chase and intro camera: follows the player car and stays inside the street canyon. */
export function createChaseCamera({ camera, player, track, roadHalf, roadY, getSpec }) {
  const clamp = THREE.MathUtils.clamp;
  let W = window.innerWidth;
  let H = window.innerHeight;

  const cam = {
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: 60,
  };
  let introOffset = false;
  let shakeOn = false;

  function setShake(on) {
    shakeOn = Boolean(on);
  }

  function setSize(w, h) {
    W = w;
    H = h;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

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

  function updateIntro(time) {
    const a = time * 0.105 + 0.58;
    const r = 8.2;
    const px = player.x;
    const pz = player.z;
    camera.position.set(px + Math.cos(a) * r, roadY + 2.0 + Math.sin(time * 0.27) * 0.3, pz + Math.sin(a) * r);
    camera.lookAt(px + 0.5, roadY + 0.72, pz + 0.08);
  }

  /** Keep the chase camera inside the street canyon so buildings never block it. */
  function keepCameraOnRoad(pos) {
    const nd = track.nearest(pos.x, pos.z);
    const limit = roadHalf - 0.55;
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
    const speedNorm = clamp(Math.abs(p.vLong) / getSpec().topSpeed, 0, 1);
    const back = 8.1 + speedNorm * 1.7;
    const height = 3.15 + speedNorm * 0.4;
    // steerVisual is negative in a right turn, so the camera drifts to the
    // outside (left) of the corner and shows the apex.
    const side = -p.steerVisual * 0.6;
    outPos.set(p.x - fx * back + rx * side, roadY + height, p.z - fz * back + rz * side);
    keepCameraOnRoad(outPos);
    outLook.set(p.x + fx * (5.2 + speedNorm * 5.0), roadY + 0.98, p.z + fz * (5.2 + speedNorm * 5.0));
  }

  function snap() {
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

  function update(dt) {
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

    const speedNorm = clamp(Math.abs(player.vLong) / getSpec().topSpeed, 0, 1);

    // LEVEL 8+: a very small camera shake at high speed, so the camera has weight
    if (shakeOn && speedNorm > 0.35) {
      const t = performance.now() / 1000;
      const amp = (speedNorm - 0.35) * 0.05;
      camera.position.x += Math.sin(t * 41.0) * amp;
      camera.position.y += Math.sin(t * 33.0 + 1.3) * amp * 0.6;
    }

    const targetFov = 60 + 13 * speedNorm;
    cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-Math.max(dt, 0.0001) * 3.2));
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
  }

  return { setSize, setShake, applyIntroProjection, clearIntroProjection, updateIntro, snap, update };
}
