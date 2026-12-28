// Listens to the Lab in a browser without a window: node tools/check-sounds.mjs [width]x[height] [--tones]
// `--tones` puts a plain tone in the place of every audio file, to check the playing without the recordings.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const tones = args.includes('--tones');
const size = args.find((arg) => /^\d+x\d+$/.test(arg)) ?? '1280x720';
const [width, height] = size.split('x').map(Number);
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const PICTURES = '.pictures/sounds';
await mkdir(PICTURES, { recursive: true });

/** A WAV of one tone. */
function tone(seconds, pitch) {
  const rate = 8000;
  const count = Math.round(seconds * rate);
  const wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i += 1) wav.writeInt16LE(Math.round(Math.sin((i / rate) * pitch * Math.PI * 2) * 8000), 44 + i * 2);
  return wav;
}

const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
const errors = [];
let failed = 0;
const check = (name, passed, more = '') => {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok    ' : 'FAILED'} ${name}${passed ? '' : ` ${more}`}`);
};
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1024 });
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const asked = [];
  page.on('request', (request) => { if (/\/audio\/.*\.mp3/.test(request.url())) asked.push(request.url().split('/audio/')[1]); });
  if (tones) await page.route('**/audio/**/*.mp3', (route) => route.fulfill({ contentType: 'audio/wav', body: route.request().url().includes('/music/') ? tone(8, 220) : tone(0.3, 660) }));
  // What reaches the loudspeaker is measured as well.
  await page.addInitScript(() => {
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function join(target, ...rest) {
      if (target instanceof AudioDestinationNode) {
        const meter = new AnalyserNode(this.context, { fftSize: 2048 });
        connect.call(this, meter);
        (window.meters ??= []).push(meter);
      }
      return connect.call(this, target, ...rest);
    };
  });
  const open = async () => {
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 });
  };
  await open().catch(open);
  const settled = async () => { await page.waitForTimeout(180); await page.waitForFunction(() => window.houseLab.settled, null, { timeout: 60_000 }); };
  const heard = () => page.evaluate(() => window.houseLab.tools.sounds.heard.splice(0));
  const piece = () => page.evaluate(() => window.houseLab.tools.sounds.piece);
  /** The loudest of each way out, sounds first, over a while. */
  const loudest = (ms) => page.evaluate(async (time) => {
    const most = window.meters.map(() => 0);
    const until = performance.now() + time;
    while (performance.now() < until) {
      window.meters.forEach((meter, index) => {
        const wave = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(wave);
        most[index] = Math.max(most[index], ...wave.map(Math.abs));
      });
      await new Promise((next) => { setTimeout(next, 20); });
    }
    return most;
  }, ms);
  const doing = async (work) => { await heard(); await work(); await settled(); return heard(); };

  check('nothing is loaded before the first touch', asked.length === 0, asked.join(', '));
  await page.locator('.tool-rail [data-command="camera"]').click();
  await page.waitForTimeout(1500);
  check('the first touch wakes the music', await piece() === 'hearth', String(await piece()));
  check('only the music that plays is loaded', asked.filter((file) => file.startsWith('music/')).every((file) => file === 'music/hearth.mp3'), asked.join(', '));
  const [, music] = await loudest(tones ? 1500 : 6000);
  check('the music is heard, softly', music > 0.002 && music < 0.35, String(music));
  await page.keyboard.press('Escape');

  check('the die is called for', (await doing(() => page.locator('.tool-rail [data-command="reroll"]').click())).includes('dice'));
  const loud = loudest(700);
  await page.waitForTimeout(100);
  await page.evaluate(() => window.houseLab.tools.sounds.play('stone'));
  const [stone] = await loud;
  check('a stone reaches the loudspeaker', stone > 0.01 && stone <= 1, String(stone));

  for (const id of ['dice', 'refuse', 'grab', 'stretch', 'timber', 'roof']) {
    await page.waitForTimeout(700);
    const most = loudest(600);
    await page.waitForTimeout(60);
    await page.evaluate((cue) => window.houseLab.tools.sounds.play(cue), id);
    const [level] = await most;
    check(`${id} reaches the loudspeaker (${level.toFixed(2)})`, level > 0.02 && level <= 1, String(level));
  }

  await doing(() => page.keyboard.press('s'));
  const grip = page.locator('.size-handle').first();
  await grip.waitFor();
  const box = await grip.boundingBox();
  const pulled = await doing(async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) { await page.mouse.move(box.x + box.width / 2 + i * 6, box.y + box.height / 2 - i * 3); await page.waitForTimeout(60); }
    await page.mouse.up();
  });
  check('a pull calls for taking, winching and setting down', pulled[0] === 'grab' && pulled.includes('stretch') && /timber|roof/.test(pulled.at(-1)), pulled.join(' '));
  check('a drag does not rattle', pulled.filter((id) => id === 'stretch').length <= 10, pulled.join(' '));
  await page.keyboard.press('Escape');

  await page.evaluate(() => window.houseLab.tools.pick('frostgard-inn-tavern'));
  await settled();
  check('another style brings its music', await piece() === 'north', String(await piece()));
  if (tones) {
    await page.waitForTimeout(6500);
    const [, again] = await loudest(1500);
    check('the music begins again without a gap', await piece() === 'north' && again > 0.002, String(again));
  }

  await page.locator('[popovertarget="lab-menu"]').click();
  await page.waitForTimeout(250);
  await page.locator('.sound-row').last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${PICTURES}/${size}-menu.jpg`, type: 'jpeg', quality: 88 });
  const inside = await page.locator('.sound-row').evaluateAll((rows) => rows.every((row) => { const { left, right, top, bottom } = row.getBoundingClientRect(); return left >= 0 && right <= innerWidth && bottom <= innerHeight + 1 && top >= 0; }));
  check('the volumes are in the window', inside);
  await page.locator('[data-role="sound-on"]').click();
  await page.waitForTimeout(500);
  await heard();
  await page.keyboard.press('Escape');
  const quiet = await doing(() => page.locator('.tool-rail [data-command="reroll"]').click());
  const silence = await loudest(500);
  check('muted, nothing is heard', quiet.length === 0 && await piece() === null && Math.max(...silence) < 0.001, `${quiet} ${silence}`);
  asked.length = 0;
  await open();
  await page.locator('.tool-rail [data-command="reroll"]').click();
  await settled();
  check('it stays muted after a reload, and loads nothing', asked.length === 0, asked.join(', '));
  check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed > 0 ? 1 : 0;
