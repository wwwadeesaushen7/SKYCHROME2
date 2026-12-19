# Changelog

## 3.12.0 — Round 9 (generated realistic PBR terrain textures, anti-tiling)

- User-requested texture round after the Round 8 safe-limit stop.
  Grass, rock, sand and ice albedo images were generated as realistic
  texture images for SKYCHROME, then made truly seamless by separable
  offset-crossfade with plateau weights (no mirroring, no duplicated
  symmetry), colour-normalised to game-ready means, and processed into
  real PBR sets by `scripts/make-pbr-textures.py`: 2048 albedo,
  1024 OpenGL normal and 1024 ORM (R=AO/cavity, G=roughness, B=height),
  all wrap-filtered so every map is seamless. Opposite-edge
  discontinuity after processing is comparable to adjacent-pixel
  difference (ratios about 1.02-1.10, 1.04-1.16 after JPEG).
- Canonical texture data is base64 text in `texture-data/pbr/` with a
  manifest (dimensions, bytes, SHA-256, mean linear colour, roughness
  and normal-strength metadata, provenance); the build decodes and
  validates it into `dist/textures/pbr/*.jpg`, failing on any mismatch.
  This keeps the set uploadable through text-only source snapshots.
- Terrain shader now uses the method realistic games use against
  duplicated pictures: stochastic triangular-grid sampling
  (Heitz-Neyret style) with hashed per-vertex rotation+offset,
  sharpened barycentric blending, variance-preserving contrast
  restoration, inverse-rotated normals and `textureGrad` mip control.
  Rock/ice-cliff role is triplanar (each plane stochastic, own seed);
  ground/sand are planar with different seeds. Splat blending is
  height-aware (ORM B) plus macro noise; AO and roughness come from
  the blended ORM. Low gets stochastic albedo, Balanced adds
  stochastic normal, High/Ultra add stochastic ORM; single-tap maps
  use the dominant vertex transform. No tier was lowered.
- Loader lazy-loads only the sets a map needs (azure grass+rock+sand,
  canyon/caldera rock+sand, glacier ice); Space rocks borrow the rock
  set (ORM green as roughness, no aoMap). Failed sets keep neutral
  placeholders and the procedural fallback, as before.
- Old Babylon/ambientCG photographic terrain binaries and their
  credits are removed; HDR lighting captures are unchanged. Surface
  tints were recalibrated by mean-colour arithmetic for the new
  albedos. Saves, settings and controls are untouched.
- Not GPU/browser/play verified: shader is source-checked and texture
  previews (2x2 tiling, normal/ORM, stochastic-vs-plain simulation)
  were inspected, but in-game appearance and frame cost still need
  real screenshots/device evidence.

## 3.11.7 — Round 8 (safe blind-update limit check)

- Ranked can launch from the deck again: profile-change reselection is
  suppressed only while a launch is in progress, so successful lease
  acquisition no longer replaces the mission object being validated.
  Whole-profile import is refused during a live ranked lease, and any
  unexpired lease blocks a second ranked sortie even if its marker was
  erased by another route.
- Latent account owner changes (account config is still empty) are
  deferred until the deck and never applied during a launch await.
  The latest target wins, guest is distinct from no pending change,
  cloud I/O is frozen while the session and applied owner differ, and
  local dirty state is kept. A hanging account-config request times
  out instead of blocking launches forever.
- Settings re-reads now use the same normalization pipeline as startup,
  so quality migration, vehicle/control corrections and equipped paint
  are not undone. Key bindings merge per action; explicit Reset Keys,
  quality, time, vehicle and FPS Boost choices are forced; failed saves
  retain pending local fields without absorbing another tab's fields.
  Touch settings merge by field, with Reset Mobile Controls forced.
- A City street contact only after the finish line is not a crash;
  height is interpolated at the line. Context-loss audio silence cannot
  be undone by a later key/pointer init. A camera key remapped to Enter
  works only while playing, so pause/result buttons remain usable.
  Fresh installs honour OS reduced-motion; stale remap labels and
  Space/City canvas descriptions are corrected.
- Colour/realism correctness only, with no palette, exposure, saturation
  or strength guess: the principal sun keeps its authored direction at
  every altitude; negative unsharp values no longer invert through
  ACES; atmosphere/contrail shaders use the existing display transform
  outside HDR (the cinematic patch leaves HDR values unchanged); the
  hangar fallback cubemap fills all 256x256 pixels; aircraft planar UVs
  use one projection per triangle and moving control surfaces/airbrakes
  match static panel/ORM/normal scale and phase; smoke gets mipmaps;
  the city river normal wraps without a tile seam.
