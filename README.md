# Midnight Mile — Car Racing 3D

A neon, rain-soaked 3D street racing game built with **Three.js**, **Vite** and hand-written shaders. Pick one of four cars, race the rival over three laps of the Neon City circuit, drift through the corners, toggle the weather, switch the realism LEVEL from 0 to 9, and race your friends online with a short room code. Every texture, car body and sound is generated in code — there are no image, model or audio files to upload.

![Three.js](https://img.shields.io/badge/Three.js-r171-000000?logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Web Audio](https://img.shields.io/badge/Web%20Audio-procedural-ff6b35)

## Play

**Live demo:** https://car-racing-3d.pages.dev/

### Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Throttle |
| `S` / `↓` | Brake / reverse |
| `A` / `←` | Steer left |
| `D` / `→` | Steer right |
| `Space` | Handbrake drift |
| `M` | Mute / unmute all sound |
| `0` – `9` | Switch the realism LEVEL (0 = original look, 9 = full look) |
| `R` | Toggle rain + mirror road |
| `G` | Toggle movie color grade |
| `P` / `Esc` | Pause / resume |
| `Backspace` | Reset car onto the track |
| `Enter` | Start / race again |

Touch controls appear automatically on phones and small screens.

## Game features

- **Garage with four cars.** Each car is an original low-poly 3D model that follows a real-world car class: a mid-engine wedge supercar, a long-hood muscle coupe, a rear-engine sports coupe and a boxy street tuner with a GT wing. Each has its own body, lights, wheels and driving stats.
- **Eight paints.** Choose from Lava Orange, Cobalt Blue, Rosso Red, Giallo Yellow, Pearl Silver, Acid Green, Midnight Violet and Graphite. The paint is procedural PBR with clear coat, wear, rust and scratches. Your car and paint are saved in `localStorage`.
- **Track map.** A live minimap in the HUD shows the circuit, the start line, your car (pulsing orange), the rival (blue) and every online racer in their paint colour.
- **Online races with a room code.** Create a room, share the 5-letter code, and up to five friends join (six racers in one room). The host starts the race for everyone. Remote cars appear in 3D with name tags, and the position counter covers every racer.
- **Procedural sound (Web Audio).** No audio files: the engine is built from layered oscillators and a low-pass filter driven by speed, gear and RPM; tire drift is band-passed noise plus a wobbling squeal; rain is filtered noise that follows the wetness; countdown beeps, the GO tone and UI clicks are short synth blips. Mute with the speaker button, the intro `SOUND ON/OFF` button, or `M`.
- **AI rival** on a curvature-limited racing line with gentle rubber-banding, plus soft car-to-car contact.
- **Arcade drift physics** with engine and brake forces, world-space velocity, lateral grip, handbrake slides, body roll and nose dive. Each car has different top speed, acceleration, grip and steering.
- **Three-lap race** with live position, lap timer, all-time best lap saved in `localStorage`, countdown, pause, finish results and wrong-way warning.
- **Analog + digital speedometer** with needle, arc, gear and RPM readout; responsive HUD, hero intro, garage and online panels, pause and finish overlays, mobile touch controls.

### Car roster

| Car | Body style | Top speed | Accel | Grip | Handling |
| --- | --- | --- | --- | --- | --- |
| **FALCO V12** | Mid-engine wedge supercar (Italian V12 class) | 63.5 | 23.0 | 7.0 | 1.00 |
| **STALLION GT** | Long-hood muscle coupe (American V8 class) | 62.2 | 24.4 | 6.6 | 0.95 |
| **COMET RS** | Rear-engine sports coupe (German flat-six class) | 60.8 | 23.3 | 7.7 | 1.10 |
| **SAKURA SIX** | Boxy street tuner with GT wing (Japanese class) | 61.8 | 23.9 | 7.2 | 1.04 |

The cars are original designs that follow real-world body classes. They do not use brand names, logos, badges or copied 3D models.

## Realism LEVEL (0–9)

Every visual upgrade sits behind one number, `LEVEL`, from 0 (the original look) to 9 (the full look). Press keys `0` to `9` to switch live, or call `__midnightMile.setLevel(n)`. The level is saved in `localStorage`. The world is generated from a fixed seed, so the same moment always gives the same picture.

| LEVEL | Change |
| --- | --- |
| 0 | Original look: instanced city, PBR maps, wet mirror road, bloom, beams, film grade |
| 1 | Instanced street parts (already in the base look) |
| 2 | Procedural PBR maps (already in the base look) |
| 3 | Cool key light that separates the cars from the street |
| 4 | Ground truth ambient occlusion (GTAO) pass at half size |
| 5 | Rain puddles and planar reflections (already in the base look) |
| 6 | Stronger bloom on signs, windows, lamps and tail lights |
| 7 | Thicker night mist and haze |
| 8 | Small camera shake at speed and rain that leans more with speed |
| 9 | Lens color fringe in the corners on top of the film grade |

## Race online

1. Press **RACE ONLINE** on the intro screen.
2. Enter your name.
3. **CREATE ROOM** — a 5-letter room code appears. Send it to your friends.
4. Friends open **RACE ONLINE**, type the code and press **JOIN ROOM**.
5. The lobby lists every racer and their car.
6. The host closes the panel, presses **START RACE**, and every guest starts the countdown with them.

Notes:

- Online play uses WebRTC data channels with the free public PeerJS broker for the first handshake. There is no game server, no account and no API key. The browsers talk to each other directly.
- A room lives in the host's browser. If the host leaves, the room closes and guests are told.
- If a connection fails, the panel shows a clear message (room not found, room full, server unreachable, host closed the room).
- Your name is saved in `localStorage`.

## The six rendering features

1. **Procedural instancing** — the whole street is generated in code. Buildings, lit windows, rooftop neon bands, curbs, lane markings, start grid, lamp poles, lamp heads, light pools and street hardware all use `THREE.InstancedMesh`. Nothing is imported from a model or texture file.
2. **PBR textures** — canvas-generated albedo, roughness, metalness and normal maps. Brick walls and pavements use tiled brick PBR sets; the car paint has layered rust patches, scratches, clear-coat roughness, metal flakes and a generated normal map.
3. **Planar reflections** — the road wraps a `Reflector` render target through a custom wet-asphalt shader. Dry weather gives textured tarmac; rain fills puddles with distorted mirror reflections of the city, signs and cars.
4. **Emissive bloom** — windows, neon signboards, rooftop bands, headlights and tail lamps use HDR colors and feed an `UnrealBloomPass` for a soft neon glow.
5. **Volumetric light** — additive cone shaders with soft edges, shaft streaks, drifting dust and lamp-to-ground falloff create visible beams under the streetlights and in front of the car.
6. **Color grading** — a final full-screen pass applies ACES filmic tone mapping, teal-shadow / warm-highlight split toning, an S-curve, saturation, cinematic vignette and film grain. Toggle it with `G`.

## Run locally

```bash
npm install
npm run dev       # http://localhost:3003
npm run build     # production build in dist/
npm run preview   # preview the production build
```

## Project layout

```
index.html            UI, HUD, overlays, garage + online panels
src/main.js           renderer, post-processing, race logic, HUD and wiring
src/levels.js         LEVEL 0-9 labels and clamping
src/util.js           small helpers (time format, ordinal numbers, safe localStorage)
src/speedo.js         speedometer dial builder
src/minimap.js        live track minimap
src/garage.js         garage car cards, stat bars and paint swatches
src/online.js         online panel, lobby list, remote 3D cars and name tags
src/camera.js         intro and chase camera with speed shake
src/hud.js            HUD text, toasts, countdown, weather toggles and mute button
src/controls.js       keyboard, touch and button wiring
src/physics.js        player motion, AI rival, contact and position ranking
src/track.js          closed circuit curve, samples, AI speed profile, ribbon meshes
src/city.js           instanced city, windows, lamps, beams, signs, wet-road scene
src/reflections.js    custom wet-asphalt planar reflection shader + Reflector setup
src/car.js            3D car factory: four body builders, wheels, lamps, light pools, animation
src/cars.js           car roster, paints, stat helpers
src/textures.js       procedural canvas textures (bricks, asphalt, rust/scratches, signs)
src/effects.js        volumetric beam shader, sky dome, rain particles, film grade pass
src/audio.js          procedural Web Audio: engine, tire skid, rain, countdown, UI click, mute
src/multiplayer.js    WebRTC room-code online play (PeerJS) with host-authoritative snapshots
src/style.css         base cinematic glass HUD and responsive layout
src/ui.css            extra styles: mute button, minimap, garage, online panels
```

## Notes

- The scene is fully procedural: no external images, 3D models, fonts or audio files are loaded. The only runtime dependency besides Three.js is `peerjs` for online play.
- Rendering uses WebGL 2. A discrete or modern integrated GPU is recommended for the full bloom + planar reflection stack.
- Sound starts after your first click, tap or key press, as browsers require.
