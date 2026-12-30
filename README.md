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
npm run test           # headless smoke test: 676 assertions (physics, terrain, road, stars, saves, GLBs)
npm run check          # module-evaluation check for all 15 runtime modules, then the smoke test
npm run preview-assets # offline PNG previews of the cars / nature set into previews/
npm run stage-maps     # offline PNG maps of each stage: winding road + elevation + star marks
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
| `tools/module-check.mjs` | (see above) |
| `tools/render-stage-map.mjs` | Offline **stage maps** (`previews/map_*.png`): plan view of the winding road at its true width with the 5 star milestones, above the elevation profile of the driving line with the built-in ramps highlighted. Used to review track design without a browser. |
| `tools/smoke-test.mjs` | 676 headless assertions: utilities, data, saves, terrain, physics, asset library, model builders, GLB round-trip, and reference integrity (every asset path / DOM id / CSS class the code touches). |
| `src/data.js` | 8 worlds, 5 named stages each with 5 star milestones and winding-road parameters, 7 upgrade lines, paints, rims, achievements, daily challenges, quality presets, save defaults, `carStats()`. |
| `src/terrain.js` | Heightfield mountain terrain **plus the winding single-track road**: `roadCenterAt(x)` meanders the road, `roadFeaturesAt(x)` builds ramps/whoops/tabletops into it, and a streamed road ribbon (own PBR texture set, crowned surface, ruts, verges) is sampled from the very same `heightAt()` the physics uses — mesh and physics can never disagree. Surface classification (road/dirt/grass/mud/rock/sand/snow/ice) → traction; `offRoadAt()` adds real rolling resistance away from the graded track. |
| `src/sky.js` | Gradient sky shader (sun disc, haze, stars), hemisphere + directional sun with a shadow camera that follows the car, drifting cloud sprites, rain / snow / ash particle weather, fog. |
| `src/vehicle.js` | `VehiclePhysics`: 4 raycast wheels, spring/damper suspension, per-wheel tire friction with surface-dependent traction, anti-roll bar, air-balance torque, chassis corner collisions, rollover + flip detection, RPM/slip/vibration. `VehicleView`: GLB body + independent wheels, **visible coil-over struts** that compress with travel, painted body, rim styles, body vibration. |
| `src/scenery.js` | GPU-instanced grass (two LOD bands), trees, rocks, bushes, flower billboards, props — all cleared against the *winding* road instead of a straight corridor — plus `RoadDressing` (marker posts + corner tyre stacks), coin strings laid along the road, fuel cans at its edges and checkpoint gates squared to the road heading. Deterministic placement: same track every run. |
| `src/particles.js` | `DustSystem` (1 400 GPU points, per-particle size/alpha/colour) and `TrackSystem` (2 600-quad ring buffer of tyre decals projected onto the terrain). |
| `src/audio.js` | WebAudio engine: per-car oscillator+noise engine driven by RPM/load, tyre skid by surface, wind, per-biome ambience (birds, rain, snow, volcano rumble), 15 baked WAV SFX, menu + world music. |
| `src/save.js` | localStorage save with schema migration, coins, bests, **per-stage stars + total stars**, star-gated stage/world/car unlocks, achievements, daily challenges, export/import codes. |
| `src/input.js` | Keyboard + touch + gamepad merged into one control state. |
| `src/ui.js` | Main menu, world/stage select, garage, settings, achievements, statistics, dailies, HUD, results, toasts. |
| `src/game.js` | Renderer, garage showroom scene, run scene, camera modes, fuel/coin/checkpoint logic, results, quality presets, performance guard. |

## 3. Gameplay — the Hill Climb Racing loop, in 3D

* **Controls** — Accelerate, Brake, Steer Left/Right, Air Balance (rotate) on keyboard, touch
  buttons (steering + rotation pads) and gamepad. `Steering Assist` (Settings, on by default) eases
  the car onto the winding road when nobody is steering, so a single-throttle run plays like
  Hill Climb Racing while manual steering stays available.
