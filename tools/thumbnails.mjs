// Pictures the library's designs anew, in a browser without a window: node tools/thumbnails.mjs [id,id… | missing | boarded]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { SHAPE_PRESETS } from '../src/kernel/workshop/shapes/ShapePresets.js';

const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const LONGEST = 540_000;
const boarded = () => SHAPE_PRESETS.filter((preset) => preset.create().some((p) => p.surface === 'planks')).map(({ id }) => id).join(',');
const [asked = ''] = process.argv.slice(2);
const only = asked === 'boarded' ? boarded() : asked;
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
let browser;
try {
  browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(String(error)));
  // The ids go in once the page is there: a long list would not fit into an address.
  await page.goto(`${server.resolvedUrls.local[0]}`);
  await page.waitForFunction(() => window.houseLab, null, { timeout: 60_000 });
  await page.evaluate(async (ids) => (await import('/src/dev/renderThumbnails.ts')).renderThumbnails(window.houseLab, ids), only);
  console.log(await page.title(), only ? only.split(',').length : 'all', 'designs');
} finally {
  await browser?.close();
  await server.close();
}