- High/Ultra first: full-scale planar water reflections get 4x MSAA
  (Low has no reflection, Balanced and Auto-degraded reflection scales
  stay at 0 samples); City river/props/canopies/helipads/bridge receive
  contact shadows and cars cast/receive; river anisotropy is 16; Auto
  shadow resizing recomputes the game's authored normal-bias formula.
  No performance claim is made for the added reflection/city shadow work.
- **Safe blind-update limit reached after this checkpoint.** Remaining
  meaningful colour, realism, handling and layout work needs GPU
  screenshots/video, play, real devices/browsers, configured cloud
  accounts or ears. Automatic blind rounds should stop here. No
  GPU/browser/play/ear verification.

## 3.11.6 — Round 7 (cloud/ranked atomicity + verified audit fixes)

- Cloud account load (latent, account config still empty): local/meta
  are re-read after the fetch via a testable planner, a device copy
  synced past the server snapshot wins, guest/previous-owner profiles
  can never be marked or uploaded under a loading account, and
  `changed()` no longer rewinds the shared revision.
- Ranked acquisition is serialized across tabs with a short Web Locks
  exclusive section (lease/heartbeat still own the sortie; no-lock
  browsers keep previous behaviour). Launch guards re-entry before
  the lock await and revalidates after it. `cancelRanked()` cannot
  erase a newer tab's marker.
- Auto quality: perf reset now happens before `configure()`, so a
  tier/Auto-off change while degraded no longer keeps stale
  reflection/shadow/city sizing; map switch keeps Auto detail scale.
- Marked aces are gold on the visible 3D models. Recon marker label
  is restored after City. Space cockpit spool/afterburner/controls
  are live (display state only, trajectory unchanged). A City tower
  entered only after the finish line is not a crash; city result
  fields clear on every reset.
- Water ripple detail normals un-inverted (same strengths). Cloud
  endless distance reduced by its exact common period; contrail
  history is float64. Planet cloud-shadow drift sign fixed.
  Fuselage seam normals averaged; hangar keeps authored surface
  cant. Afterburner loop start matches its crossfade at high sample
  rates; sample voices respect master volume zero; Space mission
  focus is restored after rerender.
- Queued: cockpit display aspect (needs screenshot), mid-flight auth
  switch deferral, water specular AA and all GPU/screenshot/play
  items. No GPU/browser/play/ear verification.

## 3.11.5 — Round 6 (ocean precision + verified audit fixes)

- Ocean endless distance: exact 1000-unit reduction (every ripple
  scale is an integer number of repeat cycles per 1000 units, sparkle
  cells reduced modulo 6500) plus CPU double-precision Gerstner phase
  offsets reduced modulo true 2*pi. No 3900 terrain wrap, no visual
  strength change; long free flight no longer quantises the sea.
- City -> same-map flight no longer leaves terrain/peaks/shoreline/
  detail invisible. Authored palette/preset fog density is no longer
  stomped to 0.00075 every frame (fog will thin to authored levels;
  not GPU-verified). Hangar shadow clamped to device texture limit.
  City spires no longer float. Build guard refuses .git and files.
- Ranked fails closed without a durable lease/marker (corrupt/full
  storage); launch revalidates mission/owner/context across the
  fullscreen await and rolls back cleanly. Failed settings save no
  longer advances the cross-tab baseline. Corrupt legacy settings no
  longer return unsanitized history. City finish uses the
  interpolated line crossing, not the whole tick.
- Queued: latent cloud account-load stale-copy race (account config
  empty), water specular AA and all GPU/screenshot/play items.
  No GPU/browser/play/ear verification.

## 3.11.4 — Round 5 (verified audit fixes)

- Personal best is a stored field seeded from legacy history/levels/city,
  so it no longer drops when the 30-flight history truncates. Leaving a
  ranked (or already-lost) sortie records "lost", ranked copy says the
  reachable 150 RP / up to 45, and the 1,000,000 RP cap reports only RP
  actually granted. No balance change.
- Context loss: launch/resume are blocked (no ranked lease for a sortie
  that can never fly) and engine/music are silenced for good behind the
  reload overlay. Touch camera switch resets aim only, not every held
  finger. Space/arrows are only suppressed while playing, so Space
  activates focused pause/result buttons. No context menu over the
  flight stage. One-shot voices require a running audio context.
- Failed photographic textures keep neutral placeholders (white / flat
  normal) instead of Three's black empty texture; terrain blend still
  falls back. GLSL pow() bases clamped (sky altitude, water/planet/
  atmosphere Fresnel). Planet/nebula texel centres fix the duplicated
  seam. Buried detail candidates no longer consume tree/rock caps.
  Initial hangar PMREM target disposed after HDR replacement.
- Accessibility: graphics readout is not a live region, remap labels
  name the current key and listening state, canvas has role="img".
- Queued, not done: ocean shader raw endless distance (needs exact
  1000-unit ripple/sparkle reduction plus CPU Gerstner phases, not a
  3900 wrap), High/Ultra water specular AA pending GPU evidence,
  flight G, enemy bounds, screenshot layout, hybrid touch.
  No GPU/browser/play/ear verification.

