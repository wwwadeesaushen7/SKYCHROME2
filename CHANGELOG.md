# Changelog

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
