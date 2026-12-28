/** Compiles everything under config/ that the code reads. `--check` fails when a result is stale. */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);

/** Files that are only read as they are written. */
const PLAIN = {
  'config/assembly.yaml': 'src/library/three/assembly.generated.json',
  'config/extensions.yaml': 'src/library/extend/extensions.generated.json',
  'config/lab.yaml': 'src/config/lab.generated.json',
  'config/interiors.yaml': 'src/library/interior/interiors.generated.json',
  'config/looks.yaml': 'src/library/three/looks.generated.json',
  'config/sites.yaml': 'src/kernel/workshop/shapes/config/sites.generated.json',
  'config/sounds.yaml': 'src/audio/sounds.generated.json'
};
/** What a value of a look may be. */
const LOOK_LIMITS = { calm: [0, 1], relief: [0, 2], fine: [0, 2], chroma: [0, 2], timber: [0.5, 2], traces: [0, 3], amber: [0, 1] };
function checkLooks(looks) {
  for (const [id, { label, ...values }] of Object.entries(looks)) {
    if (typeof label !== 'string') throw new Error(`Look ${id} has no label.`);
    for (const name of new Set([...Object.keys(LOOK_LIMITS), ...Object.keys(values)])) {
      const [low, high] = LOOK_LIMITS[name] ?? [];
      if (!(values[name] >= low && values[name] <= high)) throw new Error(`Look ${id}: ${name} must be from ${low} to ${high}.`);
    }
  }
}
checkLooks(yaml.load(await readFile(new URL('config/looks.yaml', root), 'utf8')));
for (const [source, output] of Object.entries(PLAIN)) {
  const text = `${JSON.stringify(yaml.load(await readFile(new URL(source, root), 'utf8')), null, 2)}\n`;
  const now = await readFile(new URL(output, root), 'utf8').catch(() => '');
  if (now.replaceAll('\r\n', '\n') === text) continue;
  if (check) {
    console.error(`${output} is stale: run npm run generate:config`);
    process.exit(1);
  }
  await writeFile(new URL(output, root), text);
}

const walls = ['growth', 'joint-profiles', 'ruin-config', 'stone-color', 'stone-edge-wear', 'stone-lod', 'stone-relief', 'stone-rounding', 'tops-and-shading'];
for (const script of ['generate-opening-rules.mjs', 'sync-craftsmanship.mjs', 'generate-shape-presets.mjs', ...walls.map((name) => `walls/${name}.mjs`), 'generate-version.mjs']) {
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...(check ? ['--check'] : [])], {
    cwd: fileURLToPath(root),
    stdio: 'inherit'
  });
  if (status !== 0) process.exit(status ?? 1);
}
