# Datum Atelier: the drive

The datumatelier.uk homepage, redesigned as a scroll-driven 3D road.
Scroll and the car drives down a winding, descending road. At each stop it parks and
that section's card pops up. **All copy is unchanged from the live site.**

## Run it locally

Needs Node.js 18 or newer (`node -v` to check; install from nodejs.org if missing).

```bash
npm install
npm run dev
```

Open http://localhost:5173. Add `?drive=0` to see the calm fallback page, or `?drive=1`
to force the drive even if your OS has "reduce motion" on.

`npm run build` writes a static site to `dist/`. Upload the contents of `dist/` to any host
(MilesWeb, Netlify, Cloudflare Pages...). No server code needed.

## The stops

| Stop | Section | On the road |
|---|---|---|
| Start | Keep your car's history | The car waits under the lit Datum Atelier sign, lights on |
| 01 Add | Log it once, find it by the mile | The ramp of Entry 14 and the odometer at 64,210; the crimson line runs into the app's own |
| 02 What goes | What passes on, what stays with you | A junction: "With the car" carries on, "With you" turns off |
| 03 Yours | What stays yours | A lay-by signed The limits, Download, Your notes and Safe exit |
| 04 Who's behind it | Who runs it, and what it will not do | The atelier, lit |
| 05 Hand it on | The handover | The road ends at the gate: The next keeper |

Behind the car, the centre line turns into a solid crimson "life line": the record kept, mile by mile.

## Where things live

```
index.html              the homepage: all content as real HTML (SEO, screen readers, keyboard)
src/main.js             loads the 3D only when it will run
src/drive.js            scroll -> car -> camera, cards, route map, REV hook
src/scene/path.js       the road curve, terrain height, flat areas
src/scene/land.js       road ribbon, ink edges, life line, terrain, trees
src/scene/props.js      everything built at each stop
src/scene/car.js        the stylised coupé; can swap in a modelled GLB (same API)
src/scene/car-model.js  loads and ink-dresses a GLB car (only fetched when one is set)
src/sound.js            the optional engine-sound toggle beside REV
src/engine-sound.js     the WebAudio engine synth (only fetched when sound is turned on)
src/scene/ink.js        the look: shaders, ink lines, hand-lettered labels
src/styles/road.css     cards, route map, fallbacks (on top of the original site.css)
public/                 the existing site, untouched: subpages, fonts, images, film.js, instrument.js
```

Each stop is a `<section class="stop" data-t="0.34" data-side="left">`. `data-t` is where on the
road (0 to 1) the car parks; `data-side` is which side the card sits on. Edit copy in `index.html`.

## Fallbacks

- Reduced motion or no WebGL: the same content as a clean stacked page; Three.js is never downloaded.
- "Skip the drive" and the route map on the right are real links; Tab moves the car to the focused stop.
- The old `/#instrument` deep link opens the drive at the start (the Hold REV stop was removed in Night Drive).

## Phones

Below 760px the card sits under the car. A card taller than that space is not boxed in:
it arrives at the usual line while the car parks, then lifts as you scroll, and its stop is
lengthened by the same amount so the car stays parked while you read. See `fitPhoneCards()`
and `phoneHold()` in `src/drive.js`.

## Engine sound

Night Drive has no Hold REV stop, so the page shows no sound button today; the code stays for a
future stop. When shown, a speaker button beside REV turns on a synthesised engine note. It is off by default and
lasts only while the page is open: nothing is saved in the browser, as the privacy page promises. Nothing audio-related is
downloaded until it is pressed. It idles only while the REV instrument is on screen.
On iPhone it follows the ring/silent switch.

## Swapping in a modelled car

1. Export the car as `.glb`. Keep it under 1 MB: compress with meshopt, e.g.
   `npx gltfpack -i car-source.glb -o car.glb -cc` (this also converts a Draco file;
   Draco itself is not supported, as it needs extra decoder files hosted beside the site).
2. Name the wheel nodes with "wheel" (`Wheel_FL`...) so they turn. Optional: "glass" or
   "window" for glass, "light" or "lamp" for lamps, "noink" to skip the ink outline on a part.
