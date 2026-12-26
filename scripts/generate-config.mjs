/** Compiles everything under config/ that the code reads. `--check` fails when a result is stale. */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);

/** Files that are only read as they are written. */
const PLAIN = {
  'config/lab.yaml': 'src/config/lab.generated.json',
  'config/interiors.yaml': 'src/library/interior/interiors.generated.json'
};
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
