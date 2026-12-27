import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import config from '../../vite.config';

const filesOf = (folder) => readdirSync(folder, { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && /\.(?:js|ts)$/u.test(entry.name) && !entry.name.endsWith('.d.ts'))
  .map((entry) => new URL(`file:///${`${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').replace(/^\//u, '')}`));

test('the development server knows every part of three.js from the start, so that a page never holds two', () => {
  const folders = ['../../src/', '../node_modules/@drusniel/procedural-npc/package-dist/', '../node_modules/@drusniel/procedural-stone/package-dist/',
    '../node_modules/@drusniel/procedural-valleys/package-dist/', '../node_modules/procedural-texture-lab/dist-runtime/'];
  const files = folders.flatMap((folder) => filesOf(new URL(folder, import.meta.url)));
  const asked = new Set(files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/(?:from|import\()\s*["'](three(?:\/[^"']+)?|polygon-clipping|straight-skeleton)["']/gu)].map(([, name]) => name)));
  expect(asked.size).toBeGreaterThan(4);
  expect(config.optimizeDeps?.include).toEqual(expect.arrayContaining([...asked]));
});
