/**
 * Writes houses as GLB files and tells what is in them: node tools/lab-mcp/glb.mjs <folder> <design>[:level][:plain][:family=preset]...
 * Fails when a textured one lacks a map that a roof, timber, plaster or stone must have.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Lab } from './lab.mjs';

const MUST = new Set(['stone', 'mortar', 'wood', 'roof']);
const [folder, ...wanted] = process.argv.slice(2);
if (!folder || wanted.length === 0) throw new Error('Say where to and which designs.');
await mkdir(folder, { recursive: true });
const lab = new Lab();
try {
  for (const each of wanted) {
    const [design, ...how] = each.split(':');
    const textures = !how.includes('plain');
    const level = how.find((word) => word !== 'plain' && !word.includes('=')) ?? 'near';
    const materials = Object.fromEntries(how.filter((word) => word.includes('=')).map((word) => word.split('=')));
    const file = await lab.model({ design, level, textures, materials });
    const path = join(folder, `${each.replaceAll(/[:=]/gu, '-')}.glb`);
    await writeFile(path, file);
    const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
    const maps = json.materials.map(({ name, pbrMetallicRoughness: pbr = {}, normalTexture, occlusionTexture }) => {
      const on = Object.entries({ colour: pbr.baseColorTexture, gloss: pbr.metallicRoughnessTexture, relief: normalTexture, shade: occlusionTexture }).filter(([, map]) => map);
      for (const [kind, { index }] of on) if (!json.images[json.textures[index]?.source]) throw new Error(`${each}: ${name} names a ${kind} picture that is not in the file.`);
      if (textures && MUST.has(name) && !on.some(([kind]) => kind === 'relief')) throw new Error(`${each}: ${name} has no relief.`);
      return `${name}: ${on.map(([kind]) => kind).join(' ') || 'plain'}`;
    });
    console.log(`${path} ${(file.length / 1e6).toFixed(1)} MB, ${json.images?.length ?? 0} pictures; ${maps.join(', ')}; uses ${json.extensionsUsed ?? 'no extension'}`);
  }
} finally {
  await lab.close();
}
