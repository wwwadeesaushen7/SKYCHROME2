# SKYCHROME state

## Exact checkpoint

- **v3.12.0 Round 9**, local tested checkpoint made 2026-12-19 from
  v3.11.7 Round 8 (itself from the supplied **v3.10.1** Netlify ZIP),
  on the user's explicit request for generated realistic textures
  without duplicated pictures. Supplied originals were not modified.
  No optimisation downgrade, fake asset/upscale or handling change;
  saves/settings/controls untouched; Auto quality remains opt-in/off.
- Terrain textures are generated PBR sets (grass/rock/sand/ice:
  2048 albedo, 1024 normal, 1024 ORM) made seamless by offset-
  crossfade, stored as base64 text in `texture-data/pbr/` and decoded
  by the build into `dist/textures/pbr/`. The shader samples them
  with stochastic triangular-grid anti-tiling (Heitz-Neyret style),
  triplanar rock, height-aware splat, ORM AO/roughness. See
  `CHANGELOG.md`; tests and limits in `VALIDATION.md`.
- Old Babylon/ambientCG terrain binaries and credits are removed
  locally; their GitHub copies still need deletion by main (the
  text-snapshot route cannot delete binaries):
  public/textures/rock-color.png, rock-normal.png, rock-rough.png,
  grass-color.jpg, sand-color.jpg, ice-color.jpg, ice-normal.jpg,
  ice-rough.jpg, and public/licenses/babylon-assets-cc-by-4.0.txt.
  HDRs unchanged. Fonts keep their hashed SKYCHROME2 filenames and
  PBR textures travel as base64 text, so no new binaries to upload.
- **Not GPU/browser/play/ear verified.** Texture previews and a CPU
  stochastic-sampling simulation were inspected; in-game appearance
  and frame cost need GPU screenshots/video. Automatic blind rounds
  remain stopped; this was a single user-requested texture round.

## Directory main should upload

Upload the **contents of `~/workspace/games/skychrome/source/`** to
`wwwadeesaushen7/SKYCHROME2`, respecting `.gitignore` — i.e. exclude
`node_modules/` and `dist/`. Keep `wwwadeesaushen7/SKYCHROME` as backup.
Round 9 work stayed local: no GitHub use, upload, publishing, schedule
or contact. The tree contains no scratch, caches, nested backup ZIPs or
secrets; the supplied account config has empty values. Baselines and ZIP
deliverables live outside this source tree.

## Build / serve / test

```sh
cd ~/workspace/games/skychrome/source
npm install
npm test
npm run build
node scripts/http-smoke.mjs dist
npm run serve   # http://127.0.0.1:4173/
```

`dist/` is Netlify-ready static output. esbuild is pinned; Three.js r180
is the exact supplied vendored chunk.

## Colour and realism done safely now

- Pipeline audit found Three r180 colour management, texture colour
  spaces, linear HalfFloat HDR targets, planar reflections and the main
  exposure/ACES/grade/sRGB order structurally correct. No double
  conversion was proven in the main sky/water/terrain/UI paths.
- Fixed only proven errors: authored sun direction at every altitude,
  negative ACES unsharp inversion, raw atmosphere/contrail display
  conversion outside HDR, mostly black hangar fallback cubemap,
  per-vertex/static and full-texture moving-surface aircraft UVs,
  unmipped smoke, city river normal seam, stale Auto shadow normal bias.
- High/Ultra first: 4x MSAA for full-scale planar water reflections,
  City contact shadows for river/props/canopies/helipads/bridge and
  cars, and 16x river anisotropy. Low/Balanced tier budgets were not
  lowered; all-tier pixel changes are limited to the broken correctness
  paths above. Added GPU cost is unmeasured.

## Screenshot/GPU colour and realism pass still needed

Capture native-resolution PNGs, same seed/position/time for before/after,
High and Ultra plus Low/Balanced regression references. Record GPU,
driver, browser, drawing-buffer size, DPR, shader errors and median/p95
frame time, especially reflection MSAA on/off and Ultra City/water/clouds.

1. Hangar, every aircraft, close 3/4 and canopy: decide per-material
   environment intensity (currently a no-op with scene environment),
   aircraft ORM scalar, glass/chrome, dark/light livery chips, fake vs
   real contact shadow, floor specular and panel normals.
2. Azure Day low over water toward/away from sun, and Morning low sun:
   reflection MSAA/mips, water specular AA, surf, blob vs real shadow,
   horizon fog/sky seam, shadow acne/peter-panning/swimming (10-second
   lateral video), terrain normals and tree grounding.
3. Glacier/Canyon/Caldera Day and saturated Morning: photo vs procedural
   detail, snow/ice roughness, caldera waterline, distant peaks, fog and
   sky colour. Do not sync cloud/city fog to scene fog without these.
4. City street/rooftop Day and Night: bridge-on-river and car shadows,
   facade roughness/metalness, window stretch, roof markings, helipad
   z-fighting, haze, bloom and emissive double tint (white alone would
   need a screenshot-chosen intensity).
5. Cockpit FPV Day/Night with cloud ahead: separate cockpit/HUD pass vs
   HDR tone mapping, HUD-under-cloud, display aspect (about 44% stretched),
   canopy, dash environment light and AO halos.
6. Clouds and effects: Morning silver lining, Night moonlit clouds,
   terrain/jet edges, 10-second video for jitter/banding and bloom flicker;
   bloom downsample and reflection mips change perceived strength.
7. Space and Night: black lift, planet terminator/bump/cloud shadow,
   atmosphere rim, station metals, stars/moon, city light, water glitter
   and shadow density from the unshadowed fill/double ambient.
8. Only from that evidence, tune one family at a time: environment
   intensity, direct/ambient balance, City/aircraft PBR scalars, then
   bloom/cloud/reflection filtering, palette/exposure/saturation/grade,
   fog, PMREM HDR sun, depth near plane and cockpit dimensions.

## Other remaining evidence-gated work

- Real-browser multi-tab/cloud checks: Web Locks, ranked lease throttling
  and crash recovery, auth switch/conflict with a configured account,
  cross-tab music. True simultaneous localStorage read-modify-write and
  failed-persist whole-profile merge were not invasively refactored blind.
- Play/device/ear checks: flight G/handling, enemy bounds/routing,
  hybrid touch, mobile layout, audio sliders/music/roars or effects,
  context loss/resize, compact HUD/time selector/focus layout.
- Full renderer recreation and 4096 texture streaming only if device
  evidence requires them. No SPA rewrite: the game has no client router.

## Stop / resume

The user's safe-limit rule now governs: do the best proven work each
round, tell them when the limit is reached, and stop rather than making
the game look bad. Resume visual/handling work only from screenshots,
video, play/device/browser/cloud or ear evidence, or a new explicit
request. Quality first; never lower graphics, textures, shaders or
controls for speed; preserve saves/settings/control mappings unless
fixing a real bug.
