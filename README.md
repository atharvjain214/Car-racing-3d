# Midnight Mile — Car Racing 3D

A neon, rain-soaked 3D street racing game built with **Three.js**, **Vite** and hand-written shaders. Race a rival over three laps of the Neon City circuit, drift through the corners, toggle the weather, and watch the wet road turn into a mirror.

![Three.js](https://img.shields.io/badge/Three.js-r171-000000?logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)

## Play

**Live demo:** [car-racing-3d.pages.dev](https://car-racing-3d.pages.dev/)

### Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Throttle |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake drift |
| `R` | Toggle rain + mirror road |
| `G` | Toggle movie color grade |
| `P` / `Esc` | Pause / resume |
| `Backspace` | Reset car onto the track |
| `Enter` | Start / race again |

Touch controls appear automatically on phones and small screens.

## The six rendering features

1. **Procedural instancing** — the whole street is generated in code. Buildings, lit windows, rooftop neon bands, curbs, lane markings, start grid, lamp poles, lamp heads, light pools and street hardware all use `THREE.InstancedMesh`. Nothing is imported from a model or texture file.
2. **PBR textures** — canvas-generated albedo, roughness, metalness and normal maps. Brick walls and pavements use tiled brick PBR sets; the car paint has layered rust patches, scratches, clear-coat roughness, metal flakes and a generated normal map.
3. **Planar reflections** — the road wraps a `Reflector` render target through a custom wet-asphalt shader. Dry weather gives textured tarmac; rain fills puddles with distorted mirror reflections of the city, signs and cars.
4. **Emissive bloom** — windows, neon signboards, rooftop bands, headlights and tail lamps use HDR colors and feed an `UnrealBloomPass` for a soft neon glow.
5. **Volumetric light** — additive cone shaders with soft edges, shaft streaks, drifting dust and lamp-to-ground falloff create visible beams under the streetlights and in front of the car.
6. **Color grading** — a final full-screen pass applies ACES filmic tone mapping, teal-shadow / warm-highlight split toning, an S-curve, saturation, cinematic vignette and film grain. Toggle it with `G`.

## Game features

- Full 3D car built from rounded, tapered and PBR-shaded parts: body, glass canopy, roof, mirrors, diffuser, wing, exhausts, wide alloy wheels, brake discs, headlights, tail lamps, grille and rear plate.
- Two cars: your orange/rust racer and a blue rival with its own paint set.
- Arcade drift physics with longitudinal engine/brake forces, world-space velocity, lateral grip, handbrake slides, body roll and nose dive.
- Procedural closed Neon City circuit (1,078 m) with curvature-limited AI opponent and gentle rubber-banding.
- Three-lap race, live position, lap timer, all-time best lap saved in `localStorage`, countdown, pause, finish results and wrong-way warning.
- Analog + digital speedometer with needle, arc, gear and RPM readout.
- Responsive HUD, intro hero screen, finish and pause overlays, mobile touch controls.

## Run locally

```bash
npm install
npm run dev       # http://localhost:3003
npm run build     # production build in dist/
npm run preview   # preview the production build
```

## Project layout

```
index.html            UI, HUD, speedometer SVG, overlays
src/main.js           renderer, post-processing, race logic, physics, camera, input
src/track.js          closed circuit curve, samples, AI speed profile, ribbon meshes
src/city.js           instanced city, windows, lamps, beams, signs, wet-road scene
src/reflections.js    custom wet-asphalt planar reflection shader + Reflector setup
src/car.js            3D car model, wheels, lamps, light pools, animation
src/textures.js       procedural canvas textures (bricks, asphalt, rust/scratches, signs)
src/effects.js        volumetric beam shader, sky dome, rain particles, film grade pass
src/style.css         cinematic glass HUD and responsive layout
```

## Notes

- The scene is fully procedural: no external images, models, fonts or audio files are loaded.
- Rendering uses WebGL 2. A discrete or modern integrated GPU is recommended for the full bloom + planar reflection stack.
