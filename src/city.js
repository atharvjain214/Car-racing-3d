import * as THREE from 'three';
import {
  ROAD_HALF,
  SIDEWALK_WIDTH,
  CURB_WIDTH,
  ROAD_Y,
  SIDEWALK_Y,
} from './track.js';
import {
  makeBrickTextures,
  makeGlowTexture,
  makeSignTexture,
  mulberry32,
} from './textures.js';
import { makeBeamGeometry, createBeamMaterial, createSky } from './effects.js';
import { createWetRoad } from './reflections.js';

const SIDEWALK_OUTER = ROAD_HALF + CURB_WIDTH + SIDEWALK_WIDTH;

/* ------------------------------------------------------------------ */
/*  Local geometry helpers                                             */
/* ------------------------------------------------------------------ */

/** Box with UVs in world metres (tile = 3.2 m) so bricks are never stretched. */
function makeBuildingGeometry(w, h, d, tile = 3.2) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, h / 2, 0);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    let u;
    let v;
    if (ny > 0.5) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (nx > 0.5) {
      u = pos.getZ(i) + d / 2;
      v = pos.getY(i);
    } else {
      u = pos.getX(i) + w / 2;
      v = pos.getY(i);
    }
    uv.setXY(i, u / tile, v / tile);
  }
  return geo;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

function setInstance(mesh, i, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(0, yaw, 0);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s);
  mesh.setMatrixAt(i, _m);
}

