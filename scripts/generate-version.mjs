/** Names the state of the generators, so that a house or a wall kept from an older one is never shown. `--check` fails when it is stale. */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const OUTPUT = 'src/library/generatorVersion.generated.ts';
const output = new URL(OUTPUT, root);
/** What decides the mesh of a house. Materials, the page and the walls have no part in it. */
const SOURCES = ['src/kernel/architecture/', 'src/kernel/craft/', 'src/kernel/masonry/', 'src/kernel/workshop/', 'src/library/interior/'];
const FILES = ['src/kernel/occlusion.js', 'src/kernel/weldGeometry.js', ...['HouseMesh', 'HouseRecipe', 'bodySlices', 'boxPieces', 'collision', 'generateHouse', 'lighterHouse', 'meshPieces', 'solidSlots', 'walkMap', 'walkStep'].map((name) => `src/library/${name}.ts`)];

async function filesUnder(folder) {
  const entries = await readdir(new URL(folder, root), { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/')).map((path) => path.slice(path.indexOf(folder)));
}

const read = async (path) => (await readFile(new URL(path, root), 'utf8')).replaceAll('\r\n', '\n');

async function versionOf(paths) {
  const hash = createHash('sha256');
  for (const path of [...paths].sort()) hash.update(path).update(await read(path));
  return hash.digest('hex').slice(0, 16);
}

/** What a wall's mesh is made from, found by following imports: walls share only some of the houses' code. */
const WALL_ENTRY = 'src/library/walls/generateWall.ts';
const IMPORT = /\b(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s+)?['"](\.[^'"]+)['"]/g;

async function filesReached(entry) {
  const [reached, queue] = [new Set(), [entry]];
  while (queue.length > 0) {
    const file = queue.pop();
    if (file === OUTPUT || reached.has(file)) continue;
    reached.add(file);
    for (const [, target] of (/\.[jt]s$/.test(file) ? await read(file) : '').matchAll(IMPORT)) {
      const path = posix.join(posix.dirname(file), target);
      const found = [path, `${path}.ts`, `${path}.js`, `${path}/index.ts`].find((name) => /\.\w+$/.test(name) && existsSync(new URL(name, root)));
      if (!found) throw new Error(`${file} imports ${target}, which is not there.`);
      queue.push(found);
    }
  }
  return reached;
}

const houses = await versionOf([...FILES, ...(await Promise.all(SOURCES.map(filesUnder))).flat()]);
const walls = await versionOf(await filesReached(WALL_ENTRY));
const text = `/** Made by scripts/generate-version.mjs from the generators' own source. */
export const GENERATOR_VERSION = '${houses}';
export const WALL_GENERATOR_VERSION = '${walls}';
`;
const now = await readFile(output, 'utf8').catch(() => '');
if (now.replaceAll('\r\n', '\n') !== text) {
  if (process.argv.includes('--check')) {
    console.error('src/library/generatorVersion.generated.ts is stale: run npm run generate:config');
    process.exit(1);
  }
  await writeFile(output, text);
}
