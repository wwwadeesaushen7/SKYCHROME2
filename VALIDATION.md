# Validation — v3.11.0 Round 1

Actually run on 2026-12-15 (Asia/Colombo date):

- Supplied v3.10.1 ZIP: path-traversal-safe extraction, ZIP integrity clean;
  local HTTP smoke test returned 200 for 16 baseline files.
- `npm test`: **10/10 Node tests passed**, then static check passed (syntax of
  every source JS file, Three.js shim exports, required textures and core
  references). Tests cover Vector4, undowngraded quality tiers/Auto opt-in,
  controls (including null and bindable whitelist), city course and bridge-end
  collision, time of day, corrupt-save preservation, possible contracts, and
  Round 1 shader anchors/uniforms/context-loss/toast wiring.
- Clean `npm run build` from removed `dist/`: succeeded with esbuild.
- Final local HTTP smoke test: 13 checked files returned 200 with non-empty
  bodies (index, favicon, account config, credits, texture manifest, a large
  texture, audio and all non-map built assets).
- Repository tree scan found no JWT/GitHub/AWS/private-key/Supabase-secret or
  quoted credential-assignment patterns; supplied account config values are
  empty. `node_modules/`, `dist/`, logs, ZIPs and env files are git-ignored.

Not verified:

- Headless Chrome in the build VM refused to start with “Hatch WebGL domain
  policy is required for browser startup”; this was not bypassed. Therefore
  there is **no browser console, screenshot, GPU shader-compile, frame-time,
  play, mobile-device or ear verification** for this checkpoint. GLSL changes
  were kept small, uniform-gated and statically reviewed, but a real GPU pass
  is still required before calling the visuals proven.
- High/Ultra cloud detail adds one 3D-noise tap per occupied march sample and
  dual bloom adds two eighth-resolution passes; performance must be measured
  on hardware.
