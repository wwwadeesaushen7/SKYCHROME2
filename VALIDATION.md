# Validation — v3.12.0 Round 9

Actually run on 2026-12-19:

- Texture pipeline (`scripts/make-pbr-textures.py`, PIL+numpy) on the
  four generated 2048x2048 albedos: seamless offset-crossfade (no
  mirroring), colour-normalised means on target, derived normal/ORM.
  Opposite-edge vs adjacent-pixel mean-abs-difference ratios:
  grass 1.89 -> 1.02 (1.04 after JPEG), rock 1.41 -> 1.04 (1.05),
  sand 2.08 -> 1.10 (1.16), ice 1.64 -> 1.05 (1.15).
- Previews inspected visually: 2x2 tiling contact sheet (no visible
  seams), normal/ORM sheet, and a CPU simulation of the shader's
  stochastic triangular-grid sampling vs plain tiling for grass/rock
  over 6x6 and 3x3 tiles (no obvious triangle ghosting at sharpening
  power 3; plain repetition is broken up). Previews live outside the
  source tree in `generated-textures/preview/`.
- `npm test`: **50/50 Node tests passed** plus static check. Round 9
  tests decode every base64 PBR file and verify SHA-256, JPEG magic
  and dimensions against the manifest, assert seamless edge-metric
  thresholds and target means, prove corrupt base64/hash/byte-count
  are rejected by the build decode helper, exercise lazy per-map set
  loading/blend/placeholders, and anchor the stochastic/triplanar/
  splat/AO/roughness shader code and absence of old texture files.
- Clean build (build decodes and validates all 12 PBR JPEGs into
  `dist/textures/pbr/`) and HTTP smoke including representative new
  texture files. Secret-pattern scan, ZIP integrity and standalone
  source extraction results are in the parent `STATE.md`.
- Supplied originals were re-hashed unchanged. HDR captures unchanged.

Not verified: no browser console, screenshot, GPU shader-compile,
frame-time/performance, play, mobile/device or ear verification. The
stochastic shader is source-checked only; in-game realism, triangle
ghosting at flight distances, splat boundaries, tint balance and the
added texture-tap cost still need real GPU screenshots/video.
