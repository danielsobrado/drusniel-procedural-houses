// Puts the library pictures of every region side by side: node tools/realm-sheet.mjs <out.jpg> [type,type...]
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [out = '.pictures/realms.jpg', types] = process.argv.slice(2);
const REALMS = ['lumeshire', 'contia', 'zuraldi', 'stonehold', 'frostgard', 'elenoria', 'grukmar-orc', 'grukmar-goblin', 'umbrakor', 'wyrmreach'];
const TYPES = types ? types.split(',').map((type) => type.split('|')) : [['house-cottage', 'house-longhouse'], ['house-double'], ['house-tower', 'house-round'], ['house-hillside'], ['inn-tavern'], ['shop-general'], ['tower-watch', 'tower-signal'], ['tower-gate', 'tower-keep']];
const picture = (realm, names) => {
  const file = names.map((name) => new URL(`../public/thumbnails/${realm}-${name}.webp`, import.meta.url)).find(existsSync);
  return file ? `<img src="data:image/webp;base64,${readFileSync(file).toString('base64')}">` : '<i></i>';
};
const html = `<style>body{margin:0;background:#cfc9bb;font:13px sans-serif}div{display:grid;grid-template-columns:90px repeat(${TYPES.length},150px);align-items:center}img,i{width:150px;height:150px;object-fit:contain}</style>${REALMS.map((realm) => `<div><b>${realm}</b>${TYPES.map((names) => picture(realm, names)).join('')}</div>`).join('')}`;
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER ?? 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 90 + 150 * TYPES.length, height: 150 * REALMS.length } });
await page.setContent(html);
await page.screenshot({ path: out, type: 'jpeg', quality: 85 });
await browser.close();