function finishInstances(mesh, name) {
  mesh.name = name;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  City builder                                                       */
/* ------------------------------------------------------------------ */

export function buildCity(scene, renderer, track, { asphaltMap, noiseMap }, initialSize = [1024, 512]) {
  const rng = mulberry32(2027);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  for (const t of [asphaltMap, noiseMap]) t.anisotropy = maxAniso;

  /* ---------------- atmosphere + lights ------------------------- */
  scene.background = new THREE.Color(0x03040c);
  scene.fog = new THREE.FogExp2(0x0a0d1a, 0.0068);

  const hemi = new THREE.HemisphereLight(0x5a74c0, 0x2a1620, 2.25);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0x9bb2ff, 1.45);
  moon.position.set(-160, 240, 90);
  scene.add(moon);

  const accentColors = [0xff2d95, 0x22d8ff, 0xff8a2a, 0x9a5cff, 0x2dffb0, 0xff3b55];
  const accentLight = [];
  const accentCount = 6;
  for (let i = 0; i < accentCount; i++) {
    const s = ((i + 0.4) / accentCount) * track.length;
    const side = i % 2 === 0 ? 1 : -1;
    const fr = track.frameAt(s);
    const lat = side * (ROAD_HALF + 2.6);
    const light = new THREE.PointLight(accentColors[i], 125, 62, 2);
    light.position.set(fr.x + fr.nx * lat, 6.2, fr.z + fr.nz * lat);
    scene.add(light);
    accentLight.push(light);
  }

  const sky = createSky();
  scene.add(sky.mesh);

  /* ---------------- ground + road + pavements ------------------- */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ color: 0x0a0c13, roughness: 0.92, metalness: 0.08 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.name = 'ground';
  scene.add(ground);

  const wetRoad = createWetRoad(scene, track, asphaltMap, noiseMap, initialSize[0], initialSize[1]);

  // brick textures for pavements and buildings
  const paveTex = makeBrickTextures(23);
  const wallTex = makeBrickTextures(58);
  for (const set of [paveTex, wallTex]) {
    for (const t of Object.values(set)) t.anisotropy = maxAniso;
  }
  paveTex.map.repeat.set(1, 1);
  wallTex.map.repeat.set(1, 1);

  const paveMat = new THREE.MeshStandardMaterial({
    map: paveTex.map,
    roughnessMap: paveTex.roughnessMap,
    normalMap: paveTex.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.95,
    metalness: 0.06,
    color: 0x9aa0b4,
  });

  const dashes = 5.0;
  for (const side of [-1, 1]) {
    const a = side > 0 ? ROAD_HALF + CURB_WIDTH : -(ROAD_HALF + CURB_WIDTH + SIDEWALK_WIDTH);
    const b = side > 0 ? ROAD_HALF + CURB_WIDTH + SIDEWALK_WIDTH : -(ROAD_HALF + CURB_WIDTH);
    const geo = track.ribbonGeometry({
      offsetA: a,
      offsetB: b,
      y: SIDEWALK_Y,
      uA: a / 3.2,
      uB: b / 3.2,
      vScale: 1 / 3.2,
    });
    const walk = new THREE.Mesh(geo, paveMat);
    walk.name = 'sidewalk';
    scene.add(walk);
  }

  // curbs (instanced)
  {
    const step = 3.0;
    const perSide = Math.floor(track.length / step);
    const geo = new THREE.BoxGeometry(CURB_WIDTH, 0.26, 3.06);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.05 });
    const mesh = new THREE.InstancedMesh(geo, mat, perSide * 2);
    let idx = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const s = ((i + 0.5) / perSide) * track.length;
        const fr = track.frameAt(s);
        const lat = side * (ROAD_HALF + CURB_WIDTH / 2);
        const x = fr.x + fr.nx * lat;
        const z = fr.z + fr.nz * lat;
        setInstance(mesh, idx, x, SIDEWALK_Y - 0.13, z, fr.yaw, 1, 1, 1);
        const v = 0.38 + rng() * 0.12;
        mesh.setColorAt(idx, _c.setRGB(v, v * 1.03, v * 1.16));
        idx++;
      }
    }
    scene.add(finishInstances(mesh, 'curbs'));
  }

  // lane markings: dashed centre line + solid-looking edges + start grid
  {
    const items = [];
    // centre dashes (amber)
    const centerStep = 9.0;
    const centerCount = Math.floor(track.length / centerStep);
    for (let i = 0; i < centerCount; i++) {
      const s = (i / centerCount) * track.length + 2.0;
      const fr = track.frameAt(s);
      items.push({ s, lat: 0, len: 3.1, w: 0.16, color: [0.95, 0.72, 0.28] });
    }
    // edge lines
    const edgeStep = 5.2;
    const edgeCount = Math.floor(track.length / edgeStep);
    for (const side of [-1, 1]) {
      for (let i = 0; i < edgeCount; i++) {
        const s = (i / edgeCount) * track.length;
        const fr = track.frameAt(s);
        items.push({
          s,
          lat: side * (ROAD_HALF - 0.42),
          len: 4.3,
          w: 0.16,
          color: side > 0 ? [0.72, 0.75, 0.85] : [0.72, 0.75, 0.85],
        });
      }
    }
    const geo = new THREE.BoxGeometry(1, 0.025, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.05,
      emissive: 0x262318,
      emissiveIntensity: 0.3,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      const fr = track.frameAt(it.s);
      const x = fr.x + fr.nx * it.lat;
      const z = fr.z + fr.nz * it.lat;
      setInstance(mesh, i, x, ROAD_Y + 0.012, z, fr.yaw, it.w, 1, it.len);
      mesh.setColorAt(i, _c.setRGB(it.color[0], it.color[1], it.color[2]));
    });
    scene.add(finishInstances(mesh, 'lane-markings'));

    // checkered start/finish strip at s = 0
    const cols = 10;
    const rows = 2;
    const tileGeo = new THREE.BoxGeometry(1, 0.03, 1);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.05,
      emissive: 0x222222,
      emissiveIntensity: 0.35,
    });
    const startMesh = new THREE.InstancedMesh(tileGeo, tileMat, cols * rows);
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lat = -ROAD_HALF + 0.7 + ((c + 0.5) / cols) * (ROAD_HALF * 2 - 1.4);
        const fr = track.frameAt(0.8 + r * 0.92);
        const x = fr.x + fr.nx * lat;
        const z = fr.z + fr.nz * lat;
        setInstance(startMesh, k, x, ROAD_Y + 0.016, z, fr.yaw, 1.3, 1, 0.86);
        const white = (r + c) % 2 === 0;
        startMesh.setColorAt(k, _c.setRGB(white ? 0.82 : 0.035, white ? 0.84 : 0.04, white ? 0.9 : 0.06));
        k++;
      }
    }
    scene.add(finishInstances(startMesh, 'start-grid'));
  }

  /* ---------------- procedural buildings ------------------------ */
  const families = [
    { w: 14, h: 34, d: 12 },
    { w: 18, h: 54, d: 15 },
    { w: 11, h: 22, d: 10 },
    { w: 22, h: 68, d: 17 },
    { w: 16, h: 42, d: 13 },
    { w: 10, h: 16, d: 9 },
    { w: 20, h: 30, d: 14 },
  ];

  const buildingTints = [
    [0.62, 0.68, 0.84],
    [0.9, 0.64, 0.56],
    [0.48, 0.72, 0.78],
    [0.72, 0.62, 0.9],
    [0.8, 0.78, 0.72],
    [0.56, 0.62, 0.72],
    [0.95, 0.58, 0.48],
  ];

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    roughnessMap: wallTex.roughnessMap,
    normalMap: wallTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 1.0,
    metalness: 0.04,
    color: 0xffffff,
  });

  const placed = [];
  const perFamily = families.map(() => []);
  const spacing = 24.0;
  const countPerSide = Math.floor(track.length / spacing);
  const minClear = SIDEWALK_OUTER + 0.85;

  for (let i = 0; i < countPerSide; i++) {
    for (const side of [-1, 1]) {
      const s = ((i + 0.5) / countPerSide) * track.length + (rng() - 0.5) * 4.0;
      const famIdx = Math.floor(rng() * families.length);
      const fam = families[famIdx];
      const fr = track.frameAt(s);
      const setback = 2.4 + rng() * 2.2;
      const lat = side * (SIDEWALK_OUTER + setback + fam.d / 2);
      const x = fr.x + fr.nx * lat;
      const z = fr.z + fr.nz * lat;
      const yaw = Math.atan2(fr.nx, fr.nz) + (rng() - 0.5) * 0.05;

      // reject footprints that would clip the pavement on tight bends
      let ok = true;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      for (let ix = -1; ix <= 1 && ok; ix++) {
        for (let iz = -1; iz <= 1 && ok; iz++) {
          if (ix === 0 && iz === 0) continue;
          const lx = (ix * fam.w) / 2;
          const lz = (iz * fam.d) / 2;
          const wx = x + lx * cos + lz * sin;
          const wz = z - lx * sin + lz * cos;
          if (track.minDistanceToCenterline(wx, wz) < minClear) ok = false;
        }
      }
      if (!ok) continue;

      const tint = buildingTints[Math.floor(rng() * buildingTints.length)];
      const shade = 0.72 + rng() * 0.38;
      const entry = {
        family: famIdx,
        x,
        z,
        yaw,
        w: fam.w,
        h: fam.h,
        d: fam.d,
        color: [tint[0] * shade, tint[1] * shade, tint[2] * shade],
      };
      placed.push(entry);
      perFamily[famIdx].push(entry);
    }
  }

  perFamily.forEach((list, famIdx) => {
    if (!list.length) return;
    const fam = families[famIdx];
    const geo = makeBuildingGeometry(fam.w, fam.h, fam.d, 3.2);
    const mesh = new THREE.InstancedMesh(geo, wallMat, list.length);
    list.forEach((b, i) => {
      setInstance(mesh, i, b.x, 0, b.z, b.yaw, 1, 1, 1);
      mesh.setColorAt(i, _c.setRGB(b.color[0], b.color[1], b.color[2]));
    });
    scene.add(finishInstances(mesh, `buildings-${famIdx}`));
  });

  /* ---------------- glowing windows (one InstancedMesh) --------- */
  {
    const litPalette = [
      [1.15, 0.62, 0.22, 0.3],
      [1.25, 0.75, 0.3, 0.16],
      [0.3, 0.7, 1.35, 0.18],
      [0.18, 0.8, 1.3, 0.09],
      [1.8, 0.28, 0.9, 0.07],
      [0.9, 0.95, 1.1, 0.2],
    ];
    const pickLit = () => {
      let r = rng();
      for (const p of litPalette) {
        r -= p[3];
        if (r <= 0) return p;
      }
      return litPalette[0];
    };

    const mats = [];
    const cols = [];
    const floorH = 3.25;
    const pitch = 2.45;
    const winW = 1.32;
    const winH = 1.02;
    const parent = new THREE.Matrix4();
    const local = new THREE.Matrix4();

    for (const b of placed) {
      _e.set(0, b.yaw, 0);
      _q.setFromEuler(_e);
      parent.compose(_p.set(b.x, 0, b.z), _q, _s.set(1, 1, 1));

      const faces = [
        { span: b.w, place: (u, y, out) => local.makeRotationY(0).setPosition(u, y, out) },
        { span: b.w, place: (u, y, out) => local.makeRotationY(Math.PI).setPosition(u, y, -out) },
        { span: b.d, place: (u, y, out) => local.makeRotationY(Math.PI / 2).setPosition(out, y, u) },
        { span: b.d, place: (u, y, out) => local.makeRotationY(-Math.PI / 2).setPosition(-out, y, u) },
      ];

      for (let f = 0; f < faces.length; f++) {
        const face = faces[f];
        const n = Math.max(1, Math.floor((face.span - 1.5) / pitch));
        const start = -((n - 1) * pitch) / 2;
        const outZ = f < 2 ? b.d / 2 + 0.035 : b.w / 2 + 0.035;
        for (let y = 4.5; y < b.h - 1.5; y += floorH) {
          for (let j = 0; j < n; j++) {
            if (rng() < 0.06) continue;
            const u = start + j * pitch;
            face.place(u, y, outZ);
            mats.push(new THREE.Matrix4().multiplyMatrices(parent, local));

            if (rng() < 0.48) {
              const p = pickLit();
              const dim = 0.35 + Math.pow(rng(), 0.7) * 0.65;
              cols.push(p[0] * dim, p[1] * dim, p[2] * dim);
            } else {
              const v = 0.003 + rng() * 0.009;
              cols.push(v * 0.5, v * 0.65, v * 1.1);
            }
          }
        }
      }
    }

    const windowGeo = new THREE.PlaneGeometry(winW, winH);
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const windows = new THREE.InstancedMesh(windowGeo, windowMat, mats.length);
    for (let i = 0; i < mats.length; i++) {
      windows.setMatrixAt(i, mats[i]);
      windows.setColorAt(i, _c.setRGB(cols[i * 3], cols[i * 3 + 1], cols[i * 3 + 2]));
    }
    scene.add(finishInstances(windows, 'windows'));
    windows.frustumCulled = false;
  }

  /* ---------------- rooftop neon bands -------------------------- */
  {
    const bandGeo = new THREE.BoxGeometry(1, 0.14, 0.16);
    const bandMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const tones = [
      [1.8, 0.5, 1.35],
      [0.3, 1.1, 1.85],
      [1.9, 0.8, 0.2],
      [1.0, 0.45, 1.9],
      [1.4, 1.35, 1.5],
    ];
    const bands = [];
    const parent = new THREE.Matrix4();
    const local = new THREE.Matrix4();

    for (const b of placed) {
      if (rng() < 0.38) continue;
      _e.set(0, b.yaw, 0);
      _q.setFromEuler(_e);
      parent.compose(_p.set(b.x, 0, b.z), _q, _s.set(1, 1, 1));
      const col = tones[Math.floor(rng() * tones.length)];
      const dim = 0.6 + rng() * 0.4;
      const y = b.h + 0.12;
      const add = (sx, sz, lx, lz, rotY) => {
        local.compose(
          _p.set(lx, y, lz),
          _q.setFromEuler(_e.set(0, rotY, 0)),
          _s.set(sx, 1, sz)
        );
        bands.push({
          matrix: new THREE.Matrix4().multiplyMatrices(parent, local),
          color: [col[0] * dim, col[1] * dim, col[2] * dim],
        });
      };
      add(b.w + 0.3, 1, 0, b.d / 2, 0);
      add(b.w + 0.3, 1, 0, -b.d / 2, 0);
      add(b.d + 0.3, 1, b.w / 2, 0, Math.PI / 2);
      add(b.d + 0.3, 1, -b.w / 2, 0, Math.PI / 2);
    }

    const mesh = new THREE.InstancedMesh(bandGeo, bandMat, bands.length);
    bands.forEach((b, i) => {
      mesh.setMatrixAt(i, b.matrix);
      mesh.setColorAt(i, _c.setRGB(b.color[0], b.color[1], b.color[2]));
    });
    scene.add(finishInstances(mesh, 'neon-roof-bands'));
    mesh.frustumCulled = false;
  }

  /* ---------------- street lights (instanced hardware + beams) - */
  const glowTex = makeGlowTexture();
  const beamTime = { value: 0 };
  let streetBeamMat;
  {
    const spacing = 34.0;
    const count = Math.max(8, Math.round(track.length / spacing));
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 8.6, 10);
    const armGeo = new THREE.BoxGeometry(0.13, 0.13, 3.3);
    const headGeo = new THREE.BoxGeometry(0.44, 0.17, 0.95);
    const bulbGeo = new THREE.SphereGeometry(0.17, 12, 8);
    const metal = new THREE.MeshStandardMaterial({ color: 0x1b2030, roughness: 0.42, metalness: 0.85 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(4.2, 2.3, 1.05) });
    const poleMesh = new THREE.InstancedMesh(poleGeo, metal, count);
    const armMesh = new THREE.InstancedMesh(armGeo, metal, count);
    const headMesh = new THREE.InstancedMesh(headGeo, metal, count);
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, count);

    const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: new THREE.Color().setRGB(0.62, 0.36, 0.17),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, count);
    poolMesh.renderOrder = 3;

    streetBeamMat = createBeamMaterial(new THREE.Color().setRGB(1.0, 0.6, 0.27), {
      intensity: 0.17,
      opacity: 1.0,
    });
    const beamGeo = makeBeamGeometry(8.15, 3.25, 'down');

    for (let i = 0; i < count; i++) {
      const s = ((i + 0.35) / count) * track.length;
      const side = i % 2 === 0 ? 1 : -1;
      const fr = track.frameAt(s);
      const baseLat = side * (ROAD_HALF + CURB_WIDTH + 0.82);
      const bx = fr.x + fr.nx * baseLat;
      const bz = fr.z + fr.nz * baseLat;
      const dx = -fr.nx * side;
      const dz = -fr.nz * side;
      const armYaw = Math.atan2(dx, dz);

      setInstance(poleMesh, i, bx, SIDEWALK_Y + 4.3, bz, 0, 1, 1, 1);
      setInstance(armMesh, i, bx + dx * 1.55, 8.62, bz + dz * 1.55, armYaw, 1, 1, 1);
      setInstance(headMesh, i, bx + dx * 3.05, 8.47, bz + dz * 3.05, armYaw, 1, 1, 1);
      setInstance(bulbMesh, i, bx + dx * 3.05, 8.28, bz + dz * 3.05, 0, 1, 1, 1);

      // warm pool on the tarmac
      setInstance(poolMesh, i, bx + dx * 5.1, ROAD_Y + 0.045, bz + dz * 5.1, armYaw, 11.5, 1, 13.5);

      // volumetric cone
      const beam = new THREE.Mesh(beamGeo, streetBeamMat);
      beam.position.set(bx + dx * 3.05, 8.24, bz + dz * 3.05);
      beam.name = 'volumetric-street-beam';
      scene.add(beam);

      // bloom-friendly glow sprite
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color().setRGB(1.55, 0.86, 0.4),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.62,
          toneMapped: false,
        })
      );
      glow.position.set(bx + dx * 3.05, 8.28, bz + dz * 3.05);
      glow.scale.setScalar(4.0);
      glow.renderOrder = 4;
      scene.add(glow);
    }

    scene.add(
      finishInstances(poleMesh, 'lamp-poles'),
      finishInstances(armMesh, 'lamp-arms'),
      finishInstances(headMesh, 'lamp-heads'),
      finishInstances(bulbMesh, 'lamp-bulbs'),
      finishInstances(poolMesh, 'lamp-pools')
    );
  }

  /* ---------------- neon signboards ----------------------------- */
  {
    const signs = [
      { title: 'NITRO', sub: 'FUEL YOUR NIGHT', palette: 0, badge: '24H' },
      { title: 'NEON', sub: 'MOTORS', palette: 1, badge: 'EST. 86' },
      { title: 'TURBO', sub: 'PERFORMANCE', palette: 2 },
      { title: 'RAMEN', sub: 'HOT · FRESH · LATE', palette: 5, badge: 'OPEN' },
      { title: 'HOTEL', sub: 'VACANCY', palette: 4, vertical: true },
      { title: 'DRIFT', sub: 'CLUB · SECTOR 9', palette: 3 },
      { title: 'ARCADE', sub: 'INSERT COIN', palette: 1, badge: 'PLAY' },
      { title: 'ZERO', sub: 'ELECTRIC SPEED', palette: 3 },
      { title: 'BAR', sub: 'LIVE · LOUD · LATE', palette: 0, vertical: true },
      { title: 'PULSE', sub: 'RADIO 98.6 FM', palette: 4 },
      { title: 'AUTO', sub: 'PARTS & REPAIR', palette: 2 },
      { title: 'VELOCITY', sub: 'STREET LEGAL', palette: 5 },
      { title: 'CLUB', sub: 'NEON NIGHTS', palette: 3, vertical: true },
    ];

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x141826, roughness: 0.38, metalness: 0.78 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1c2130, roughness: 0.45, metalness: 0.8 });

    signs.forEach((cfg, i) => {
      const lateral = SIDEWALK_OUTER - 0.55;
      const s = ((i + 0.25) / signs.length) * track.length;
      const side = i % 2 === 0 ? -1 : 1;
      const fr = track.frameAt(s);
      const x = fr.x + fr.nx * side * lateral;
      const z = fr.z + fr.nz * side * lateral;

      // Face the oncoming driver, angled a little toward the road so the
      // artwork reads clearly from the cockpit while racing past.
      const inwardX = -side * fr.nx;
      const inwardZ = -side * fr.nz;
      let faceX = -fr.tx + inwardX * 0.17;
      let faceZ = -fr.tz + inwardZ * 0.17;
      const fl = Math.hypot(faceX, faceZ) || 1;
      faceX /= fl;
      faceZ /= fl;
      const yaw = Math.atan2(faceX, faceZ);

      const tex = makeSignTexture({
        title: cfg.title,
        sub: cfg.sub,
        palette: cfg.palette,
        vertical: Boolean(cfg.vertical),
        seed: 100 + i * 7,
        badge: cfg.badge || '',
      });
      tex.anisotropy = maxAniso;

      const w = cfg.vertical ? 2.5 : 6.3;
      const h = cfg.vertical ? 5.4 : 2.58;
      const cy = cfg.vertical ? 6.35 : 5.65 + (rng() - 0.5) * 0.9;

      const group = new THREE.Group();
      group.position.set(x, cy, z);
      group.rotation.y = yaw;

      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, h + 0.28, 0.2), frameMat);
      frame.position.z = -0.03;
      group.add(frame);

      const faceMat = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color().setScalar(1.3),
        toneMapped: false,
      });
      const faceGeo = new THREE.PlaneGeometry(w, h);
      const face = new THREE.Mesh(faceGeo, faceMat);
      face.position.z = 0.085;
      group.add(face);
      // double-sided artwork so the sign also reads from the other direction
      const back = new THREE.Mesh(faceGeo, faceMat);
      back.position.z = -0.145;
      back.rotation.y = Math.PI;
      group.add(back);

      const postH = Math.max(0.4, cy - h / 2 - SIDEWALK_Y);
      const postGeo = new THREE.CylinderGeometry(0.085, 0.1, postH, 8);
      for (const px of [-w * 0.32, w * 0.32]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(px, -h / 2 - 0.14 - postH / 2, -0.13);
        group.add(post);
      }
      scene.add(group);
    });
  }

  /* ---------------- runtime update ------------------------------ */
  function update(time, wetness, cameraPos) {
    wetRoad.uniforms.uTime.value = time;
    wetRoad.uniforms.uWetness.value = wetness;
    if (streetBeamMat) {
      streetBeamMat.uniforms.uTime.value = time;
      streetBeamMat.uniforms.uWetness.value = wetness;
    }
    sky.uniforms.uTime.value = time;
    if (cameraPos) sky.mesh.position.copy(cameraPos);
  }

  return {
    road: wetRoad.road,
    roadUniforms: wetRoad.uniforms,
    wetRoad,
    sky,
    update,
    resize(w, h) {
      wetRoad.resize(w, h);
    },
  };
}
