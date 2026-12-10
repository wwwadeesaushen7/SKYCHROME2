# Migration to SKYCHROME2

This is the clean v3.1.0 version of SKYCHROME, prepared on 2026-12-10 from
https://github.com/wwwadeesaushen7/SKYCHROME for
https://github.com/wwwadeesaushen7/SKYCHROME2

## Included (92 files)

- Editable source: `src/`, `index.html`, `vite.config.js`, `package.json`, `package-lock.json`
- Game assets served as-is: `public/` (audio, textures, fonts, docs, licenses, account-config.json)
- Tests and tooling: `tests/`, `scripts/`
- Project docs: `README.md`, `THIRD_PARTY.md`, `VALIDATION.md`, `.gitignore`
- `artifacts/checksums.json` (record of the archived release ZIPs)

## Excluded — duplicate archives only, no game files

These 9 ZIP files (~75 MB) were left out because they are copies of files
already in this repo or in the old repo, which remains untouched as backup:

- `artifacts/SKYCHROME-v2.8.0-source.zip`, `...-v2.8.0-website.zip`
- `artifacts/SKYCHROME-v2.9.0-source.zip`, `...-v2.9.0-website.zip`
- `artifacts/SKYCHROME-v3.0.0-source.zip`, `...-v3.0.0-website.zip`
- `artifacts/SKYCHROME-v3.1.0-source.zip`, `...-v3.1.0-website.zip`
- `Python-skychrome-website.zip` (the original compiled v2.7.0 website;
  Adeesa also uploaded this separately)

## Run and build

Use Node.js 22.12+ and npm:

```sh
npm ci
npm run dev
npm test
npm run build
```

The build produces `dist/`, a complete static website ready for Netlify.
