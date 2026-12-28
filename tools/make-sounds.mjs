// Makes the sounds of config/sounds.yaml that have no recording yet, one take each: node tools/make-sounds.mjs [--list]
// It spends ElevenLabs credits. The client, its key and the levelling are those of the world builder, which has to lie beside this repository.
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import yaml from 'js-yaml';

const builder = new URL('../../drusniel-world-builder/', import.meta.url);
const { cues } = yaml.load(readFileSync(new URL('../config/sounds.yaml', import.meta.url), 'utf8'));
const target = (id) => new URL(`../public/audio/${id}.mp3`, import.meta.url);
const missing = Object.entries(cues).filter(([id, { files }]) => !files && !existsSync(target(id)));
console.log(`To make: ${missing.map(([id]) => id).join(', ') || 'nothing'}`);
if (missing.length > 0 && !process.argv.includes('--list')) {
  const lib = (name) => import(new URL(`scripts/lib/${name}.mjs`, builder).href);
  const [{ elevenlabs }, { withAudioMeasure }, { GAIN_STEP_DB, gainMp3 }] = await Promise.all([lib('elevenlabs'), lib('audio-measure'), lib('mp3-gain')]);
  const { model, format, influence } = yaml.load(readFileSync(new URL('config/generated-sounds.yaml', builder), 'utf8'));
  const [RMS, PEAK] = [-20, -1.5];
  let credits = 0;
  await withAudioMeasure(async (measure) => {
    for (const [id, { prompt, seconds }] of missing) {
      try {
        const { data, rawResponse } = await elevenlabs.textToSoundEffects.convert({
          text: prompt, durationSeconds: seconds, loop: false, promptInfluence: influence, modelId: model, outputFormat: format
        }, { maxRetries: 2 }).withRawResponse();
        const raw = Buffer.from(await new Response(data).arrayBuffer());
        credits += Number(rawResponse.headers.get('character-cost') ?? 0);
        const before = await measure(raw);
        const { bytes } = gainMp3(raw, Math.floor(Math.min(RMS - before.rms, PEAK - before.peak) / GAIN_STEP_DB));
        await writeFile(target(id), bytes);
        const { seconds: long, rms, peak, sounding, lead } = await measure(bytes);
        console.log(id, { long, rms, peak, sounding, lead, bytes: bytes.length });
      } catch (error) {
        console.error(`${id}: ${error.statusCode ?? ''} ${String(error.message).slice(0, 300)}`);
        process.exitCode = 1;
      }
    }
  });
  console.log(`Credits: ${credits}`);
}
