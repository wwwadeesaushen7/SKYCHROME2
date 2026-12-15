# Validation — v3.11.2 Round 3

Actually run on 2026-12-15 (Asia/Colombo date):

- `npm test`: **22/22 Node tests passed**, then the static check passed
  (syntax, Three.js shim exports, required textures and core references).
  Round 3 tests execute the real profile store for ranked lease blocking,
  expiry recovery and result clearing; pure dormant reads and corrupt
  account protection/backup; and settings sanitization. Source anchors
  cover per-slot audio queueing, cross-tab music signal order and cloud
  refresh before snapshot.
- Clean `npm run build` from removed `dist/` succeeded; local HTTP smoke
  returned 200 with non-empty bodies for 13 checked files.
- Netlify and source ZIPs passed integrity testing. The source ZIP was
  verified by clean extraction outside the tree: `npm ci --offline`, tests,
  build and HTTP smoke.
- Repository tree scan found no JWT/GitHub/AWS/private-key/Supabase-secret
  patterns and no quoted credential assignments in game source (two vendored
  library token-field matches checked); account config values are empty.
  Fonts keep the hashed SKYCHROME2 filenames and unchanged content.

Not verified:

- No browser console, screenshot, GPU shader-compile, frame-time, play,
  mobile-device, multi-tab browser, cloud-account or ear verification in
  the build VM. Lease timing under real browser throttling, IndexedDB and
  storage-event behaviour, and Round 1 High/Ultra performance still need
  real hardware. Node tests/anchors are not proof of browser timing.
