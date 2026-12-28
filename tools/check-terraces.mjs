// Raises ground, leads paths over its edge and walks up: node tools/check-terraces.mjs [width]x[height]
// Pictures go to .pictures/terraces.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [size = '1280x720', ...named] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const PRESETS = named.length > 0 ? named : ['wyrmreach-house-cottage', 'stonehold-house-tower', 'elenoria-house-round', 'grukmar-orc-house-round'];
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
await mkdir('.pictures/terraces', { recursive: true });
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
let failed = 0;
const check = (name, passed, more = '') => {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok    ' : 'FAILED'} ${name} ${more}`);
};
const shots = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(25_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !message.text().includes('powerPreference')) errors.push(message.text()); });
  await page.goto(server.resolvedUrls.local[0]);
  const settled = async () => { await page.waitForTimeout(120); await page.waitForFunction(() => window.houseLab?.settled); };
  await settled();
  const shot = async (id) => {
    const path = `.pictures/terraces/${id}-${width}.jpg`;
    await page.screenshot({ path, type: 'jpeg', quality: 82 });
    shots.push(path);
  };
  const example = (id) => page.evaluate(async (name) => {
    const { wallsOfExample } = await import('/src/app/walls.ts');
    const { LAB } = await import('/src/config/labConfig.ts');
    const { store } = window.houseLab.tools;
    store.update({ ...store.project, mode: 'walls', walls: wallsOfExample(LAB.walls.examples.find((one) => one.id === name)) });
  }, id);
  const frame = async () => { await page.keyboard.press('f'); await page.waitForTimeout(1100); await settled(); };
  await example('hill');
  await settled();
  await frame();
  await shot('hill');
  const climbed = await page.evaluate(async () => {
    const { landOf } = await import('/src/app/walls.ts');
    const { pathLine, wallLine } = await import('/src/library/walls/index.ts');
    const { store, house } = window.houseLab.tools;
    const land = landOf(store.project.walls);
    const line = wallLine(pathLine(store.project.walls.paths[0]));
    let [before, steepest] = [land.at(line[0].x, line[0].z), 0];
    for (let i = 1; i < line.length; i += 1) for (let t = 0.05; t <= 1; t += 0.05) {
      const at = land.at(line[i - 1].x + (line[i].x - line[i - 1].x) * t, line[i - 1].z + (line[i].z - line[i - 1].z) * t);
      steepest = Math.max(steepest, Math.abs(at - before));
      before = at;
    }
    return { steepest, top: before, house: house.group.position.y };
  });
  check('a path climbs by steps', climbed.steepest < 0.25, `highest step ${climbed.steepest.toFixed(2)} m, up to ${climbed.top.toFixed(2)} m`);
  check('the house stands on the hill', Math.abs(climbed.house - 1.6) < 0.01, `${climbed.house} m`);
  // From near, as somebody on the path sees it.
  await page.evaluate(() => { const { stage } = window.houseLab.tools; stage.camera.position.set(7, 3.2, 25); stage.controls.target.set(0.6, 1.4, 11); stage.controls.update(); stage.invalidate(); });
  await settled();
  await shot('steps');
  // Up the steps on foot.
  await page.evaluate(() => window.houseLab.show('walk'));
  await settled();
  const start = await page.evaluate(() => window.houseLab.tools.stage.camera.position.y);
  const at = () => page.evaluate(() => window.houseLab.tools.stage.camera.position.toArray());
  await page.evaluate(() => { const { walk } = window.houseLab.tools; window.walker = walk?.walker ?? null; });
  await page.keyboard.down('w');
  let highest = 0;
  for (let i = 0; i < 24 && highest < 1.4; i += 1) { await page.waitForTimeout(500); highest = Math.max(highest, (await at())[1] - start); }
  await page.keyboard.up('w');
  check('one walks up', highest > 0.7, `${highest.toFixed(2)} m higher, now at ${(await at()).map((v) => v.toFixed(1))}`);
  await shot('walk');
  await page.keyboard.press('Escape');
  await settled();
  // Drawn with a finger, beside the house and round it.
  await example('empty');
  await page.evaluate(() => { const { store } = window.houseLab.tools; store.update({ ...store.project, walls: { ...store.project.walls, house: true } }); });
  await settled();
  await frame();
  await page.keyboard.press('3');
  const project = (points) => page.evaluate((list) => {
    const { stage } = window.houseLab.tools;
    const { left, top, width: w, height: h } = stage.renderer.domElement.getBoundingClientRect();
    return list.map(([x, z, y = 0]) => { const v = stage.camera.position.clone().set(x, y, z).project(stage.camera); return [left + ((v.x + 1) / 2) * w, top + ((1 - v.y) / 2) * h]; });
  }, points);
  const draw = async (points) => {
    const line = await project(points);
    await page.mouse.move(...line[0]);
    await page.mouse.down();
    for (const point of line.slice(1)) await page.mouse.move(...point, { steps: 6 });
    await page.mouse.up();
    await settled();
    return page.evaluate(() => window.houseLab.tools.store.project.walls.terraces.map(({ dimensions }) => dimensions.height));
  };
  const round = (x, z, rx, rz) => Array.from({ length: 17 }, (_, i) => [x + rx * Math.cos((i / 16) * Math.PI * 2), z + rz * Math.sin((i / 16) * Math.PI * 2)]);
  const refused = await draw(round(-4, 2, 3, 2.4));
  const said = await page.locator('.toast').first().textContent();
  check('ground does not rise under half a house', refused.length === 0 && said.includes('level ground'), said);
  await page.evaluate(() => { const { stage } = window.houseLab.tools; stage.camera.position.multiplyScalar(1.4); stage.controls.update(); stage.invalidate(); });
  await settled();
  const drawn = await draw(round(0, -0.5, 10.5, 10));
  check('a finger raises the ground', drawn.length === 1, `${JSON.stringify(drawn)} ${await page.locator('.toast').first().textContent().catch(() => '')}`);
  await frame();
  await shot('drawn');
  for (const id of PRESETS) {
    await page.evaluate(async (preset) => {
      const { drawTerrace, drawPath } = await import('/src/library/walls/index.ts');
      const { terraceLook } = await import('/src/app/walls.ts');
      const { store, pick } = window.houseLab.tools;
      pick(preset);
      const ring = (rx, rz) => Array.from({ length: 24 }, (_, i) => ({ x: rx * Math.cos((i / 24) * Math.PI * 2) * (1 + 0.07 * Math.sin(i * 1.9)), z: 1 + rz * Math.sin((i / 24) * Math.PI * 2) * (1 + 0.06 * Math.cos(i * 2.3)) }));
      const terraces = [drawTerrace(ring(13.5, 13.5), { id: 'terrace-1', height: 2.4, look: terraceLook(preset) })];
      const paths = [drawPath([{ x: 1, z: 27 }, { x: 0.4, z: 20 }, { x: 0.6, z: 8 }], { id: 'path-1', width: 2 })];
      store.update({ ...store.project, mode: 'walls', walls: { ...store.project.walls, house: true, list: [], terraces, paths } });
    }, id);
    await settled();
    await frame();
    await shot(id);
  }
  const cells = await Promise.all(shots.map(async (path) => `<img src="data:image/jpeg;base64,${(await readFile(path)).toString('base64')}">`));
  const sheet = await browser.newPage({ viewport: { width: 1800, height: Math.ceil(shots.length / 2) * 506 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(2,900px)}img{width:900px;height:506px;object-fit:${width < height ? 'contain' : 'cover'}}</style>${cells.join('')}`);
  await sheet.screenshot({ path: `.pictures/terraces/sheet-${width}.jpg`, type: 'jpeg', quality: 85 });
  check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