3. Size and position don't matter: it is scaled to 4.4 m long, centred, and set on the road.
   The nose should point to +Z; if it doesn't, set a yaw in degrees.
4. Put it in `public/` and switch it on in `index.html`:
   `<canvas id="world" data-car="/car.glb" data-car-yaw="0"></canvas>`

To try a model first without editing anything: `http://localhost:5173/?car=/car.glb&yaw=-90`
(same-site `.glb` paths only). If the model is missing or fails, the coded coupé stays.

## Publishing to the live site

The live site is `aigroupchathq/datum-intro` (main branch, GitHub Pages). This project lives
on that repository's `drive-source` branch. There, `_build/build.py` generates every subpage
(with `pages.css` and `pages.js` linked) but not `index.html`, which comes from here:

```bash
npm run build
npm run check
npm run publish-to -- ../datum-intro
```

`publish-to` replaces only what the home page owns: `index.html`, `overview.html` and
`assets/drive/`. It never copies the subpages, `pages.css`, `pages.js` or the files every page
shares (`site.css`, `film.js`, `instrument.js`, fonts, icons). The site repository owns those, and
the copies in `public/` here can be older. Two exceptions are reported in its output: a file the
home page links to that the site doesn't have yet is added, and a linked file that differs
between the two is left as the site has it. It stops if `index.html`, `overview.html` or
`assets/drive/` have uncommitted changes in the target. Add `--force` after the path to publish
anyway.

Then review, commit and push in `datum-intro`. The subpages in `public/` here mirror the
live build; change subpage copy in `_build/build.py` on main, then copy the pages back.
The home page's copy follows `home` in `build.py` word for word: change both together.

## Performance

What keeps the drive smooth (see `src/drive.js` and `src/styles/road.css`):

- **Full quality first, adapting only when needed.** It starts at 2x (desktop) or 1.5x (phones),
  with anti-aliased edges everywhere (the ink lines are one pixel wide; on phones' GPUs
  anti-aliasing is nearly free). A governor learns the display's own pace (60 Hz, 120 Hz, or a
  30 fps power-saving cap such as iPhone Low Power Mode or Chrome's Energy Saver) and steps the
  resolution down only after about three seconds of genuinely slow frames. Steady half-pace
  frames trigger a test: one step down; if that is no faster it was a cap, and full quality
  returns. It steps back up after four quick seconds, to the screen's density (up to 2x). The
  floor is 1.25x on desktop and 1x on phones.
- **Draws only when something moves.** Parked, with nothing moving, the GPU is idle; this
  also keeps phones from heating up and slowing themselves down. Nothing draws behind the film.
- **No first-visit stutter.** Every texture, buffer and shader is loaded behind the
  "Turning the key" screen.
- **Cheap cards.** No backdrop blur and no blend modes over the 3D canvas (both made the
  browser redo the whole screen each frame). Cards move by opacity and transform only, and
  get their own layer only while on screen. On phones, tall cards move with native scrolling.
- **Steady on iPhone.** The canvas is sized to the large viewport and the stop positions to
  the small one, so the address bar showing or hiding resizes and moves nothing.

Add `?perf=1` to see frame rate, frames drawn, slow frames, draw calls and resolution, and
`?pr=1.5` to pin the resolution (the governor then stays out of it).

## Skip the drive, and the whole site on one page

"Skip the drive" (bottom left; on phones just under the header) does not jump: the car
drives on to the gate in one run of up to about 4 s, the camera rising to show the road,
the route filling in and the life line painted all the way. After a beat at the finish the
page fades to the whole site on one page, at the section that was being read, with the road
parked dimly behind it. Esc during the run goes straight to the finish.

The whole-page view has its own address, `/overview.html` (same page; kept out of search,
canonical to the home page), so it can be bookmarked, shared and counted. Opened directly it
shows the calm page and does not download the 3D. "Take the drive" (bottom left) brings the
road back at the section being read. Back and Forward move between the two. Visitors with
reduced motion also see "Take the drive", as an opt-in.
