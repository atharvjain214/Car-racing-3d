import * as THREE from 'three';

export const ROAD_HALF = 7.4;
export const SIDEWALK_WIDTH = 4.8;
export const CURB_WIDTH = 0.36;
export const ROAD_Y = 0.02;
export const SIDEWALK_Y = 0.14;
export const TRACK_SAMPLES = 1400;

function lerpAngle(a, b, t) {
  const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
}

/**
 * Closed city circuit. All samples lie on y = 0, so the road always shares
 * one plane with the planar reflection.
 */
export class Track {
  constructor() {
    const raw = [
      [0, 108],
      [120, 105],
      [178, 82],
      [198, 25],
      [196, -35],
      [170, -88],
      [105, -108],
      [0, -110],
      [-105, -108],
      [-170, -88],
      [-196, -35],
      [-198, 25],
      [-178, 82],
      [-120, 105],
    ];
    this.curve = new THREE.CatmullRomCurve3(
      raw.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal'
    );

    const N = TRACK_SAMPLES;
    this.N = N;
    this.points = [];
    this.tangents = [];
    this.normals = [];
    this.dist = [];
    this.curvature = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const u = i / N;
      const p = this.curve.getPointAt(u);
      p.y = 0;
      const t = this.curve.getTangentAt(u);
      t.y = 0;
      t.normalize();
      // driver's right hand side (local +x when yaw = atan2(t.x, t.z))
      const n = new THREE.Vector3(t.z, 0, -t.x);
      this.points.push(p);
      this.tangents.push(t);
      this.normals.push(n);
    }

    let len = 0;
    for (let i = 0; i < N; i++) {
      this.dist.push(len);
      len += this.points[i].distanceTo(this.points[(i + 1) % N]);
    }
    this.length = len;
    this.ds = len / N;

    // signed curvature from how fast the tangent turns
    for (let i = 0; i < N; i++) {
      const a = this.tangents[(i - 2 + N) % N];
      const b = this.tangents[(i + 2) % N];
      const cross = a.x * b.z - a.z * b.x;
      const dot = THREE.MathUtils.clamp(a.x * b.x + a.z * b.z, -1, 1);
      const angle = Math.atan2(cross, dot);
      this.curvature[i] = Math.abs(angle) / (4 * this.ds);
    }

    this._buildAiSpeed();
  }

  _buildAiSpeed() {
    const N = this.N;
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      raw[i] = Math.min(57.5, Math.sqrt(20 / Math.max(this.curvature[i], 0.0004)));
    }
    // braking pass (walk backwards): a fast sample must be able to slow for
    // the corner ahead
    for (let pass = 0; pass < 4; pass++) {
      for (let k = N - 1; k >= 0; k--) {
        const next = (k + 1) % N;
        raw[k] = Math.min(raw[k], Math.sqrt(raw[next] * raw[next] + 2 * 13.0 * this.ds));
      }
    }
    // acceleration pass (walk forwards)
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < N; k++) {
        const prev = (k - 1 + N) % N;
        raw[k] = Math.min(raw[k], Math.sqrt(raw[prev] * raw[prev] + 2 * 8.5 * this.ds));
      }
    }
    this.aiSpeed = raw;
  }

  wrapS(s) {
    const L = this.length;
    return ((s % L) + L) % L;
  }

  frameAt(s) {
    const N = this.N;
    const L = this.length;
    const sw = this.wrapS(s);
    const f = (sw / L) * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);

    const p0 = this.points[i0];
    const p1 = this.points[i1];
    const t0 = this.tangents[i0];
    const t1 = this.tangents[i1];
    const n0 = this.normals[i0];
    const n1 = this.normals[i1];

    const tx = THREE.MathUtils.lerp(t0.x, t1.x, t);
    const tz = THREE.MathUtils.lerp(t0.z, t1.z, t);
    const tl = Math.hypot(tx, tz) || 1;
    const nx = tz / tl;
    const nz = -tx / tl;

    return {
      x: THREE.MathUtils.lerp(p0.x, p1.x, t),
      z: THREE.MathUtils.lerp(p0.z, p1.z, t),
      tx: tx / tl,
      tz: tz / tl,
      nx,
      nz,
      yaw: Math.atan2(tx, tz),
      s: sw,
      index: i0 + t,
      curvature: THREE.MathUtils.lerp(this.curvature[i0], this.curvature[i1], t),
    };
  }

  /** Position on the track at distance s with a sideways offset (right is +). */
  positionAt(s, lateral = 0, y = ROAD_Y) {
    const fr = this.frameAt(s);
    return new THREE.Vector3(fr.x + fr.nx * lateral, y, fr.z + fr.nz * lateral);
  }

  aiSpeedAt(s) {
    const N = this.N;
    const f = (this.wrapS(s) / this.length) * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    return THREE.MathUtils.lerp(this.aiSpeed[i0], this.aiSpeed[i1], t);
  }

  nearest(x, z) {
    const N = this.N;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const p = this.points[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const p = this.points[best];
    const t = this.tangents[best];
    const n = this.normals[best];
    return {
      index: best,
      u: best / N,
      s: this.dist[best],
      lateral: (x - p.x) * n.x + (z - p.z) * n.z,
      center: p,
      tangent: t,
      normal: n,
      yaw: Math.atan2(t.x, t.z),
      curvature: this.curvature[best],
    };
  }

  minDistanceToCenterline(x, z) {
    let bestD = Infinity;
    for (let i = 0; i < this.N; i += 2) {
      const p = this.points[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) bestD = d;
    }
    return Math.sqrt(bestD);
  }

  /**
   * Ribbon mesh following the circuit.
   * local=true builds it flat in the XY plane (normal +Z) so Reflector can
   * rotate it down onto y = ROAD_Y.
   */
  ribbonGeometry({
    offsetA,
    offsetB,
    y = 0,
    uA = 0,
    uB = 1,
    vScale = 1,
    local = false,
    doubleSided = false,
  }) {
    const N = this.N;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= N; i++) {
      const k = i % N;
      const p = this.points[k];
      const n = this.normals[k];
      const d = i === N ? this.length : this.dist[k];
      const ax = p.x + n.x * offsetA;
      const az = p.z + n.z * offsetA;
      const bx = p.x + n.x * offsetB;
      const bz = p.z + n.z * offsetB;
      const vi = i * 2;
      if (local) {
        positions[vi * 3 + 0] = ax;
        positions[vi * 3 + 1] = -az;
        positions[vi * 3 + 2] = 0;
        positions[vi * 3 + 3] = bx;
        positions[vi * 3 + 4] = -bz;
        positions[vi * 3 + 5] = 0;
      } else {
        positions[vi * 3 + 0] = ax;
        positions[vi * 3 + 1] = y;
        positions[vi * 3 + 2] = az;
        positions[vi * 3 + 3] = bx;
        positions[vi * 3 + 4] = y;
        positions[vi * 3 + 5] = bz;
      }
      uvs[vi * 2 + 0] = uA;
      uvs[vi * 2 + 1] = d * vScale;
      uvs[vi * 2 + 2] = uB;
      uvs[vi * 2 + 3] = d * vScale;

      if (i < N) {
        const a = vi;
        const b = vi + 1;
        const c = vi + 2;
        const dd = vi + 3;
        indices.push(a, c, b, b, c, dd);
        if (doubleSided) indices.push(a, b, c, b, dd, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
}
