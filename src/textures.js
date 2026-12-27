import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  Small helpers                                                      */
/* ------------------------------------------------------------------ */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasOf(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function asTexture(canvas, { srgb = false, repeat = true, anisotropy = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Turn a tileable grayscale height canvas into a tangent-space normal map. */
function heightToNormal(heightCanvas, strength = 2.2) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvasOf(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const at = (x, y) => src[((((y + h) % h) * w + ((x + w) % w)) * 4)] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

function hsl(h, s, l, a = 1) {
  return `hsla(${h}, ${s}%, ${l}%, ${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/*  Brick set (PBR: albedo, roughness, normal)                         */
/* ------------------------------------------------------------------ */

export function makeBrickTextures(seed = 11) {
  const W = 512;
  const H = 512;
  const rng = mulberry32(seed);
  const cols = 8;
  const rows = 16;
  const bw = W / cols;
  const bh = H / rows;

  const albedo = canvasOf(W, H);
  const rough = canvasOf(W, H);
  const height = canvasOf(W, H);
  const actx = albedo.getContext('2d');
  const rctx = rough.getContext('2d');
  const hctx = height.getContext('2d');

  actx.fillStyle = '#17161d';
  actx.fillRect(0, 0, W, H);
  rctx.fillStyle = '#e8e8e8';
  rctx.fillRect(0, 0, W, H);
  hctx.fillStyle = '#2e2e2e';
  hctx.fillRect(0, 0, W, H);

  for (let r = 0; r < rows; r++) {
    const shift = r % 2 === 0 ? 0 : -bw / 2;
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + shift;
      const y = r * bh;
      const tone = rng();
      const hue = 224 + tone * 30 + (rng() - 0.5) * 28;
      const sat = 12 + rng() * 18;
      const light = 31 + rng() * 17;
      const gap = 2.4;

      actx.fillStyle = hsl(hue, sat, light);
      roundRect(actx, x + gap, y + gap, bw - gap * 2, bh - gap * 2, 2.5);
      actx.fill();

      // a soft top highlight and dirty bottom edge
      const g = actx.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, `rgba(255,255,255,${0.06 + rng() * 0.07})`);
      g.addColorStop(0.45, 'rgba(255,255,255,0)');
      g.addColorStop(1, `rgba(0,0,0,${0.14 + rng() * 0.16})`);
      actx.fillStyle = g;
      roundRect(actx, x + gap, y + gap, bw - gap * 2, bh - gap * 2, 2.5);
      actx.fill();

      // brick grain
      for (let k = 0; k < 14; k++) {
        const px = x + gap + rng() * (bw - gap * 2);
        const py = y + gap + rng() * (bh - gap * 2);
        actx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.10)';
        actx.fillRect(px, py, 1 + rng() * 3, 1 + rng() * 2);
      }

      const rv = Math.round(178 + rng() * 46);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + gap, y + gap, bw - gap * 2, bh - gap * 2);

      const hv = Math.round(170 + rng() * 44);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      roundRect(hctx, x + gap, y + gap, bw - gap * 2, bh - gap * 2, 2.5);
      hctx.fill();
    }
  }

  return {
    map: asTexture(albedo, { srgb: true }),
    roughnessMap: asTexture(rough),
    normalMap: asTexture(heightToNormal(height, 2.6)),
  };
}

/* ------------------------------------------------------------------ */
/*  Asphalt + noise (used by the wet road shader)                      */
/* ------------------------------------------------------------------ */

export function makeAsphaltTextures(seed = 31) {
  const S = 512;
  const rng = mulberry32(seed);
  const c = canvasOf(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1c1e25';
  ctx.fillRect(0, 0, S, S);

  // broad tonal blotches
  for (let i = 0; i < 26; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 50 + rng() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng() > 0.5;
    g.addColorStop(0, dark ? 'rgba(5,6,10,0.22)' : 'rgba(80,85,100,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // gravel + grain
  for (let i = 0; i < 14000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const v = 24 + rng() * 74;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 7},${0.25 + rng() * 0.55})`;
    const s = rng() < 0.92 ? 1 : 1.5 + rng() * 2;
    ctx.fillRect(x, y, s, s);
  }

  // aggregate flecks
  for (let i = 0; i < 140; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = `rgba(${120 + rng() * 50},${124 + rng() * 50},${134 + rng() * 50},${0.10 + rng() * 0.15})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5 + rng() * 3, 1 + rng() * 2, rng() * 3.14, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: asTexture(c, { srgb: true }),
  };
}

export function makeNoiseTexture(seed = 77) {
  const S = 256;
  const rng = mulberry32(seed);
  const c = canvasOf(S, S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const p = Array.from({ length: 16 }, () => rng() * Math.PI * 2);

  const wave = (u, v, fx, fy, ph) => Math.sin(Math.PI * 2 * (u * fx + v * fy) + ph);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const i = (y * S + x) * 4;

      // R,G: smooth low-frequency masks for puddles and tonal patches
      const r = 0.5 + 0.2 * wave(u, v, 2, 1, p[0]) + 0.17 * wave(u, v, -1, 3, p[1]) + 0.08 * wave(u, v, 4, 2, p[2]);
      const g = 0.5 + 0.25 * wave(u, v, 1, 2, p[3]) + 0.16 * wave(u, v, 3, -1, p[4]) + 0.07 * wave(u, v, -2, 4, p[5]);

      // B: higher frequency ripples for the reflected image
      const b = 0.5 + 0.22 * wave(u, v, 7, 3, p[6]) + 0.18 * wave(u, v, -5, 8, p[7]) + 0.10 * wave(u, v, 11, 4, p[8]);

      img.data[i] = THREE.MathUtils.clamp(r, 0, 1) * 255;
      img.data[i + 1] = THREE.MathUtils.clamp(g, 0, 1) * 255;
      img.data[i + 2] = THREE.MathUtils.clamp(b, 0, 1) * 255;
      img.data[i + 3] = rng() * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return asTexture(c);
}

/* ------------------------------------------------------------------ */
/*  Procedural PBR car paint with rust + scratches                     */
/* ------------------------------------------------------------------ */

export function makeCarPaintTextures(baseColor = '#c8321d', seed = 5) {
  const S = 1024;
  const rng = mulberry32(seed);

  // --- stable feature lists so every map lines up -----------------
  const clusters = [];
  const clusterCount = 30;
  for (let c = 0; c < clusterCount; c++) {
    const cx = rng() * S;
    // most rust lives low on each panel; a few chips sit higher up
    const cy = rng() < 0.74 ? S * (0.56 + Math.pow(rng(), 0.62) * 0.44) : S * (0.12 + rng() * 0.5);
    const spread = 26 + rng() * 74;
    const count = 14 + Math.floor(rng() * 24);
    const blobs = [];
    for (let b = 0; b < count; b++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 1.7) * spread;
      blobs.push({
        x: cx + Math.cos(a) * d * 1.35,
        y: cy + Math.sin(a) * d * 0.72,
        r: 5 + rng() * 17 * (1 - d / (spread * 1.5)),
        shade: rng(),
        alpha: 0.34 + rng() * 0.5,
      });
    }
    // a couple of drips running down from the patch
    const drips = [];
    for (let d = 0; d < 3; d++) {
      drips.push({
        x: cx + (rng() - 0.5) * spread * 1.5,
        len: 24 + rng() * 90,
        w: 1.5 + rng() * 4,
        alpha: 0.25 + rng() * 0.3,
      });
    }
    clusters.push({ cx, cy, blobs, drips });
  }

  const scratches = [];
  for (let i = 0; i < 120; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const ang = -0.5 + rng() * 1.9 + (rng() < 0.15 ? Math.PI / 2 : 0);
    const len = 22 + Math.pow(rng(), 1.8) * 260;
    const bend = (rng() - 0.5) * 30;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    scratches.push({
      x,
      y,
      mx: x + dx * 0.5 - Math.sin(ang) * bend,
      my: y + dy * 0.5 + Math.cos(ang) * bend,
      ex: x + dx,
      ey: y + dy,
      width: 0.6 + Math.pow(rng(), 2) * 2.6,
      alpha: 0.18 + rng() * 0.45,
      deep: rng() < 0.22,
      angle: ang,
      len,
    });
    // fine side-hairline next to wider gouges
    if (rng() < 0.4) {
      scratches.push({
        x: x + 2,
        y: y + 2,
        mx: x + dx * 0.5 + 2,
        my: y + dy * 0.5 + 2,
        ex: x + dx + 3,
        ey: y + dy + 3,
        width: 0.5,
        alpha: 0.14 + rng() * 0.2,
        deep: false,
        angle: ang,
        len,
      });
    }
  }

  const albedo = canvasOf(S);
  const height = canvasOf(S);
  const rough = canvasOf(S);
  const metal = canvasOf(S);
  const actx = albedo.getContext('2d');
  const hctx = height.getContext('2d');
  const rctx = rough.getContext('2d');
  const mctx = metal.getContext('2d');

  // --- base paint -------------------------------------------------
  actx.fillStyle = baseColor;
  actx.fillRect(0, 0, S, S);
  const sheen = actx.createLinearGradient(0, 0, S, S);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(0.65, 'rgba(0,0,0,0.08)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.10)');
  actx.fillStyle = sheen;
  actx.fillRect(0, 0, S, S);
  for (let i = 0; i < 7500; i++) {
    actx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.075)';
    actx.fillRect(rng() * S, rng() * S, 1 + rng() * 1.5, 1 + rng() * 1.5);
  }

  hctx.fillStyle = '#858585';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#3c3c3c'; // glossy clear coat (0.23)
  rctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = 44 + Math.floor(rng() * 34);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(rng() * S, rng() * S, 2, 2);
  }
  mctx.fillStyle = '#c8c8c8'; // metallic paint (0.78)
  mctx.fillRect(0, 0, S, S);

  // --- rust -------------------------------------------------------
  const rustStops = ['#2c130c', '#5f2411', '#8c3c17', '#b65a21', '#d17b33'];
  for (const cl of clusters) {
    for (const b of cl.blobs) {
      const col = rustStops[Math.floor(b.shade * (rustStops.length - 1))];
      const g = actx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, col);
      g.addColorStop(0.68, col);
      g.addColorStop(1, 'rgba(70,30,15,0)');
      actx.globalAlpha = b.alpha;
      actx.fillStyle = g;
      actx.beginPath();
      actx.ellipse(b.x, b.y, b.r * 1.35, b.r, b.shade * 2, 0, Math.PI * 2);
      actx.fill();

      const hg = hctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      hg.addColorStop(0, 'rgba(235,235,235,0.75)');
      hg.addColorStop(0.65, 'rgba(200,200,200,0.5)');
      hg.addColorStop(1, 'rgba(133,133,133,0)');
      hctx.globalAlpha = b.alpha;
      hctx.fillStyle = hg;
      hctx.beginPath();
      hctx.ellipse(b.x, b.y, b.r * 1.35, b.r, b.shade * 2, 0, Math.PI * 2);
      hctx.fill();

      const rg = rctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      rg.addColorStop(0, 'rgba(248,248,248,0.96)');
      rg.addColorStop(0.7, 'rgba(225,225,225,0.75)');
      rg.addColorStop(1, 'rgba(60,60,60,0)');
      rctx.globalAlpha = b.alpha;
      rctx.fillStyle = rg;
      rctx.beginPath();
      rctx.ellipse(b.x, b.y, b.r * 1.35, b.r, b.shade * 2, 0, Math.PI * 2);
      rctx.fill();

      // rust is not metallic
      mctx.globalAlpha = b.alpha * 0.95;
      mctx.fillStyle = '#181818';
      mctx.beginPath();
      mctx.ellipse(b.x, b.y, b.r * 1.2, b.r * 0.9, b.shade * 2, 0, Math.PI * 2);
      mctx.fill();
    }

    for (const d of cl.drips) {
      const dg = actx.createLinearGradient(0, cl.cy, 0, cl.cy + 160);
      dg.addColorStop(0, `rgba(112,48,20,${d.alpha})`);
      dg.addColorStop(1, 'rgba(80,32,14,0)');
      actx.fillStyle = dg;
      actx.fillRect(d.x, cl.cy, d.w, d.len);
      rctx.fillStyle = 'rgba(220,220,220,0.3)';
      rctx.fillRect(d.x, cl.cy, d.w, d.len * 0.7);
    }
  }

  // --- scratches --------------------------------------------------
  for (const s of scratches) {
    actx.globalAlpha = s.alpha;
    actx.strokeStyle = s.deep ? '#17110d' : '#f1dfc4';
    actx.lineWidth = s.width;
    actx.lineCap = 'round';
    actx.beginPath();
    actx.moveTo(s.x, s.y);
    actx.quadraticCurveTo(s.mx, s.my, s.ex, s.ey);
    actx.stroke();

    hctx.globalAlpha = Math.min(1, s.alpha + 0.25);
    hctx.strokeStyle = s.deep ? '#303030' : '#525252';
    hctx.lineWidth = s.width;
    hctx.lineCap = 'round';
    hctx.beginPath();
    hctx.moveTo(s.x, s.y);
    hctx.quadraticCurveTo(s.mx, s.my, s.ex, s.ey);
    hctx.stroke();

    rctx.globalAlpha = 1;
    rctx.strokeStyle = s.deep ? 'rgba(185,185,185,0.85)' : 'rgba(155,155,155,0.72)';
    rctx.lineWidth = s.width;
    rctx.lineCap = 'round';
    rctx.beginPath();
    rctx.moveTo(s.x, s.y);
    rctx.quadraticCurveTo(s.mx, s.my, s.ex, s.ey);
    rctx.stroke();

    mctx.globalAlpha = 1;
    mctx.strokeStyle = s.deep ? '#3a3a3a' : '#969696';
    mctx.lineWidth = s.width;
    mctx.lineCap = 'round';
    mctx.beginPath();
    mctx.moveTo(s.x, s.y);
    mctx.quadraticCurveTo(s.mx, s.my, s.ex, s.ey);
    mctx.stroke();
  }
  actx.globalAlpha = 1;

  return {
    map: asTexture(albedo, { srgb: true }),
    roughnessMap: asTexture(rough),
    metalnessMap: asTexture(metal),
    normalMap: asTexture(heightToNormal(height, 2.4)),
  };
}

/* ------------------------------------------------------------------ */
/*  Generic sprites                                                    */
/* ------------------------------------------------------------------ */

export function makeGlowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.35)') {
  const S = 256;
  const c = canvasOf(S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.22, mid);
  g.addColorStop(0.55, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return asTexture(c, { repeat: false, anisotropy: 1 });
}

export function makeShadowTexture() {
  const S = 256;
  const c = canvasOf(S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.92)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.62)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return asTexture(c, { repeat: false, anisotropy: 1 });
}

export function makeHeadlightPoolTexture() {
  const W = 256;
  const H = 512;
  const c = canvasOf(W, H);
  const ctx = c.getContext('2d');
  // Two soft, overlapping headlight pools. Canvas top = near the bumper
  // (textures are flipped on upload), so the light fades as it stretches ahead.
  ctx.globalCompositeOperation = 'lighter';
  for (const fx of [0.33, 0.67]) {
    ctx.save();
    ctx.translate(fx * W, 40);
    ctx.scale(0.62, 2.35);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 118);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.12, 'rgba(255,248,226,0.62)');
    g.addColorStop(0.34, 'rgba(255,240,204,0.26)');
    g.addColorStop(0.66, 'rgba(255,232,188,0.07)');
    g.addColorStop(1, 'rgba(255,226,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return asTexture(c, { repeat: false, anisotropy: 4 });
}

/* ------------------------------------------------------------------ */
/*  Neon signs (canvas drawn, used with HDR emissive material)         */
/* ------------------------------------------------------------------ */

const SIGN_PALETTES = [
  { bg: ['#150319', '#3b072f'], neon: '#ff2d95', hot: '#fff1fb', accent: '#22e6ff' },
  { bg: ['#031018', '#072839'], neon: '#22e6ff', hot: '#effdff', accent: '#ffb52e' },
  { bg: ['#180b02', '#321404'], neon: '#ff9d1e', hot: '#fff6e6', accent: '#ff335f' },
  { bg: ['#071309', '#0e2a17'], neon: '#4dff9a', hot: '#f1fff6', accent: '#ffe45c' },
  { bg: ['#12041d', '#251045'], neon: '#b06bff', hot: '#f8f0ff', accent: '#ff4fd8' },
  { bg: ['#190307', '#3c0812'], neon: '#ff3b4e', hot: '#fff0f1', accent: '#ffcf5a' },
];

export function makeSignTexture({ title, sub = '', palette = 0, vertical = false, seed = 1, badge = '' }) {
  const rng = mulberry32(seed);
  const W = vertical ? 320 : 704;
  const H = vertical ? 704 : 288;
  const c = canvasOf(W, H);
  const ctx = c.getContext('2d');
  const p = SIGN_PALETTES[palette % SIGN_PALETTES.length];

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, p.bg[0]);
  bg.addColorStop(1, p.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // subtle inner glow blobs
  for (let i = 0; i < 4; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 80 + rng() * 170;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, p.neon + '55');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // diagonal accent stripes
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 10;
  for (let x = -H; x < W + H; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + H, 0);
    ctx.stroke();
  }
  ctx.restore();

  // border tube
  ctx.save();
  const pad = 14;
  ctx.shadowColor = p.neon;
  ctx.shadowBlur = 22;
  ctx.strokeStyle = p.neon;
  ctx.lineWidth = 7;
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 18);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = p.hot;
  ctx.lineWidth = 2;
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 18);
  ctx.stroke();
  ctx.restore();

  // text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawGlowText = (text, x, y, font, color, blur, repeat = 2) => {
    ctx.save();
    ctx.font = font;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.fillStyle = color;
    for (let i = 0; i < repeat; i++) ctx.fillText(text, x, y);
    ctx.shadowBlur = blur * 0.35;
    ctx.fillStyle = p.hot;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  if (vertical) {
    const letters = title.replace(/\s/g, '').split('');
    const top = 96;
    const step = (H - top * 2 - 24) / Math.max(letters.length - 1, 1);
    const size = Math.min(104, Math.floor(step * 1.32));
    letters.forEach((ch, i) => {
      drawGlowText(ch, W / 2, top + i * step, `900 ${size}px Impact, "Arial Black", sans-serif`, p.neon, 30);
    });
    if (sub) {
      ctx.save();
      ctx.font = '700 22px "Trebuchet MS", sans-serif';
      ctx.fillStyle = p.accent;
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = 14;
      ctx.fillText(sub, W / 2, H - 58);
      ctx.restore();
    }
  } else {
    const hasSub = Boolean(sub);
    const titleY = hasSub ? H * 0.42 : H * 0.5;
    let size = title.length > 11 ? 84 : title.length > 8 ? 98 : 114;
    ctx.font = `italic 900 ${size}px Impact, "Arial Black", sans-serif`;
    // shrink to fit
    let measured = ctx.measureText(title).width;
    const maxWidth = W - 86;
    if (measured > maxWidth) {
      size = Math.floor((size * maxWidth) / measured);
    }
    drawGlowText(title, W / 2, titleY, `italic 900 ${size}px Impact, "Arial Black", sans-serif`, p.neon, 34);
    if (hasSub) {
      ctx.save();
      ctx.font = '700 30px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillStyle = p.accent;
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = 16;
      ctx.fillText(sub, W / 2, H * 0.76);
      ctx.restore();
    }
    if (badge) {
      ctx.save();
      ctx.font = '900 22px "Trebuchet MS", sans-serif';
      ctx.fillStyle = p.hot;
      ctx.textAlign = 'left';
      ctx.shadowColor = p.neon;
      ctx.shadowBlur = 12;
      ctx.fillText(badge, 38, 38);
      ctx.restore();
    }
  }

  // scanlines
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#000';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1.5);
  ctx.restore();

  return asTexture(c, { repeat: false, srgb: true, anisotropy: 8 });
}
