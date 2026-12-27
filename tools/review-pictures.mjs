import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Lab, ROOT } from './lab-mcp/lab.mjs';

/**
 * The same scenes from the same places for every version, to be looked at side by side:
 * node tools/review-pictures.mjs docs/review/2026-12-27 [only this name]...
 * A .json beside each says how it was made. The pictures of the tools come from the check-*.mjs scripts.
 */
const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error('Say which folder the pictures go to.');
const winter = { snow: 0.8, flakes: 0.5 };
const SHOTS = {
  'look-cottage-morning': { design: 'house-cottage', time: 'morning' },
  'look-cottage-close': { design: 'house-cottage', time: 'morning', camera: { bearing: 20, lift: 8, closer: 2.6 } },
  'look-frostgard-sunset': { design: 'frostgard-inn-tavern', time: 'sunset', scene: winter },
  'look-frostgard-room': { design: 'frostgard-inn-tavern', time: 'noon', inside: {} },
  'look-zuraldi-wet': { design: 'zuraldi-inn-tavern', time: 'overcast', scene: { wet: 0.8 } },
  'look-zuraldi-room': { design: 'zuraldi-inn-tavern', time: 'morning', inside: {} },
  'look-grukmar-morning': { design: 'grukmar-goblin-inn-tavern', time: 'morning', scene: { wet: 0.5 } },
  'look-grukmar-room': { design: 'grukmar-goblin-inn-tavern', time: 'morning', inside: {} },
  'walls-ways': { walls: 'ways', time: 'morning', camera: { from: [5.5, 3.6, 20], to: [0.8, 1.7, 8.9] } },
  'walls-low-gap': { walls: 'ways', time: 'morning', camera: { from: [-18, 3.4, 8.5], to: [-9.6, 1.1, 0.8] } },
  'walls-ways-whole': { walls: 'ways', time: 'morning' },
  'walls-courtyard': { walls: 'courtyard', time: 'morning' },
  'village-frostgard-sunset': { mode: 'village', village: { people: 'frostgard' }, time: 'sunset', scene: winter },
  'village-frostgard-street': { mode: 'village', village: { people: 'frostgard' }, time: 'night', scene: winter, camera: { street: 1.65 } },
  'village-zuraldi-street': { mode: 'village', village: { people: 'zuraldi' }, time: 'morning', camera: { street: 1.65 } }
};
const REGIONS = {
  'village-wyrmreach': { mode: 'village', village: { people: 'wyrmreach' }, time: 'sunset', camera: { street: 1.65 } },
  'village-contia': { mode: 'village', village: { people: 'contia' }, time: 'morning', camera: { street: 1.65 } },
  'village-frostgard-glacier': { mode: 'village', village: { people: 'frostgard' }, site: { biome: 'glacier' }, time: 'morning' },
  'village-contia-desert': { mode: 'village', village: { people: 'contia' }, site: { biome: 'hotDesert' }, time: 'morning' },
  'village-zuraldi-wetland': { mode: 'village', village: { people: 'zuraldi' }, site: { biome: 'wetland' }, time: 'overcast' },
  'look-goblin-post': { design: 'grukmar-goblin-post-watch', time: 'morning' }
};
Object.assign(SHOTS, REGIONS);
const target = join(ROOT, folder);
await mkdir(target, { recursive: true });
const lab = new Lab();
try {
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (only.length > 0 && !only.includes(name)) continue;
    const start = performance.now();
    const { image, report: { record, triangles, drawCalls }, errors } = await lab.picture(shot, { width: 1280, height: 800 });
    await writeFile(join(target, `${name}.jpg`), image);
    await writeFile(join(target, `${name}.json`), `${JSON.stringify({ shot, triangles, drawCalls, ...record, ...(errors.length > 0 ? { errors } : {}) }, null, 2)}\n`);
    console.log(`${name} ${Math.round(image.length / 1024)} kB, ${Math.round(performance.now() - start)} ms, ${record.commit}${errors.length > 0 ? ` ${errors.join(' ')}` : ''}`);
  }
} finally {
  await lab.close();
}
