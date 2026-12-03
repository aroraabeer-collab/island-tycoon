# Sundown Resort — project guide for Claude Code

"Sundown Resort": an original 3D island tycoon web game (formerly "Island Tycoon"; localStorage keys keep the old `island-tycoon-*` names so saves survive) for an HKU competition (2-person team). Three.js + Rapier physics, Vite + TypeScript, runs in the browser.
Passive income comes from buildings bought on glowing pads. Active income comes from vehicles (car: golf cart → Aloha scooter → buggy → wedge supercar; boat and aircraft: 3 tiers each; plus a flyable light aircraft and private jet at the airport), street-circuit races, supply crates, treasure, rings and a time trial.

**Status:** v1 is complete and playable. The **v2 overhaul** is in progress: P0, P3 and P4 are done, P1/P2 are mostly done (realistic terrain, vegetation, HDRI lighting, AO, enterable furnished buildings, animated player), and P5 has started (Sports Isle, bridge, stadium, 1v1 football). Also done: all 9 vehicles as PBR models (realistic physics for the golf cart, speedboat and helicopter), two flyable airport planes (twin-prop + business jet, fixed-wing flight model), vivid colour grade, daily playtime gifts, rebirth (prestige), procedural tropical music, mansion wardrobe (12 outfits), enterable lighthouse with spyglass, elevated airport (230 m runway 18/36 on a coastal strip, enterable passenger terminal with check-in hall and departure lounge, two jet-bridge gates with parked airliners, ATC cab, access road), and live multiplayer island visits. The full plan and a live status checklist are in [docs/PLAN-v2.md](docs/PLAN-v2.md). Read it before starting v2 work.

## Commands
```bash
npm install          # fresh install on each machine; never copy node_modules (sharp is platform-native)
npm run dev          # http://localhost:5173
npm test             # vitest; pure logic only, no DOM
npm run build        # tsc --noEmit && vite build -> dist/ (static; deploy anywhere)
npm run assets       # re-download/optimize CC0 assets into public/assets (cached; add --force)
npm run shot -- "<url>" <out.png> [marker] [timeoutSec]   # headless Chrome/Edge screenshot via CDP
npm run server       # multiplayer relay on :8787 (also serves dist/ after npm run build)
```
Always run `npx tsc --noEmit`, `npm test` and `npm run build` after changes. For gameplay or visual changes, also verify in the browser (see Verification).

## Rules
- Keep files under 500 lines. Put pure logic (rules, physics, AI, economy) in modules without three/DOM imports, and unit-test them in `tests/`.
- Content is data-driven: `src/world/layout.ts` (placeable objects) and `src/tycoon/progression.ts` (purchase tree). `tests/progression.test.ts` validates both (reachability, pad placement, balance), so keep it green.
- Systems talk through the typed `EventBus` (`src/core/EventBus.ts`).
- Validate untrusted input at boundaries (save data, settings, cheat codes). See `parseSave` and `parseSettings`.
- Commit or push only when the user asks.

