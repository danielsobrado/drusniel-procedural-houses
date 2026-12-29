import { controlled, isProfile, profiles, type Profile } from '../engine/lighting/LightingPolicy';
import type { LabStage } from '../engine/LabStage';

const details: Record<Profile, string> = {
  legacy: 'Original lighting. Fastest room preparation.',
  performance: 'Checks windows, firelight and raised surfaces for obstructions.',
  balanced: 'Adds coloured bounce in furnished rooms. The first visit can take longer.',
  high: 'Adds half-resolution contact shading to Balanced.',
  ultra: 'Full-resolution contact shading for detailed stills.'
};

export function lightingSettings(stage: LabStage, choose: (profile: Profile) => void, preview: (mode: string) => Promise<void>) {
  const section = document.createElement('section');
  section.className = 'group is-open';
  section.innerHTML = `
    <div class="group-body">
      <label class="field choice-field"><span class="field-label">Lighting quality</span>
        <select aria-label="Lighting quality"></select>
      </label>
      <p class="group-note" role="status"></p>
      <p class="group-note" data-description></p>
      <details>
        <summary>Lighting diagnostics</summary>
        <p class="group-note" data-stats></p>
        <div data-experiments>
          <label class="field choice-field"><span class="field-label">Test image</span>
            <select aria-label="Lighting test image">
              <option value="contact">Contact shade</option>
              <option value="ssr">Reflections only</option>
              <option value="probes">Probe grid</option>
              <option value="voxel">Voxel GI</option>
            </select>
          </label>
          <button class="chip" type="button">Save test image</button>
        </div>
      </details>
    </div>`;
  const quality = section.querySelector('select')!;
  const trial = section.querySelectorAll('select')[1]!;
  const save = section.querySelector('button')!;
  for (const id of profiles) quality.add(new Option(id[0]!.toUpperCase() + id.slice(1), id));
  quality.disabled = controlled;
  quality.onchange = () => {
    if (isProfile(quality.value)) choose(quality.value);
  };
  const sync = () => {
    const { requested, effective, reason } = stage.display.state;
    const { backend } = stage.drawnWith;
    quality.value = requested;
    const active = stage.display.loading ? 'Preparing…' : effective;
    section.querySelector('[role=status]')!.textContent = [backend, active, reason, controlled ? 'Developer override' : '']
      .filter(Boolean)
      .join(' · ');
    section.querySelector('[data-description]')!.textContent = details[effective];
    section.querySelector<HTMLElement>('[data-experiments]')!.hidden = backend !== 'WebGPU';
    const { active: rooms, published, failures, bytes } = stage.lightStats;
    section.querySelector('[data-stats]')!.textContent =
      `${rooms} bindings · ${stage.lightJobs.size} pending · ${published} updates · ${Math.ceil(bytes / 1024)} KiB staging · ${failures} failures`;
  };
  section.querySelector('details')!.ontoggle = sync;
  save.onclick = async () => {
    save.disabled = quality.disabled = true;
    save.textContent = 'Rendering…';
    try {
      await preview(trial.value);
    } finally {
      quality.disabled = controlled;
      save.disabled = false;
      save.textContent = 'Save test image';
    }
  };
  stage.display.changed = sync;
  sync();
  return section;
}
