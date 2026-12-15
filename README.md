# SKYCHROME

A Three.js/WebGL flight game: island campaign, Space, City, ranked and free
flight, procedural aircraft/cockpit/city, volumetric clouds, planar water
reflections and Low/Balanced/High/Ultra quality tiers. Auto quality remains
opt-in and off by default.

Current checkpoint: **v3.11.3 (Round 4)**, built from the supplied v3.10.1
Netlify release. See `STATE.md`, `CHANGELOG.md` and `VALIDATION.md`.

## Build, test, serve

Requires Node.js with npm.

```sh
npm install
npm test
npm run build
npm run serve
```

Then open `http://127.0.0.1:4173/`. `dist/` is a static, Netlify-ready site.
The build uses pinned esbuild and the exact supplied Three.js r180 bundle in
`src/vendor/`, so renderer behaviour does not drift with a newer Three.js.

## Source layout

- `src/` — editable game modules recovered from the v3.10.1 source maps,
  reconstructed Three.js shim, CSS and fonts.
- `public/` — supplied audio, textures/HDRs, licenses, credits, docs,
  favicon and the (empty-valued) account configuration.
- `scripts/` — build, static checks, local server and HTTP smoke test.
- `tests/` — Node tests for saves, controls, contracts, city collision,
  quality tiers and shader patch anchors.

Third-party notices and texture credits are preserved in
`public/THIRD_PARTY.md`, `public/licenses/`, `public/credits.html` and
`public/textures/manifest.json`.
