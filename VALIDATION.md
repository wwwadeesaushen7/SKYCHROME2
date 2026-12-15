# Validation — v3.11.4 Round 5

Actually run on 2026-12-15:

- `npm test`: **33/33 Node tests passed** plus static check. Round 5
  executes the real profile store (best-score truncation/legacy seeding,
  RP cap/lost), failed photographic placeholders, and planet seam
  generation; anchors cover context-loss guards/silence, touch aim-only
  camera switch, key/context-menu/audio guards, GLSL pow clamps,
  PMREM disposal, detail caps and accessibility.
- Clean build, HTTP smoke, secret-pattern scan, ZIP integrity and
  standalone source extraction test (results in parent STATE.md).

Not verified: no browser console, screenshot, GPU shader-compile,
frame-time, play, mobile, multi-tab browser, cloud or ear verification.
