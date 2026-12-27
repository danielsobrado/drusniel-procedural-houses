import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Takes a house to other lands with a real pointer: finds the biomes, chooses some, moves it up and home again:
 * node tools/check-lands.mjs [width x height]. Pictures go to `.pictures/`.
 */
const [size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const touch = width < 1024;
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
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await load().catch(load);
  const settled = async () => {
    await page.waitForTimeout(250);
    await page.waitForFunction(() => window.houseLab.settled, null, { timeout: 40_000 });
  };
  const project = () => page.evaluate(() => window.houseLab.tools.store.project);
  const biome = async (name) => {
    await page.locator('[data-field="site-biome"]').getByRole('radio', { name, exact: true }).click();
    await settled();
  };
  await page.evaluate(() => { window.houseLab.tools.stage.still = true; window.houseLab.tools.pick('contia-house-townhouse'); });
  await settled();
  await (touch ? page.locator('.tabs [data-panel]').nth(1) : page.locator('.topbar [data-command="panels"]')).click();
  await page.getByPlaceholder('Search settings').fill('biome');
  await page.locator('[data-field="site-biome"]').waitFor();
  check('no height is asked for at home', await page.locator('[data-field="site-height"]').count() === 0);
  const triangles = () => page.evaluate(() => window.houseLab.tools.house.mesh.stats.triangles);
  const home = await triangles();
  await biome('Glacier');
  await page.getByPlaceholder('Search settings').fill('');
  await page.getByPlaceholder('Search settings').fill('land');
  check('a biome brings its weather', (await project()).scene.snow > 0.6);
  check('and another house', await triangles() !== home);
  await page.screenshot({ path: `${pictures}lands-glacier-${size}.jpg`, type: 'jpeg', quality: 88 });
  await biome('Hot desert');
  check('snow melts and sand lies there instead', await project().then(({ scene }) => scene.snow === 0 && scene.ground === 'sand'));
  await page.screenshot({ path: `${pictures}lands-desert-${size}.jpg`, type: 'jpeg', quality: 88 });
  const before = await project();
  await page.locator('[data-inspect="vary"]').click();
  await settled();
  check('varying a house leaves it where it is', JSON.stringify((await project()).site) === JSON.stringify(before.site));
  await biome('At home');
  const back = await project();
  check('at home it is as it was', back.site === null && back.scene.snow === 0 && back.scene.ground === 'grass');
  await page.evaluate(() => window.houseLab.show('village'));
  await settled();
  await biome('Wetland');
  check('a village moves as a whole', await page.evaluate(() => window.houseLab.tools.village.houses > 3) && (await project()).site.biome === 'wetland');
  await page.screenshot({ path: `${pictures}lands-village-${size}.jpg`, type: 'jpeg', quality: 88 });
  await page.reload();
  await page.waitForFunction(() => window.houseLab?.filled, null, { timeout: 60_000 });
  check('and is still there after a reload', (await project()).site?.biome === 'wetland');
  check(`no errors ${errors.slice(0, 3).join(' | ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