## 3.11.3 — Round 4 (deep audit fixes)

- Ranked lease is acquired and null-checked before the fullscreen await, so
  a second tab cannot launch/earn RP during the transition. A failed
  profile persist is no longer reverted by refresh/export; backup export
  refreshes idle tabs. Cross-tab settings merge only fields changed since
  this tab's last persist. Cloud flush also compares the raw stored profile,
  so another tab's progress during an RPC stays dirty.
- Instanced trees/rocks wrap worldPosition as well as projection (correct
  received shadows); endless-flight worldDistance is reduced modulo 3900
  in double precision. Glacier sparkle no longer wraps Uint8 to near-black.
  Heading tapes use absolute 10-degree ticks, so labels show at every
  heading. High/Ultra water glitter hash is footprint-antialiased
  (Low/Balanced mathematically unchanged). City window normal bevels use
  correct single-axis recess signs.
- Controls rerender cancels a live remap; camera buttons get aria-pressed
  and the actual remapped key label.
- Build refuses unsafe output directories and no longer swallows copy
  errors; local server fixes sibling-prefix traversal, file check and text
  MIME; check parses real shim exports, non-empty assets, scripts and
  version agreement; HTTP smoke uses an ephemeral port and fetches exact
  referenced assets. Node floor declared (>=20.11).
- Deliberately not done: SPA/Netlify 200 rewrite (no client router; it
  would break relative assets and mask 404s), direct sub-4096 airframe/skin
  synthesis (not output-equivalent), flight G/handling, enemy bounds,
  bloom/cloud/reflection strengths, screenshot layout, hybrid touch.
  No GPU/browser/play/ear verification.

## 3.11.2 — Round 3 (session ownership and race fixes)

- Ranked session ownership: a random per-page lease (90 s expiry, 5 s
  heartbeat, deliberately not sessionStorage) stops a second tab recovering
  an active sortie as lost or starting another ranked sortie. A closed or
  crashed tab is recovered after lease expiry by a deferred check; a result
  clears only its own lease. Legacy markers without a lease still recover.
- Profile reads are pure: `readResult()` returns corrupt flags instead of
  mutating the active profile. Dormant account/guest reads cannot clear or
  create corrupt-save protection; a corrupt account is no longer overwritten
  with defaults on switch, and an explicit clean cloud/replacement copy first
  preserves the corrupt bytes under the backup key. Corrupt guest import is
  refused.
- Cloud flush re-reads the device profile and shared revision first, so a
  tab that sat idle while another tab progressed/synced cannot upload stale
  progress; keeping local in a conflict likewise uses the newest device copy.
- Music restore/import/reset/cross-tab reload are serialized per slot, so a
  reset during an import cannot let the import resurrect the deleted track.
  Persisted custom-track changes signal other tabs to reload that slot;
  IndexedDB version-change closes the stale connection.
- Saved settings are sanitized: wrong-typed JSON, volumes, toggles, keys and
  version stamps cannot reach audio gains, inputs or the renderer. Valid
  settings, quality tiers, saves and control mappings are preserved.
- Not changed: flight handling/G, enemy bounds/routing, bloom/cloud/
  reflection strengths, screenshot layout, hybrid-touch activation, or
  4096 airframe/skin CPU synthesis (absolute seam/marking coordinates make a
  blind scale unsafe). No GPU/browser/play/ear verification.

## 3.11.1 — Round 2 (verified code-level fixes)

- Fonts renamed to the exact hashed filenames already in SKYCHROME2
  (`manrope-latin-wght-normal-DHIcAJRg.woff2`,
  `space-grotesk-latin-wght-normal-BhU9QXUp.woff2`); content hashes unchanged.
- Multi-tab saves: profiles re-read before mutation, so an idle tab no longer
  overwrites another tab's progress, stats or city best; profile changes no
  longer re-save that tab's stale settings; a ranked result only clears its
  own marker. Legacy settings `null` no longer returns unvalidated history.
- City: one canonical whole-second effective time drives medal, score,
  display and saved best (125.49s now rounds to gold 125, matching the stored
  convention); medals are derived from stored seconds, repairing legacy
  silver-at-125 saves and rejecting an unbeatable 0-second best.
- Caldera: carved crater floors are floored at 1.2 without raising low coast,
  so animated sea crests (about -0.02) no longer clip through the bowl.
  Mesh, collision and shoreline still share the same heights.
- Audio: volume/mute/music controls use an audio-only settings path instead
  of reapplying renderer settings and resizing the drawing buffer per slider
  tick; superseded imports show no false storage toast or stale error, reset
  storage failure is reported honestly, and stale `play()` promises cannot
  overwrite newer status/pending.
