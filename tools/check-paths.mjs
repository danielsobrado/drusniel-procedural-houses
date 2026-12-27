import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Lays paths through a wall with a real pointer, keeps, walls up and restores their gates, and walks through one:
 * node tools/check-paths.mjs [width x height]. Pictures go to `.pictures/`.
 * It measures the machine it runs on, and says nothing about whether a person finds their way.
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
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await load().catch(load);
  page.setDefaultTimeout(6000);
  const settled = () => page.waitForTimeout(250).then(() => page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }));
  const picture = (name) => page.screenshot({ path: `${pictures}paths-${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
  const walls = () => page.evaluate(() => window.houseLab.tools.store.project.walls);
  const press = (name) => page.locator('.wall-bar').getByRole('button', { name, exact: true }).click();
  const choose = (name) => page.locator('.wall-bar').getByRole('radio', { name, exact: true }).click();
  /** The marks of the crossings, by state. */
  const marks = () => page.evaluate(() => [...document.querySelectorAll('.wall-handle.is-crossing')].map(({ dataset }) => dataset.state));
  const mark = (state) => page.locator(`.wall-handle.is-crossing[data-state="${state}"]`).first();
  /** Where a place on the ground is seen. */
  const seen = (points) => page.evaluate((places) => {
    const { camera } = window.houseLab.tools.stage;
    const { left, top, width: w, height: h } = document.querySelector('.lab-canvas').getBoundingClientRect();
    const times = ({ elements: e }, [x, y, z, s]) => [0, 1, 2, 3].map((i) => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12] * s);
    return places.map(([x, z]) => {
      const [px, py, , s] = times(camera.projectionMatrix, times(camera.matrixWorldInverse, [x, 0, z, 1]));
      return { x: left + ((px / s + 1) / 2) * w, y: top + ((1 - py / s) / 2) * h };
    });
  }, points);
  const drag = async (places, middle = null) => {
    const spots = await seen(places);
    const [first] = spots;
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (let i = 1; i < spots.length; i += 1) await page.mouse.move(spots[i].x, spots[i].y, { steps: 14 });
    await page.waitForTimeout(120);
    await middle?.();
    await page.mouse.up();
    await settled();
  };
  const small = () => page.evaluate(() => [...document.querySelectorAll('.wall-bar button, .wall-handle.is-crossing')].filter((button) => button.offsetParent)
    .map((button) => ({ name: button.getAttribute('aria-label') ?? button.textContent.trim(), box: button.getBoundingClientRect() }))
    .filter(({ box }) => box.height < 44 || box.width < 44).map(({ name, box }) => `${name} ${Math.round(box.width)}×${Math.round(box.height)}`));

  await page.evaluate(() => {
    const { store } = window.houseLab.tools;
    store.update({ ...store.project, mode: 'walls' });
  });
  await settled();
  await page.waitForTimeout(1200);
  await choose('Path');
  const before = JSON.stringify(await walls());
  await drag([[-4.6, 11.5], [-4.3, 9], [-4, 5.5]], async () => {
    check(`the gate is there while the path is drawn: ${await marks()}`, (await marks()).includes('open'));
    await picture('1-drawing');
  });
  let now = await walls();
  check('one path is laid, and the wall itself is as it was', now.paths.length === 1 && JSON.stringify(now.list) === JSON.stringify(JSON.parse(before).list));
  await page.waitForTimeout(600);
  await picture('2-laid');
  if (touch) check(`everything is large enough for a finger ${(await small()).join(', ')}`, (await small()).length === 0);

  await mark('open').click();
  check(`its mark tells where it comes from: ${await page.locator('.wall-bar .wall-hint').first().textContent()}`, (await page.locator('.wall-bar .wall-hint').first().textContent()).includes('Cut by path 1'));
  await picture('3-picked');
  await press('Wall it up');
  await settled();
  check('it can be walled up', (await marks()).includes('shut') && (await walls()).paths[0].shut.length === 1);
  await picture('3-shut');
  await press('Open it again');
  await settled();
  check('and opened again', (await marks()).includes('open') && (await walls()).paths[0].shut.length === 0);
  await press('Keep this gate');
  await settled();
  now = await walls();
  check('or kept, as an opening of the wall', (await marks()).includes('pinned') && now.list[0].features.length === JSON.parse(before).list[0].features.length + 1);
  await page.keyboard.press('Control+z');
  await settled();
  check('one undo takes one decision back', (await marks()).includes('open') && (await walls()).list[0].features.length === JSON.parse(before).list[0].features.length);
  await mark('open').focus();
  await page.keyboard.press('Enter');
  await page.locator('.wall-bar').getByRole('button', { name: 'Keep this gate' }).focus();
  await page.keyboard.press('Enter');
  await settled();
  check('the keys do it as well, and stay in the bar', (await marks()).includes('pinned') && await page.evaluate(() => document.activeElement?.closest('.wall-bar') !== null));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await settled();
  now = await walls();
  check('the path goes and the kept gate stays', now.paths.length === 0 && now.list[0].features.length === JSON.parse(before).list[0].features.length + 1);

  await choose('Path');
  await drag([[3.1, 11.5], [3.1, 9.5], [3.1, 6.5]], async () => {
    const refused = page.locator('.is-crossing[data-state="refused"]');
    const said = (await refused.count()) > 0 ? await refused.first().getAttribute('data-note') : 'nothing';
    check(`beside the gate that is there it says why none fits: ${said}`, said === 'Opening in the way');
    await picture('4-refused');
  });
  await page.evaluate(() => window.houseLab.tools.house.findDoors());
  const [door] = await page.evaluate(() => window.houseLab.tools.house.doors);
  check(`the house tells where its door is: ${JSON.stringify(door)}`, door !== undefined);
  const beside = [door.x + door.outX * 0.8 + 0.3, door.z + door.outZ * 0.8];
  await drag([[1.6, 11.5], [1.6, 9], [1.4, 6], beside], () => picture('5-door'));
  now = await walls();
  const [x, z] = now.paths.at(-1).line.anchors.at(-1).position;
  check('a path that ends near the door goes to it', Math.hypot(x - door.x, z - door.z) < 0.45);
  await page.keyboard.down('Shift');
  await drag([[6, 5], [4, 4], beside]);
  await page.keyboard.up('Shift');
  const [fx, fz] = (await walls()).paths.at(-1).line.anchors.at(-1).position;
  check('Shift leaves it where it was drawn', Math.hypot(fx - beside[0], fz - beside[1]) < 0.3);
  await page.keyboard.press('Control+z');
  await settled();
  const count = (await walls()).paths.length;
  await drag([[-4, 11], [-4, 6]], () => page.keyboard.press('Escape'));
  check('Escape gives a path up', (await walls()).paths.length === count);
  await page.waitForTimeout(600);
  await picture('6-done');

  await choose('Edit');
  const [line] = (await walls()).paths.slice(-1);
  const middle = line.line.anchors[Math.floor(line.line.anchors.length / 2)].position;
  const [spot] = await seen([middle]);
  await page.mouse.click(spot.x, spot.y);
  check('Edit takes hold of a path', (await page.locator('.wall-handle.is-point').count()) >= 2);
  await picture('7-edit');

  if (!touch) {
    const frames = await page.evaluate(async () => {
      const { store } = window.houseLab.tools;
      const { list, paths } = store.project.walls;
      const costs = [];
      for (let i = 0; i < 60; i += 1) {
        const moved = paths.map((path) => ({ ...path, line: { ...path.line, anchors: path.line.anchors.map((anchor) => ({ ...anchor, position: [anchor.position[0] + i * 0.02, anchor.position[1]] })) } }));
        const start = performance.now();
        store.update({ ...store.project, walls: { ...store.project.walls, list, paths: moved } }, false);
        costs.push(performance.now() - start);
        await new Promise(requestAnimationFrame);
      }
      store.cancel();
      return costs.sort((a, b) => a - b);
    });
    console.log(`       ${size}: a move of ${(await walls()).paths.length} paths takes ${frames[30].toFixed(1)} ms median, ${frames[57].toFixed(1)} ms p95`);
    check('moving paths costs less than a frame', frames[57] < 16);
    await settled();
  }
  check('nothing sticks out of the window', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  check(`no errors ${[...new Set(errors)].slice(0, 3).join(' · ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
