// Uses the Lab's own tools in a browser without a window: node tools/check-editor.mjs [width]x[height]
// Library, locks, trying a material on, joining a roof, comparing, and what is said when something fails.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const compact = width < 1024 || height < 500;
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const PICTURES = '.pictures/editor';
await mkdir(PICTURES, { recursive: true });
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
const errors = [];
let failed = 0;
const check = (name, passed, more = '') => {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok    ' : 'FAILED'} ${name}${passed ? '' : ` ${more}`}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: compact });
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const open = async () => {
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  // The first visit of a fresh cache may bundle once more and reload.
  await open().catch(open);
  const settled = async () => { await page.waitForTimeout(180); await page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }); };
  const project = () => page.evaluate(() => window.houseLab.tools.store.project);
  const undoable = () => page.evaluate(() => window.houseLab.tools.store.canUndo);
  const toast = () => page.locator('.toast').textContent();
  const picture = (name) => page.screenshot({ path: `${PICTURES}/${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
  const panels = (id) => (compact ? page.locator(`.tabs [data-panel="${id}"]`) : page.locator('.topbar [data-command="panels"]')).click();
  const fits = () => page.evaluate(() => {
    const seen = [...document.querySelectorAll('.topbar button, .tool-rail button, .steps button, .tabs button, .compare-bar button, .paint-bar header button, .part-bar button, .stage-notice button')].filter((element) => element.checkVisibility() && !element.closest('.wall-options'));
    return seen.map((element) => ({ name: element.getAttribute('aria-label') ?? element.textContent.trim(), box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1).map(({ name }) => name);
  });
  const nothingOut = async (where) => { const out = await fits(); check(`${where}: every button is in the window`, out.length === 0, out.join(', ')); };
  await nothingOut('first visit');

  // Library
  await panels('library');
  await settled();
  const shelf = page.locator('.tile-shelf:not(.is-own)');
  await shelf.locator('[data-star="house-tavern"]').click({ force: true });
  await shelf.locator('[data-preset="house-smithy"]').click();
  await settled();
  check('a marked design has a shelf', await page.locator('[data-of="Favourites"] [data-preset="house-tavern"]').isVisible());
  check('the last design is among the recent ones', await page.locator('[data-of="Recent"] [data-preset="house-smithy"]').count() === 1);
  await page.selectOption('[data-filter="use"]', 'tavern');
  await page.selectOption('[data-filter="storeys"]', '2');
  const count = Number.parseInt(await page.locator('.library-count [data-role="count"]').textContent(), 10);
  check('the count is what is seen', count > 0 && count === await page.locator('.tile-box:visible').count(), String(count));
  await picture('1-library');
  const scroller = page.locator('.library-sheet .panel-scroll');
  await scroller.evaluate((element) => { element.scrollTop = 240; });
  const scrolled = await scroller.evaluate((element) => element.scrollTop);
  await panels('library');
  await panels('library');
  check('it is where one left it', Math.abs(await scroller.evaluate((element) => element.scrollTop) - scrolled) < 2);
  await scroller.evaluate((element) => { element.scrollTop = 0; });
  await page.locator('.library-count [data-clear]').click();
  check('clearing shows every design', (await page.locator('.library-count [data-role="count"]').textContent()).startsWith('424'));
  await nothingOut('library');

  // Locks
  if (compact) await panels('look');
  await page.locator('[data-group="variation"] [data-inspect="lock"]').click();
  const before = JSON.stringify(await project());
  await page.keyboard.press('r');
  check('a locked seed stays, and says so', JSON.stringify(await project()) === before && (await toast()).includes('locked'), await toast());
  await page.locator('[data-inspect="vary"]').hover();
  check('what a lock keeps shows before anything is varied', await page.locator('.is-varying .group.is-locked').count() === 1);
  await picture('2-lock');
  await page.locator('[data-inspect="vary"]').click();
  await settled();
  check('varying says what it kept', (await toast()).includes('Kept Variation') && (await project()).changes.seed === JSON.parse(before).changes.seed, await toast());
  await page.locator('[data-group="variation"] [data-inspect="lock"]').click();
  await panels(compact ? 'look' : 'library');
  await settled();

  // A material is tried on
  await page.keyboard.press('p');
  await settled();
  await page.evaluate(async () => { const { surfaces } = window.houseLab.tools; await surfaces.ready(); surfaces.choose(surfaces.all.find(({ family }) => family === 'roof').id); });
  await settled();
  const base = JSON.stringify(await project());
  const swatch = page.locator('.paint-bar [data-material]').nth(4);
  if (!compact) {
    await swatch.hover();
    await page.waitForTimeout(250);
    await settled();
    check('a swatch under the pointer is on the house', JSON.stringify(await project()) !== base && (await page.locator('.paint-bar header p').textContent()).includes('tried on'));
    await picture('3-tried-on');
    await page.mouse.move(width / 2, 120);
    await settled();
    check('it is gone with the pointer', JSON.stringify(await project()) === base);
  }
  const started = Date.now();
  await swatch.click();
  await page.mouse.move(width / 2, 120);
  await settled();
  const took = Date.now() - started;
  check('a tap keeps it', JSON.stringify(await project()) !== base);
  await page.evaluate(() => window.houseLab.tools.store.undo());
  check('one undo takes it back', JSON.stringify(await project()) === base);
  console.log(`       a tap to a finished house: ${took} ms`);
  await nothingOut('paint');
  await page.keyboard.press('p');

  // A roof is joined
  await page.evaluate(() => window.houseLab.tools.pick('zuraldi-house-cottage'));
  await settled();
  await page.keyboard.press('s');
  await settled();
  await page.locator('.part-bar').getByRole('button', { name: '+ Wing' }).click();
  await page.waitForTimeout(900);
  await settled();
  await nothingOut('shape');
  const grip = page.locator('[data-size="ridge"]');
  const pull = async (free) => {
    const { x, y, width: w, height: h } = await grip.boundingBox();
    const [from, to] = [x + w / 2, y + h / 2];
    await page.mouse.move(from, to);
    await page.mouse.down();
    if (free) await page.keyboard.down('Shift');
    let joined = '';
    const held = Number.parseFloat((await grip.textContent()).replace(/[^\d.]*/u, ''));
    await page.mouse.move(from, to - 1);
    await page.waitForTimeout(150);
    await page.mouse.move(from, to);
    await page.waitForTimeout(80);
    const now = Number.parseFloat((await grip.textContent()).replace(/[^\d.]*/u, ''));
    check('the house stays under the finger', Math.abs(now - held) < 0.11, `${held} m became ${now} m`);
    for (let step = 1; step <= 130 && !joined; step += 1) {
      await page.mouse.move(from, to - step);
      // The words come with the next frame.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const text = await grip.textContent();
      if (/under the|as steep|level with/u.test(text)) joined = text;
    }
    await page.waitForTimeout(80);
    const line = await page.locator('.size-joint').getAttribute('d');
    if (!free) await picture('4-joined');
    if (free) await page.keyboard.up('Shift');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await settled();
    return { joined, line };
  };
  const joined = await pull(false);
  check('a roof is taken to what it nearly meets, with a line there', joined.joined !== '' && joined.line.startsWith('M'), JSON.stringify(joined));
  console.log(`       ${joined.joined}`);
  check('Shift leaves it alone', (await pull(true)).line === '');
  await page.keyboard.press('Escape');

  // Two versions
  await page.keyboard.press('c');
  await page.keyboard.press('r');
  await settled();
  const seed = async () => page.evaluate(() => window.houseLab.tools.house.finished.recipe.seed);
  const [eye, second] = [await page.evaluate(() => window.houseLab.tools.stage.rig.view().position.join()), await seed()];
  await page.locator('.compare-bar [data-list]').click();
  check('what differs is listed', (await page.locator('.compare-bar tbody').textContent()).includes('Seed'));
  await picture('5-compare');
  await nothingOut('compare');
  const flipped = Date.now();
  await page.locator('.compare-bar [data-side="a"]').click();
  await page.waitForFunction((old) => window.houseLab.tools.house.finished.recipe.seed !== old, second);
  console.log(`       from B to A: ${Date.now() - flipped} ms`);
  await settled();
  check('A is seen from the same place', await page.evaluate(() => window.houseLab.tools.stage.rig.view().position.join()) === eye);
  await page.locator('.compare-bar [data-take="shape"]').click();
  await settled();
  check('A takes the shape of B', (await seed()) === second && await undoable());
  await page.locator('.compare-bar [data-close]').click();

  // What is said when something fails
  await page.locator('[data-mode="village"]').click();
  await page.waitForFunction(() => window.houseLab.filled, null, { timeout: 60_000 });
  await page.evaluate(() => document.querySelector('[data-command="export"]').click());
  check('a village says why there is no model, and offers its project', await page.locator('.export-dialog [data-command="save"]').isVisible());
  await picture('6-village-export');
  await page.locator('.export-dialog header [data-close]').click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    const { store } = window.houseLab.tools;
    store.update({ ...store.project, mode: 'house' });
  });
  check('a full browser is told of, with a way on', await page.locator('.stage-notice').getByRole('button', { name: 'Save project' }).isVisible());
  await settled();
  await picture('7-storage');
  await nothingOut('notice');
  check(`no errors ${[...new Set(errors)].slice(0, 3).join(' · ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