* **Winding road** — every stage is one continuous graded track that climbs, meanders and jumps:
  kicker ramps, tabletops and whoop series (±1.65–1.69 m on the hardest stages) are baked into the
  road surface itself, the centre line meanders 14–15 m across the valley at a maximum bend grade of
  0.13–0.24 m/m, and the driving line climbs 13–27 m in its first 600 m (20–65 m over a full late
  stage) with local grades up to 20° on Volcano and Rock. The surrounding country keeps a much
  rougher profile, and soft ground off the graded line costs grip and speed.
* **8 themed worlds × 5 named stages** — Green Hills, Desert, Snow Mountains, Forest, Volcano,
  Countryside, **Rock Stage** and **High Plateaus**; e.g. Rock Stage runs *Boulder Line → Scree
  Slope → Rock Garden → Canyon Flyer → Stone Crown*.
* **5 stars per stage** — awarded purely by distance (22 / 42 / 62 / 82 / 100 % of the stage
  length). Stars are shown on the stage card, on the HUD strip, in the progress-bar ticks and in the
  results screen, and are stored permanently per stage. One star unlocks the next stage.
* **Stars gate the garage** — the Stallion needs 3 stars, the Rhino 12, the Viper 24, the Titan 40,
  and the next world unlocks once the previous one has been starred.
* **Fuel** — drains with throttle, speed and world; refilled by roadside fuel cans (+26 %) and
  checkpoint gates (+12 %). Running dry ends the run.
* **Coins → power** — coins buy upgrades (see §4) which measurably buy distance: measured
  head-to-head on Green Hills Stage 5 (955 m), driving full throttle with the real fuel model:
  a stock Falcon runs dry after 34 s at **212 m (1★)**, while the same car fully upgraded
  (engine 5 + turbo 5 + 4WD 3 + tank 5) is still running at 90 s and reaches **1531 m (5★)**.
  Measured over every world: a stock Falcon takes 1–3★ on each Stage 1, and a fully tuned car
  takes 5★ on Green Hills / Countryside / Desert, 3★ on Snow / Forest / Plateau / Rock and 1★ on
  Volcano — the climb gets harder exactly as the garage gets stronger.
* **Controllability** — the assist is a pure-pursuit lane keeper (look-ahead grows with speed, the
  command is held steady through a landing so suspension bounce cannot snap the car sideways),
  steering is speed-sensitive (full lock crawling, about a third of it at 90 km/h), and there is
  arcade *lane grip*: the sideways component of momentum relative to the road is bled away hardest
  when the car is furthest off its line, in the air as well as on the ground. This is what makes a
  3D port of a 2D lane-based game playable instead of chaotic — before it, a tuned car leaving a
  jump drifted 200–300 m off the track and the stage was unwinnable.
* **Achievements** — 17, auto-checked after every run/garage purchase, each paying coins (four of
  them are star milestones).
* **End-of-run screen** — star reveal row, full coin breakdown, new-best flag, next-stage unlock,
  Replay / Next Stage / Menu.

## 4. Garage — every vehicle buyable, everything upgradeable with gold coins

Orbitable 3D showroom (drag to rotate, wheel to zoom) with the *actual* car model, paint and rims
applied. Five vehicles with distinct geometry and physics (rally hatch, pickup, SUV, dune buggy,
monster truck) — all purchasable with the coins you collect, gated only by total stars.

Seven upgrade lines, each feeding straight into `carStats()` and therefore into the simulation:

