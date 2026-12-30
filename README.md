# BECETTI HILL ADVENTURE

A complete, playable **3D off-road hill-climb racing game** built by **BECETTI** — original
procedural asset pipeline, a real raycast-wheel physics engine, six distinct worlds, a 3D
garage with upgrades/customisation, dynamic weather and a full save/progression system.

> Developer &amp; Publisher: **BECETTI** · Title: **BECETTI HILL ADVENTURE** · Version 1.0

---

## 1. Run it

```bash
npm install
npm run assets     # (optional) re-bake the whole Assets/ library from src/models.js + src/textures.js
npm run dev        # dev server on 0.0.0.0:5173 – open it in a browser
npm run test           # headless smoke test: 412 assertions (physics, terrain, data, saves, GLBs)
npm run check          # module-evaluation check for all 15 runtime modules, then the smoke test
npm run preview-assets # offline PNG previews of the cars / nature set into previews/
npm run icons          # redraw the authored UI icons (Assets/Icons/globe.png)
npm run build      # production bundle into dist/ (Assets/ copied alongside)
npm run preview    # serve the production build
```

Keyboard `↑/W` accelerate · `↓/S` brake · `←/A` `→/D` air balance &amp; steering · `P`/`Esc` pause ·
`R` restart · `C` cycle camera. Touch: on-screen pedals (mobile). Gamepad: RT/LT, left stick,
D-pad balance, Start to pause.

## 2. Architecture

| Module | Responsibility |
| --- | --- |
| `src/glb.mjs` | `ModelBuilder` (box/sphere/cylinder/torus/cone/extrude/lathe/displace) + a hand-written **GLB 2.0 writer** with PBR materials. Same code builds runtime meshes and bakes the asset library. |
| `src/textures.js` | Procedural **PBR** texture factory (albedo / normal / roughness) — terrain, rock, bark, leaves, mud, sand, snow, lava, tyre tread, metal, wood, carbon, glass, paint, sprites. Pure JS so it runs in Node at build time and in the browser. |
| `src/models.js` | All original geometry: 5 detailed cars, 6 tree species, rocks, grass tufts, bushes, flowers, cactus, coins, fuel cans, fences, gates, barns, hay, windmill, tractor, flags. |
| `tools/generate-assets.mjs` | Bakes `Assets/` (≈35 MB of `.glb`, `.png`, `.wav`). |
| `tools/render-preview.mjs` | Offline **software rasteriser** (no GPU / no browser): loads the baked GLBs through `GLTFLoader` and writes `previews/*.png` — every car assembled with its four wheels, a nature strip (tree, rock, bush, 220 grass tufts) and a wheel close-up. Used to eyeball silhouette, proportions and materials. |
| `tools/make-icon.mjs` | Draws the few UI icons the icon pack has no glyph for (`Assets/Icons/globe.png`) in the same 40 px flat-with-outline style. |
| `tools/module-check.mjs` | Evaluates every runtime module under the DOM stub — catches bad import specifiers, missing exports and top-level typos that would otherwise only surface in the browser. |
| `tools/smoke-test.mjs` | 412 headless assertions: utilities, data, saves, terrain, physics, asset library, model builders, GLB round-trip, and reference integrity (every asset path / DOM id / CSS class the code touches). |
| `src/data.js` | Worlds, stages, upgrades, paints, rims, achievements, daily challenges, quality presets, save defaults, `carStats()`. |
| `src/terrain.js` | Heightfield mountain terrain: streaming 120 m chunks, vertex-coloured splat PBR, surface classification (dirt/grass/mud/rock/sand/snow/ice) → traction. The mesh and the physics share one `heightAt()` source of truth. |
| `src/sky.js` | Gradient sky shader (sun disc, haze, stars), hemisphere + directional sun with a shadow camera that follows the car, drifting cloud sprites, rain / snow / ash particle weather, fog. |
| `src/vehicle.js` | `VehiclePhysics`: 4 raycast wheels, spring/damper suspension, per-wheel tire friction with surface-dependent traction, anti-roll bar, air-balance torque, chassis corner collisions, rollover + flip detection, RPM/slip/vibration. `VehicleView`: GLB body + independent wheels, **visible coil-over struts** that compress with travel, painted body, rim styles, body vibration. |
| `src/scenery.js` | GPU-instanced grass (two LOD bands), trees, rocks, bushes, flower billboards, props, plus coins / fuel cans / checkpoint gates. Deterministic placement — same world every run. |
| `src/particles.js` | `DustSystem` (1 400 GPU points, per-particle size/alpha/colour) and `TrackSystem` (2 600-quad ring buffer of tyre decals projected onto the terrain). |
| `src/audio.js` | WebAudio engine: per-car oscillator+noise engine driven by RPM/load, tyre skid by surface, wind, per-biome ambience (birds, rain, snow, volcano rumble), 15 baked WAV SFX, menu + world music. |
| `src/save.js` | localStorage save with schema migration, coins, bests, stage unlocks, achievements, daily challenges, export/import codes. |
| `src/input.js` | Keyboard + touch + gamepad merged into one control state. |
| `src/ui.js` | Main menu, world/stage select, garage, settings, achievements, statistics, dailies, HUD, results, toasts. |
| `src/game.js` | Renderer, garage showroom scene, run scene, camera modes, fuel/coin/checkpoint logic, results, quality presets, performance guard. |

## 3. Gameplay systems (all live, none faked)

