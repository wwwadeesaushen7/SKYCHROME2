# SKYCHROME v3.5.0 — ready-to-host website

v3.5.0 adds real multi-type forest on every island map (broadleaf, pine,
palm and dry juniper with wind sway), a living sea with geometric Gerstner
waves, whitecaps and shoreline surf, 4K map textures, jet glitch fixes
(inside-out fuselage, flame cones, floating wing details, canopy shadows,
airbrake hinges, pattern-skin cache), and an FPV cockpit screen that rolls/pitches/yaws with the jet
(toggle in Flight settings). v3.4.0 pushed realism as far as this browser
engine goes: 4K procedural
airframe textures with a packed occlusion/roughness/metalness map, 2K
terrain and pattern-skin textures, eight new realistic liveries (32
finishes: air-superiority, desert and arctic camo, naval, aggressor,
stealth, polished aluminium, tiger meet), a new F-31 Vandal naval fighter,
hinged control surfaces that deflect on player and enemy jets, engine
spool and staged afterburner, auto flaps, stall buffet and high-G vapour.
Choose **Graphics → Ultra** for the full effect; High/Balanced/Low remain
for slower devices. Existing saves and music are retained. This is a
Three.js/WebGL game, not Unreal Engine — no Nanite/Lumen/ray tracing — but
it is the closest approximation the engine supports.

This folder is the compiled game. Keep `index.html`, `assets/`, `audio/`,
`textures/`, `licenses/`, and `account-config.json` together. Serve over HTTP or
upload the whole folder to your existing Netlify site when ready.

v3.1.0 adds ridged terrain, improved photographic surface blending, 3D cloud
billows reflected in the water, detailed aircraft finishes and intake fans,
planet cloud shadows, and explosions with local lighting and dispersing smoke.
Choose **Graphics → Ultra** for the complete visual upgrade. Balanced reduces
expensive effects; Low preserves a lighter rendering path.

Choose **Hangar** to select an airframe and paint. Choose **Space** for orbital
combat, then choose an X-wing or TIE fighter in the hangar. Press **V** or tap
**COCKPIT** in flight. Campaign, ranked, rewards, four maps, music, saves, mobile
controls, fullscreen, the v2.9 cannon sound and improved enemy aiming remain.

Keep the same site address to retain browser saves and imported songs. Export a
player backup before updating. Preserve your configured public
`account-config.json`; the supplied file has accounts disabled until you connect
your own Supabase project. See `docs/ACCOUNTS.md`.

Keep **SKYCHROME-v3.1.0-source.zip** separately as your editable development
backup. This website includes source maps to aid recovery.
[Source and downloads](https://github.com/wwwadeesaushen7/SKYCHROME).

[Visual credits](credits.html) list texture licenses. Current test results and
hardware/provider limitations are in `VALIDATION.md`. Earlier documents under
`docs/` are retained as historical records.
