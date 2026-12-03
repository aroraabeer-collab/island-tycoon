# Sundown Resort (v2): Realistic Overhaul, Enterable Buildings, 9 Mini-games

## Context
v1 works but the user's feedback is fair:
- The art is primitive. Every model is procedural flat-shaded boxes, because Kenney blocked downloads.
- There is little to interact with and nothing to do besides walking onto pads.
- There are no mini-games, and no building can be entered.

User decisions for v2:
- **Time:** a week or more.
- **Art:** semi-realistic PBR.
- **Interiors:** every building is enterable.
- **Mini-games:** fishing, tiki-bar bartending, scuba diving, racing against AI, water polo, 8-ball pool, chess, table tennis, and 1v1 football against AI on a huge pitch.

Feasibility research is done. These CC0 sources can be downloaded by script:
- **Poly Haven** (API and direct downloads): 873 PBR textures, including sand, grass, plaster, wood floors, tiles, marble, roof tiles, thatch, bamboo, coral and leather. 300 sky HDRIs, such as `kloofendal_43d_clear_puresky`. 522 models, including `chess_set`, sofas, armchairs, bar stools, lamps, `island_tree_01-03`, `dutch_ship_*` (for the sunken ship), barrels, crates, `lambis_shell`, `football` and bronze statues.
- **KayKit** on GitHub (CC0): furniture and restaurant props as filler where Poly Haven has nothing.
- **Quaternius** on Poly Pizza (CC0, GLBs reachable at `static.poly.pizza/<id>.glb`): animated people and fish. Check each model's license when downloading.
- **Not available as CC0, so modeled in code with PBR materials:** pool table, ping-pong table, goals and nets, vehicles, the stadium.

The existing tycoon loop, economy, saves, vehicle physics, settings and cheats, and dynamic resolution all stay. v2 adds a realistic presentation, interiors, and a life-sim and mini-game layer on top.

## Progress (update as phases complete)
Last updated 2026-12-03.

**P0, assets: DONE**
- [x] Fetch pipeline (`npm run assets`), manifest, AssetLoader (with clones that wait for their image), PBR Materials library, CREDITS.md
- [x] Renderer: N8AO ambient occlusion (replaces RenderPass) + SMAA. Dynamic resolution sheds AO, then bloom, then shadows.
- [x] Environment: HDRI `kloofendal_43d_clear_puresky` background + PMREM environment with the sun clamped out. The directional sun is aimed at the HDRI's brightest pixels (`render/hdriAnalysis.ts`, tested). Fog takes the horizon color. Shadow map is 4096.
- [ ] Loading progress overlay (driven by `assets.progress`). Still missing.

**P1, realistic world: mostly done**
- [x] Terrain: `render/TerrainMaterial.ts` splat shader with 5 Poly Haven layers. Weights come from `world/splat.ts` (pure). Rock is triplanar. Each layer has a tint/colorize grade for a tropical look. No arm maps, to stay under the 16 texture-unit limit.
- [x] Road: `asphalt_02` PBR ribbon with painted edge lines and dashes.
- [x] Vegetation (`render/vegetation/*`): procedural palms (bark texture, alpha frond cards, coconuts, 4 instanced variants), shrubs, 3200 grass tufts, displaced PBR rocks. Card textures are painted on a canvas with color bleeding. The alpha-test shader boosts alpha by mip level so leaves don't vanish at distance.
- [x] Buildings: `world/buildings/*`. BuildingSpec (pure + validated) feeds `generateBuilding`, which outputs walls with door/window openings, glass, frames, swinging doors, slabs with stair holes, stairs with ramp colliders, porches and hip/gable/flat roofs, batched per material through MeshBucket. The archetypes cover 13 building types (14 placed). Island uses `BUILDING_SPECS` and per-piece colliders.
- [x] Interiors runtime (`Interiors.ts`): detects which building and level you're in; cutaway via `SHADOW_ONLY_LAYER`, so roof and upper levels are hidden but still cast shadows; doors open automatically; a pool of 2 warm point lights; indoor hemisphere fill; the camera is clamped to the interior footprint. Camera collision uses Rapier ray casts (`Game.ts` -> `CameraRig.collide`).
- [ ] Water v2 (normal maps, better depth color, foam texture)
- [ ] PBR re-skins for the remaining v1 props: lighthouse (round tower), collector, dropper, solar panels, pier, dock, runway, helipad, pool, gate, arch, statue, carport, pads
- [x] PBR vehicle re-skins: all 9 tiers (realistic physics for the golf cart, speedboat and helicopter; tested in `tests/vehicles.test.ts`).
- [x] Sports Isle terrain + bridge (see P5)

