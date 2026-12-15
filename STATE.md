# SKYCHROME state

## Exact checkpoint

- **v3.11.6 Round 7**, local tested checkpoint made 2026-12-15 from v3.11.5
  Round 6 (itself from the supplied **v3.10.1** Netlify ZIP). Supplied
  originals were not modified. No optimisation downgrade was made.
- Changes: see `CHANGELOG.md`. Tests and limits: see `VALIDATION.md`.
- **Not GPU/browser/play/ear verified** (headless Chrome WebGL policy block in
  the build VM). Do not present visuals or audio timing as screenshot/ear
  proven.
- Fonts use the exact hashed filenames already in SKYCHROME2, with unchanged
  content, so a text snapshot needs no new binary files.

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
   shader errors, screenshots (hangar, islands including caldera bowls, city,
   Space, cockpit, night), frame times, context-loss and resize/mobile
   checks; tune bloom/cloud/reflection strengths only from that evidence.
   Also manually check audio sliders/import/reset and multi-tab saves.
2. Real-browser multi-tab/cloud check of the ranked lease (background
   throttling, duplicate tabs, crash recovery), signed-in conflict flow and
   cross-tab custom music. Code-level lease, pure reads, cloud refresh and
   per-slot audio queue landed in Round 3.
3. Flight load factor mixes acceleration units; fixing changes handling, so
   only with a checked flight comparison. Enemy vertical bounds and city
   centre-based routing helpers need play testing.
4. Layout items needing screenshots: compact HUD coordinate system, time-of-
   day selector on short landscape screens, fuselage pattern markings versus
   loft UVs, explicit focus after modal rerender.
5. Hybrid laptops: split touch capability from active input, show both key
   remapping and touch settings, and apply mobile layout only while touch is
   active. Needs device/screenshot validation; do not naively widen
   `pointer:coarse`.
6. Full renderer disposal/recreation
   (currently unreachable; calling dispose alone would be fake support);
   airframe/skin still synthesise 4096 CPU arrays (direct sub-4096 synthesis
   proven not output-equivalent; streaming only if device memory evidence
   requires it). No SPA rewrite: the game has no client router.
7. High/Ultra water specular AA from normal variance is designed but
   needs GPU evidence. Fog now uses authored density instead of
   stomped 0.00075 — check on GPU first. Cockpit display aspect is
   stretched ~44% (fix needs a screenshot for dimensions/position).
   Mid-flight auth owner switch should be deferred until deck
   (latent; account config empty).
8. Then, if GPU evidence is clean: cockpit/effects detail, sky/horizon and
   city material refinement, always High/Ultra-first with Low/Balanced intact.

## Stop / resume

User workflow: keep updating in safe rounds and fixing verified
errors/glitches/bugs. On “stop”, finish only the last necessary safe step,
test, save the checkpoint and update this file, then stop. On “start again”,
resume from this checkpoint and queue. Quality first; never lower graphics,
textures, shaders or controls for speed; Auto quality stays opt-in/off by
default; preserve saves/settings/control mappings unless fixing a real bug.
