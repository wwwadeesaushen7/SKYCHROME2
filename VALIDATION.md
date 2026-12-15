# Validation — v3.11.1 Round 2

Actually run on 2026-12-15 (Asia/Colombo date):

- Font hashes verified identical before/after renaming to the SKYCHROME2
  hashed filenames: Manrope
  `a30ddcd349703aff7464c34bef3fffdff405ee50c113440d7c8693c02d210972`,
  Space Grotesk
  `0640890476fc1198ab4de571fb658de443c4d85b66466ec09534a8737ab1ce9d`.
- `npm test`: **17/17 Node tests passed**, then the static check passed
  (syntax of every source JS file, Three.js shim exports, required textures
  and core references). Round 2 tests cover idle-tab profile writes and the
  ranked marker, city whole-second medals/legacy repair, caldera crater
  heights in the real smoothed heightfields, module-relative asset URLs,
  texture clamp/downsample identity and sRGB/alpha averaging, photographic
  blend active-map race, and source anchors for audio-only settings, audio
  races, output-space dither order and idempotent shader patches.
- Clean `npm run build` from removed `dist/`: succeeded with esbuild.
- Local HTTP smoke test: 13 checked files returned 200 with non-empty bodies.
- Netlify and source ZIPs passed integrity testing. The source ZIP was also
  verified by clean extraction outside the tree: `npm ci`, tests, build and
  HTTP smoke.
- Repository tree scan found no JWT/GitHub/AWS/private-key/Supabase-secret or
  quoted credential-assignment patterns; supplied account config values are
  empty. `node_modules/`, `dist/`, logs, ZIPs and env files are git-ignored.

Not verified:

- Headless Chrome in the build VM previously refused to start with a WebGL
  domain-policy error; this was not bypassed. Therefore there is **no browser
  console, screenshot, GPU shader-compile, frame-time, play, mobile-device
  or ear verification** for this checkpoint. Node source-anchor tests are
  regression checks, not proof of browser audio timing. Caldera bowls,
  dither, sub-4096 devices and audio import/reset still need real hardware.
- Round 1 High/Ultra cloud/bloom performance still must be measured on
  hardware.
