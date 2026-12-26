/** Names the state of the generators, so that a house kept from an older one is never shown. `--check` fails when it is stale. */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('src/library/generatorVersion.generated.ts', root);
/** What decides a mesh. Materials, the page and the walls have no part in it. */
const SOURCES = ['src/kernel/architecture/', 'src/kernel/craft/', 'src/kernel/masonry/', 'src/kernel/workshop/', 'src/library/interior/'];
const FILES = ['src/kernel/occlusion.js', 'src/kernel/weldGeometry.js', ...['HouseMesh', 'HouseRecipe', 'bodySlices', 'boxPieces', 'collision', 'generateHouse', 'lighterHouse', 'meshPieces', 'solidSlots', 'walkMap', 'walkStep'].map((name) => `src/library/${name}.ts`)];

async function filesUnder(folder) {
  const entries = await readdir(new URL(folder, root), { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/')).map((path) => path.slice(path.indexOf(folder)));
}

const paths = [...FILES, ...(await Promise.all(SOURCES.map(filesUnder))).flat()].sort();
const hash = createHash('sha256');
for (const path of paths) hash.update(path).update((await readFile(new URL(path, root), 'utf8')).replaceAll('\r\n', '\n'));
const text = `/** Made by scripts/generate-version.mjs from the generators' own source. */\nexport const GENERATOR_VERSION = '${hash.digest('hex').slice(0, 16)}';\n`;
const now = await readFile(output, 'utf8').catch(() => '');
if (now.replaceAll('\r\n', '\n') !== text) {
  if (process.argv.includes('--check')) {
    console.error('src/library/generatorVersion.generated.ts is stale: run npm run generate:config');
    process.exit(1);
  }
  await writeFile(output, text);
}