## Layout
```
src/core/        Game.ts (orchestrator + frame loop, ~497 lines: extract before adding), EventBus, Input, Physics
                 (Rapier wrapper + cameraCaster), Settings, Cheats + cheatActions, keys (global shortcuts),
                 preload (loading-screen warm-up), Meta (gifts, rebirth, boosts, avatar)
src/render/      Renderer (N8AO + bloom + output grade + SMAA, dynamic resolution), Environment (HDRI sky/sun/env,
                 indoor fill), hdriAnalysis.ts (pure), TerrainMaterial (splat shader), Water (Gerstner), waves.ts,
                 Foliage + vegetation/ (procedural palms/shrubs/grass/rocks, wind, painted card textures), Particles
src/world/       heights.ts (pure terrain + road functions), splat.ts (pure terrain layer weights), Terrain (PBR splat
                 mesh + asphalt road + trimesh), layout.ts, Island (reveal; generated buildings via BUILDING_SPECS),
                 buildings/ (BuildingSpec, archetypes, generate, MeshBucket, roofs, styles, Interiors),
                 models/ (v1 procedural low-poly kit; still used by props not yet re-skinned)
src/assets/      v2: manifest.ts (GENERATED), AssetLoader (GLB/meshopt, textures, HDRI), Materials (PBR + meter UVs)
src/economy/     MoneyManager (pure; rebirth multiplier + timed boosts), playtime.ts + rebirth.ts (pure rules),
                 Dropper (cash visuals), Collector (claim pad)
src/characters/  CharacterModel (Quaternius rigs, clip aliases, per-instance tints), outfits.ts (wardrobe data)
src/net/         Multiplayer (live visits), RemotePlayers (avatars, name tags, vehicles), interp.ts (pure)
server/          rooms.mjs (pure room logic, tested) + index.mjs (ws relay + static dist/)
src/tycoon/      progression.ts (data), TycoonState (pure), TycoonManager, TycoonButton
src/player/      Character (Rapier kinematic controller), CameraRig
src/vehicles/    Vehicle base, Car (raycast vehicle), Boat (buoyancy grid + hydrodynamics), Aircraft (arcade glider/
                 seaplane, rotor-thrust helicopter), Plane (airport planes: raycast tricycle gear + fixedWing.ts),
                 VehicleManager, stats.ts + dynamics.ts + fixedWing.ts (pure, tested),
                 models/ (PBR vehicles: lofted bodies, vmat palette; wingKit = airfoils/hinged surfaces/props)
src/activities/  SupplyCrates, Treasure, Rings, TimeTrial, Course
src/ui/          HUD (+minimap), SettingsMenu (Esc), TitleScreen, MetaUi (gifts/rebirth), NetUi (friends/chat),
                 hints.ts, styles.css
src/audio/       AudioManager (synthesized WebAudio sfx + engines), Music + musicScore (procedural tropical song)
src/save/        SaveSystem (versioned, validated localStorage)
src/dev/smoke.ts in-browser end-to-end test (?smoke=1)
scripts/         fetch-assets.mjs + assets.config.json, cdp-run.mjs, cdp-profile.mjs, chrome.mjs (browser locator),
                 heightmap.ts / carsim.ts / vehsim.ts / planesim.ts (dev tools; bundle with `npx rolldown <file> --platform node`)
public/assets/   downloaded CC0 assets (textures .webp, models .glb, HDRI). Credits in CREDITS.md
```

## Verification workflow
These are dev-server-only URL flags:
- `?smoke=1`: scripted playthrough. It covers the Esc menu, the MONEYBAGS cheat, buying all 37 pads, driving, sailing and flying each vehicle, and every mini-game. Results are logged as `SMOKE RESULT` with PASS/FAIL lines.
- `?showroom=1` (or `=2` for the other six tiers): parks PBR vehicles on the Sports Isle lawn for close-ups. `?drive=cart|speedboat|heli`: hops in and drives/flies with synthetic keys (logs `DRIVE`).
- `?enter=mansion`: stand inside a building's interior instance.
- `?gifts`: 22 minutes played, gifts panel open. `?outfits`: every wardrobe outfit in a row (tint check). `?musiccheck`: renders 20 s of music offline and logs `MUSICCHECK` peak/RMS.
- Multiplayer: `npm run server`, `node scripts/mpbot.mjs` (hosts as "IslandBot", prints the code), then `?autostart&mpjoin=CODE` joins it and logs `MPSEEN`.
- `?autostart`: skip the title screen.
- `?reveal=1`: show the finished island; nothing is saved.
- `?shot=px,py,pz,tx,ty,tz`: fixed camera.
- `?menu`: open settings.
- `?quality=low`
- `?perf=1`: logs `PERF cpu/gpu ms, draw calls, tris`. Toggles: `&nobloom &noshadow &nowater &nosky &nofoliage &dpr=1`.
- `?judge=1` or F9: ×10 income.

To run the smoke test: `npm run shot -- "http://localhost:5173/?smoke=1" out.png "SMOKE RESULT" 150`.
For a performance check at Retina size: `W=2560 H=1440 DPR=2 MARKS=3 npm run shot -- "http://localhost:5173/?reveal=1&perf=1" p.png PERF 60`. On Windows PowerShell, set env vars with `$env:W=2560`.