**P2, interiors & life: started**
- [x] Enterable shells for all 14 generated buildings (empty rooms with `kind` tags ready for furnishing)
- [ ] **NEXT:** furnish rooms by `RoomKind` (`world/buildings/furnish.ts`) using Poly Haven models (sofas, chairs, tables, lamps, shelves, plants, statues) + procedural items (beds, counters, rugs, kitchen)
- [ ] Animated player character (Quaternius via Poly Pizza; check the license), NPCs, interactables, day/night, decor pads

**P2 additions done:** player is the animated CC0 Quaternius "Beach Character" (`characters/CharacterModel.ts`, skinned-bounds fix for x100 armature scale); furniture (`world/buildings/furnish.ts`, per RoomKind, Poly Haven models + batched procedural pieces, colliders, distance culling, stations for mini-games); PBR prop rebuilds (`world/props/*`, explicit deck colliders for pier/dock/pool); bark tint.

**P3, mini-game framework: DONE + Fishing + Bartending**
- [x] `minigames/MiniGame.ts` (stations, E prompt, camera/input takeover, `pay`/`finish`, records + collection saved in the save, Leave = X, pointer lock off during games), `minigames/registry.ts` (factories + stations; building stations come from furnishing).
- [x] Fishing (`minigames/fishing/*`): rules tested; pier end + dock edge; 13 CC0 Quaternius fish species shown on catch; collection log doubles first-catch value.
- [x] Bartending (`minigames/bartending/*`): rules tested; NPC customers (CharacterModel), order bubbles, recipe card, 3D glass layers, first-person behind the counter.

**P4, indoor games: in progress**
- [x] Chess (`minigames/chess/*`): engine perft-verified (start/Kiwipete/pos3/pos4), FEN, alpha-beta AI in a Web Worker (3 levels), real Poly Haven chess set animated.
- [x] 8-ball pool (`minigames/pool8/*`): pure physics (sub-stepped, elastic collisions, cushions open at the pocket mouths, pockets, first contact) + rules (groups, scratch, wrong ball first, 8 early/late) + a simulating AI in a Web Worker. Numbered canvas-painted balls, cue, aim guide with ghost ball. Stations: mansion games room + both villa dens.
- [x] Table tennis (`minigames/tabletennis/*`): pure physics (drag, bounces, net, floor) + ITTF-style rally rules + match to 11 (tested); assisted-aim returns that clear the net; mouse paddle; predictive NPC opponent.

**P4 DONE.** Smoke test covers fishing, chess (worker AI), pool (break + AI shot), table tennis (rally). 93 unit tests.

**Glitch-fix pass (after the user reported "very glitchy"):** the glitch probe (`?probe=1&reveal=1&preload=1`) measured the problems. Fixes:
- startup compile freeze (`Game.preload` + loading screen + warm-up frames + texture upload)
- dynamic resolution ping-pong (`render/AdaptiveQuality.ts`, tested; cheapest first, no auto shadow toggling hitches by default ordering, grace periods via `Renderer.settle`)
- camera popping (props excluded via collision groups, sphere cast, glide/hold/ease, no terrain clamp indoors)
- body flicker (hysteresis)
- fewer shader variants (`solid()` standard by default, shared wind program)
- pier deck collider vanishing on animated reveals
Stairs and standing jitter verified OK.

