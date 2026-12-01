// Lab speed on an emulated mid-range phone: 4x slower CPU, slow 4G (150 ms, 1.6 Mbps), 390 x 844 at 2x.
// The same run on the live version and the new one. Real phones' graphics chips can't be emulated here,
// so frame pace is reported as the work each frame asks for, not as frames per second.
const { chromium } = require('playwright');
// BEFORE and AFTER: two vite preview servers (the version live today, and this branch's npm run build).
const runs = [['before', process.env.BEFORE || 'http://127.0.0.1:4301'], ['after', process.env.AFTER || 'http://127.0.0.1:4302']];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const out = [];
  for (const [name, base] of runs) {
    // 1. load: what a first visit costs
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    await p.addInitScript(() => {
      window.__m = { lcp: 0, tbt: 0, fcp: 0 };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__m.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
    });
    const t0 = Date.now();
    await p.goto(base + '/', { waitUntil: 'load', timeout: 180000 });
    const loadMs = Date.now() - t0;
    await p.waitForFunction(() => !document.getElementById('ignition'), null, { timeout: 180000 }).catch(() => {});
    const roadMs = Date.now() - t0;
    await p.waitForTimeout(3000);
    const m = await p.evaluate(() => window.__m);
    out.push({ version: name, firstPaintMs: Math.round(m.fcp), largestPaintMs: Math.round(m.lcp), pageLoadMs: loadMs, roadReadyMs: roadMs, blockingMs: Math.round(m.tbt), downloadedKB: Math.round(bytes / 1024) });
    await ctx.close();
    // 2. driving: the work each frame asks for (graphics) and the script time per drawn frame (4x CPU)
    const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const q = await ctx2.newPage();
    const cdp2 = await ctx2.newCDPSession(q);
    await cdp2.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp2.send('Performance.enable');
    await q.goto(base + '/index.html?drive=1&perf=1&pr=1.5', { timeout: 180000 });
    await q.waitForFunction(() => window.__drive, null, { timeout: 180000 });
    await q.waitForTimeout(4000);
    const work = [];
    for (const i of [1, 2, 3]) {
      const before = Object.fromEntries((await cdp2.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      const f0 = await q.evaluate(() => window.__drive.renderer.info.render.frame);
      await q.evaluate((i) => document.querySelectorAll('.route a')[i].click(), i);
      await q.waitForTimeout(6000);
      const after = Object.fromEntries((await cdp2.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      const f1 = await q.evaluate(() => window.__drive.renderer.info.render.frame);
      const info = await q.evaluate(() => { const r = window.__drive.renderer; return { calls: r.info.render.calls, tris: r.info.render.triangles, lines: r.info.render.lines, textures: r.info.memory.textures, geometries: r.info.memory.geometries, shadows: r.shadowMap.enabled }; });
      const frames = Math.max(1, f1 - f0);
      work.push({ stop: i, framesDrawn: frames, scriptMsPerFrame: +((after.ScriptDuration - before.ScriptDuration) * 1000 / frames).toFixed(1), ...info });
    }
    out.push({ version: name, driving: work });
    await ctx2.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
