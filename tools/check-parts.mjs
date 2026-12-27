import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Builds a wing and a lean-to on to a house with a real pointer, pulls them, and says how long the stage took to follow:
 * node tools/check-parts.mjs [design] [width x height]. Pictures go to `.pictures/`.
 * It measures the machine it runs on; a phone has to be measured on the phone.
 */
const [design = 'house-cottage', size = '1600x900'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const touch = width < 700;
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pictures = `${ROOT}.pictures/`;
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
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await load().catch(load);
  const settled = () => page.waitForTimeout(150).then(() => page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }));
  const edits = () => page.evaluate(() => window.houseLab.tools.store.project.edits);
  const bounds = () => page.evaluate(() => JSON.stringify(window.houseLab.tools.house.mesh.bounds));
  const picture = (name) => page.screenshot({ path: `${pictures}parts-${design}-${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
  const pull = async (id, dx, dy, steps, end) => {
    const box = await page.locator(`[data-size="${id}"]`).boundingBox({ timeout: 3000 });
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= steps; step += 1) await page.mouse.move(x + (dx * step) / steps, y + (dy * step) / steps);
    check(`${id} is held`, await page.evaluate(() => window.houseLab.tools.resizer.pulling));
    await end();
  };
  const press = async (name) => {
    await page.locator('.part-bar').getByRole('button', { name, exact: true }).click();
    await settled();
  };
  await page.evaluate((id) => window.houseLab.tools.pick(id), design);
  await settled();
  const plain = await bounds();
  await page.keyboard.press('s');
  await page.waitForSelector('.part-bar:not([hidden])');
  await picture('1-start');
  await press('+ Wing');
  const [wing] = (await edits()).extensions;
  check(`a wing stands at the ${wing?.side}`, wing !== undefined && (await bounds()) !== plain);
  // The camera walks round to it.
  await page.waitForTimeout(1600);
  await picture('2-wing');
  await page.evaluate(() => { window.houseLab.tools.resizer.waits.length = 0; });
  const before = JSON.stringify(await edits());
  const built = await bounds();
  const far = Math.min(150, width * 0.2);
  for (const id of ['width', 'depth', 'ridge']) {
    await pull(id, id === 'ridge' ? 0 : far, id === 'ridge' ? -60 : far / 2, 100, async () => {
      await page.waitForTimeout(120);
      if (id === 'depth') await picture('3-pulled');
      check(`${id}: the project is untouched while the finger is down`, JSON.stringify(await edits()) === before);
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
    await settled();
    check(`${id}: Escape puts everything back`, JSON.stringify(await edits()) === before && (await bounds()) === built);
  }
  const waits = (await page.evaluate(() => window.houseLab.tools.resizer.waits)).sort((a, b) => a - b);
  await pull('width', -far * 3, -far, 40, () => page.mouse.up());
  await settled();
  const pulled = JSON.stringify(await edits());
  check('a pull is kept', pulled !== before);
  await page.keyboard.press('Control+z');
  await settled();
  check('one undo takes it back', JSON.stringify(await edits()) === before && (await bounds()) === built);
  await page.keyboard.press('Control+Shift+z');
  await settled();
  check('redo brings it again', JSON.stringify(await edits()) === pulled);
  await press('+ Lean-to');
  check('a lean-to stands beside it', (await edits()).extensions.length === 2);
  await page.waitForTimeout(1600);
  await pull('place', far * 4, far, 40, async () => {
    await picture('4-refused');
    await page.mouse.up();
  });
  await settled();
  console.log(`       it says: ${await page.locator('.part-bar .wall-hint').textContent()}`);
  await picture('5-both');
  const kept = await bounds();
  await page.reload();
  await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  check('all of it is there after a reload', (await bounds()) === kept && (await edits()).extensions.length === 2);
  await page.keyboard.press('s');
  await page.locator('.part-bar').getByRole('radio', { name: /Lean-to/u }).click();
  await press('Remove');
  await page.locator('.part-bar').getByRole('radio', { name: /^Wing/u }).click();
  await page.keyboard.press('Delete');
  await settled();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  check('without them it is the house it was', (await bounds()) === plain && (await edits()).extensions.length === 0);
  check('nothing sticks out of the window', wide);
  const at = (share) => waits[Math.min(waits.length - 1, Math.floor(waits.length * share))]?.toFixed(1);
  console.log(`${design} ${size}: ${waits.length} frames followed; from move to frame ${at(0.5)} ms median, ${at(0.95)} ms p95, ${at(1)} ms longest`);
  check(`p95 of the preview is under ${touch ? 100 : 50} ms`, Number(at(0.95)) <= (touch ? 100 : 50));
  check(`no errors ${[...new Set(errors)].slice(0, 3).join(' · ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
