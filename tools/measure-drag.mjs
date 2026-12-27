import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Pulls the grips of a house with a real pointer and says how long the stage took to follow:
 * node tools/measure-drag.mjs [design] [steps] [width x height]. Pictures go to `.pictures/`.
 * It measures the machine it runs on; a phone has to be measured on the phone.
 */
const [design = 'house-cottage', steps = '100', window = '1600x900'] = process.argv.slice(2);
const [width, height] = window.split('x').map(Number);
const name = `drag-${design}-${window}`;
/** As far as fits the window. */
const across = Math.min(260, width * 0.12);
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pictures = `${ROOT}.pictures/`;
const PULLS = 5;
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
mkdirSync(pictures, { recursive: true });
const server = await (await createServer({ root: ROOT, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
const errors = [];
let failed = false;
const check = (what, holds) => {
  failed ||= !holds;
  console.log(`${holds ? 'ok    ' : 'FAILED'} ${what}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await load().catch(load);
  await page.evaluate((id) => window.houseLab.tools.pick(id), design);
  const settled = () => page.waitForTimeout(150).then(() => page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }));
  const state = () => page.evaluate(() => {
    const { store, house, stage } = window.houseLab.tools;
    return { changes: JSON.stringify(store.project.changes), undo: store.canUndo, bounds: JSON.stringify(house.mesh.bounds), camera: stage.camera.position.toArray().map((v) => v.toFixed(3)).join() };
  });
  await settled();
  await page.keyboard.press('s');
  await page.waitForSelector('.size-handle');
  const pull = async (id, dx, dy, count, end) => {
    const box = await page.locator(`[data-size="${id}"]`).boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= count; step += 1) await page.mouse.move(x + (dx * step) / count, y + (dy * step) / count);
    await end();
  };
  const before = await state();
  await page.screenshot({ path: `${pictures}${name}-before.jpg`, type: 'jpeg', quality: 88 });
  await pull('width', across, 0, Number(steps), async () => {
    await page.waitForTimeout(120);
    check('the project is untouched while the finger is down', (await state()).changes === before.changes);
    check('export waits', await page.locator('[data-command="export"]').last().isDisabled());
    await page.screenshot({ path: `${pictures}${name}-during.jpg`, type: 'jpeg', quality: 88 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });
  await settled();
  const cancelled = await state();
  check('Escape puts everything back', JSON.stringify(cancelled) === JSON.stringify(before));
  await page.evaluate(() => { window.houseLab.tools.resizer.waits.length = 0; });
  // One pull is too few frames to tell the slowest twentieth from a hiccup of the machine.
  for (let more = 1; more < PULLS; more += 1) {
    await pull('width', across, 0, Number(steps), async () => {
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
    await settled();
  }
  await pull('width', across, 0, Number(steps), () => page.mouse.up());
  const waits = (await page.evaluate(() => window.houseLab.tools.resizer.waits)).sort((a, b) => a - b);
  const released = Date.now();
  await settled();
  const finished = Date.now() - released;
  const after = await state();
  check('the house has its new size', after.bounds !== before.bounds);
  check('the camera stood still', after.camera === before.camera);
  await page.screenshot({ path: `${pictures}${name}-after.jpg`, type: 'jpeg', quality: 88 });
  await page.keyboard.press('Control+z');
  await settled();
  const undone = await state();
  check('one undo brings the old house back', undone.changes === before.changes && undone.bounds === before.bounds);
  await page.keyboard.press('Control+Shift+z');
  await settled();
  check('redo brings the new one back', (await state()).bounds === after.bounds);
  // Without waiting for the house: undo, and take hold again.
  const stands = () => page.evaluate(() => { const { group } = window.houseLab.tools.house; return group.children.some((child) => child.visible && child.children.some((part) => part.visible)); });
  await pull('width', -across / 2, 0, 10, () => page.mouse.up());
  await page.keyboard.press('Control+z');
  await settled();
  check('an undo before the house is finished brings the last one back', (await state()).bounds === after.bounds);
  await pull('width', -across / 2, 0, 10, () => page.mouse.up());
  await pull('width', across / 4, 0, 10, async () => {
    check('something stands there when the next pull begins at once', await stands());
    await page.waitForTimeout(1200);
    check('the finished house does not end that pull', await page.evaluate(() => window.houseLab.tools.resizer.pulling));
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });
  await page.keyboard.press('Control+z');
  await settled();
  check('and one undo takes the first pull back', (await state()).bounds === after.bounds);
  await page.reload();
  await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  check('it is still there after a reload', (await state()).bounds === after.bounds);
  await page.keyboard.press('s');
  await page.waitForSelector('.size-handle');
  if (await page.locator('[data-size="roofPitch"]').count()) await pull('roofPitch', 0, -40, 20, () => page.mouse.up());
  await settled();
  await pull('depth', -90, 40, 20, () => page.mouse.up());
  await settled();
  await page.screenshot({ path: `${pictures}${name}-all.jpg`, type: 'jpeg', quality: 88 });
  await page.evaluate(() => window.houseLab.show('walk'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.houseLab.tools.walk.approach());
  check('its door opens to a visitor', await page.waitForFunction(() => window.houseLab.tools.walk.open.length > 0, null, { timeout: 20_000 }).then(() => true, () => false));
  await page.evaluate(() => window.houseLab.show('house'));
  const at = (share) => waits[Math.min(waits.length - 1, Math.floor(waits.length * share))]?.toFixed(1);
  console.log(`${design}: ${waits.length} frames followed ${PULLS} pulls of ${steps} moves; from move to frame ${at(0.5)} ms median, ${at(0.95)} ms p95, ${at(1)} ms longest; finished house ${finished} ms after release`);
  check('p95 of the preview is under 50 ms', Number(at(0.95)) <= 50);
  check(`no errors ${[...new Set(errors)].slice(0, 3).join(' · ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
