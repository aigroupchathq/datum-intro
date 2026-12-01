# The home road, version 7 (approved 1 December 2026)

The founder-approved design for the home road on phones and desktop:
- all eight stops;
- the crimson record line as the thread;
- each stop with its own camera and one strong moment;
- the graphic detail pass.

This folder is the working prototype. The scene changes it relies on are in `src/scene/` and are shared with today's
home page.

**Not ready to publish.** `index.html` and `src/drive.js` still drive today's design: today's cards and words, the
camera in front of the car. Wiring this design into them is the next step; see "Still to do".

## Run it
1. Run `npm ci`, then `npx vite`.
2. Open `/prototype/phone.html`, on a phone or a desktop window.
3. Scroll to drive; the route under the header jumps between stops on desktop.

`?capture=1` exposes `window.__proto.set(P)`, where P is the stop (0–7) plus the share of the drive to the next stop.
`window.__proto.carRect()` gives where the car's body is on screen. Recordings and checks use both.

Nothing here is built or published: Vite builds `index.html` only, and this folder is outside `public/`.

## What changed
- **`src/scene/land.js`:**
  - the road's triangles faced down, so the road and its crimson life line were never drawn from above. This fixes
    today's home page too;
  - a bolder record line (0.34 m);
  - road edge lines and shadow receiving;
  - set-weight ink;
  - `buildWalls()`: dry-stone walls and hedgerows.
- **`src/scene/ink.js`:**
  - land and road shaders that draw cast shadows as cross-hatching;
  - a smooth road grain;
  - set-weight ink lines (`inkMaterial`, `fatSegments`, `fatLine`, `setInkResolution`);
  - signs lettered at 2×;
  - `wordmarkSign()`, the approved wordmark as a sign;
  - `diamond()`, the keeper-change mark;
  - `VIEW.fromBehind`: painted words read from wherever the camera follows.
- **`src/scene/props.js`:**
  - ramp stamp "ENTRY 14 · ADDED BY THE KEEPER";
  - a two-way junction, WITH THE CAR and WITH YOU;
  - roadworks words in ink;
  - lay-by signs YOUR NOTES · DOWNLOAD · THE LIMITS;
  - gate THE NEXT KEEPER with the crimson keeper-change diamond;
  - the VD initials hidden.
- **`src/scene/car.js`:** the coded coupé v2:
  - wheel arches and a shaped body;
  - glass under a body-coloured roof, a sunroof and rear louvres;
  - mirrors;
  - pop-up headlamps that rise with the lights;
  - a full-width tail lamp;
  - rimmed wheels;
  - a soft contact shadow and a smooth headlight glow.
- **`src/drive.js`:** keeps the set-weight ink sized to its canvas. Today's page is otherwise unchanged.
- **`src/proto/phone.js` and `phone.css`:** the new driver and layout:
  - the stops;
  - phone and desktop shots;
  - the framing guard;
  - the line from the road into the app timeline at 01 · Add;
  - the route;
  - sun shadows;
  - reduced motion as a calm page.
- **`prototype/assets/`:** Archivo with its width axis (`@fontsource-variable/archivo` 5.3.0, OFL-1.1; Archivo is already
  credited on the privacy page), and a real capture of the app timeline (fictional car, test account).

## Checks
- `npm run build` and `npm run check` pass. The 3D chunk is 193.6 KB gzipped, within its 250 KB budget (it was 185.7 KB).
- Run `BASE=http://127.0.0.1:5173 node prototype/scripts/fit2.cjs <out folder> '[[320,568],[390,844],[1440,900]]'`
  against `npx vite`. All eight stops pass at nine sizes (72 of 72), from 320 × 568 to 1920 × 1080. Each stop is
  checked for:
  - no sideways scroll;
  - nothing past the edges;
  - 44px targets;
  - one heading line per sentence;
  - the car measured wholly on screen and never under the words.
- Today's `index.html` loads without errors and drives to every stop, at 1440 × 900 and 390 × 844.

## Still to do (see the review pack's `03_CODEX_HANDOFF.md` and `05_PHONE_PROTOTYPE.md`)
- **Production wiring:** move this design into `index.html`, `drive.js` and `road.css`. Each stop's words must stay in
  the page's flow, which keeps keyboard order, screen readers, still mode, "Skip the drive", the film and REV working.
- **New copy:** the words from the copy deck, including the subpages through `_build/build.py` on `main`.
- **Pace:** measure on a mid-range Android phone and an older iPhone. The shadow map and fat lines add GPU work.
- **The invitation form** stays in preview, by the founder's decision (1 Dec 2026).
- **Merging and publishing** are the founder's decision.
