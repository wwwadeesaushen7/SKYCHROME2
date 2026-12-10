# SKYCHROME v3.5.0

Editable continuation of the v2.7.0 browser game, with four distinct aircraft,
independent paint selection, X-wing/TIE space combat, working first-person
cockpits, and upgraded graphics.

## Downloads

This repository is the editable v3.5.0 project. Previous v3.1.0 archives
remain in the old repository:

- [Download the ready-to-host v3.1.0 website ZIP](https://github.com/wwwadeesaushen7/SKYCHROME/raw/refs/heads/main/artifacts/SKYCHROME-v3.1.0-website.zip)
- [Download the editable v3.1.0 source ZIP](https://github.com/wwwadeesaushen7/SKYCHROME/raw/refs/heads/main/artifacts/SKYCHROME-v3.1.0-source.zip)
- [Archive SHA-256 checksums](artifacts/checksums.json)

The editable project is also available directly in this repository. The website
ZIP is ready to extract and upload to Netlify; keep the source ZIP as a separate
development backup.

## What was recovered

The supplied archives contained compiled websites only. This project was
reconstructed from the exact v2.7.0 JavaScript and assets in
`Python-skychrome-website.zip`; it is not the lost original source tree. The
existing simulation, profiles, music, account integration and UI were retained
and formatted into editable modules. Some older identifiers remain abbreviated
to reduce migration risk. The original release ZIP is kept unchanged.

## Run and build

Use Node.js 22.12+ (validated with Node.js 24) and npm:

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview -- --port 4174
```

The build produces `dist/`, a complete static website. All paths support hosting
under a subdirectory. Browser source maps are included to help future recovery.
No server database is needed for guest play.

For browser regression checks, start preview on port 4174, then run:

```sh
npx playwright install chromium
SKYCHROME_BROWSER=/path/to/chromium npm run test:browser
npm run test:services
npm run test:effects
```

On the prepared cloud machine Chromium is available at `/usr/bin/chromium`.
`SKYCHROME_TEST_URL` overrides the default test address. Screenshots and results
are written to `test-results/`. The tests use software rendering; they do not
certify performance on a physical gaming PC.

## New features

### v3.5.0 — Real trees, living sea, sharper maps, jet fixes, rotating FPV

From Adeesa's playtest feedback on v3.4.0:

- **Trees:** islands now grow real multi-type forest — broadleaf, pine,
  coastal palm and dry juniper depending on map and altitude — placed in
  clustered woods with clearings, slope/treeline rules, varied size/lean/
  tint, faceted foliage clusters with leaf speckle, branching tapered
  trunks, wind sway and shadows. Detail budgets: Balanced 420, High 1400,
  Ultra 2800 instances (was 160/384/768, and only Azure had trees before;
  now every map has its own vegetation plus rocks).
- **Sea with waves:** Gerstner-style geometric waves (long swell plus chop,
  horizontal crest displacement, analytic slopes) with whitecap foam on
  crests, dark troughs to turquoise sunlit crests, sun glitter and denser
  water meshes (Ultra 640 segments). Shoreline surf now lifts and washes
  with the swell. Gameplay water level is unchanged.
- **Map textures:** procedural terrain surface maps are now 4096×4096 with
  a 2048×2048 detail normal map, plus two extra micro-detail octaves in
  the terrain shader faded by distance, so close ground reads photographic
  instead of smooth. Generation is ~3.3 s per map, cached.
- **Jet glitch fixes:** the fuselage loft was inside-out (inverted winding
  and normals — culled near wall, hollow-shell shading, mirrored skins) on
  five of six vehicles — now outward with cylindrical UVs so patterns wrap
  continuously, plus capped nose/tail rings (visible holes before);
  afterburner flame cones were reversed, scaled around their centre and
  shared their material with nozzle cores (detach/flicker, dead opacity
  animation) — now pivoted at the nozzle exit, tapering backward, with
  their own animated material; wing extrusions were off-centre so spoilers,
  stripes, slats and formation lights floated — now centred with details
  re-seated; Kestrel nav lights/ailerons sat in empty air ahead of the
  delta edge — moved to the real trailing edge; Spectre fins canted inward
  — now outward with rudders/pod aligned; floating nose stripes, gun
  muzzles, AoA vanes and beacons snapped to the fuselage; TIE window frame
  and nav lights seated on the hull/panels; intake fans recessed behind
  the lip; transparent canopy/glow parts cast solid shadows — now they
  don't, with stable render order; airbrakes rotated around their centre
  and clipped into the fuselage — now hinged at the front edge; disposing
  a jet killed the cached pattern-skin texture — cache now survives
  aircraft/paint switching; shadow normal bias tightened so jet
  self-shadowing stops detaching.
- **FPV screen rotation:** in cockpit view the screen now rolls, pitches
  and yaws with the jet — bank or barrel-roll and the horizon rotates
  around you, with the dash/HUD fixed to the pilot. On by default; toggle
  "FPV screen rotation" in Flight settings for the old level camera.
  Water reflections mirror the rolled camera so they stay aligned.

### v3.4.0 — Realistic textures, pattern skins, new jet, living flight model

Adeesa asked for textures that are far more realistic, new jet skins,
realistic jets that also *work* realistically, and presentation as close to
a latest-generation Unreal Engine game as this browser engine can get.
Honest scope: this is still Three.js/WebGL — there is no Nanite, Lumen or
hardware ray tracing — but every system below is pushed to the best
approximation the vendored engine supports. Performance was explicitly not
the priority; lower quality tiers remain for weaker devices.

- **Textures:** procedural airframe albedo and normal maps are now
  4096×4096 with multi-octave weathering, panel tone variation, double
  rivet rows and screws, access hatches, stencils and warning markings,
  rain/oil streaks, exhaust soot, clustered paint chips revealing primer
  and bare metal, edge wear, brushed grain and carbon weave; a packed
  2048×2048 ORM map (ambient occlusion / roughness / metalness, Unreal-style
  channel packing) is derived from the same detail so the maps agree.
  Procedural terrain surface maps are 2048×2048 with a derived detail
  normal map, strata, cracks and vegetation/soil variation, blended with
  the bundled photographic textures at multiple scales in the terrain
  shader. All maps are seamless, mipmapped, 16× anisotropic, with correct
  sRGB/linear handling. Generation is cached; the 4K airframe set takes a
  few seconds on first load.
- **New pattern skins (32 finishes total):** eight realistic liveries with
  real procedural pattern textures — Air-superiority grey (level 8),
  Desert storm camo (18), Arctic splinter (25), Naval strike (35),
  Aggressor splinter (55), Stealth black (65), Polished aluminium (85) and
  Tiger meet (95) — each 2048×2048 with camo/splinter/stripes plus panel
  lines, markings, walkways and weathering baked in. Existing saves and
  equipped paints remain valid.
- **New jet:** the **F–31 Vandal**, a naval/carrier multirole fighter with
  LERX chines, swept wings with fold hinges and slats, boxy twin intakes
  with splitter plates, canted twin fins with ECM pods, centreline drop
  tank and arrestor hook — selectable in the hangar, flown by enemies, and
  supported by the cockpit. All six vehicles are denser and more detailed
  (96-segment lofts, hinged control surfaces, vapour sheets, more
  antennas/probes/lights/greebles; roughly 66k–129k vertices each).
- **Jets work realistically:** ailerons, elevators, rudders, flaps and the
  airbrake visibly deflect with input on the player and on enemy jets;
  engines spool up and down with lag, the afterburner lights in stages only
  once the core is spooled, induced drag rises with load factor, flaps
  auto-deploy when slow or braking (and ease stall recovery), buffet builds
  near the stall, and condensation vapour sheets form over the wings in
  high-G manoeuvres. Camera FOV widens with speed and burner; shake follows
  buffet/load and respects the reduced-motion setting. Controls and
  balance thresholds are unchanged.
- **Presentation:** Ultra pushes further (448-segment water, 2560×1440
  planar reflections, 96-step cloud march budget, larger effects budget),
  with upgraded sky/water/terrain shaders and post-processing detail.
  Browser/screenshot tests could not run in the build environment (no
  Chromium), so shader changes are code- and build-verified; a visual check
  on a real GPU is recommended.

### v3.3.0 — Ultra realism graphics

Performance was explicitly not the priority for this release: everything is
pushed toward realism, with a new **Ultra** graphics tier above High.

- **Ultra tier:** 4K-class pixel budget (8.29 Mpx, DPR up to 3), 8192px sun
  shadow map, 320-segment water mesh, full scenery detail, 64-step
  volumetric cloud ray-march at full resolution, 1920×1152 planar water
  reflections updated every frame, 8× MSAA HDR rendering and 16× anisotropic
  filtering. Ultra is the default on capable hardware; Low/Balanced/High keep
  their previous budgets and existing saved settings are preserved.
- **Textures:** procedural airframe panel/normal/roughness maps are now
  2048×2048 with finer rivets, stencil markings, chipped paint, exhaust soot
  and brushed-metal grain; procedural terrain surface maps are 1024×1024;
  the nebula is 2048×1024 and the volumetric cloud density volume is 96³.
  Bundled photographic terrain/HDR assets are unchanged (no new downloads).
- **Shaders:** terrain gains a fine detail-normal octave, cavity shading and
  multi-scale photographic blending; water gains two extra ripple octaves,
  subsurface sun scattering and richer foam; the sky gains Rayleigh-style
  blue deepening, a warm aerosol horizon band, a two-lobe Mie sun aureole
  and a second cirrus layer; clouds gain powder/forward scattering and
  height-graded ambient; the planet gains a fresnel atmosphere rim,
  terminator warmth, ocean depth colour and turquoise coastal shallows;
  explosions use a 256px eroded smoke texture. Post-processing adds a wider
  two-stage bloom, stronger contact shading and output dithering against
  gradient banding.
- **Aircraft:** all five vehicles (Spectre, Kestrel, Thunderbolt, X-wing,
  TIE) are denser and more detailed — 64-segment fuselage lofts, physical
  clearcoat paint, iridescent canopy glass with rails/HUD combiner, intake
  lips with 26-blade fans and stator vanes, 18-petal heat-blued nozzles with
  turbine faces and glowing cores, formation light strips, brighter
  navigation/strobe/beacon lights, antennas, wing fences, actuator fairings
  and per-aircraft detail (ventral strakes, armour cheeks, astromech and
  greebles, dense TIE solar-cell grids). All 24 paints and aircraft/spacecraft
  selection work as before; saves are unchanged.


### v3.2.0 — Tempest Run, contracts, paints, touch and performance

- **New content:** a fourth quick-flight mission, **Tempest Run** (ace hunt,
  patrol and low precision stages, tighter gates, faster hostiles, any
  theatre); two new optional bonus contracts — **Missile ace** (destroy
  2 jets with missiles) and **Gate runner** (clear 8 gates); and three new
  campaign paints — Jade tempest (level 15), Ultraviolet dusk (level 45)
  and Crimson monarch (level 75), for 24 finishes in total. Existing saves,
  profiles, accounts and music are unchanged.
- **Mobile & touch:** 48px minimum touch targets on coarse pointers, larger
  mission/theatre/skin cards, no tap-highlight flash, safe-area padding for
  the flight HUD, and tighter landscape-phone objective layout.
- **Performance:** the simulation tick no longer allocates filtered copies of
  the enemy/bullet lists or fresh collision vectors per projectile —
  arrays are compacted in place and scratch vectors are reused. Visual
  quality settings are unchanged.
- **Visuals:** Tempest Run mission artwork, glowing HUD/stage meters, a
  clearer bonus-contract pill in flight, and visible keyboard focus rings.


### v3.1.0 terrain, atmosphere and combat detail

- **Terrain shapes:** ridges, gullies, terraced canyon walls and volcanic basins
  replace the smoother island peaks. Distant mountain ranges have depth and
  irregular ridgelines. Rendering and collision use the same denser triangle
  grid; the central cruise route remains clear.
- **Surface detail:** photographic materials blend at multiple scales to reduce
  repetition, with less exaggerated relief. Trees receive environment lighting
  and are restricted to gentler slopes below the treeline.
- **Clouds and reflections:** a periodic 3D volume combines smooth noise and
  cellular billows, with erosion at cloud edges and several sunlight samples.
  Cloud cover varies by map. High water reflections now include those clouds.
  Reflection frames reuse the sun shadow map to avoid rendering it twice.
- **Aircraft finishes:** new 1K panel, rivet, scratch and grime maps control
  albedo, normals and roughness. Painted surfaces have a softer sheen. Normal
  jets gain intake fan blades and nose probes; paint remains independent of
  aircraft selection.
- **Combat effects:** hot fireballs cool into expanding smoke, with brief local
  lighting and subtle pressure rings. Atmospheric smoke rises; space gas
  disperses without buoyancy. Particle budgets, pausing and cleanup are tested.
- **Orbital lighting:** the moving planet cloud layer casts surface shadows,
  and the atmospheric rim is thinner.

### v3.0.0 visual upgrade

- **Photographic surfaces:** bundled rock, grass, sand and ice textures, rock/ice
  normal and roughness maps, slope blending and wet shoreline shading. Images
  are local assets, so gameplay does not depend on a texture CDN.
- **Lighting:** HDR environment lighting in the hangar and outdoors, with
  daylight white balance, terrain and scenery shadows, and 4096px sun shadows
  on High. Aircraft have smoother fuselages, transparent canopies with pilots,
  detailed nozzles, corrected panel UVs and pointed missiles with fins.
- **Atmosphere:** depth-aware volumetric clouds, moving waves and distorted
  planar water reflections on High. Trees have trunks and layered foliage;
  ground rocks have more detailed silhouettes.
- **Rendering:** an HDR pipeline with four-sample antialiasing, soft bloom,
  depth-based contact shading, filmic tone mapping and subtle color grading.
  Balanced reduces cloud samples and disables planar reflections; Low bypasses
  the extra render passes and shadow maps. Unsupported HDR render targets also
  bypass the extra passes.
- **Space:** a 2K procedural planet, photographic asteroid materials, stronger
  day/night lighting, engine bloom and a detailed orbital station with solar
  cell grids, spokes, habitat modules and illuminated windows.
- **Cockpit:** physical display bezels, fasteners and control knobs around the
  existing working instruments. **V** still switches camera views.

This remains a Three.js/WebGL browser game. The upgrade does not use Unreal
Engine, ray tracing, Nanite or Lumen. [Visual credits](public/credits.html) and
[third-party notices](THIRD_PARTY.md) document the licensed assets.

### v2.9.0 sound, aiming and materials

- **Normal jet cannon:** a dry rotary burst with rapid pressure cracks, a deeper
  body and mechanical detail replaces the harsh amplified double pop. Peak
  level and gain are reduced. This is an original synthesized sound design,
  not a field recording. The X-wing/TIE laser sound is unchanged.
- **Enemy accuracy:** enemies lead moving aircraft more accurately and fire
  with tighter circular spread. Aces are slightly more precise. Shots predict
  once when fired and do not home, so changing direction still defeats them.
  Existing damage, firing intervals, rewards and save formats are unchanged.
- **Atmosphere:** the four maps now use separate rock/ground materials with
  slope blending, small-scale relief, wet shorelines and sand. Textures project
  along all three axes on cliffs to reduce stretching. Waves deform the ocean
  surface; its shader adds moving ripples, Fresnel sky reflections and sun
  glints. A new sky shader adds atmospheric haze and thin high clouds.
- **Space:** a detailed planet has separate land/ocean roughness, relief,
  rotating clouds, night-side lights and an illuminated atmospheric rim.
  Textured rocky asteroids, faint galactic dust and lower ambient light add
  depth. Low quality reduces stars, water subdivisions and cloud layers.

### Retained from v2.8.0

- **Aircraft:** F/A–27 Spectre stealth multirole, F–19 Kestrel delta interceptor,
  and A–12 Thunderbolt ground-attack aircraft. Each has different wings, tails,
  engine layout and details. Aircraft share existing atmospheric flight balance.
- **Paint:** all 21 existing finishes and their reward requirements remain
  separate from vehicle choice. Airframe preferences are saved on the device;
  paint rewards remain in the guest/account profile.
- **Space:** a separate Space tab offers Outer Rim patrol and a two-wave
  Squadron interception. Fly an X-wing against TIE fighters or the reverse.
  Space uses assisted inertial thrusters without ground impacts or aerodynamic
  stalls. The planet, orbital station and distant asteroid belt are scenery;
  navigation remains the game's bounded forward-flight combat format.
- **Cockpits:** press **V** or use CHASE/COCKPIT to switch views. Cockpit displays
  show simulated speed, altitude/sector height, attitude, vertical speed, radar,
  hull, energy and missile readiness. V can be remapped in Controls.
- **Graphics:** denser terrain meshes, surface relief, multi-layer water
  ripples, more clouds and ground details, physically based aircraft materials,
  shadow maps, antialiasing, and higher pixel budgets. Vehicle geometry remains procedural; v3.0 adds licensed photographic materials.

Campaign levels, ranked progression, rewards, four atmospheric maps, player
backups, guest/account separation, music imports, mobile controls, fullscreen
recovery, and existing graphics options remain available.

## Graphics target

High targets a 16 GB RAM PC with a capable GPU and hardware-accelerated browser.
RAM alone does not determine frame rate. Low, Balanced and High use budgets of
0.48, 1.44 and 3.84 million pixels. Balanced and High enable shadow maps; High
uses a 4096px sun shadow map and planar water reflections. Automatic resolution remains opt-in, and selecting a
preset restores fixed resolution. Use Low or Boost FPS on slower devices.

## Accounts and saves

The original `skychrome-player-v1:*` storage keys and schema 1 profiles are
preserved. Keep the same website origin to retain browser saves and personal
music. Export a player backup before updating an existing deployment.

Optional live accounts require the owner's Supabase setup. Preserve your public
`account-config.json` when updating. The bundled file has empty values, exactly
as supplied. See `public/docs/ACCOUNTS.md` and `public/docs/supabase.sql`.
Private credentials must never go in website files.

## Source map

| File | Purpose |
| --- | --- |
| `src/simulation.js` | Atmospheric flight, enemies, projectiles, terrain collision, objectives |
| `src/profile.js` | Campaign/rank progression, 21 finishes, schema validation, profile storage |
| `src/controls.js` | Key defaults and migration including V |
| `src/fleet.js` | Five vehicle models and separate paint materials |
| `src/space.js` | Space missions and thruster physics |
| `src/cockpit.js` | 3D cockpit frames and live instruments |
| `src/world.js` | Upgraded scenery, shadows, orbital scene and vehicle rendering |
| `src/materials.js` | Terrain/planet textures, surface relief, sky and water shaders |
| `src/cinematic.js` | HDR, antialiasing, bloom, contact shading and volumetric clouds |
| `src/reflections.js` | Planar water reflection and oblique clipping |
| `src/visual-assets.js` | Local texture loading, HDR decoding and asset status |
| `src/scenery.js` | Merged trees, rocks and orbital station geometry |
| `src/terrain-shape.js` | Shared deterministic ridges, gullies and terrain shapes |
| `src/cloud-volume.js` | Periodic 3D cloud density texture |
| `src/airframe-textures.js` | Aircraft panel, normal and roughness maps |
| `src/combat-effects.js` | Fireballs, smoke, pressure waves and local light |
| `src/cannon-audio.js` | Original rotary-cannon sample synthesis |
| `src/enemy-aim.js` | Predictive hostile fire and bounded dispersion |
| `src/game.js` | Existing UI, renderer, audio, touch, fullscreen and account integration |
| `src/vendor/` | Exact Three.js r180 and account SDK bundles from v2.7.0 |
| `tests/` | Simulation/save tests and browser regression scenarios |

## Website delivery

The website ZIP contains the contents of `dist/` with `index.html` at its root.
Extract it and upload the resulting folder to your existing Netlify site when
you choose to deploy. The source ZIP contains the editable project and lockfile;
keep it separately from the website ZIP. Both release archives are retained in
`artifacts/` on GitHub. Building or pushing this repository does not itself deploy
the game to Netlify.

Historical documents under `public/docs/` describe earlier releases and their
original reported tests. They are retained as reference, not evidence that those
old test suites were recovered or rerun. Current validation is recorded in
`VALIDATION.md`.
