# Validation — v3.11.7 Round 8

Actually run on 2026-12-15:

- `npm test`: **46/46 Node tests passed** plus static check. Round 8
  executes the auth-switch gate (deferral, latest-wins, applied-owner
  clear, guest, apply-once), account-config timeout, real ranked lease
  import/second-sortie guards, per-action and forced settings merges,
  touch-field merge, City interpolated street/finish ordering, aircraft
  per-triangle and moving-surface UVs, reflection sample gating, shadow
  normal-bias values and sun-direction math. Shader/city wiring that
  needs a GPU is source-anchor checked, not presented as rendered proof.
- Clean build and HTTP smoke (14 files). Secret-pattern scan found no
  new secret: the account config values are empty, and the only pattern
  hit is one unchanged vendored-library field-name false positive also
  present in the pre-Round-8 baseline. ZIP integrity and standalone
  source extraction results are in the parent `STATE.md`.
- Supplied originals were re-hashed unchanged. Hashed font filenames
  remain intact.

Not verified: no browser console, screenshot, GPU shader-compile,
frame-time/performance, play, mobile/device, real multi-tab browser,
configured cloud account or ear verification. In particular, reflection
MSAA and City contact-shadow cost, cloud auth behaviour and all visual
appearance still need real evidence.
