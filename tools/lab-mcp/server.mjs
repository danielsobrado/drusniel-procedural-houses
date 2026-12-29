#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Lab, ROOT } from './lab.mjs';
import { sheetHtml } from './sheet.mjs';

const PICTURES = join(ROOT, '.pictures');
const lab = new Lab();
const server = new McpServer({ name: 'procedural-house-lab', version: '0.1.0' });

const triple = z.array(z.number()).length(3);
const name = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/u).describe('Small letters, digits and hyphens');
const shotFields = {
  backend: z.enum(['webgpu','webgl2']).optional(),
  lighting: z.enum(['legacy','performance','balanced','high','ultra']).optional(),
  trial: z.enum(['contact','ssr','voxel','probes']).optional(),
  mode: z.enum(['house', 'village', 'walls']).optional(),
  design: z.string().optional().describe('A design from lab_options, such as house-tavern'),
  recipe: z.record(z.string(), z.unknown()).optional().describe('Laid over the design, such as {"seed": 9, "stories": 2}'),
  edits: z.record(z.string(), z.unknown()).optional().describe('Walls pulled out and extensions added, such as {"extensions": [{"id": "wing-1", "kind": "wing", "host": "structure-main", "side": "back", "at": 0, "width": 3.2, "depth": 2.8, "rise": 1.4}]}. What has no room moves or shrinks'),
  site: z.object({ biome: z.string(), height: z.number().optional(), humidity: z.number().optional(), sea: z.number().optional() }).optional().describe('The place it stands in: a biome of Azgaar (marine, hotDesert, coldDesert, savanna, grassland, tropicalSeasonal, temperateDeciduous, tropicalRainforest, temperateRainforest, taiga, tundra, glacier, wetland), metres above the sea, humidity 0 to 1, kilometres to the coast'),
  reshape: z.record(z.string(), z.number()).optional().describe('roofRise, roofOverhang, roofSweep, roofSag, age'),
  village: z.object({ people: z.string(), houses: z.number(), spacing: z.number(), props: z.number(), folk: z.number(), greenery: z.number(), hills: z.number(), seed: z.number() }).partial().optional(),
  walls: z.string().optional().describe('Walls to start from: garden, ways, courtyard, arcade, ruin'),
  time: z.string().optional().describe('A time from lab_options; it sets the sun, the fog and the lit windows'),
  scene: z.record(z.string(), z.unknown()).optional().describe('Anything of the scene: snow, wet, moss, rays, ground, sun, turn, exposure, figure'),
  camera: z.object({ from: triple, to: triple, bearing: z.number(), lift: z.number(), closer: z.number(), street: z.number() }).partial().optional()
    .describe('Metres from/to, or degrees round the whole scene (bearing 0 is the front) with closer > 1 to go nearer, or street: the height of an eye where a walk through a village begins'),
  panels: z.boolean().optional().describe('Leave the panels of the Lab in the picture'),
  inside: z.object({ room: z.number().int(), window: z.number().int(), turn: z.number(), back: z.number(), beside: z.string(), tilt: z.number(), before: z.boolean(), aside: z.number() }).partial().optional()
    .describe('Stand in a room and look at its sunniest window; turn in degrees, back in metres from the middle. beside a piece such as hearth or casks: back is the distance to it; tilt in degrees, negative looks down. before: outside the door of the room, back metres from it and aside metres to the right')
};

const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) });
const picture = (data) => ({ type: 'image', data: data.toString('base64'), mimeType: 'image/jpeg' });
const fileOf = (id) => join(PICTURES, `${id}.jpg`);

/** A path in the repository, and in nothing else. */
function inside(path) {
  const full = resolve(ROOT, path);
  if (!full.startsWith(resolve(ROOT) + sep) || !/\.jpe?g$/iu.test(full)) throw new Error('Give a .jpg path inside the repository.');
  return full;
}

async function keep(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
  return relative(ROOT, path).replaceAll(sep, '/');
}

server.registerTool('lab_options', {
  description: 'Lists designs, times of day, peoples and grounds, and what a scene starts as.',
  inputSchema: { match: z.string().optional().describe('Only designs whose name contains this') },
  annotations: { readOnlyHint: true }
}, async ({ match = '' }) => {
  const options = await lab.options();
  return { content: [text({ ...options, designs: options.designs.filter((id) => id.includes(match)) })] };
});

server.registerTool('lab_picture', {
  description: 'Pictures a house, a village or walls in the Lab with the code as it is now, and keeps the picture under a name, with a .json beside it that says how it was made. Run it again after a change, under another name, and compare with lab_sheet.',
  inputSchema: { name, ...shotFields, width: z.number().int().min(320).max(2560).default(1280), height: z.number().int().min(240).max(1600).default(800) }
}, async ({ name: id, width, height, ...shot }) => {
  const { image, report: { record, ...report }, errors } = await lab.picture(shot, { width, height });
  const kept = await keep(fileOf(id), image);
  await writeFile(join(PICTURES, `${id}.json`), `${JSON.stringify({ shot, ...report, ...record, errors }, null, 2)}\n`);
  return { content: [picture(image), text({ kept, ...report, commit: record.commit, backend: record.backend, pixels: record.pixels, ...(errors.length > 0 ? { errors } : {}) })] };
});

server.registerTool('lab_sheet', {
  description: 'Puts kept pictures together in rows: two in one row for before and after, or a collage for the README.',
  inputSchema: {
    rows: z.array(z.array(z.object({ name, label: z.string().optional() })).min(1).max(5)).min(1).max(6),
    width: z.number().int().min(640).max(2400).default(1600),
    save: z.string().optional().describe('Where to keep it, such as docs/images/v0-2-showcase.jpg')
  }
}, async ({ rows, width, save }) => {
  const path = save && inside(save);
  const read = await Promise.all(rows.map((row) => Promise.all(row.map(async ({ name: id, label }) => ({ data: await readFile(fileOf(id)), label })))));
  const sheet = await lab.draw(sheetHtml(read, width), width);
  return { content: [picture(sheet), text(path ? { kept: await keep(path, sheet) } : 'Not kept.')] };
});

server.registerTool('lab_measure', {
  description: 'Times a scene: draw calls, triangles and milliseconds a frame, with and without its shadows drawn anew. Compare runs on the same computer only, and take them twice.',
  inputSchema: { ...shotFields, frames: z.number().int().min(10).max(300).default(60) },
  annotations: { readOnlyHint: true }
}, async ({ frames, ...shot }) => ({ content: [text(await lab.measure(shot, frames))] }));

let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await lab.close().catch(() => {});
  process.exit(0);
}
process.stdin.on('close', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);

await server.connect(new StdioServerTransport());