| Upgrade | Levels | What the coins buy |
| --- | --- | --- |
| Engine | 5 | +14 % power per level (torque, acceleration, top speed) |
| **Turbo Kit** | 5 | +11 % power per level, stacking with the engine — the biggest straight-line gain |
| **4WD Drivetrain** | 3 | level 0 = rear-wheel drive; buying it drives the front axle too and adds grip |
| Tires | 5 | +7 % grip per level on dirt, rock, snow and mud |
| Suspension | 5 | +9 % spring rate and travel per level (jumps, landings) |
| Fuel Tank | 5 | +16 % capacity per level — longer runs between cans |
| Stability | 8 % per level | lower centre of gravity, wider track, fewer rollovers |

Paints (10) and rim styles (4) are separate purchases. The upgrades tab shows live stat bars with a
`+n hp` preview of the next level and the current drivetrain state.

## 5. Graphics

PBR materials throughout, ACES filmic tone mapping, sRGB output, PMREM environment reflections per
world, shadow-mapped dynamic sun (PCF soft, 1–4 k map by preset), vertex-coloured terrain splats
with normal/roughness maps, instanced vegetation with two LOD bands, GPU particle dust, projected
tyre decals, animated clouds and per-biome weather (forest rain, snow blizzard, volcanic ash,
desert heat haze).

Added for realism on the road:

* **Road surface set** (`Assets/Materials/road_*.png`) — compacted wheel ruts, loose gravel stones,
  potholes and grass creeping over the verges, in albedo + normal + roughness, tinted per biome.
* **Chassis collision is solved before integration** — the body-corner response used to be added
  to a force sum that had already been consumed, so a fully inverted car had nothing holding it up
  and tunnelled through the terrain forever. Order fixed, penetration clamped, plus an
  anti-tunnel guard that keeps the body centre above the surface.
* **Contact shadow** — a soft blob decal that follows the terrain normal and the car heading,
  spreading and fading with suspension travel and air time, so the car stays glued to the ground
  even where the sun angle gives no usable shadow.
* **Optional post chain** — HDR UnrealBloom + SMAA + filmic `OutputPass`, loaded lazily as separate
  chunks. Both `Post Processing` and `Bloom` are Settings toggles; the whole chain is wrapped so a
  driver that dislikes it silently falls back to direct rendering instead of a black screen.
* **Road dressing** — instanced marker posts every ~18 m on both shoulders (oriented to the road
  heading) plus tyre-corner-guards stacked on the outside of the hardest bends, which is what makes
  a 3D road read as a road and gives the eye the curvature before you reach it.
* **Hill view camera** (default) — a long-lens side view that frames the climb ahead, with Chase,
  Hood and Cinematic still selectable.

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
16-bit WAV), which also keeps the whole library commercially usable. Two glyphs the icon pack had no
equivalent for are drawn by `npm run icons` in the same 40 px flat-with-outline style.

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

`npm run test` runs 676 assertions headlessly, including: the terrain mesh matching the physics
heightfield sample-for-sample, the road ribbon matching `heightAt()` to within 1e-4 m and
streaming/unloading with its chunk, the winding road staying inside the valley and being followable
(max bend grade under 0.32 m/m), the driving line having real gradient and altitude gain in every
world (6.2–19.8° local, 13–27 m climbed in the first 600 m), ramps being absent in the start box and
present later, road surface/traction per world, the off-road penalty applying only off the track, the
steering assist holding the winding line (average 6.2 m off centre against 8.9 m unassisted), the
marker-post and tyre-stack dressing streaming with the car, every star milestone crossing exactly at
its distance, star persistence and stage/world unlocking in the save, and upgrades buying measurable
distance on one track with one driver bot (111 m stock → 249 m tuned → 267 m maxed in a 15 s window;
212 m dry vs 1531 m with the full fuel model), every world being drivable (distance,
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
`previews/` using a small z-buffer renderer, so silhouettes and proportions can be reviewed from the
repository alone; `npm run stage-maps` draws the driving line of any stage (`node
tools/render-stage-map.mjs rock 5`) so hill difficulty, winding amplitude and star spacing are all
reviewable without playing. What still needs a human is the live in-browser frame — lighting taste,
motion and feel — which no headless check can assert.
