import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { Lab } from './lab-mcp/lab.mjs';
import { z } from 'zod';

const size = z.coerce.number().int().positive();
const schema = z.object({
  backend: z.enum(['webgpu', 'webgl2']),
  profile: z.enum(['legacy', 'performance', 'balanced', 'high', 'ultra']),
  case: z.enum(['box', 'deck', 'inn', 'village']),
  seed: size.default(7),
  houses: size.default(40),
  width: size.default(1920),
  height: size.default(1080),
  frames: size.max(600).default(600),
  trial: z.enum(['contact', 'ssr', 'voxel', 'probes']).optional(),
  design: z.string().optional()
});
const options = Object.fromEntries(Object.keys(schema.shape).map((name) => [name, { type: 'string' }]));
const args = schema.parse(parseArgs({ options }).values);
const lab = new Lab();
const out = '.pictures/lighting/' + Date.now() + '-' + args.case;
await mkdir(out, { recursive: true });
const report = { args, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() };
const shot = { backend: args.backend, lighting: args.profile, trial: args.trial, recipe: { seed: args.seed } };
try {
  if (args.case === 'box') {
    report.control = await lab.box(shot);
    report.scope = 'CPU partition, transfer and 32-point indirect reference';
    if (!report.control.accuracy.passed) throw Error('Room reference exceeded lighting tolerances');
  } else {
    if (args.case === 'deck') Object.assign(shot, { design: args.design ?? 'grukmar-goblin-place-bog-village', time: 'night' });
    if (args.case === 'inn') Object.assign(shot, { design: args.design ?? 'zuraldi-inn-tavern', inside: { room: 0 }, time: 'morning' });
    if (args.case === 'village') Object.assign(shot, { mode: 'village', camera: { street: 1.65 }, village: { houses: args.houses, seed: args.seed } });
    const result = await lab.picture(shot, { width: args.width, height: args.height });
    await writeFile(out + '/view.jpg', result.image);
    Object.assign(report, { shot, view: result.report, errors: result.errors });
    const { backend, bake } = result.report.record;
    const stats = result.report.record.lightStats;
    if (stats.failures || result.report.record.pendingLights) throw Error('Room lighting failed or remains pending');
    if (args.case === 'inn' && bake === 'transport' && (!stats.active || !stats.published || !result.report.record.samples || result.report.record.droppedRooms.length)) throw Error('No active room transport result');
    if (result.errors.length) throw Error(result.errors.join('\n'));
    if (backend !== (args.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2')) throw Error('Requested backend unavailable');
    if (!args.trial && result.report.record.lighting.effective !== args.profile) throw Error('Requested lighting profile unavailable');
    if (!args.trial && ['balanced', 'high', 'ultra'].includes(args.profile) && bake !== 'transport') throw Error('Profile downgraded');
    if (!args.trial && args.case !== 'deck') {
      const { trace, errors } = await lab.replay(shot, args.frames);
      report.trace = trace;
      if (errors.length) throw Error(errors.join('\n'));
      const sorted = trace.map((f) => f.ms).sort((a, b) => a - b);
      report.p95IntervalMs = sorted[Math.ceil(sorted.length * 0.95) - 1];
    }
  }
} catch (error) {
  report.failure = String(error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(out + '/report.json', JSON.stringify(report, null, 2));
  console.log(out);
  await lab.close();
}
