// Slides windows along their walls and leads paths into houses: node tools/check-openings.mjs [width]x[height] [preset ...]
// Pictures go to .pictures/openings.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [size = '1280x720', ...named] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const PRESETS = named.length > 0 ? named : ['house-cottage', 'house-tavern', 'grukmar-orc-house-longhouse', 'contia-house-townhouse', 'zuraldi-house-cottage', 'wyrmreach-house-cottage'];
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
await mkdir('.pictures/openings', { recursive: true });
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
  const settled = () => page.waitForFunction(() => window.houseLab?.settled);
  await settled();
  const shot = async (id) => {
    const path = `.pictures/openings/${id}-${width}.jpg`;
    await page.screenshot({ path, type: 'jpeg', quality: 82 });
    shots.push(path);
  };
  for (const id of PRESETS) {
    await page.evaluate((preset) => { window.houseLab.show('house'); window.houseLab.tools.pick(preset); }, id);
    await settled();
    await page.keyboard.press('s');
    // The largest window that faces the camera, and where it is on the page.
    const spot = await page.evaluate(async () => {
      const { editableOpenings } = await import('/src/library/index.ts');
      const { plainRecipe } = await import('/src/app/Project.ts');
      const { store, stage, surfaces } = window.houseLab.tools;
      await surfaces.ready();
      const { left, top, width: w, height: h } = stage.renderer.domElement.getBoundingClientRect();
      const page = (p) => { const v = stage.camera.position.clone().set(...p).project(stage.camera); return [left + ((v.x + 1) / 2) * w, top + ((1 - v.y) / 2) * h]; };
      const found = editableOpenings(plainRecipe(store.project), store.project.edits).filter(({ door }) => !door).flatMap((one) => {
        const middle = [0, 1, 2].map((k) => (one.corners[0][k] + one.corners[2][k]) / 2);
        const { x, y, z } = stage.camera.position;
        const facing = (x - middle[0]) * one.out[0] + (z - middle[2]) * one.out[2];
        const [px, py] = page(middle);
        const far = Math.hypot(x - middle[0], y - middle[1], z - middle[2]);
        return facing > 2 && surfaces.distance({ clientX: px, clientY: py }) > far - 0.6 && document.elementFromPoint(px, py) === stage.renderer.domElement ? [{ key: one.key, from: [px, py], to: page(middle.map((v, k) => v + one.way[k] * 0.8)), back: page(middle.map((v, k) => v - one.way[k] * 0.8)), size: facing }] : [];
      });
      return found.sort((a, b) => b.size - a.size)[0] ?? null;
    });
    if (!spot) { check(`${id} has a window to slide`, false); continue; }
    await page.evaluate(() => {
      window.frames = []; window.builds = 0;
      const { house } = window.houseLab.tools;
      let [before, shown] = [performance.now(), house.object];
      window.watching = true;
      const frame = (now) => { window.frames.push(now - before); before = now; if (house.finished?.recipe !== shown) { shown = house.finished?.recipe; window.builds += 1; } if (window.watching) requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
    });
    const edited = () => page.evaluate(() => window.houseLab.tools.store.project.edits.openings ?? null);
    let moved = null;
    for (const end of [spot.to, spot.back]) {
      await page.mouse.move(...spot.from);
      await page.mouse.down();
      for (let i = 1; i <= 30; i += 1) { await page.mouse.move(spot.from[0] + ((end[0] - spot.from[0]) * i) / 30, spot.from[1] + ((end[1] - spot.from[1]) * i) / 30); await page.waitForTimeout(30); }
      await page.mouse.up();
      await settled();
      moved = await edited();
      if (moved) break;
    }
    const { frames, builds } = await page.evaluate(() => { window.watching = false; return { frames: window.frames.slice(2).sort((a, b) => a - b), builds: window.builds }; });
    check(`${id}: a window follows the finger`, moved?.[spot.key] !== undefined, `${JSON.stringify(moved)} built ${builds} times; frame ms half ${frames[frames.length >> 1]?.toFixed(0)}, slowest twentieth ${frames[Math.floor(frames.length * 0.95)]?.toFixed(0)}`);
    await shot(`${id}-window`);
    await page.keyboard.press('Control+z');
    await settled();
    check(`${id}: one undo puts it back`, (await edited()) === null);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    for (const wide of [1.4, 4]) {
      const asked = await page.evaluate(async (across) => {
        const { drawPath } = await import('/src/library/walls/index.ts');
        const { recipeOf } = await import('/src/app/Project.ts');
        const { store, house } = window.houseLab.tools;
        const { min, max } = house.mesh.bounds;
        const path = drawPath([{ x: 1, z: max[2] + 6 }, { x: 1, z: min[2] - 5 }], { id: 'path-1', shape: 'line', width: across });
        store.update({ ...store.project, mode: 'walls', walls: { ...store.project.walls, list: [], paths: [path], house: true } });
        const recipe = recipeOf(store.project);
        return JSON.stringify(recipe);
      }, wide);
      await page.waitForTimeout(100);
      await settled();
      const { cuts, same, frame } = await page.evaluate((text) => {
        const { recipe } = window.houseLab.tools.house.finished;
        const count = recipe.edits?.cuts?.length ?? recipe.composition.primitives.flatMap(({ openings = [] }) => openings.filter(({ id: name }) => name.startsWith('path-'))).length;
        return { cuts: count, same: JSON.stringify(recipe) === text, frame: [...document.querySelectorAll('.size-frame')].map((line) => line.getAttribute('d') ?? '').join('') };
      }, asked);
      check(`${id}: a path of ${wide} m opens it`, cuts > 0 && same && frame === '', `${cuts} doorways in the house that stands${frame ? ', a frame is left' : ''}`);
      await page.keyboard.press('f');
      await page.waitForTimeout(1200);
      await settled();
      await shot(`${id}-path-${wide}`);
    }
  }
  const cells = await Promise.all(shots.map(async (path) => `<img src="data:image/jpeg;base64,${(await readFile(path)).toString('base64')}">`));
  const sheet = await browser.newPage({ viewport: { width: 1800, height: Math.ceil(shots.length / 3) * 400 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(3,600px)}img{width:600px;height:400px;object-fit:${width < height ? 'contain' : 'cover'}}</style>${cells.join('')}`);
  await sheet.screenshot({ path: `.pictures/openings/sheet-${PRESETS[0]}-${width}.jpg`, type: 'jpeg', quality: 85 });
  check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