* **Controls** — Accelerate, Brake, Air Balance Left, Air Balance Right (+ steering on the ground).
* **Fuel** — drains with throttle, speed and world; refilled by fuel cans (+26 %) and checkpoint gates (+12 %). Running dry ends the run.
* **Coins** — arched clusters and loops along the track; each is a real pickup with audio + spark burst.
* **Distance &amp; best record** — per world, shown live on the HUD and stored in the save.
* **6 worlds × 6 stages** — escalating distance, reward, hilliness and coin density; stages unlock by winning.
* **Daily challenges** — three deterministic challenges per calendar date, tracked during runs.
* **Rewards** — coins from distance, stage completion, top speed, air time and flips.
* **Achievements** — 12, auto-checked after every run/garage purchase, each paying coins.
* **End-of-run screen** — full breakdown, new-best flag, Replay, Next Stage, Menu.

## 4. Garage

Orbitable 3D showroom (drag to rotate, wheel to zoom) with the *actual* car model, paint and rims
applied. Five vehicles with distinct geometry and physics (rally hatch, pickup, SUV, dune buggy,
monster truck). Five upgrade lines — Engine, Tires, Suspension, Fuel Tank, Stability — each five
levels deep, each feeding directly into `carStats()` and therefore into power, grip, travel, tank
size and roll resistance. Ten paints and four rim styles.

## 5. Graphics

PBR materials throughout, ACES tone mapping, sRGB output, PMREM environment reflections per world,
shadow-mapped dynamic sun, vertex-coloured terrain splats with normal/roughness maps, instanced
vegetation with two LOD bands, GPU particle dust, projected tyre decals, animated clouds and
per-biome weather (forest rain, snow blizzard, volcanic ash, desert heat haze).

Quality presets **Low / Medium / High / Ultra** scale pixel ratio, shadow resolution and map size,
grass/tree/rock budgets, particle density, draw distance and terrain tessellation. A *performance
guard* steps the preset down automatically if frames drop below 34 fps for four seconds, which is
what keeps mid-range Android phones playable.

## 6. Assets

`Assets/` is generated, original and free of third-party licences — every mesh, texture and sound
is produced by this repository's code:

```
Vehicles/ VehicleTextures/ Environments/ Grass/ Trees/ Rocks/ Terrain/
Skyboxes/ Materials/ UI/ Icons/ Particles/ Sounds/ Music/
```

`Assets/UI` and `Assets/Icons` are the cropped BECETTI identity from the supplied
`BECETTI_HILL_ADVENTURE_ASSET_PACK`. That pack contained a concept sheet and a README stating it
held **no** production-ready 3D models, PBR maps, rigged vehicles or audio, so every production
asset in this repository was created from scratch instead (`.glb` + high-resolution PBR `.png` +
16-bit WAV), which also keeps the whole library commercially usable.

## 7. Notes on the recommended stack

The brief suggested Unity 6 (URP/HDRP, Wheel Colliders, Blender). This build targets the **web
runtime** because it has to be runnable, testable and previewable directly from the repository in
this environment — so it uses Three.js/WebGL with Vite instead of the Unity editor, a custom
raycast-wheel system instead of Wheel Colliders, and a procedural DCC-less pipeline instead of
manual Blender authoring. The systems map 1:1 onto Unity if you want a native build later:

| Here | Unity 6 equivalent |
| --- | --- |
| `VehiclePhysics` raycast wheels + spring/damper | Wheel Colliders / custom joint drive |
| `Terrain` heightfield chunks | Terrain engine tiles or job-system mesh chunks |
| `Sky` shader dome + directional light | HDRP/URP volumetric sky + shadowed main light |
| `GrassField`/`TreeField` InstancedMesh | GPU Instancing / vegetation API with LODGroups |
| `DustSystem`/`TrackSystem` | VFX Graph + Decal Projectors |
| `AudioEngine` WebAudio graph | AudioMixer + FMOD/native synthesis |
| `SaveSystem` localStorage | `PlayerPrefs` / JSON in `persistentDataPath` |
| Quality presets | URP/HDRP quality levels + scriptable render pipelines |

For Android ship the production build through a WebView or Capacitor; for Windows wrap `npm run
build` output with Tauri/Electron, or port the modules above using the mapping table — the game
data (`src/data.js`), asset library and physics tuning values transfer unchanged.

## 8. Verification

`npm run test` runs 412 assertions headlessly, including: the terrain mesh matching the physics
heightfield sample-for-sample, chunk streaming/unloading, every world being drivable (distance,
speed, wheel contact), braking to a stop, air-balance pitch, rollover detection, upgrades measurably
changing top speed, distinct per-car behaviour, save round-trips, achievement/daily logic, and a
GLTFLoader round-trip of every GLB verifying vertex counts, RGBA PBR material sets, real car
dimensions, tyre roundness and wheel width along the axle. The last section is a **reference
integrity** pass: every `Assets/...` string in `src/` and `index.html` (static and templated) must
resolve to a file, every world's music track / prop model / tree model must exist, every icon and
SFX name must exist, and every DOM id the UI touches (`$('btn-play')`, `ui.show('hud')`,
`data-back`, `#touch-controls`, `#hud-fps`) must exist in `index.html` — which is how a broken
achievement icon and a class of runtime 404s were caught without a browser.

Model look is checked offline with `npm run preview-assets`, which rasterises the baked GLBs into
`previews/` (gitignored) using a small z-buffer renderer, so silhouettes and proportions can be
reviewed from the repository alone.
