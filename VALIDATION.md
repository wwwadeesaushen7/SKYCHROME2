# Validation — v3.11.5 Round 6

Actually run on 2026-12-15:

- `npm test`: **36/36 Node tests passed** plus static check. Round 6
  proves sea reduction equivalence (ripple integer cycles, sparkle
  6500, Gerstner sin/cos vs raw distance incl. 9.8M units), executes
  ranked fail-closed/cancel and legacy sanitization, spawns build
  guard refusals, and anchors terrain visibility/fog/shadow/spire/
  settings-baseline/launch/city-finish fixes.
- Clean build, HTTP smoke, secret-pattern scan, ZIP integrity and
  standalone source extraction test (results in parent STATE.md).

Not verified: no browser console, screenshot, GPU shader-compile,
frame-time, play, mobile, multi-tab browser, cloud or ear verification.
Fog thinning to authored density especially needs a GPU look.
