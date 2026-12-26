/** Compiles everything under config/ that the code reads. `--check` fails when a result is stale. */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const output = new URL('src/config/lab.generated.json', root);

const text = `${JSON.stringify(yaml.load(await readFile(new URL('config/lab.yaml', root), 'utf8')), null, 2)}\n`;
if (!check) await writeFile(output, text);
else if ((await readFile(output, 'utf8')).replaceAll('\r\n', '\n') !== text) {
  console.error('src/config/lab.generated.json is stale: run npm run generate:config');
  process.exit(1);
}

const walls = ['growth', 'joint-profiles', 'ruin-config', 'stone-color', 'stone-edge-wear', 'stone-lod', 'stone-relief', 'stone-rounding', 'tops-and-shading'];
for (const script of ['generate-opening-rules.mjs', 'sync-craftsmanship.mjs', 'generate-shape-presets.mjs', ...walls.map((name) => `walls/${name}.mjs`), 'generate-version.mjs']) {
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...(check ? ['--check'] : [])], {
    cwd: fileURLToPath(root),
    stdio: 'inherit'
  });
  if (status !== 0) process.exit(status ?? 1);
}
