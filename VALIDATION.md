# Validation — v3.11.6 Round 7

Actually run on 2026-12-15:

- `npm test`: **41/41 Node tests passed** plus static check. Round 7
  executes the account-load planner (deferred fetch, local-newer,
  conflict, offline, cloud), gated fake-lock ranked acquisition
  (nothing before grant, exactly one winner, owner change, fallback),
  cancel-marker safety, cloud period/ripple/contrail/audio numerics,
  live Space instruments and real-city finish-vs-tower ordering.
- Clean build, HTTP smoke, secret-pattern scan, ZIP integrity and
  standalone source extraction test (results in parent STATE.md).

Not verified: no browser console, screenshot, GPU shader-compile,
frame-time, play, mobile, multi-tab browser (Web Locks included),
cloud or ear verification.
