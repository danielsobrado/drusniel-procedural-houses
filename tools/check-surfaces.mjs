import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * A first visit with a real pointer: points at a roof, chooses it, paints and shapes it, walks and comes back:
 * node tools/check-surfaces.mjs [width x height]. Pictures go to `.pictures/`.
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
  const settled = () => page.waitForTimeout(150).then(() => page.waitForFunction(() => window.houseLab.filled, null, { timeout: 60_000 }));
  const lab = (read) => page.evaluate(read);
  const picture = (name) => page.screenshot({ path: `${pictures}surfaces-${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
  const quick = (name) => page.locator('.quick-bar').getByRole('button', { name, exact: true });
  const chosen = () => lab(() => window.houseLab.tools.surfaces.chosen?.id ?? null);
  /** A place of the stage where a surface of this kind is seen. */
  const seen = async (ending) => {
    await lab(() => window.houseLab.tools.surfaces.ready());
    return page.evaluate((wanted) => {
      const { surfaces } = window.houseLab.tools;
      const { left, top, width: w, height: h } = document.querySelector('.lab-canvas').getBoundingClientRect();
      for (let y = 0.2; y < 0.65; y += 0.03) {
        for (let x = 0.15; x < 0.85; x += 0.03) {
          const at = { clientX: left + x * w, clientY: top + y * h };
          if (document.elementFromPoint(at.clientX, at.clientY)?.matches('.lab-canvas') && (surfaces.at(at)?.endsWith(wanted) || surfaces.all.find(({ id }) => id === surfaces.at(at))?.family === wanted)) return { x: at.clientX, y: at.clientY };
        }
      }
      return null;
    }, ending);
  };
  const tap = async ({ x, y }) => {
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForTimeout(400);
  };
  const small = () => page.evaluate(() => [...document.querySelectorAll('.quick-bar, .paint-bar, .part-bar, .surface-hint, .dye-ring')].filter((bar) => bar.offsetParent)
    .flatMap((bar) => [...bar.querySelectorAll('button, select')]).filter((button) => button.offsetParent && getComputedStyle(button).visibility === 'visible')
    .map((button) => ({ name: button.getAttribute('aria-label') ?? button.textContent.trim(), box: button.getBoundingClientRect() }))
    .filter(({ box }) => box.height < 40 || box.width < 40).map(({ name, box }) => `${name} ${Math.round(box.width)}×${Math.round(box.height)}`));

  await picture('1-first');
  for (const name of ['Shape', 'Paint', 'Walk']) check(`${name} is there`, await quick(name).isVisible());
  check('a hint tells what to tap', await page.locator('.surface-hint').isVisible());
  if (!touch) check('the panels leave the stage free', !(await page.locator('.inspector-sheet').isVisible()));
  const roof = await seen(':roof');
  check('a roof is in sight', roof !== null);
  if (!touch) {
    await page.mouse.move(roof.x - 60, roof.y);
    for (let step = 0; step <= 60; step += 1) await page.mouse.move(roof.x - 60 + step, roof.y);
    await page.waitForTimeout(200);
    check(`it is named under the pointer: ${await page.locator('.surface-label').textContent()}`, await page.locator('.surface-label').isVisible());
    await picture('2-pointed');
  }
  await tap(roof);
  const roofId = await chosen();
  check(`a tap chooses it: ${roofId}`, roofId?.endsWith(':roof') === true);
  check('the hint goes and stays away', !(await page.locator('.surface-hint').isVisible()));
  await picture('3-chosen');
  if (touch) check(`everything is large enough for a finger ${(await small()).join(', ')}`, (await small()).length === 0);

  await quick('Paint').click();
  await settled();
  const options = page.locator('.paint-bar [data-material]:not([data-material=""])[aria-checked="false"]');
  await options.nth(1).click();
  await settled();
  const presets = () => lab(async () => {
    await window.houseLab.tools.surfaces.ready();
    return Object.fromEntries(window.houseLab.tools.surfaces.all.filter(({ family }) => family === 'roof').map(({ id, preset }) => [id, preset]));
  });
  await page.waitForTimeout(600);
  const one = await presets();
  check('one roof is painted and still chosen', (await chosen()) === roofId && Object.values(one).filter((preset) => preset === one[roofId]).length === 1);
  await picture('4-painted');
  if (touch) check(`the paints are large enough for a finger ${(await small()).join(', ')}`, (await small()).length === 0);
  await page.getByRole('button', { name: 'All roofs' }).click();
  await options.nth(2).click();
  await settled();
  await page.waitForTimeout(600);
  check('then every roof', new Set(Object.values(await presets())).size === 1);
  const steps = () => lab(() => JSON.stringify(Object.keys(window.houseLab.tools.store.project.changes)));
  const painted = await steps();
  await page.keyboard.press('Control+z');
  const between = await steps();
  await page.keyboard.press('Control+z');
  await settled();
  console.log(painted, between, await steps());
  check(`two undos bring the design back ${await lab(() => JSON.stringify(Object.keys(window.houseLab.tools.store.project.changes)))}`, await page.locator('[data-command="reset"]').isDisabled());
  // The colours in a ring round the place that was tapped.
  const wall = await seen('mortar') ?? await seen('walls');
  await tap(wall);
  await page.waitForTimeout(500);
  const dyes = page.locator('.dye-ring [data-dye]:not([data-dye=""])');
  check(`a ring of ${await dyes.count()} colours stands round the wall`, (await dyes.count()) >= 6 && await dyes.first().isVisible());
  const wallId = await chosen();
  await page.locator('.paint-bar').getByRole('button', { name: 'This one' }).click();
  const paintOf = () => page.evaluate(async (id) => { const { surfaces } = window.houseLab.tools; await surfaces.ready(); return surfaces.all.find((one) => one.id === id)?.preset ?? null; }, wallId);
  const plain = await paintOf();
  if (!touch) {
    await dyes.nth(2).hover();
    await page.waitForTimeout(500);
    await settled();
    await picture('6-dyed');
    check('a colour is tried on where the pointer rests', (await paintOf())?.startsWith('dye-') === true);
  }
  await dyes.nth(4).click();
  if (!touch) await page.mouse.move(8, 200);
  await settled();
  const dyed = await paintOf();
  check(`a tap keeps it: ${dyed}`, dyed?.startsWith('dye-') === true);
  await dyes.nth(1).click();
  if (!touch) await page.mouse.move(8, 200);
  await settled();
  const again = await paintOf();
  check('another colour goes over the same wall, not over the paint', again !== dyed && again?.split('-').slice(2).join('-') === dyed?.split('-').slice(2).join('-'));
  await page.locator('.dye-ring [data-dye=""]').click();
  if (!touch) await page.mouse.move(8, 200);
  await settled();
  check(`the way back is there: ${plain}`, (await paintOf()) === plain);
  await page.locator('.paint-bar').getByRole('button', { name: /^All / }).click();
  await dyes.nth(3).click();
  if (!touch) await page.mouse.move(8, 200);
  await settled();
  const kinds = await page.evaluate(async (id) => { const { surfaces } = window.houseLab.tools; await surfaces.ready(); const { family } = surfaces.all.find((one) => one.id === id); return [...new Set(surfaces.all.filter((one) => one.family === family).map(({ preset }) => preset))]; }, wallId);
  check(`all of a kind take one colour: ${kinds}`, kinds.length === 1 && kinds[0]?.startsWith('dye-') === true);
  await picture('7-all-dyed');
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('Control+z');
  await settled();
  // The ring may lie over the roof.
  await page.evaluate((id) => window.houseLab.tools.surfaces.choose(id), roofId);
  await page.locator('.paint-bar [data-close]').click();
  check('the ring goes with the paint', !(await page.locator('.dye-ring').isVisible()));

  await quick('Shape').click();
  await page.waitForSelector('.part-bar:not([hidden])');
  await page.waitForTimeout(900);
  check('Shape has grips', (await page.locator('.size-handle:not([hidden])').count()) > 0);
  await picture('5-shape');
  if (touch) check(`the parts are large enough for a finger ${(await small()).join(', ')}`, (await small()).length === 0);
  await page.locator('.part-bar').getByRole('button', { name: '+ Wing', exact: true }).click();
  await settled();
  await page.locator('.part-bar').getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(600);
  check('the roof is still chosen on the larger house', (await chosen()) === roofId);

  const view = () => lab(() => JSON.stringify(window.houseLab.tools.stage.rig.view()));
  const before = await view();
  const edits = await lab(() => JSON.stringify(window.houseLab.tools.store.project));
  await quick('Walk').click();
  await page.waitForFunction(() => window.houseLab.tools.walk?.open.length > 0, null, { timeout: 60_000 });
  await page.waitForTimeout(500);
  await picture('6-walk');
  await quick('Leave the walk').click();
  await page.waitForTimeout(500);
  check('the walk ends where the camera was', (await view()) === before);
  check('and changes nothing', (await lab(() => JSON.stringify(window.houseLab.tools.store.project))) === edits);

  const list = page.locator('.quick-surface select');
  await list.focus();
  await page.waitForFunction(() => document.querySelectorAll('.quick-surface option').length > 3);
  await list.selectOption({ label: 'Wing 1 · Roof' });
  check('a surface can be chosen by name', (await chosen())?.startsWith('wing-1') === true);
  await quick('Shape').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  check('and Shape takes hold of its part', (await lab(() => window.houseLab.tools.resizer.selected)) === 'wing-1');
  await picture('7-wing');
  await page.keyboard.press('Escape');
  await page.locator('[data-command="reset"]').click();
  await settled();
  check('the round arrow brings the design back', (await lab(() => window.houseLab.tools.store.project.edits.extensions.length)) === 0);
  check('what is gone is no longer chosen', (await chosen()) === null);
  if (!touch) {
    await page.locator('[data-command="panels"]').click();
    check('every setting is one press away', await page.locator('.inspector-sheet').isVisible() && await page.locator('.library-sheet').isVisible());
    await page.waitForTimeout(500);
    await picture('8-panels');
    await page.reload();
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
    check('and stays after a reload', await page.locator('.inspector-sheet').isVisible());
  }
  check('nothing sticks out of the window', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (!touch) {
    await page.mouse.move(width * 0.3, height * 0.3);
    await lab(() => window.houseLab.tools.surfaces.ready());
    await lab(() => { window.houseLab.tools.surfaces.costs.length = 0; });
    for (let step = 0; step <= 150; step += 1) {
      await page.mouse.move(width * (0.35 + 0.002 * step), height * (0.35 + 0.15 * Math.sin(step / 9)));
      await page.waitForTimeout(16);
    }
    const costs = (await lab(() => window.houseLab.tools.surfaces.costs)).sort((a, b) => a - b);
    const at = (share) => costs[Math.min(costs.length - 1, Math.floor(costs.length * share))]?.toFixed(1);
    console.log(`       ${size}: ${costs.length} looks under the pointer, ${at(0.5)} ms median, ${at(0.95)} ms p95`);
    check('pointing costs less than a third of a frame', Number(at(0.95)) < 5.5);
  }
  check(`no errors ${[...new Set(errors)].slice(0, 3).join(' · ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