**P5, sports & water: in progress**
- [x] Sports Isle (`world/heights.ts`: `SPORTS` rounded-rect plateau 260×200 m at x 350; terrain patch in `Terrain.ts`; water depth map widened to ±520; minimap pans to follow the player beyond the main island).
- [x] Bridge: straight spur road `SPUR_A → SPUR_B` from the loop road (100,-28) east, deck at 6 m so boats pass under, ramps < 15% grade (tested), earth embankments on land (the loop road wins where they meet). `world/props/bridge.ts`: cable-stayed pylon, piers, railings, lamps, asphalt + markings, colliders (deck, rails, pylon legs, pier columns). Tycoon pad `p_bridge` (after the Lighthouse).
- [x] Stadium (`world/props/stadium.ts` + `stadiumParts.ts`): 105×68 striped pitch with full markings, goals with alpha nets, 4 stands (16 tiers, seats, players' tunnel in the south stand, roofs on the long sides), ~5k instanced fans that jump on goals, LED ad boards (fictional sponsors), 4 floodlight towers, 2 canvas scoreboards. Pad `p_stadium` on the isle by the bridge landing.
- [x] 1v1 football (`minigames/football/*`): pure ball physics (drag, bounce, rolling friction, posts/bar, nets, goal/out detection), rules (kick-off, throw-in, goal kick, corner, 3:00 clock, first to 3), agents (accel-limited movement, dribbling, kicks, sliding tackles, standing steals, keepers that position, dive to the predicted crossing point, catch/parry/distribute) and a field AI (intercept, dribble + sidestep, corner-aimed shots, goal-side defending). AI-vs-AI averages 3–6 goals per 3 minutes (tested). View: broadcast camera (C = chase cam), team rings, power bar, crowd + whistle + kick sounds (`sfx` bus event), scoreboard updates live. AI skill rises with your win record. `?play=football&aivsai` watches AI vs AI.
- [ ] Water polo, scuba + sunken ship, racing (karts + jet-skis), Sports Isle dressing (palms, plaza, parking)

**Feature batch (2026-12-03), all done:**
- [x] Vivid colour grade (vibrance, S-curve, split tone; saturated HDRI sky; clearer haze; richer water; warmer sand) + "Vivid colours" setting.
- [x] Daily playtime gifts (2–60 min: cash scaled to income, 2×/3× boosts, captain outfit) — `economy/playtime.ts`, `core/Meta.ts`, `ui/MetaUi.ts`, G key.
- [x] Rebirth after the Golden Statue: permanent ×1.5/×2/×2.5… income, bigger start purse, outfits at rebirth 1/3/5 — `economy/rebirth.ts`.
- [x] Procedural upbeat tropical soundtrack (steel drum, uke, bass, marimba, percussion) — `audio/musicScore.ts` + `Music.ts`, Music volume setting.
- [x] Mansion wardrobe: 12 outfits (casual → professional + earned specials) with recolourable slots; 4 new CC0 Quaternius characters.
- [x] Enterable lighthouse: spiral stairs, watch room, gallery, rotating lens + beams, spyglass that spots bonus treasure.
- [x] Elevated airport (11 m plateau): access road, runway 18/36 markings + lights + PAPI, taxiway, apron, a jet on display in the hangar, ATC glass cab with radar and beacon, windsock.
- [x] Renamed to **Sundown Resort**. Bushes thinned.
- [x] Vehicles:
  - Aloha scooter (car tier 1); a wedge V12-style supercar.
  - Flyable Coastal Cruiser light aircraft; private jet with oval windows.
  - E-jet-style regional airliners in random striped liveries at the gates.
- [x] Sundown street circuit: a Monaco-inspired lap around the stadium (climb, hairpins, tunnel under the hotel, pool S-bends, yachts) with timed 2-lap races and 5 prize races a day.
- [x] Instanced interiors (Adopt Me style): exterior shells with sealed doors and mirrored glass; doors teleport you through a loading card into the furnished interior, and the outside world is hidden while you're inside.
- [x] Mansion decorating kiosk (Lounge): wall paint, flooring, lighting mood, outside walls, roof. Saved.
- [x] Airport v2: the runway is extended to 230 m on a coastal strip; a wide apron with a holding line and taxi lane; an enterable passenger terminal (check-in hall, departure lounge with gate seating, departures board); two jet-bridge gates with parked regional jets; a roof sign and floodlights. New tycoon pad: Passenger Terminal + Gates.
- [x] Flyable planes from the airport: Island Hopper twin-prop (Runway pad) and Business Jet (Hangar pad).
  - Models: airfoil wings with hinged ailerons, elevator and rudder; twisted props; turbofans; retractable gear on the jet; nav, strobe and beacon lights.
  - Flight model (`vehicles/fixedWing.ts`, tested): lift/drag/stall, ground effect, assisted controls.
  - Ground handling: Rapier raycast tricycle gear.
  - Headless check: `scripts/planesim.ts`.
- [x] All 9 vehicles are PBR models (buggy, supercar, raft, yacht, ultralight trike, floatplane added).
- [x] Live multiplayer island visits: `npm run server`, host code / join, avatars + name tags + vehicles, chat, live island updates.

**Then:** P1 leftover (Water v2) and P6 (quests, collection book UI, loading overlay, perf pass for first-load shader compile, deploy).

Dev flag: `?play=<kind>` jumps into a mini-game (e.g. `?reveal=1&quality=high&play=chess`).

Decided during P0: cascaded shadow maps were rejected because they conflict with the `onBeforeCompile` shader patches. Use one shadow map that follows the player, 4096 on High.

Dev flags added: `?quality=high|low` pins the graphics mode for comparable screenshots. `?at=x,y,z[,yawDeg]` teleports the player (for interior checks). `?exp= &sun= &env= &bg=` tune the lighting.
Mansion interior check: `?reveal=1&quality=high&at=0,18.2,-99,0`.

## Architecture (new and changed modules; every file under 500 lines)
```
scripts/fetch-assets.mjs     downloads from assets.config.json (Poly Haven API / KayKit raw / Poly Pizza),
                             verifies the CC0 license, compresses with gltf-transform (meshopt + webp, 1k/2k), and writes
                             public/assets/** + src/assets/manifest.ts + CREDITS.md
src/assets/AssetLoader.ts    GLTF (meshopt) / HDRI / texture cache, lazy load groups per zone/interior, progress bar
src/assets/Materials.ts      PBR material library: pbr('plaster_white', {repeat, tint}) using diff/nor_gl/arm maps
src/core/Game.ts             slimmed to an orchestrator with a system registry (update order, pause, context object)
src/core/GameContext.ts      shared refs passed to systems (scene, physics, input, money, tycoon, ui, assets)
src/render/                  Environment (HDRI env + background, sun matched to HDRI), CSM shadows (three/addons/csm),
                             N8AO ambient occlusion (npm `n8ao`, MIT) on High, TerrainMaterial (splat: sand/wet sand/
                             grass/rock/coral by height+slope, world UVs + macro variation to hide tiling), Water v2
                             (Gerstner kept + baked normal maps + depth color + foam texture + optional planar
                             reflection on High), Vegetation (instanced Poly Haven trees/grass with LOD), Underwater
                             (fog, caustics, god rays for scuba)
src/world/buildings/         BuildingSpec.ts (footprint, floors, rooms, doors, windows, style, furniture list),
                             generate.ts (walls with door/window cut-outs, floors, ceilings, stairs, roofs, PBR,
                             colliders per wall), archetypes/{hut,shop,bar,villa,mansion,tower,hangar,resort}.ts,
                             Interior.ts (enter/exit detection, roof/upper-floor cutaway, interior lights + local
                             env probe, outdoor culling while inside), Doors.ts (animated doors)
src/characters/              CharacterModel.ts (animated GLB, AnimationMixer, crossfades idle/walk/run/sit/swim/
                             kick), NPC.ts + NPCManager.ts (tourists, staff, customers; schedules), Navigation.ts
                             (waypoint graphs outdoors + per-interior room graphs, A*)
src/interact/                Interactables.ts (registry: radius, prompt, onUse: sit, doors, lights, jukebox,
                             shops, mini-game entry points)
src/minigames/MiniGame.ts    interface + manager: enter/exit, camera takeover, input routing, HUD panel,
                             pause, rewards, high scores in the save
src/minigames/{fishing,bartending,scuba,racing,waterpolo,pool8,chess,tabletennis,football}/
                             each split into pure rules/physics/AI (unit-tested) and a view (3D + UI)
src/quests/                  Quests.ts (guided missions), Collections.ts (fish log, shells, pearls, achievements)
src/save/SaveSystem.ts       schema v2 + v1->v2 migration (keeps purchases and money)
```
Reused as-is or extended: `world/heights.ts` (a new Sports Isle profile is added), `tycoon/*` (new buttons build mini-game venues), `vehicles/*` (physics kept, models get PBR re-skins), `economy/*`, `render/Renderer.ts` (dynamic resolution now also turns off AO and CSM cascades), `core/Settings.ts` and `core/Cheats.ts`, `dev/smoke.ts` (extended), and `scripts/cdp-run.mjs`.

## World changes
- **New Sports and Leisure Isle**, linked to the main island by a bridge road. It holds:
  - a full-size stadium (105×68 pitch, stands, floodlights, goals with nets)
  - a kart circuit
  - an aquatic center (water polo)
  - a jet-ski course in its lagoon

  The main island has no room for a huge pitch.
- **Every enclosed building is enterable (16).** Each is generated from one of 8 archetypes with its own furnishing:

  | Buildings | Archetype | Notable interior |
  |---|---|---|
  | bamboo shack, 3 beach huts | hut | — |
  | bank | shop | vault |
  | tiki bar | bar | bartending game |
  | seafood shack | shop | fish market, where fish are sold |
  | boathouse | shop | dive shop, where scuba starts |
  | lighthouse | tower | spiral stairs to a lookout |
  | 2 villas | villa | 2 floors |
  | mansion | mansion | 3 floors: games room (8-ball, table tennis, chess), library, cinema, bedrooms |
  | hangar | hangar | — |
  | control tower | tower | — |
  | sky resort | resort | lobby, a lift to the rooftop bar, chess in the lounge |
  | atoll beach club | bar | — |

- Each interior has decor pads that are new tycoon buttons, so furnishing a room raises income.
- **Indoor camera:** when inside, the roof and upper floors are cut away, the camera collides against colliders using Rapier ray casts, and a closer preset is used.
- **Life:** NPC tourists wander, visit shops, sit and swim. Staff stand behind counters. Doors, lights, a jukebox, seats and the pool are all usable. A day/night cycle drives NPC schedules and lights.

## Mini-game designs (rules, physics and AI as pure, unit-tested modules)
1. **Fishing** (pier, boat, Sports Isle lagoon):
   - Hold to set cast power, the bobber rides the shared waves, and you react to the bite.
   - The reel-in is a tension bar: keep the fish inside a moving zone.
   - About 15 species by location and time of day, a collection log, and selling at the seafood shack.
2. **Bartending** (tiki bar and beach club): NPC customers queue with order bubbles. You build the cocktail by clicking bottles in recipe order, with a pour-timing meter and a shake. Patience timers set the tips, and difficulty ramps up.
3. **Scuba** (dive shop or boat): underwater mode with fog, caustics and light rays. You swim with an oxygen meter through an instanced coral reef and schools of fish (boids). Collect pearls from clams and loot the sunken `dutch_ship` wreck.
4. **Racing against AI:**
   - Kart circuit with 3 laps against 5 AI karts, plus a jet-ski buoy course.
   - The AI follows a racing-line spline with steering control and light rubber-banding.
   - Countdown, position tracking, a podium and prize money.
   - The player uses the existing Car and Boat physics.
5. **Water polo** (aquatic center pool): 1v1 against AI, each side with an auto goalie. Swimming controller, buoyant ball physics, pass and shoot with charge, first to 5.
6. **8-ball pool** (mansion games room):
   - Custom 2D ball physics: elastic ball collisions, cushions, pockets and friction.
   - Aiming guide and power control.
   - Rules: solids/stripes, scratches, and the 8-ball last.
   - The AI simulates candidate shots and scores the outcomes.
7. **Chess** (mansion library and resort lounge):
   - Full legal move generation: castling, en passant, promotion, check, checkmate and stalemate.
   - Alpha-beta AI with piece-square tables in a Web Worker, with 3 difficulty levels.
   - Uses the Poly Haven `chess_set` model.
8. **Table tennis** (games room and beach club):
   - 3D ball with gravity, bounce and simple spin.
   - The player's paddle follows the mouse in a plane.
   - The AI predicts where the ball will land and reacts with a delay.
   - Games to 11.
9. **Football 1v1** (stadium):
   - Animated players and an auto goalkeeper on each side.
   - Rapier ball physics; dribble, charged shot and tackle.
   - AI states: chase, dribble toward goal, shoot when there's an opening, defend.
   - 3-minute match or first to 3 goals; crowd noise and a replay-cam goal celebration.

Every mini-game is reached through a building or venue that a tycoon button unlocks. Each pays money scaled to income and records high scores. Quests guide the player through them.

## Execution phases (each ends with a playable, tested build)
- **P0, assets (about 0.5 day):** fetch script, manifest, loader, CREDITS.md, PBR material library, HDRI environment.
- **P1, realistic world (about 1.5 days):**
  - Splat terrain, Water v2, real vegetation, CSM shadows, AO.
  - PBR re-skins of all buildings through the BuildingSpec generator (exteriors).
  - PBR vehicle re-skins.
  - Sports Isle terrain and bridge.
- **P2, interiors and life (about 1.5 days):** interior generation for all 16 buildings, doors, indoor camera, interactables, the animated player character, NPCs and navigation, day/night cycle, decor pads.
- **P3, framework and first games (about 1 day):** MiniGame manager, Fishing, Bartending.
- **P4, indoor games (about 1.5 days):** 8-ball pool, Chess, Table tennis.
- **P5, sports and water (about 2 days):** Football stadium plus 1v1 AI, Water polo, Scuba with the wreck, Racing (karts and jet-skis).
- **P6, integration (about 1 day):** progression and quests, collections, save migration, audio (CC0 sound effects if a downloadable source checks out, otherwise synthesized), performance pass, deploy build.

## Performance guardrails
- 1k textures by default, 2k only for hero surfaces.
- Interiors and venues load lazily and are culled when you're not inside or near them.
- Trees are instanced with LODs.
- Dynamic resolution also sheds AO and CSM cascades when frames get slow.
- Budget: 60fps on Apple M-series at "Auto"; under 400 draw calls outdoors.
- The PERF probe (`?perf=1`) is checked for each zone and interior.

## Verification
- `npm test` covers:
  - chess perft node counts from standard positions, plus mate and stalemate detection
  - 8-ball momentum and energy sanity, pocketing and foul rules
  - fishing tension logic
  - football, water polo and table tennis scoring
  - race position ordering and lap counting
  - BuildingSpec validation: every room reachable from the door, colliders closed, no overlapping furniture
  - save migration v1 to v2
  - existing tests stay green
- `npm run build` is clean.
- `?smoke=1` is extended to:
  - enter every building
  - start and finish each mini-game through dev hooks (simulated input or AI-vs-AI)
  - check that rewards are paid
  - check that the game exits cleanly
- `scripts/cdp-run.mjs` screenshots each zone, each interior and each mini-game; I review them visually after every phase.
- A PERF probe run at a Retina size (2560×1440 at 2x) after each phase.