- Runtime textures, audio, account config and credits resolve from the built
  module rather than the page route (no trailing-slash assumption once JS
  loads; nested-route HTML bootstrap still needs a server rewrite).
- Sub-4096 devices: procedural terrain synthesises at the device maximum,
  airframe/skin DataTextures are area-downsampled (linear-light RGB for sRGB,
  byte-linear alpha), and reflection/cinematic targets fit texture and
  renderbuffer limits. No change on devices at or above the requested size,
  and no quality-tier changes.
- Photographic terrain blend follows the active map at load settlement;
  Space rocks borrow caldera maps without changing terrain blend.
- Composite hash dither moved to output space (it was about 10 LSB near black
  and almost none at white in linear space); cinematic/reflection shader
  patches are idempotent and rebind uniforms.
- Not changed: flight handling/G units, enemy bounds/routing, bloom/cloud/
  reflection strengths, layout needing screenshots, hybrid touch activation,
  concurrent ranked leasing, or full renderer recreation. No GPU/browser/
  play/ear verification; see `VALIDATION.md`.

## 3.11.0 — Round 1 (from supplied 3.10.1)

### Reconstruction
- Recovered maintainable editable source from the supplied v3.10.1 Netlify
  source maps (25 game modules), built CSS/fonts and public assets; added a
  reproducible esbuild build, local server, checks and tests. The exact
  supplied Three.js r180 chunk is vendored to avoid API/duplicate-instance
  drift; the missing Three.js shim was reconstructed from source-map name
  mappings and verified against the chunk's exports.

### Verified bug fixes
- Water startup crash: v3.10.1 used an unexported `Vector4` (the shipped
  bundle contained `new (void 0)(...)`); added a Three-compatible Vector4.
- Shadows: outdoor and hangar shadow cameras now call
  `updateProjectionMatrix()` after initialisation. Low/Balanced previously
  kept Three's ±5 default projection unless High/Ultra had been visited.
  Shadow-map size is clamped to the device maximum texture size.
- Corrupt saves are no longer silently overwritten with defaults; an explicit
  backup import first preserves the corrupt raw value under a backup key.
- Contracts are filtered to mission totals (Gate runner was impossible on
  campaign levels 1–15 and Space; cannon/missile/boost/precision likewise).
- Controls: `keys: null` no longer crashes; remapping only accepts keys that
  survive reload; arrows/ShiftRight fallbacks no longer double-fire when the
  player binds them to another action.
- City collision: bridge-deck ends are inside the segment/clearance search
  window; main/crown/antenna hits return the earliest fraction.
- WebGL context loss freezes simulation behind the overlay instead of letting
  the sortie continue unseen. Shader compile/link errors are recorded via
  `renderer.debug.onShaderError`.
- HDR environments are converted to half float (linear filtering is core
  WebGL2); cinematic rendering accepts `EXT_color_buffer_half_float`, matching
  its half-float targets.
- One failed photographic texture no longer disables terrain blending for
  every map; readiness is per map.
- Reflections: removed an incorrect gamma-like lift on linear HDR, guarded
  `w > 0` and negative values. Terrain relief normal guards a zero
  determinant. Composite sharpening uses the source centre, not clouds/bloom.
- UI: toast is moved into fullscreen and restored on exit; four quality tiers
  get four columns (two on narrow screens); modal opener is preserved across
  modal-to-modal navigation with a labelled title; camera buttons tolerate a
  failed renderer; static loading/no-JavaScript messages; version is 3.11.0.

### Quality-first graphics and UI
- Airframe textures: fixed the weathering-field expansion (it still assumed a
  4× ratio after FIELD became 2048, overwriting rows and keeping only the
  left half) and signed paint-chip kinds, restoring full-field weathering and
  primer/bare-metal chips in the existing 4096 procedural maps. No fake
  upscale and no new downloaded textures.
- High/Ultra: dual-scale HDR bloom (tight core plus broad eighth-resolution
  halo), 12-sample correctly normalised contact AO, fine cloud erosion plus a
  bounded multiple-scattering ambient term, terrain specular antialiasing
  from normal variance, and a wider glossy planar-reflection filter.
- Water shelf sun-caustic lace; coloured, gently twinkling stars; city windows
  with warm/cool colour temperatures and interior silhouettes.
- UI finish: dark colour scheme, tabular HUD/result numerals, high-contrast
  focus, selection colour, selected-card checks, HUD text shadow and a short
  dialog animation only when reduced motion is not preferred.
- Low/Balanced quality parameters, saves/settings and control mappings are
  not downgraded; new expensive passes are High/Ultra-gated. Balanced also
  benefits from correct shadows and linear-HDR reflections.

### Not claimed
- No GPU, browser-console, screenshot, play or ear verification was possible
  in the build environment; see `VALIDATION.md`.
