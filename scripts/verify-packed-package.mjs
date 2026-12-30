import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'vite';

const execFileAsync = promisify(execFile);
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '..');
const npmCommand = process.platform === 'win32'
  ? (process.env.ComSpec ?? 'cmd.exe')
  : 'npm';
const npmCommandPrefix = process.platform === 'win32'
  ? ['/d', '/s', '/c', 'npm.cmd']
  : [];
const temporaryRoot = await mkdtemp(join(tmpdir(), 'procedural-house-package-'));

async function run(command, args, cwd) {
  try {
    return await execFileAsync(command, args, {
      cwd,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true
    });
  } catch (error) {
    const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : '';
    const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
    const details = [stdout, stderr].filter(Boolean).join('\n');
    throw new Error(`Command failed: ${command} ${args.join(' ')}${details ? `\n${details}` : ''}`);
  }
}

function runNpm(args, cwd) {
  return run(npmCommand, [...npmCommandPrefix, ...args], cwd);
}

try {
  const packDirectory = join(temporaryRoot, 'pack');
  const consumerDirectory = join(temporaryRoot, 'consumer');
  await mkdir(packDirectory, { recursive: true });
  await mkdir(consumerDirectory, { recursive: true });

  await runNpm(['pack', '--pack-destination', packDirectory], repositoryRoot);
  const filename = (await readdir(packDirectory)).find((name) => name.endsWith('.tgz'));
  if (filename === undefined) {
    throw new Error('npm pack did not produce a package tarball.');
  }

  const tarball = join(packDirectory, filename);
  await writeFile(
    join(consumerDirectory, 'package.json'),
    `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`,
    'utf8'
  );
  await runNpm(
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock', tarball],
    consumerDirectory
  );

  const consumerNodeModules = join(consumerDirectory, 'node_modules');
  const consumerThree = join(consumerNodeModules, 'three');
  await rm(consumerThree, { recursive: true, force: true });
  await cp(resolve(repositoryRoot, 'node_modules/three'), consumerThree, {
    recursive: true
  });

  const sourceTypes = resolve(repositoryRoot, 'node_modules/@types');
  const consumerTypes = join(consumerNodeModules, '@types');
  try {
    await readFile(resolve(sourceTypes, 'three/package.json'), 'utf8');
    await rm(consumerTypes, { recursive: true, force: true });
    await cp(sourceTypes, consumerTypes, {
      recursive: true
    });
  } catch {
    throw new Error('Local @types dependencies are required for the packed TypeScript consumer check.');
  }

  const smokeSource = `
import { GENERATOR_VERSION, generateHouseLevels, houseKey, parseHouseRecipe, serializeHouseRecipe } from '@drusniel/procedural-house';
import { createHouseCollision, createHouseWallSegments, pushOutOfWalls } from '@drusniel/procedural-house/collision';
import { HOUSE_PRESETS, createHouseRecipe } from '@drusniel/procedural-house/presets';
import { createHouse, createHouseWeather, createWallBuilder, createWallObject } from '@drusniel/procedural-house/three';
import { OPENING_RULES, WORKSHOP_UV_DENSITY, createRandom, projectedUvAt } from '@drusniel/procedural-house/kernel';
import { WALL_GENERATOR_VERSION, drawWall, openWall, parseWalls, serializeWalls } from '@drusniel/procedural-house/walls';

if (HOUSE_PRESETS.length < 400) throw new Error('Presets are missing.');
const recipe = parseHouseRecipe(serializeHouseRecipe(createHouseRecipe('house-bakery', { seed: 3 })));
const [near, middle, far] = generateHouseLevels(recipe);
if (!(near.stats.triangles > middle.stats.triangles && middle.stats.triangles > far.stats.triangles)) {
  throw new Error('Levels of detail do not get lighter.');
}
if (createHouseCollision(middle).indices.length === 0) throw new Error('The house is not solid.');
const [, z] = pushOutOfWalls(createHouseWallSegments(middle), 0, middle.bounds.max[2] + 5, 0.3);
if (z !== middle.bounds.max[2] + 5) throw new Error('A walker outside was moved.');
const weather = createHouseWeather({ snow: 0.5 });
const house = await createHouse(createHouseRecipe('prop-well'), { weather, levels: ['near'] });
if (house.object.children.length === 0) throw new Error('The house object is empty.');
house.dispose();
const [wall] = parseWalls(serializeWalls([openWall(drawWall([{ x: 0, z: 0 }, { x: 8, z: 0 }], { id: 'a' }), { x: 4, z: 0 }, { kind: 'gate' })]));
const walls = createWallBuilder();
const object = createWallObject(wall, await walls.build(wall));
if (object.object.children.length === 0) throw new Error('The wall is empty.');
object.dispose();
walls.dispose();
if (!houseKey(serializeHouseRecipe(recipe), 'near', false, false).startsWith(GENERATOR_VERSION) || !WALL_GENERATOR_VERSION) throw new Error('Keys are missing.');
const uv = [0, 0];
projectedUvAt(uv, 0, 1, 2, 3, 0, 0, 1);
if (uv[1] !== 2 * WORKSHOP_UV_DENSITY || !(createRandom(1)() < 1) || !(OPENING_RULES.door.height > 1)) throw new Error('The kernel is wrong.');
`;
  await writeFile(join(consumerDirectory, 'smoke.mjs'), smokeSource.trimStart(), 'utf8');
  await run(process.execPath, [join(consumerDirectory, 'smoke.mjs')], consumerDirectory);

  const typeSource = `
import { generateHouse, normalizeHouseRecipe, withHouseMaterial, type HouseMesh, type HouseRecipe } from '@drusniel/procedural-house';
import { createHouseWallSegments, type HouseWallSegments } from '@drusniel/procedural-house/collision';
import { createHouseRecipe } from '@drusniel/procedural-house/presets';
import { OPENING_RULES, mixSeed, type OpeningRules } from '@drusniel/procedural-house/kernel';
import { createHouse, createHouseBuilder, type HouseObject } from '@drusniel/procedural-house/three';
import { drawWall, generateWall, type Wall, type WallMesh } from '@drusniel/procedural-house/walls';

const recipe: HouseRecipe = withHouseMaterial(createHouseRecipe('house-cottage'), 'roof', 'proc-thatch');
const mesh: HouseMesh = generateHouse(normalizeHouseRecipe({ archetype: 'tower', seed: 4 }), { level: 'far' });
export const walls: HouseWallSegments = createHouseWallSegments(mesh);
export const house: Promise<HouseObject> = createHouse(recipe, { builder: createHouseBuilder(), levels: ['near', 'far'] });
const wall: Wall | null = drawWall([{ x: 0, z: 0 }, { x: 6, z: 1 }], { id: 'a', look: { height: 3 } });
export const wallMesh: WallMesh | null = wall && generateWall(wall);
export const rules: OpeningRules = OPENING_RULES;
export const seed: number = mixSeed(1, 2);
`;
  await writeFile(join(consumerDirectory, 'consumer.ts'), typeSource.trimStart(), 'utf8');
  await writeFile(
    join(consumerDirectory, 'tsconfig.json'),
    `${JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noEmit: true,
        skipLibCheck: false
      },
      include: ['consumer.ts']
    }, null, 2)}\n`,
    'utf8'
  );
  await run(
    process.execPath,
    [resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'), '--project', 'tsconfig.json'],
    consumerDirectory
  );

  // Nothing under public/ may travel with the code.
  const packaged = await readdir(join(consumerNodeModules, '@drusniel/procedural-house'), {
    recursive: true
  });
  const assets = packaged.filter((name) => /\.(webp|png|jpe?g|exr|glb|ktx2)$/u.test(name));
  if (assets.length > 0) {
    throw new Error(`The package contains assets: ${assets.join(', ')}`);
  }

  const exampleDirectory = join(consumerDirectory, 'example');
  await cp(resolve(repositoryRoot, 'examples/three-village'), exampleDirectory, {
    recursive: true,
    filter: (source) => !source.includes('node_modules')
  });
  await run(
    process.execPath,
    [resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'), '--project', 'tsconfig.json'],
    exampleDirectory
  );
  await build({ root: exampleDirectory, configFile: false, logLevel: 'error' });
  const bundled = await readdir(join(exampleDirectory, 'dist/assets'));
  if (!bundled.some((name) => name.startsWith('worker-'))) {
    throw new Error('The example was bundled without the worker.');
  }
  console.log('The packed package works in a separate project.');
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}