Headless Chrome caveats:
- Use frame-based waits, not `setTimeout`, in in-page scripts. Virtual time skips animation frames.
- Dynamic resolution lowers sharpness in headless shots. That's expected.
- Headless GPU timings are unreliable. The user's real browser is the ground truth (press P for the FPS counter).

Cheat codes (Esc menu): MONEYBAGS (infinite money), BUILDITALL, MILLIONAIRE, GARAGE, TURBO.

## Gotchas (learned the hard way)
- **Bloom and bright skies:** the HDR sky must stay dim relative to the bloom threshold (8.0). Otherwise bloom turns the whole screen white. Glow materials use color ×16 to get past the threshold.
- **Post chain:** `EffectComposer.setPixelRatio` must be called whenever the pixel ratio changes (see `Renderer.resize`). Tone mapping happens in the final output pass, so the renderer's own toneMapping stays `NoToneMapping`. Don't add `#include <colorspace_pars_fragment>` to a ShaderMaterial; three already injects it.
- **Sky:** it's baked once into a cubemap (`Environment`). Per-pixel cloud shading every frame was a major GPU cost.
- **Rapier:**
  - Calling `setLinvel` overwrites earlier impulses in the same step. The boat re-reads velocity after buoyancy.
  - The vehicle forward axis is set with the oddly named setter `ctrl.setIndexForwardAxis = 2`.
  - Exiting a vehicle needs low speed; the car uses the Space handbrake.
- **Assets:**
  - Kenney's website blocks scripts (HTTP 403).
  - Poly Haven `island_tree_*` are 1.7–4.7M triangles, so they're unusable. Build palms in code with `palm_tree_bark` and alpha fronds.
  - Poly Haven is all CC0. KayKit on GitHub is CC0.
  - Quaternius models via `static.poly.pizza/<id>.glb`: check the license per model.
