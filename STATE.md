# SKYCHROME state

## Exact checkpoint

- **v3.11.0 Round 1**, local tested checkpoint made 2026-12-15 from the
  supplied **v3.10.1** Netlify ZIP (newer than both GitHub repositories).
  Supplied originals were not modified.
- Base choice: v3.10.1 textures/audio are byte-identical to v3.10.0 and its
  controls/simulation/quality/material/shader-heavy sources are identical;
  it only adds WebGL startup fallback/diagnostics, context-loss handling and
  correctly sized reflection targets. No optimisation downgrade was made.
- Changes: see `CHANGELOG.md`. Tests and limits: see `VALIDATION.md`.
- **Not GPU/browser/play/ear verified** (headless Chrome WebGL policy block in
  the build VM). Do not present the new visuals as screenshot-proven.

## Build / serve / test

```sh
npm install
npm test
npm run build
node scripts/http-smoke.mjs dist
npm run serve   # http://127.0.0.1:4173/
```

`dist/` is Netlify-ready static output. esbuild is pinned; Three.js r180 is
the exact supplied vendored chunk.

## Remaining defects / risks and next-round queue

1. First: real GPU/browser pass on Low/Balanced/High/Ultra — console and
   shader errors, screenshots (hangar, islands, city, Space, cockpit, night),
   frame times, context-loss and resize/mobile checks; tune bloom/cloud/
   reflection strengths only from that evidence.
2. Multi-tab profile writes can still let a stale tab overwrite newer progress
   (needs storage-event reload/merge design).
3. Flight load factor mixes acceleration units (vertical acceleration not
   divided by dt); fixing changes handling, so do it only with a checked
   flight comparison. Enemy vertical bounds in Space/high terrain likewise
   need play testing.
4. City medal uses unrounded time while best time records rounded seconds.
   Some caldera crater floors sit below waterline despite the comment.
5. Layout items needing screenshots: compact HUD coordinate system when it
   moves parents, time-of-day selector on short landscape screens, fuselage
   pattern markings versus loft UVs, explicit focus after modal rerender.
6. Audio volume sliders can invoke full renderer settings application; hybrid
   laptops may not get full touch UI; a superseded audio import can show a
   misleading storage toast.
7. Dither is applied in linear space; 4096 procedural terrain textures are not
   clamped for sub-4096 devices; relative texture URLs assume an index or
   trailing-slash route; singleton renderers lack full disposal if recreated
   without reload.
8. Then, if GPU evidence is clean: cockpit/effects detail, sky/horizon and
   city material refinement, always High/Ultra-first with Low/Balanced intact.

## Stop / resume

User workflow: keep updating in safe rounds and fixing verified
errors/glitches/bugs. On “stop”, finish only the last necessary safe step,
test, save the checkpoint and update this file, then stop. On “start again”,
resume from this checkpoint and queue. Quality first; never lower graphics,
textures, shaders or controls for speed; Auto quality stays opt-in/off by
default; preserve saves/settings/control mappings unless fixing a real bug.
