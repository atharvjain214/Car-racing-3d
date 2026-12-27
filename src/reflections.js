import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ROAD_HALF, ROAD_Y } from './track.js';

const WetRoadShader = {
  name: 'WetRoadShader',

  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tAsphalt: { value: null },
    tNoise: { value: null },
    uTime: { value: 0 },
    uWetness: { value: 1 },
    uAmbient: { value: new THREE.Color(2.1, 2.4, 3.5) },
    uFogColor: { value: new THREE.Color(0x0b1020) },
    uFogDensity: { value: 0.0068 },
  },

  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflCoord;
    varying vec3 vWorldPos;
    varying vec2 vRoadUv;

    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorldPos = world.xyz;
      vRoadUv = uv;
      vReflCoord = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,

  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tAsphalt;
    uniform sampler2D tNoise;
    uniform float uTime;
    uniform float uWetness;
    uniform vec3 uAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;

    varying vec4 vReflCoord;
    varying vec3 vWorldPos;
    varying vec2 vRoadUv;

    void main() {
      vec2 uv = vRoadUv;
      vec3 asphalt = texture2D(tAsphalt, uv).rgb;

      // Low-frequency masks: tonal patches, puddle shapes, ripple noise.
      float macro = texture2D(tNoise, uv * 0.045 + vec2(0.11, 0.23)).g;
      float puddleNoise = texture2D(tNoise, uv * 0.115 + vec2(0.37, 0.61)).r;
      float fineA = texture2D(tNoise, uv * 0.62 + vec2(uTime * 0.006, uTime * 0.009)).b - 0.5;
      float fineB = texture2D(tNoise, uv * 1.07 - vec2(uTime * 0.008, uTime * 0.004)).b - 0.5;

      float wet = clamp(uWetness, 0.0, 1.0);
      float edge = smoothstep(0.62, 0.92, abs(uv.x));
      float puddle = smoothstep(0.44, 0.66, puddleNoise + (0.5 - macro) * 0.26 + edge * 0.24);
      puddle *= wet;

      // Night-time asphalt base. Wet tarmac gets darker and cooler.
      vec3 base = asphalt;
      float lum = dot(base, vec3(0.299, 0.587, 0.114));
      base = mix(base, vec3(lum) * vec3(0.85, 0.94, 1.12), 0.3);
      vec3 color = base * uAmbient * mix(1.0, 0.62, wet);
      color += base * (0.35 + macro) * vec3(0.22, 0.26, 0.36) * (1.0 - wet * 0.35);
      color *= mix(1.0, 0.58, puddle);

      // Planar reflection, distorted by water ripples.
      vec2 ruv = vReflCoord.xy / max(vReflCoord.w, 0.0001);
      vec2 ripple = vec2(fineA, fineB);
      ripple += 0.35 * vec2(
        texture2D(tNoise, uv * 1.9 + vec2(uTime * 0.02, 0.0)).b - 0.5,
        texture2D(tNoise, uv * 1.9 - vec2(0.0, uTime * 0.017)).b - 0.5
      );
      ruv += ripple * wet * mix(0.0012, 0.0085, puddle);
      ruv = clamp(ruv, vec2(0.002), vec2(0.998));
      vec3 reflection = texture2D(tDiffuse, ruv).rgb;

      vec3 V = normalize(cameraPosition - vWorldPos);
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);

      // Wet road = damp sheen everywhere + mirror puddles.
      float mirror = wet * mix(0.24, 1.0, puddle);
      float reflAmt = clamp(mirror * mix(0.68, 1.0, fres), 0.0, 0.96);
      color = mix(color, reflection, reflAmt);

      // A tiny rough highlight for the dry surface so it still reads as tarmac.
      color += base * (1.0 - wet) * fres * 0.9;

      // Distance fog (matches the scene fog).
      float dist = length(cameraPosition - vWorldPos);
      float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
      color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

/**
 * Planar-reflection road. A Reflector renders the mirrored scene into a
 * half-float target, then this shader blends that reflection over PBR
 * asphalt. Wetness = 0 gives dry tarmac; wetness = 1 turns puddles to mirrors.
 */
export function createWetRoad(scene, track, asphaltMap, noiseMap, width = 1024, height = 512) {
  const geo = track.ribbonGeometry({
    offsetA: -ROAD_HALF,
    offsetB: ROAD_HALF,
    y: 0,
    uA: -ROAD_HALF / 8,
    uB: ROAD_HALF / 8,
    vScale: 1 / 8,
    local: true,
  });

  const road = new Reflector(geo, {
    shader: WetRoadShader,
    textureWidth: width,
    textureHeight: height,
    clipBias: 0.003,
    multisample: 4,
  });
  road.name = 'wet-road';
  road.rotation.x = -Math.PI / 2;
  road.position.y = ROAD_Y;
  road.matrixAutoUpdate = true;
  road.frustumCulled = false;
  road.renderOrder = 1;

  const u = road.material.uniforms;
  u.tAsphalt.value = asphaltMap;
  u.tNoise.value = noiseMap;

  scene.add(road);

  return {
    road,
    uniforms: u,
    resize(w, h) {
      road.getRenderTarget().setSize(Math.max(2, w), Math.max(2, h));
    },
  };
}
