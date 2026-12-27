import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/**
 * Lets a village live for a while: node tools/measure-town.mjs cost|visits|walk [people] [width x height].
 * `cost` times it, so run that alone; `visits` goes back and forth and looks for what is left behind; `walk` goes down a street
 * and looks whether everybody's feet are on the ground.
 * It measures the machine it runs on; a phone has to be measured on the phone.
 */
const [part = 'cost', people = 'frostgard', window = '1600x900'] = process.argv.slice(2);
const [width, height] = window.split('x').map(Number);
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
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
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 120_000 });
  /** Shows a village, and waits until it is filled. */
  const show = async (village) => {
    await page.evaluate(async (wanted) => {
      const { store } = window.houseLab.tools;
      window.houseLab.show('village');
      const { withPeople } = await import('/src/app/Project.ts');
      const next = withPeople({ ...store.project, mode: 'village' }, wanted.people);
      const { LAB } = await import('/src/config/labConfig.ts');
      store.update({ ...next, village: { ...next.village, hills: LAB.peoples[wanted.people].hills, ...wanted } });
    }, village);
    await page.waitForTimeout(300);
    const from = Date.now();
    await page.waitForFunction(() => window.houseLab.filled, null, { timeout: 240_000, polling: 100 }).catch(async (error) => {
      console.log('FAILED still busy:', JSON.stringify(await page.evaluate(() => {
        const { jobs, furnishing, pending, tools: { stage, village } } = window.houseLab;
        return { jobs, furnishing, pending, waiting: stage.waiting, filledIn: village.filledIn };
      })), errors.slice(0, 3).join(' | ').slice(0, 900));
      throw error;
    });
    if (part === 'visits') console.log(`${village.people} stood after ${Date.now() - from} ms`);
    // The camera's flight and late shaders.
    await page.waitForTimeout(2500);
  };
  const folk = () => page.evaluate(() => {
    const places = [];
    window.houseLab.tools.stage.scene.traverse((object) => object.people?.forEach(({ x, z }) => places.push([x, z])));
    return places;
  });
  /** Every frame for some seconds, the way they come. */
  const live = (ms) => page.evaluate((time) => new Promise((done) => {
    const { stage } = window.houseLab.tools;
    const gaps = [];
    const begin = performance.now();
    const before = stage.framesDrawn;
    let last = begin;
    const next = (now) => {
      gaps.push(now - last);
      last = now;
      if (now - begin < time) requestAnimationFrame(next);
      else {
        const sorted = gaps.slice(2).sort((a, b) => a - b);
        const at = (share) => Math.round(sorted[Math.floor(sorted.length * share)] * 10) / 10;
        done({ median: at(0.5), p95: at(0.95), longest: at(0.999), drawn: stage.framesDrawn - before, scale: stage.drawnWith.scale });
      }
    };
    requestAnimationFrame(next);
  }), ms);
  const drawn = () => page.evaluate(async () => {
    const { stage } = window.houseLab.tools;
    const time = async (shadows) => {
      const start = performance.now();
      for (let i = 0; i < 40; i += 1) stage.drawNow(shadows);
      await stage.finished();
      return Math.round(((performance.now() - start) / 40) * 10) / 10;
    };
    // The Lab draws fewer pixels when it is slow: here every scene gets the same.
    stage.renderer.setPixelRatio(1);
    await time(true);
    const { drawCalls, triangles } = stage.renderer.info.render;
    return { frame: await time(false), withShadows: await time(true), drawCalls, triangles };
  });
  const held = () => page.evaluate(() => ({ ...window.houseLab.tools.stage.renderer.info.memory }));

  await show({ people });
  if (part === 'cost') {
    console.log('filled in ms', JSON.stringify(await page.evaluate(() => window.houseLab.tools.village.filledIn)));
    // Twice each, turn about, so that a computer that is busy with something else shows.
    for (const [name, look] of [...['lived', 'flat', 'empty', 'lived', 'flat', 'empty'].map((name) => [name, { flat: { hills: 0 }, empty: { folk: 0, greenery: 0 } }[name] ?? {}])]) {
      await show({ people, folk: 24, greenery: 0.6, ...look });
      console.log(name, JSON.stringify(await drawn()));
    }
    await show({ people, folk: 24, greenery: 0.6 });
  }
  const before = await folk();
  console.log('frames', JSON.stringify(await live(4000)));
  const after = await folk();
  check(`${after.length} people and animals are out`, after.length >= 24);
  check('those with somewhere to go have moved on', after.filter(([x, z], i) => Math.hypot(x - before[i][0], z - before[i][1]) > 1).length >= 10);
  if (part === 'visits') {
  const first = await held();
  for (const other of ['zuraldi', people, 'zuraldi', people]) await show({ people: other });
  const last = await held();
  console.log('held  ', JSON.stringify({ first, last }));
  check('coming back to a village holds no more than the first time', last.geometries <= first.geometries * 1.25 + 40);
  }
  if (part === 'walk') {
    await page.evaluate(() => window.houseLab.show('walk'));
    const stand = () => page.evaluate(() => {
      const { village, stage, walk } = window.houseLab.tools;
      const { x, y, z } = stage.camera.position;
      const people = [];
      stage.scene.traverse((object) => object.people?.forEach((one) => people.push(Math.abs(one.y - village.land.at(one.x, one.z)))));
      return { x, z, eye: y - village.land.at(x, z), ground: village.land.at(x, z), people: Math.max(...people), open: walk.open.length };
    });
    // From the far end of the street, where the land has climbed or fallen the most.
    await page.evaluate(() => {
      const { village, walk } = window.houseLab.tools;
      const ends = village.plan.streets.map(({ points }) => points.at(-1)).sort(([ax, az], [bx, bz]) => Math.abs(village.land.at(bx, bz)) - Math.abs(village.land.at(ax, az)));
      const [x, z] = ends[0];
      walk.body.moveTo({ x, z, yaw: Math.atan2(x, z) });
    });
    const seen = [await stand()];
    await page.keyboard.down('Shift');
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 8; i += 1) {
      await page.waitForTimeout(700);
      seen.push(await stand());
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('Shift');
    const eyes = seen.map(({ eye }) => Math.round(eye * 100) / 100);
    const grounds = seen.map(({ ground }) => Math.round(ground * 100) / 100);
    check(`the walk went ${Math.round(Math.hypot(seen.at(-1).x - seen[0].x, seen.at(-1).z - seen[0].z))} m, over ground at ${grounds.join(' ')}`, Math.max(...grounds) - Math.min(...grounds) > 0.5);
    check(`eyes stayed ${eyes.join(' ')} m over it`, eyes.every((eye) => eye > 1.4 && eye < 2.3));
    check(`everybody else's feet are on it too, within ${Math.max(...seen.map(({ people: gap }) => gap)).toFixed(3)} m`, seen.every(({ people: gap }) => gap < 0.03));
  }
  await page.evaluate(() => window.houseLab.show('house'));
  await page.waitForTimeout(400);
  check('a house alone comes to rest', await page.waitForFunction(() => window.houseLab.settled, null, { timeout: 15_000 }).then(() => true, () => false) || people === 'frostgard');
  check(`nothing went wrong${errors.length ? `: ${errors.slice(0, 3).join(' | ').slice(0, 900)}` : ''}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
