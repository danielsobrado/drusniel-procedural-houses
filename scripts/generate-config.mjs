/** Compiles everything under config/ that the code reads. `--check` fails when a result is stale. */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import yaml from 'js-yaml';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);

/** Files that are only read as they are written. */
const positive = z.number().positive();
const count = z.int().positive();
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const policies = {
  'config/lab.yaml': z.object({
    approach: z.strictObject({ width: positive, length: count, straight: positive, curve: positive, bend: z.number() }),
    woodland: z.strictObject({
      seed: z.int(), referenceReach: positive,
      layers: z.array(z.strictObject({
        segments: count.min(3), radius: positive, depth: positive, height: positive,
        crowns: positive, shade: hex, sun: hex
      }).refine(layer => layer.radius > layer.depth + 6)).min(1)
    }).refine(({ layers }) => layers.reduce((sum, layer) => sum + layer.segments * 4, 0) < 8000)
  }),
  'config/craftsmanship.yaml': z.object({
    settlement: z.strictObject({
      enabled: z.boolean(), minimumCopies: count, gridSteps: count.min(8).max(128), minStepM: positive, maxStepM: positive,
      pixelBudget: positive, maxBytes: count, minimumTriangles: count, maxRatio: positive.max(1)
    }).refine(v => v.minStepM <= v.maxStepM),
    crowd: z.strictObject({ gpuMinimum: count, indirect: z.boolean() }),
    projection: z.strictObject({
      referenceHeight: count, errorPixels: positive, middleError: positive, farError: positive, shellError: positive,
      hysteresis: z.number().min(0).max(0.4), minimumSize: positive
    }).refine(v => v.middleError < v.farError && v.farError < v.shellError),
    bake: z.strictObject({
      enabled: z.boolean(), resolution: z.literal([64,128,256]), tileColumns: count.max(8), tileRows: count.max(8),
      logLength: positive, logDepth: positive.max(0.2), tileDepth: positive.max(0.1)
    }),
    distance: z.strictObject({
      straightStep: positive, archStep: positive, archMinPairs: count.min(2).max(12),
      maxPairs: count.max(24), logSides: count.min(3).max(7), roofRings: count.min(5).max(10),
      course: positive.min(0.15), lip: positive.max(0.15), relief: positive.max(0.06)
    }).refine(v => v.archMinPairs <= v.maxPairs),
    courses: z.strictObject({
      width: positive.min(0.1), exposure: positive.min(0.1), perRoof: count, perHouse: count, maxScale: positive.min(1).max(6)
    }),
    character: z.strictObject({
      stoneEdgeStep: positive.min(0.06).max(0.18),
      jointDrift: positive.max(0.025), pantryChance: z.number().min(0).max(1), homeChance: z.number().min(0).max(1),
      fruit: z.array(z.array(z.number().min(0).max(1)).length(3)).min(1),
      ridgeMin: positive, finialHeight: positive.max(1), finialGauge: positive.max(0.1),
      hornReach: positive.max(1), settle: positive.max(0.1),
      repairWidth: positive, repairRows: count, repairGain: positive.max(0.5),
      harvestWidth: positive, harvestDrop: positive.max(0.5), kitchenTrades: z.array(z.string().min(1)),
      skyTint: z.array(positive.max(2)).length(3), earthTint: z.array(positive.max(2)).length(3),
      nightTint: z.array(positive.max(2)).length(3), roomFloor: positive.max(1)
    }),
    planter: z.strictObject({
      flowers: z.array(z.array(z.number().min(0).max(1)).length(3)).min(1), spacing: positive,
      trailLength: positive, leafSize: positive, petalReach: positive, maxPlants: count.min(4).max(24)
    })
  }),
  'config/lighting.yaml': z.strictObject({
    profile: z.enum(['legacy','performance','balanced','high','ultra']),
    publishMs: positive, transitionMs: positive, dragHz: positive, casterRangeM: positive, lampSpread: z.number().min(0).lt(1), lampFloor: z.number().min(0).max(1), solveBatch: count, settleFrames: count, stableFrames: count,
    scales: z.array(positive.max(1)).min(1), poolDepth: count.max(6), poolEdgeM: positive, poolToleranceM: positive, poolTriangles: count, voxelResolution: z.literal([64,96,128]), maxTrialMiB: positive
  }).refine(p => p.stableFrames <= p.settleFrames &&
    p.scales[0] === 1 && p.scales.every((v,i) => !i || v < p.scales[i-1])),
  'config/room-transport.yaml': z.strictObject({
    probes: z.strictObject({ enabled: z.boolean(), directionality: z.number().min(0).max(1), secondaryBounce: z.number().min(0).max(1) }),
    schema: count, epsilonM: positive, cellM: positive, retryCellM: positive, retryPlaneM: positive, maxSamples: count.max(65535),
    maxNormalDegrees: positive.max(90), rays: count.max(256), maxLinks: count, rangeM: positive, glassTransmission: z.number().min(0).max(1)
  }).refine(p => p.retryCellM >= p.cellM && p.maxLinks <= p.rays)
};
for (const [path, schema] of Object.entries(policies)) schema.parse(yaml.load(await readFile(new URL(path, root), 'utf8')));
const PLAIN = {
  'config/lighting.yaml': 'src/config/lighting.generated.json',
  'config/room-transport.yaml': 'src/library/interior/roomTransport.generated.json',
  'config/assembly.yaml': 'src/library/three/assembly.generated.json',
  'config/extensions.yaml': 'src/library/extend/extensions.generated.json',
  'config/lab.yaml': 'src/config/lab.generated.json',
  'config/interiors.yaml': 'src/library/interior/interiors.generated.json',
  'config/looks.yaml': 'src/library/three/looks.generated.json',
  'config/sites.yaml': 'src/kernel/workshop/shapes/config/sites.generated.json',
  'config/sounds.yaml': 'src/audio/sounds.generated.json'
};
/** What a value of a look may be. */
const LOOK_LIMITS = { calm: [0, 1], relief: [0, 2], fine: [0, 2], chroma: [0, 2], timber: [0.5, 2], traces: [0, 3], amber: [0, 1], heraldry: [0, 1] };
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
