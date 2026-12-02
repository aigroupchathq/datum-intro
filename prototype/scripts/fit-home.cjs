// The real home page (index.html), measured at each stop: drive there by the route, let the car park,
// then check the words fit, the targets are 44px, each heading sentence takes at most two lines (the full name,
// Datum Atelier, makes two headings wrap on phones), and the car's body
// is wholly on screen and never under the words. Usage: BASE=http://127.0.0.1:5173 node fit-home.cjs <out> '<sizes>'
const { chromium } = require('playwright');
const [, , OUT, SIZES] = process.argv;
const BASE = process.env.BASE || 'http://127.0.0.1:5173';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fails = 0, total = 0;
  for (const [w, h] of JSON.parse(SIZES)) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
    await p.goto(`${BASE}/index.html?drive=1&perf=1&pr=1`);
    await p.waitForFunction(() => window.__drive, null, { timeout: 120000 });
    await p.addStyleTag({ content: 'body > div[aria-hidden="true"][style*="z-index:200"]{display:none!important}' });
    await p.waitForTimeout(1500);
    for (let i = 0; i < 8; i++) {
      await p.evaluate((i) => document.querySelectorAll('.route a')[i].click(), i);
      // wait until the car has parked at this stop (not just stopped moving)
      const t = await p.evaluate((i) => parseFloat(document.querySelectorAll('.stop')[i].dataset.t), i);
      const parked = await p.waitForFunction((t) => Math.abs(window.__drive.carT() - t) < 2e-4, t, { polling: 200, timeout: 30000 }).then(() => true).catch(() => false);
      if (!parked) console.log('not parked', `${w}x${h}`, i, await p.evaluate(() => window.__drive.carT()));
      await p.waitForTimeout(800);
      const r = await p.evaluate((i) => {
        const card = document.querySelectorAll('.stop .card')[i];
        const route = document.querySelector('.route').getBoundingClientRect();
        const vis = parseFloat(getComputedStyle(card).opacity);
        const kids = [...card.children].map((k) => k.getBoundingClientRect()).filter((q) => q.width && q.height);
        const words = { x0: Math.min(...kids.map((q) => q.left)), x1: Math.max(...kids.map((q) => q.right)), y0: Math.min(...kids.map((q) => q.top)), y1: Math.max(...kids.map((q) => q.bottom)) };
        const out = [...card.querySelectorAll('*')].filter((k) => { if (k.closest('details:not([open])') && k.tagName !== 'SUMMARY' && k.tagName !== 'DETAILS') return false; const q = k.getBoundingClientRect(); return q.width && (q.right > innerWidth + 0.5 || q.left < -0.5); }).map((k) => k.tagName + '.' + k.className);
        const targets = [...card.querySelectorAll('a,button,summary'), ...(innerWidth >= 1024 ? document.querySelectorAll('.route a') : [])].filter((k) => getComputedStyle(k).display !== 'none' && k.offsetParent !== null);
        const small = targets.filter((k) => k.getBoundingClientRect().height < 44).map((k) => k.textContent.trim().slice(0, 18));
        const hd = card.querySelector('.rd-h'); const lh = parseFloat(getComputedStyle(hd).lineHeight);
        const spans = hd.querySelectorAll('span').length || 1, lines = Math.round(hd.getBoundingClientRect().height / lh);
        const car = window.__drive.carRect();
        const onScreen = car.x0 >= -2 && car.x1 <= innerWidth + 2 && car.y0 >= route.bottom - 4 && car.y1 <= innerHeight + 2;
        const pad = 4, under = !(car.x1 < words.x0 - pad || car.x0 > words.x1 + pad || car.y1 < words.y0 - pad || car.y0 > words.y1 + pad);
        return { vis: +vis.toFixed(2), clear: words.y0 > route.bottom + 4, sideways: document.scrollingElement.scrollWidth > innerWidth, out, small, lines, spans, carOnScreen: onScreen, carUnderWords: under, car: [car.x0, car.y0, car.x1, car.y1].map(Math.round), words: [words.x0, words.y0, words.x1, words.y1].map(Math.round) };
      }, i);
      const ok = r.vis > 0.95 && r.clear && !r.sideways && !r.out.length && !r.small.length && r.lines <= r.spans * 2 && r.carOnScreen && !r.carUnderWords;
      total++; if (!ok) fails++;
      console.log(ok ? 'ok  ' : 'FAIL', `${w}x${h}`, i, ok ? '' : JSON.stringify(r));
      if (OUT) await p.screenshot({ path: `${OUT}/home-${w}x${h}-s${i}.png` });
    }
    if (errs.length) { fails++; console.log('ERRORS', `${w}x${h}`, errs.slice(0, 2)); }
    await p.close();
  }
  console.log(fails ? `${fails} of ${total} failing` : `all ${total} pass`);
  await b.close();
})();