- **Shaders:** custom shaders use `onBeforeCompile` (water, foliage sway; the terrain splat is planned). That's why cascaded shadow maps (three CSM) were rejected. Use one shadow map that follows the player (4096 on High).
- **N8AO** (wired in): `N8AOPass` replaces `RenderPass` and renders the scene itself, so there's no MSAA (`samples: 0`) and SMAA handles edges. `gammaCorrection = false` because the output pass handles color. Dynamic resolution swaps it for a plain `RenderPass` when frames get slow.
- **Texture units:** custom shaders must stay under 16 samplers in total, environment and shadow maps included. The terrain dropped its per-layer arm maps for this reason.
- **Alpha-tested foliage:** use `cardMaterial` in `Foliage.ts`, which raises alpha with mip level. Card textures go through `toTexture` (color bleeding), or leaves fade or get dark fringes at distance.
- **Cutaway:** hide geometry with `layers.set(SHADOW_ONLY_LAYER)`, not `visible = false`. Invisible objects stop casting shadows and rooms flood with sunlight.
- **Animated reveals:** objects pop in from scale ~0, so build colliders from the final (scale 1) transform, never from the object's current matrix. Getting this wrong once made the pier deck collider vanish.
- **Shader compile cost:** about 60–90 programs, each costing around 100ms the first time in headless Chrome. Avoid new material variants: `solid()` only uses MeshPhysicalMaterial when physical options are passed, and the wind strength is a uniform with `customProgramCacheKey` naming the patch kind. `Game.warmShaders()` runs `compileAsync` after big reveals.
- **Capture script:** without a marker string `cdp-run.mjs` simply runs the page for N seconds. Use `?play=<kind>` to jump into mini-games. The script has a hard timeout, so it can't hang.
- **Mini-games:** pure rules/physics/AI live next to each game and are unit-tested. Heavy AI (chess, pool) runs in a Web Worker via `new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })`.
- **Vehicles:** tune in `vehicles/stats.ts` and check with the headless sims (`npx rolldown scripts/vehsim.ts --platform node -o /tmp/v.mjs && node /tmp/v.mjs`, same for `carsim.ts`) before looking in the browser. Boats and the helicopter use real gravity via `setGravityScale` (the world is 20 m/s²). Apply boat side forces near the waterline: applied at the prop depth they roll the hull over. Rapier's raycast vehicle keeps the chassis flat, so the golf cart's lean/dive/squat is a visual spring on `parts.body`. The helicopter rotor spools ~2 s before it can lift (the smoke test waits for it). Transparent vehicle parts (glass, decals, rotor blur) must not cast shadows.
- **Multiplayer** (`net/`, `server/`): guests reload into visit mode (`sessionStorage` key, no save loaded, `debug` = no persist, `tycoon.readOnly` = no pads); leaving reloads home. Only the host may send `island`. The server sanitises every field (`server/rooms.mjs`, tested) and rate-limits; the client WebSocket URL is `ws://<page host>:8787` or `?server=wss://…`.
- **Meta-progression:** rebirth writes a fresh save and reloads (a `sessionStorage` flag triggers the celebration). Daily gifts reset by local calendar day. Rebirth outfits (gold/royal/diamond) and the 60-min gift (captain) unlock wardrobe outfits; `tests/outfits.test.ts` checks every locked outfit is earnable.
- **Wardrobe tints:** clothing slots are model material names. Verify new outfits with `?outfits` (top=red, bottom=blue, accent=yellow) — names are misleading (e.g. the beach model's tank top is `LightBrown`).
- **Terrain pads** (`PADS` in `heights.ts`): buildings sit on their highest footprint corner, so slopes make them float; add a pad when `tests/buildings.test.ts` reports uneven ground. Interior partitions stop at the exterior walls' inner faces (coplanar faces z-fight).
- **Instanced interiors** (`buildings/instances.ts`, `Portals.ts`):
  - Enclosed buildings (a door, no arches) are built twice. In the world: an exterior shell with sealed doors and mirrored glass. In a private instance slot (`INSTANCE_ORIGIN`, far out at y 300): the furnished interior on its own lawn.
  - E at a door (or walking into it) plays the `TransitionUi` card and teleports you through. While you're inside, every scene child except `island.interiorRoot`, the player and the lights is hidden.
  - "Inside" is derived from position each frame (`Interiors.inside` → portal), so dev teleports stay consistent.
  - Open pavilions (tiki bar, beach club) and the hangar stay in the world.
  - Furniture loads asynchronously, so `Interiors` re-applies the cutaway when `PlacedBuilding.loaded` flips.
  - Dev flag: `?enter=<layout id>` (e.g. `mansion`).
- **Mansion decor** (`buildings/decor.ts`, pure + tested; `applyDecor.ts`; kiosk = `DecorGame`, station `decorate` in the Lounge): wall paint, flooring, lighting mood, outside wall and roof colour. Saved in `SaveData.decor` (`parseDecor`). The mansion's shell and instance own cloned materials (`ownMaterials`).
- **Airport planes** (`Plane.ts`, `fixedWing.ts`, `PLANE_STATS`):
  - The runway is 230 m (terrain: `AIRSTRIP` box merged with `AIRFIELD`), and both planes are light, big-winged "STOL" versions. Tests assert the takeoff roll (under 80 m) and the braking distance.
  - Airport layout: `RWY` in `props/airport.ts` (runway, apron blocks, taxi lane, gate positions) and `airportGates.ts` (jet bridges, airliners, roof sign). The terminal is `archetypes.terminal()` (rooms `checkin` and `gate`).
  - Rapier's raycast-vehicle suspension force is `stiffness × compression × chassis mass`. Each strut's attach height subtracts its static compression, so the plane sits on its wheels at y = 0.
  - Controls are assisted:
    - the stick is a pitch rate with an AoA hold;
    - hands-off, the flight path eases back to level;
    - pitch is limited to about ±25°, with soft stall protection;
    - A/D command the bank angle, and auto-rudder coordinates turns.
  - Beyond 1.4 km from the island, the autopilot banks back.
  - Retune with `scripts/planesim.ts` (Rapier: takeoff, turn, stall, approach, rollout) before trying it in the browser.
  - Planes are separate vehicles (`vehicles.planes`), not tiers of `air`. `vehicles.all` stays the upgradeable trio used by the smoke test; `vehicles.every` covers everything.
- **Street circuit** (`world/circuit.ts` pure + tested; props `circuitProp.ts` and `circuitScenery.ts`; `activities/Race.ts` + `raceRules.ts`):
  - Route: a Monaco-style lap around the stadium: harbour straight, a hillside climb, hairpins, the seafront tunnel under the hotel, the harbour chicane at the bridge-road junction, pool S-bends.
  - Terrain: `circuitCarve` shapes the isle (track height across the road; embankments are a max over nearby samples, so switchbacks don't leave seams). The bridge road joins where it's already flat (x ≈ 277): keep crossings on flat road.
  - Races: stop a car on the grid; the five gantry lights (`userData.startLights`) count down; 2 laps through the checkpoints.
  - Prizes: 5 a day (`SaveData.race`, reset by local day). Unlocked by the `p_circuit` pad (effect `race`).
- **Scooter** (car tier 1): `CarTier.twoWheel`. Four raycast wheels (two are invisible outriggers), the model's two wheels sit on the centreline, and the body leans into corners. `parts.fork` turns the bars. Car tiers are now 0..3 (the server clamps cars to 3).
- **Football** (`minigames/football/`): `sim.ts` is the whole match (pure) — the view only feeds input and renders. Tune balance with an AI-vs-AI stats run (goals/saves/tackles per match) rather than by feel; the tests assert a sane match. Stadium-local frame: pitch along x, side 0 (you) attacks +x.
- **Sports Isle / bridge:** the spur road is a straight segment (`SPUR_A`→`SPUR_B`, `spurQuery`). Terrain patches must not overlap (z-fighting): the main patch ends at x = 220 and the Sports Isle patch starts there. Test pads and roads against both the loop road and the spur.
- **Dynamic quality** (`render/AdaptiveQuality.ts`, pure and tested): sheds AO, then bloom (both instant toggles), then resolution in 0.15 steps (each step re-allocates render targets and hitches), then shadows (which recompile every material). It has warm-up grace (`Renderer.settle()` after loads and reveals), needs sustained slow windows, and keeps a ceiling so it never ping-pongs. The v1 controller dropped resolution every 1.2s, even during shader compiles: a major "glitchy" source on Retina screens.
- **Camera collision:** a sphere cast against WORLD colliders only (`CAMERA_QUERY` in `core/Physics.ts`). Palm trunks and furniture are in `GROUP_PROP`, so the camera ignores them. The camera glides in quickly, holds, then eases out, and indoors there's no terrain clamp. The player's body hides and shows with hysteresis.
- **Preload** (`Game.preload`, behind the "Preparing your island…" screen): furnishes every building, precompiles all shaders with every object made visible, renders 2 warm-up frames for the shadow, AO and post-processing programs, and uploads textures. Skipping it means minutes of compile hitches.
- **Glitch probe:** `?probe=1&reveal=1&preload=1` walks a scripted route and reports hitches, camera snaps (with their cause), body or cutaway flicker, resolution changes, stair climbing and standing jitter.
- **Lights:** never add or remove lights at runtime. Changing the light count recompiles every shader. Interiors uses a fixed pool of 2 point lights.

## User preferences / decisions
- The user wants a **semi-realistic PBR** look. They found v1's flat-shaded art "bad" and the game too thin.
- **Every enclosed building must be enterable**, with furnished interiors.
- **Mini-games:** fishing, tiki-bar bartending, scuba diving, racing against AI (karts and jet-skis), water polo, 8-ball pool, chess, table tennis, and 1v1 football against AI on a full-size pitch. The pitch goes on a new Sports Isle reached by a bridge.
- **Multiplayer:** live island visits through our own small Node server (chosen over a public broker or async share codes).
- Wants a **vibrant, attractive** look (vivid grade; a "Vivid colours" slider lets players tone it down), upbeat tropical music, rebirth, playtime rewards, an elevated airport, and clothes from casual to professional.
- Deadline: a week or more, so quality matters more than speed. Each phase should end in a playable, tested build.
