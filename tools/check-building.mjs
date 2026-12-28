// Watches houses go up as their peoples build them, and listens: node tools/check-building.mjs [width]x[height] [preset ...]
// Pictures of every step go to .pictures/building.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [size = '1280x720', ...named] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const PRESETS = named.length > 0 ? named : ['house-cottage', 'grukmar-goblin-house-longhouse', 'elenoria-house-double', 'umbrakor-house-double', 'stonehold-house-double'];
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
await mkdir('.pictures/building', { recursive: true });
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
let failed = 0;
const check = (name, passed, more = '') => {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok    ' : 'FAILED'} ${name} ${more}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(25_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !message.text().includes('powerPreference')) errors.push(message.text()); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.houseLab?.settled);
  await page.mouse.click(5, height / 2);
  await page.evaluate(() => {
    const { sounds } = window.houseLab.tools;
    window.log = { frames: [], heard: 0 };
    const play = sounds.play.bind(sounds);
    sounds.play = (...given) => { const last = sounds.heard.length; play(...given); if (sounds.heard.length !== last || last === 100) window.log.heard += 1; };
    let before = performance.now();
    const frame = (now) => { if (window.houseLab.tools.house.moving) window.log.frames.push(now - before); before = now; requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  });
  // Held at chosen moments, or a picture would show whatever moment it takes.
  const watch = async (id, change, ages) => {
    await page.evaluate(() => { window.log.frames = []; window.log.heard = 0; });
    const steps = await page.evaluate(async ([given, whole]) => {
      const { house, stage, store, pick } = window.houseLab.tools;
      window.step = null;
      const add = stage.tasks.add.bind(stage.tasks);
      if (given.pick) pick(given.pick);
      else store.update({ ...store.project, reshape: { ...store.project.reshape, ...given.reshape } });
      const old = house.object;
      while (house.object === old) await new Promise((resolve) => setTimeout(resolve, 5));
      const advance = house.object.motion.advance;
      let age = 0;
      window.until = 0;
      house.object.motion.advance = (seconds) => { const by = Math.min(seconds, Math.max(0, window.until - age)); age += by; const step = advance(by); return { ...step, moving: house.moving }; };
      return whole.length;
    }, [change, ages]);
    for (let i = 0; i < steps; i += 1) {
      await page.evaluate((until) => { window.until = until; }, ages[i]);
      await page.waitForTimeout(i === 0 ? 700 : 250);
      await page.screenshot({ path: `.pictures/building/${id}-${width}-${i}.jpg`, type: 'jpeg', quality: 80 });
    }
    await page.evaluate(() => { window.until = 1e3; });
    await page.waitForFunction(() => window.houseLab.settled);
    const { frames, heard } = await page.evaluate(() => window.log);
    const sorted = [...frames].sort((a, b) => a - b);
    check(`${id} goes up and is heard`, heard > 3, `sounds ${heard}; frame ms half ${sorted[sorted.length >> 1]?.toFixed(0)}, slowest twentieth ${sorted[Math.floor(sorted.length * 0.95)]?.toFixed(0)}`);
  };
  for (const id of PRESETS) await watch(id, { pick: id }, [0.15, 0.3, 0.5, 0.7, 0.95, 1e3]);
  // All steps on one sheet, a row to a house.
  const cells = await Promise.all(PRESETS.flatMap((id) => [0, 1, 2, 3, 4, 5].map(async (i) => `<img src="data:image/jpeg;base64,${(await readFile(`.pictures/building/${id}-${width}-${i}.jpg`)).toString('base64')}">`)));
  const sheet = await browser.newPage({ viewport: { width: 1800, height: PRESETS.length * 230 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(6,300px)}img{width:300px;height:230px;object-fit:cover}</style>${cells.join('')}`);
  await sheet.screenshot({ path: `.pictures/building/sheet-${PRESETS[0]}-${width}.jpg`, type: 'jpeg', quality: 85 });
  check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
