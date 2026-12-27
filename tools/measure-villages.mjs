// How long villages take, first and again, and what they keep: node tools/measure-villages.mjs [people,people…]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const peoples = (process.argv[2] ?? 'umbrakor,contia,umbrakor,contia').split(',');
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  const rows = await page.evaluate(async (names) => {
    const { withPeople, withSite } = await import('/src/app/Project.ts');
    const { HOUSE_MAPS } = await import('/src/kernel/workshop/SharedMaps.js');
    const { tools } = window.houseLab;
    const pause = (ms) => new Promise((next) => { setTimeout(next, ms); });
    const MB = (bytes) => Math.round(bytes / 1e5) / 10;
    tools.stage.still = true;
    const found = [];
    const to = async (name, change) => {
      const from = performance.now();
      window.houseLab.show('village');
      tools.store.update(change(tools.store.project));
      await pause(20);
      while (!window.houseLab.settled) {
        if (performance.now() - from > 60_000) throw new Error(`${name} never settles.`);
        await pause(10);
      }
      const { standing, atHand } = tools.village.memory;
      const maps = HOUSE_MAPS.stats;
      found.push({ village: name, 'all, ms': Math.round(performance.now() - from), 'designs MB': MB(standing), 'at hand MB': MB(atHand), 'maps MB': MB(maps.used), 'idle maps MB': MB(maps.idle), 'saved by sharing MB': MB(maps.saved) });
    };
    for (const people of names) await to(people, (project) => withPeople({ ...project, mode: 'village', village: { ...project.village, folk: 0 } }, people));
    await to('the last one, in the taiga', (project) => withSite(project, { biome: 'taiga' }));
    await to('100 m higher', (project) => withSite(project, { ...project.site, height: 250 }));
    window.houseLab.show('house');
    await pause(300);
    while (!window.houseLab.settled) await pause(10);
    found.push({ village: 'one house again', 'designs MB': MB(tools.village.memory.standing), 'at hand MB': MB(tools.village.memory.atHand), 'maps MB': MB(HOUSE_MAPS.stats.used) });
    return found;
  }, peoples);
  console.table(rows);
} finally {
  await browser.close();
  await server.close();
}
