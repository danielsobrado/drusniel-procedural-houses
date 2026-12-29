import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** What a picture depends on. */
const SOURCES = ['src', 'config', 'index.html'];
const GPU = ['--disable-dev-shm-usage','--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const START_MS = 60_000;

async function newest(path) {
  const info = await stat(path);
  if (!info.isDirectory()) return info.mtimeMs;
  const times = await Promise.all((await readdir(path)).map((name) => newest(join(path, name))));
  return Math.max(0, ...times);
}

/** The Lab in a browser without a window, on a server of its own. It is loaded again whenever a source file has changed. */
export class Lab {
  #server = null;
  #browser = null;
  #page = null;
  #loaded = 0;
  #settings = '';
  #errors = [];
  #queue = Promise.resolve();

  /** One at a time: there is one stage. */
  #inTurn(work) {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => {});
    return result;
  }

  async #start() {
    // Nothing may write to stdout, which belongs to the protocol.
    this.#server ??= await (await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), logLevel: 'silent', clearScreen: false, server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
    if (!this.#browser?.isConnected()) {
      this.#browser = await chromium.launch({ ...(process.env.LAB_EXECUTABLE ? { executablePath: process.env.LAB_EXECUTABLE } : { channel: process.env.LAB_BROWSER ?? 'chrome' }), headless: true, args: GPU });
      this.#page = null;
    }
  }

  async #open({backend,lighting,trial} = {}) {
    const settings = new URLSearchParams();
    if (backend) settings.set('backend',backend);
    if (lighting) settings.set('lighting',lighting);
    if (trial) settings.set('trial',trial);
    if (settings.toString() !== this.#settings) {
      await this.#page?.close();
      this.#settings = settings.toString();
    }
    await this.#start();
    const changed = Math.max(...await Promise.all(SOURCES.map((name) => newest(join(ROOT, name)))));
    if (this.#page && !this.#page.isClosed() && changed <= this.#loaded) return this.#page;
    // Makes the configuration, and the version that finished houses are kept under.
    await promisify(execFile)(process.execPath, [join(ROOT, 'scripts/generate-config.mjs')], { cwd: ROOT });
    this.#loaded = Date.now();
    await this.#page?.close();
    this.#page = await this.#browser.newPage();
    this.#page.on('pageerror', (error) => this.#errors.push(String(error)));
    this.#page.on('console', (message) => message.type() === 'error' && this.#errors.push(message.text()));
    const { port } = this.#server.httpServer.address();
    const load = async () => {
      await this.#page.goto(`http://127.0.0.1:${port}/?${this.#settings}`);
      await this.#page.waitForFunction(() => window.houseLab, null, { timeout: START_MS });
    };
    // The first visit may be cut short while Vite prepares the dependencies.
    await load().catch(load);
    return this.#page;
  }

  /** The code a picture was made with. */
  async #commit() {
    const git = async (...args) => (await promisify(execFile)('git', args, { cwd: ROOT })).stdout.trim();
    try {
      return `${await git('rev-parse', '--short', 'HEAD')}${await git('status', '--porcelain', '--', ...SOURCES) ? '+changes' : ''}`;
    } catch {
      return 'unknown';
    }
  }

  /** @returns {Promise<{ image: Buffer, report: object, errors: string[] }>} */
  picture(shot, { width, height }) {
    return this.#inTurn(async () => {
      this.#errors = [];
      const known = this.#page;
      const page = await this.#open(shot);
      await page.setViewportSize({ width, height });
      const report = await page.evaluate(async (wanted) => (await import('/src/dev/director.ts')).direct(window.houseLab, wanted), shot);
      const image = report.comparison?.image ? Buffer.from(report.comparison.image.split(',')[1], 'base64') : await page.screenshot({ type: 'jpeg', quality: 90 });
      if (report.comparison) delete report.comparison.image;
      Object.assign(report.record, { commit: await this.#commit(), cache: page === known ? 'same page' : 'new page', window: [width, height] });
      return { image, report, errors: [...new Set(this.#errors)].slice(0, 5) };
    });
  }

  replay(shot, frames) {
    return this.#inTurn(async () => {
      const page = await this.#open(shot);
      const trace = await page.evaluate(async count => {
        const { replayLighting } = await import('/src/dev/lightingReplay.ts');
        return replayLighting(window.houseLab, count);
      },frames);
      return {trace,errors:[...this.#errors]};
    });
  }

  async box(shot) {
    const page = await this.#open(shot);
    return page.evaluate(async () => (await import('/src/dev/lightingReplay.ts')).boxControl());
  }

  measure(shot, frames) {
    return this.#inTurn(async () => {
      const page = await this.#open(shot);
      await page.setViewportSize({ width: 1600, height: 900 });
      return page.evaluate(async ([wanted, count]) => {
        const { direct, measure } = await import('/src/dev/director.ts');
        const { record } = await direct(window.houseLab, wanted);
        return { ...await measure(window.houseLab, count), backend: record.backend, pixels: record.pixels, scale: record.scale };
      }, [shot, frames]);
    });
  }

  /** A house as a GLB, made the way the Lab's export makes it. @returns {Promise<Buffer>} */
  model({ design, seed = 7, level = 'near', textures = true, materials = {} }) {
    return this.#inTurn(async () => {
      const page = await this.#open();
      const url = await page.evaluate(async (wanted) => {
        const [{ createHouseRecipe }, { createHouse, exportHouseGlb }] = await Promise.all([import('/src/library/presets.ts'), import('/src/library/three/index.ts')]);
        const { withHouseMaterial } = await import('/src/library/index.ts');
        const recipe = Object.entries(wanted.materials).reduce((made, [family, preset]) => withHouseMaterial(made, family, preset), createHouseRecipe(wanted.design, { seed: wanted.seed }));
        const house = await createHouse(recipe, { levels: [wanted.level] });
        try {
          const blob = await exportHouseGlb(house, recipe, { textures: wanted.textures });
          return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
          });
        } finally {
          house.dispose();
        }
      }, { design, seed, level, textures, materials });
      return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    });
  }

  options() {
    return this.#inTurn(async () => (await this.#open()).evaluate(async () => {
      const [{ HOUSE_PRESETS }, { LAB }, { startProject }] = await Promise.all([import('/src/library/presets.ts'), import('/src/config/labConfig.ts'), import('/src/app/Project.ts')]);
      const { scene, village, reshape } = startProject();
      return {
        designs: HOUSE_PRESETS.map(({ id }) => id), times: Object.keys(LAB.times), peoples: Object.keys(LAB.peoples), grounds: Object.keys(LAB.grounds),
        startsAs: { scene, village, reshape }
      };
    }));
  }

  /** Any page, for putting pictures together. */
  async draw(html, width) {
    await this.#start();
    const page = await this.#browser.newPage({ viewport: { width, height: 400 } });
    try {
      await page.setContent(html, { waitUntil: 'load' });
      return await page.screenshot({ type: 'jpeg', quality: 88, fullPage: true });
    } finally {
      await page.close();
    }
  }

  async close() {
    await this.#browser?.close();
    await this.#server?.close();
  }
}
