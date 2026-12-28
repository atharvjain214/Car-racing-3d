import * as THREE from 'three';
import { mulberry32 } from './textures.js';

/* ------------------------------------------------------------------ */
/*  Volumetric light beams (additive cone shafts)                      */
/* ------------------------------------------------------------------ */

export function makeBeamGeometry(length, radius, direction = 'down', tilt = 0.055) {
  const geo = new THREE.ConeGeometry(radius, length, 30, 10, true);
  // Move the apex to the origin and let the beam extend toward -Y.
  geo.translate(0, -length / 2, 0);
  if (direction === 'forward') {
    // apex at origin, base toward +Z and slightly down
    geo.rotateX(-Math.PI / 2 + tilt);
  }
  return geo;
}

export function createBeamMaterial(color, { intensity = 1, opacity = 1 } = {}) {
  return new THREE.ShaderMaterial({
    name: 'VolumetricBeam',
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uOpacity: { value: opacity },
      uWetness: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        vec4 mv = viewMatrix * world;
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform float uWetness;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        // Soft cone edges: bright where the surface faces the camera,
        // transparent at the silhouette.
        float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float edge = pow(clamp(facing, 0.0, 1.0), 1.55);

        // Bright at the lamp (uv.y = 1), fading toward the open base.
        float along = pow(clamp(vUv.y, 0.0, 1.0), 1.9);

        // Shafts of light and drifting dust make the cone read as a volume.
        float streak = 0.78 + 0.22 * sin(vUv.x * 43.0 + uTime * 0.7);
        streak *= 0.86 + 0.14 * sin(vUv.x * 17.0 - uTime * 0.4);
        float dust = 0.85 + 0.15 * sin(vWorldPos.y * 2.2 + vWorldPos.x * 1.3 + uTime * 0.55);

        float rainBoost = mix(0.78, 1.22, uWetness);
        float a = edge * along * streak * dust * uIntensity * uOpacity * rainBoost;

        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/* ------------------------------------------------------------------ */
/*  Night sky dome                                                     */
/* ------------------------------------------------------------------ */

export function createSky() {
  const uniforms = {
    uTime: { value: 0 },
    uTop: { value: new THREE.Color().setRGB(0.006, 0.009, 0.035) },
    uHorizon: { value: new THREE.Color().setRGB(0.075, 0.04, 0.15) },
    uGlowA: { value: new THREE.Color().setRGB(0.26, 0.055, 0.2) },
    uGlowB: { value: new THREE.Color().setRGB(0.04, 0.1, 0.3) },
  };

  const mat = new THREE.ShaderMaterial({
    name: 'NightSky',
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGlowA;
      uniform vec3 uGlowB;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;

        float t = clamp(h * 1.25, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(t, 0.52));

        // warm city glow sitting on the horizon
        float band = exp(-max(h, 0.0) * 9.0);
        float warm = 0.55 + 0.45 * sin(d.x * 3.1 + d.z * 2.3 + 0.8);
        col += uGlowA * band * warm * 0.8;

        // cool bloom of light pollution on the other side
        float cool = exp(-max(h, 0.0) * 14.0) * (0.5 + 0.5 * sin(d.x * 5.0 - d.z * 1.4 + 2.0));
        col += uGlowB * cool * 0.9;

        // stars high in the sky
        if (h > 0.06) {
          vec2 suv = d.xz / (h + 0.42) * 11.0;
          vec2 id = floor(suv);
          vec2 f = fract(suv) - 0.5;
          float rnd = hash21(id);
          float star = step(0.982, rnd);
          vec2 off = vec2(hash21(id + 13.7), hash21(id + 7.1)) - 0.5;
          float dist = length(f + off * 0.5);
          star *= smoothstep(0.11, 0.0, dist);
          float twinkle = 0.65 + 0.35 * sin(uTime * 1.8 + rnd * 50.0);
          col += vec3(0.7, 0.8, 1.0) * star * twinkle * 2.4 * smoothstep(0.06, 0.32, h);
        }

        // below the horizon
        if (h < 0.0) {
          col = mix(col, vec3(0.002, 0.003, 0.007), clamp(-h * 5.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

/* ------------------------------------------------------------------ */
/*  Rain streaks (shader points)                                       */
/* ------------------------------------------------------------------ */

export function createRain(count = 2800) {
  const rng = mulberry32(901);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (rng() * 2 - 1) * 34;
    positions[i * 3 + 1] = rng() * 26;
    positions[i * 3 + 2] = (rng() * 2 - 1) * 34;
    seeds[i] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uAmount: { value: 1 },
    uPixelRatio: { value: 1 },
    uCenter: { value: new THREE.Vector3() },
    uLean: { value: 0.075 },
    uColor: { value: new THREE.Color().setRGB(0.48, 0.62, 0.9) },
  };

  const mat = new THREE.ShaderMaterial({
    name: 'RainStreaks',
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uAmount;
      uniform float uPixelRatio;
      uniform vec3 uCenter;
      uniform float uLean;
      varying float vFade;

      void main() {
        float span = 26.0;
        float speed = 28.0 + aSeed * 18.0;
        float y = mod(position.y - uTime * speed, span);
        vec3 p;
        p.x = position.x + uCenter.x + (span - y) * uLean;
        p.y = y;
        p.z = position.z + uCenter.z;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = (140.0 + aSeed * 80.0) * uPixelRatio / max(1.0, -mv.z);
        gl_PointSize = clamp(size, 1.5, 30.0) * mix(0.7, 1.0, uAmount);
        vFade = smoothstep(46.0, 10.0, -mv.z) * smoothstep(0.4, 2.8, -mv.z) * uAmount;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAmount;
      varying float vFade;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float slant = c.x + c.y * 0.24;
        float line = smoothstep(0.055, 0.0, abs(slant));
        float ends = smoothstep(0.5, 0.26, abs(c.y));
        float a = line * ends * 0.62 * vFade;
        if (a < 0.008) discard;
        gl_FragColor = vec4(uColor * (0.72 + 0.28 * ends), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'rain';
  points.frustumCulled = false;
  points.renderOrder = 6;
  return { points, uniforms };
}

/* ------------------------------------------------------------------ */
/*  Final pass: filmic tone map + movie color grade                    */
/* ------------------------------------------------------------------ */

export const GradeShader = {
  name: 'MovieGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uExposure: { value: 1.1 },
    uGrade: { value: 1.0 },
    uFringe: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uGrade;
    uniform float uFringe;
    varying vec2 vUv;

    vec3 acesFilmic(vec3 x) {
      // Narkowicz ACES fit
      x *= uExposure;
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      // lens color fringe: red and blue split gently, in the corners only
      vec2 fringeDir = vUv - 0.5;
      float fringeAmt = 0.003 * smoothstep(0.3, 0.82, length(fringeDir)) * uFringe;
      vec3 hdr;
      hdr.r = texture2D(tDiffuse, vUv + fringeDir * fringeAmt).r;
      hdr.g = texture2D(tDiffuse, vUv).g;
      hdr.b = texture2D(tDiffuse, vUv - fringeDir * fringeAmt).b;
      vec3 col = linearToSRGB(acesFilmic(hdr));
      vec3 plain = col;

      // --- cinematic grade (teal shadows, warm highlights) -----------
      vec3 g = col;
      float luma = dot(g, vec3(0.2126, 0.7152, 0.0722));

      // boost saturation and keep colour under control
      g = mix(vec3(luma), g, 1.16);
      g = max(g, 0.0);

      // split toning: cool the shadows, warm the highlights
      float shadows = smoothstep(0.55, 0.0, luma);
      float highlights = smoothstep(0.42, 1.0, luma);
      g += vec3(-0.018, 0.017, 0.058) * shadows * 0.62;
      g += vec3(0.060, 0.028, -0.034) * highlights * 0.62;

      // gentle S-curve and slightly crushed black point
      g = (g - 0.4) * 1.11 + 0.4;
      g = clamp(g, 0.0, 1.0);
      g = mix(g, g * g * (3.0 - 2.0 * g), 0.12);

      // anamorphic-width vignette
      vec2 q = vUv - 0.5;
      q.x *= 1.18;
      float vig = smoothstep(0.92, 0.3, length(q));
      g *= mix(1.0, 0.52 + 0.48 * vig, uGrade);

      // fine film grain
      float n = hash(vUv * vec2(1920.0, 1080.0) + floor(uTime * 24.0) * vec2(17.31, 41.77));
      g += (n - 0.5) * 0.042 * uGrade;

      // very light blue-black lift, like print film
      g = g * 0.985 + vec3(0.008, 0.012, 0.02) * uGrade;

      col = mix(plain, g, clamp(uGrade, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
