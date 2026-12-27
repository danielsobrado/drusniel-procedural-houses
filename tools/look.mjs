// Quick pictures of designs side by side: node tools/look.mjs <out.jpg> id[@biome[:height[:humidity[:sea]]]],id...
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [out, list] = process.argv.slice(2);
const entries = list.split(',');
const known = fs.readdirSync(new URL('../config/shapes/', import.meta.url), { recursive: true }).filter((name) => name.endsWith('.yml'))
  .map((name) => fs.readFileSync(new URL(`../config/shapes/${name.replaceAll('\\', '/')}`, import.meta.url), 'utf8')).join('\n');
const strange = entries.map((entry) => entry.split('@')[0]).filter((id) => /^(lume|stoneh|frostg|zural|elen|umbra|contia|wyrm|grukmar)/u.test(id) && !new RegExp(`id: ${id}\\b`, 'u').test(known));
if (strange.length > 0) throw new Error(`No such designs: ${strange.join(', ')}`);
const GPU = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const server = await (await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } })).listen();
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true, args: GPU });
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 380 } });
  page.on('pageerror', (error) => console.log('page:', String(error)));
  page.on('console', (message) => { if (message.type() === 'error') console.log('console:', message.text().slice(0, 300)); });
  const open = async () => { await page.goto(server.resolvedUrls.local[0]); await page.waitForFunction(() => window.houseLab?.settled, null, { timeout: 60_000 }); };
  await open().catch(open);
  const shots = [];
  for (const entry of entries) {
    const [id, place] = entry.split('@');
    const [biome, ...numbers] = place?.split(':') ?? [];
    const [height, humidity, sea] = numbers.map((text) => (text ? Number(text) : undefined));
    console.log(entry);
    const took = await page.evaluate(async ([design, site]) => {
      const { tools } = window.houseLab;
      const from = performance.now();
      tools.stage.still = true;
      tools.pick(design);
      tools.settle(site);
      await new Promise((next) => { setTimeout(next, 150); });
      while (!window.houseLab.settled) {
        if (performance.now() - from > 25_000) throw new Error(`${design} never settles.`);
        await new Promise((next) => { setTimeout(next, 30); });
      }
      return Math.round(performance.now() - from);
    }, [id, biome ? { biome, height, humidity, sea } : null]);
    const data = (await page.locator('.viewport canvas').first().screenshot({ type: 'jpeg', quality: 88, style: '.app-shell > :not(.viewport), .viewport > :not(canvas):not(:has(canvas)) { visibility: hidden !important; }' })).toString('base64');
    shots.push({ entry, data, took });
  }
  const columns = Math.min(5, shots.length);
  const sheet = await browser.newPage({ viewport: { width: columns * 340, height: Math.ceil(shots.length / columns) * 325 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},340px);font:13px sans-serif}figure{margin:0;height:325px}img{width:340px;height:307px;object-fit:cover;display:block}</style>${shots.map(({ entry, data, took }) => `<figure><img src="data:image/jpeg;base64,${data}">${entry} · ${took} ms</figure>`).join('')}`);
  await sheet.screenshot({ path: out, type: 'jpeg', quality: 85 });
} finally {
  await browser.close();
  await server.close();
}
