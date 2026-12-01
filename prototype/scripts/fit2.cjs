// Fit and framing checks, measured: every stop at each size. Fails on sideways scroll, words past the edges or under
// the route, targets under 44px, a heading sentence on two lines, or the car off screen or under the words.
const { chromium } = require('playwright');
const [, , OUT, SIZES] = process.argv;
const sizes = JSON.parse(SIZES);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fails = 0, total = 0;
  for (const [w, h] of sizes) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    await p.goto((process.env.BASE || 'http://127.0.0.1:5173') + '/prototype/phone.html?capture=1');
    await p.waitForFunction(() => window.__proto, null, { timeout: 120000 });
    const n = await p.evaluate(() => window.__proto.N);
    for (let i = 0; i < n; i++) {
      await p.evaluate((P) => window.__proto.set(P), i === n - 1 ? i + 0.2 : i + 0.15);
      const r = await p.evaluate((i) => {
        const el = document.querySelectorAll('.ps')[i];
        const route = document.querySelector('.prog').getBoundingClientRect();
        const kids = [...el.children].map((k) => k.getBoundingClientRect()).filter((q) => q.width);
        const words = { x0: Math.min(...kids.map((q) => q.left)), x1: Math.max(...kids.map((q) => q.right)), y0: Math.min(...kids.map((q) => q.top)), y1: Math.max(...kids.map((q) => q.bottom)) };
        const out = [...el.querySelectorAll('*')].filter((k) => { if (k.closest('details:not([open])') && k.tagName !== 'SUMMARY' && k.tagName !== 'DETAILS') return false; const q = k.getBoundingClientRect(); return q.width && (q.right > innerWidth + 0.5 || q.left < -0.5 - (k.closest('.appx') ? 20 : 0) || q.bottom > innerHeight + 0.5); }).map((k) => k.tagName + '.' + k.className);
        const targets = [...el.querySelectorAll('a,button,summary'), ...(innerWidth >= 1024 ? document.querySelectorAll('.prog a, .nav a') : [])];
        const small = targets.filter((k) => k.getBoundingClientRect().height < 44).map((k) => k.textContent.trim().slice(0, 18));
        const hd = el.querySelector('.h'); const lh = parseFloat(getComputedStyle(hd).lineHeight);
        const spans = hd.querySelectorAll('span').length || 1, lines = Math.round(hd.getBoundingClientRect().height / lh);
        const car = window.__proto.carRect();
        const onScreen = car.x0 >= -2 && car.x1 <= innerWidth + 2 && car.y0 >= route.bottom - 4 && car.y1 <= innerHeight + 2;
        const pad = 6, under = !(car.x1 < words.x0 - pad || car.x0 > words.x1 + pad || car.y1 < words.y0 - pad || car.y0 > words.y1 + pad);
        return { clear: words.y0 > route.bottom + 6, sideways: document.scrollingElement.scrollWidth > innerWidth, out, small, lines, spans, carOnScreen: onScreen, carUnderWords: under,
          car: [car.x0, car.y0, car.x1, car.y1].map(Math.round) };
      }, i);
      const ok = r.clear && !r.sideways && !r.out.length && !r.small.length && r.lines === r.spans && r.carOnScreen && !r.carUnderWords;
      total++; if (!ok) fails++;
      console.log(ok ? 'ok  ' : 'FAIL', `${w}x${h}`, i, ok ? '' : JSON.stringify(r));
      await p.screenshot({ path: `${OUT}/fit-${w}x${h}-s${i}.png` });
    }
    await p.close();
  }
  console.log(fails ? `${fails} of ${total} failing` : `all ${total} pass`);
  await b.close();
})();
