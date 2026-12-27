import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Takes hold of a round tower with a real pointer: pulls a ring, its walls and its roof, and moves it with the cross:
 * node tools/check-towers.mjs [width x height] [design] [part]. Pictures go to `.pictures/towers/`.
 * It measures the machine it runs on; a phone has to be measured on the phone.
 */
const [size = '1280x720', design = 'cottage-turret', part = 'turret'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pictures = `${ROOT}.pictures/towers/`;
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
mkdirSync(pictures, { recursive: true });
const server = await (await createServer({ root: ROOT, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
const errors = [];
let failed = false;
const check = (what, holds, more = '') => {
  failed ||= !holds;
  console.log(`${holds ? 'ok    ' : 'FAILED'} ${what}${holds ? '' : ` ${JSON.stringify(more)}`}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1024 });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await load().catch(load);
  const settled = () => page.waitForTimeout(150).then(() => page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }));
  const picture = (name) => page.screenshot({ path: `${pictures}${design}-${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
  const stretch = () => page.evaluate(() => { const { resizer, store } = window.houseLab.tools; return store.project.edits.stretches[resizer.selected] ?? {}; });
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  /** Pulls from a place on the page and lets go; `name` takes a picture on the way. */
  const pull = async ([x, y], [dx, dy], name) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    const held = await page.evaluate(() => window.houseLab.tools.resizer.pulling);
    for (let step = 1; step <= 12; step += 1) {
      await page.mouse.move(x + (dx * step) / 12, y + (dy * step) / 12);
      await frames();
    }
    const text = await page.locator('.size-handle.is-pulled').textContent().catch(() => '');
    if (name) await picture(name);
    await page.mouse.up();
    await settled();
    return { held, text: text.trim() };
  };
  const middle = async (id) => {
    const box = await page.locator(`[data-size="${id}"]`).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  /** A place on a ring that is in sight and under no button. */
  const onRing = (index) => page.evaluate((at) => {
    const ring = document.querySelectorAll('.size-ring-reach')[at];
    for (let share = 0.02; share < 1; share += 0.02) {
      const { x, y } = ring.getPointAtLength(ring.getTotalLength() * share);
      const { left, top } = ring.ownerSVGElement.getBoundingClientRect();
      if (document.elementFromPoint(x + left, y + top) === ring) return [x + left, y + top];
    }
    return null;
  }, index);

  await page.evaluate((id) => window.houseLab.tools.pick(id), design);
  await settled();
  await page.keyboard.press('s');
  await page.waitForSelector('.part-bar:not([hidden])');
  await settled();
  await page.locator(`.part-bar [data-part="${part}"]`).click();
  await page.waitForTimeout(700);
  check('rings go round it', (await page.evaluate(() => [...document.querySelectorAll('.size-ring')].filter((ring) => ring.getAttribute('d')).length)) >= 2);
  await picture('1-rings');
  const at = await onRing(1);
  check('a ring can be reached', at !== null);
  const centre = await page.evaluate(() => { const { x, y, width: w, height: h } = document.querySelectorAll('.size-ring')[1].getBoundingClientRect(); return [x + w / 2, y + h / 2]; });
  const [ox, oy] = [at[0] - centre[0], at[1] - centre[1]];
  const wide = await pull(at, [(ox / Math.hypot(ox, oy)) * 28, (oy / Math.hypot(ox, oy)) * 28], '2-wider');
  check('a ring makes it wider', wide.held && ((await stretch()).wide ?? 0) > 0.1, { ...wide, stretch: await stretch() });
  console.log(`       ${wide.text}`);
  const tall = await pull(await middle('height'), [0, -40], '3-higher');
  check('its walls grow', tall.held && ((await stretch()).tall ?? 0) > 0.1, { ...tall, stretch: await stretch() });
  if (await page.locator('[data-size="ridge"]').count()) {
    const steep = await pull(await middle('ridge'), [0, -30], '4-steeper');
    check('its roof rises', steep.held && ((await stretch()).rise ?? 0) > 0.1, { ...steep, stretch: await stretch() });
  }
  const gone = await pull(await middle('move'), [-70, -30], '5-moved');
  const now = await stretch();
  check('the cross moves it', gone.held && Math.hypot(now.x ?? 0, now.z ?? 0) > 0.2, { ...gone, stretch: now });
  console.log(`       ${gone.text}`);
  await page.waitForTimeout(400);
  await picture('6-done');
  await page.locator('[data-size="move"]').focus();
  // One of the two ways is free, whatever stopped it.
  for (const key of ['ArrowRight', 'ArrowLeft']) {
    if (JSON.stringify(await stretch()) !== JSON.stringify(now)) break;
    await page.keyboard.press(key);
    await settled();
  }
  check('an arrow key moves it a step', JSON.stringify(await stretch()) !== JSON.stringify(now));
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press('Control+z');
    await settled();
  }
  check('it goes back step by step', (await page.evaluate(() => Object.keys(window.houseLab.tools.store.project.edits.stretches).length)) === 0);
  const other = await page.evaluate(() => { const { surfaces } = window.houseLab.tools; return surfaces.ready().then(() => {
    const canvas = document.querySelector('.lab-canvas');
    const { left, top, width: w, height: h } = canvas.getBoundingClientRect();
    for (let y = 0.25; y < 0.7; y += 0.03) for (let x = 0.2; x < 0.8; x += 0.03) {
      const place = { clientX: left + w * x, clientY: top + h * y };
      const id = surfaces.at(place);
      const owner = id?.slice(0, id.lastIndexOf(':'));
      if (owner && owner !== window.houseLab.tools.resizer.selected && document.querySelector(`.part-bar [data-part="${owner}"]`) && document.elementFromPoint(place.clientX, place.clientY) === canvas) return { ...place, owner };
    }
    return null;
  }); });
  console.log(`       another building: ${other?.owner ?? 'none in sight'}`);
  if (other) {
    await page.mouse.click(other.clientX, other.clientY);
    await page.waitForTimeout(400);
    check('a tap takes hold of another building', (await page.evaluate(() => window.houseLab.tools.resizer.selected)) === other.owner, other);
    await picture('7-tapped');
  }
  const waits = (await page.evaluate(() => window.houseLab.tools.resizer.waits)).sort((a, b) => a - b);
  console.log(`${design} ${size}: ${waits.length} frames followed; from move to frame ${waits[Math.floor(waits.length / 2)]?.toFixed(1)} ms median, ${waits[Math.floor(waits.length * 0.95)]?.toFixed(1)} ms p95`);
  check('no errors', errors.length === 0, errors);
} catch (error) {
  failed = true;
  console.log(`FAILED ${error}`, errors);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
