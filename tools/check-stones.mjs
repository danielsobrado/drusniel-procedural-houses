// Watches a wall being drawn and raised, and listens to its stones: node tools/check-stones.mjs [width]x[height]
// Pictures of every step go to .pictures/stones.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [width, height] = (process.argv[2] ?? '1280x720').split('x').map(Number);
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
await mkdir('.pictures/stones', { recursive: true });
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
let failed = 0;
const check = (name, passed, more = '') => {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok    ' : 'FAILED'} ${name} ${more}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !message.text().includes('powerPreference')) errors.push(message.text()); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.houseLab?.settled);
  await page.mouse.click(5, height / 2);
  await page.evaluate(() => {
    window.houseLab.show('walls');
    const { store } = window.houseLab.tools;
    store.update({ ...store.project, walls: { ...store.project.walls, list: [], paths: [], house: false } });
  });
  await page.waitForFunction(() => window.houseLab.settled);
  await page.waitForTimeout(600);
  // Frame times, and what is heard, while the wall changes under the hand.
  await page.evaluate(() => {
    const { sounds, walls } = window.houseLab.tools;
    window.log = { frames: [], heard: [], landed: 0 };
    const play = sounds.play.bind(sounds);
    sounds.play = (id, level, later) => { const before = sounds.heard.length; const last = sounds.heard.at(-1); play(id, level, later); if (sounds.heard.length !== before || sounds.heard.at(-1) !== last) window.log.heard.push([Math.round(performance.now()), id]); };
    const land = walls.onKnock;
    walls.onKnock = (stones) => { window.log.landed += stones; land(stones); };
    let before = performance.now();
    const frame = (now) => { window.log.frames.push(now - before); before = now; requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  });
  const took = async (name, doing) => {
    await page.evaluate(() => { window.log.frames = []; window.log.heard = []; window.log.landed = 0; });
    await doing();
    await page.waitForTimeout(900);
    const { frames, heard, landed } = await page.evaluate(() => window.log);
    const sorted = [...frames].sort((a, b) => a - b);
    const clicks = heard.filter(([, id]) => id === 'brick' || id === 'chip');
    const span = clicks.length > 1 ? (clicks.at(-1)[0] - clicks[0][0]) / 1000 : 0;
    check(`${name}: stones are heard`, clicks.length > 3, `stones ${landed}, clicks ${clicks.length} in ${span.toFixed(1)} s; frame ms half ${sorted[sorted.length >> 1]?.toFixed(0)}, slowest twentieth ${sorted[Math.floor(sorted.length * 0.95)]?.toFixed(0)}`);
  };
  let shot = 0;
  const picture = () => page.screenshot({ path: `.pictures/stones/${width}-${String(shot++).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 });
  const [y, from, to] = [height * 0.55, width * 0.3, width * 0.62];
  await took('drawing', async () => {
    await page.mouse.move(from, y);
    await page.mouse.down();
    for (let i = 1; i <= 24; i += 1) {
      await page.mouse.move(from + ((to - from) * i) / 24, y + Math.sin(i / 6) * 20);
      await page.waitForTimeout(40);
      if (i % 8 === 0) await picture();
    }
    await page.mouse.up();
    await picture();
    await picture();
  });
  // Higher, step by step, as a hand would pull it.
  const change = () => page.evaluate(async () => {
    const { store } = window.houseLab.tools;
    const [wall] = store.project.walls.list;
    const start = structuredClone(wall);
    for (let i = 1; i <= 20; i += 1) {
      const next = structuredClone(start);
      next.top.base += i * 0.06;
      for (const point of next.top.profile) point.height += i * 0.06;
      store.update({ ...store.project, walls: { ...store.project.walls, list: [next] } }, i === 20);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  });
  await took('raising', async () => {
    const done = change();
    for (let i = 0; i < 5; i += 1) await picture();
    await done;
  });
  await page.waitForFunction(() => window.houseLab.settled);
  const quiet = await page.evaluate(async () => { window.log.heard = []; await new Promise((resolve) => setTimeout(resolve, 600)); return window.log.heard.length; });
  check('then all lie still and are silent', quiet === 0);
  await picture();
  check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
