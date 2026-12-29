import { startingPoint, type Project } from '../app/Project';
import type { UiPreferences } from '../app/UiPreferences';
import type { TabId } from '../config/labConfig';
import { escapeHtml } from '../utils/html';
import { shuffled, type ChoiceControl, type Control, type ControlGroup } from './controls';
import { icon } from './icons';
import { scrubField, ScrubFields, syncScrubField } from './ScrubFields';

export interface InspectorHost {
  lighting?: HTMLElement;
  project(): Project;
  /** Every group that applies now. */
  groups(): ControlGroup[];
  /** `commit` ends a step that can be undone. */
  change(project: Project, commit: boolean): void;
  /** Takes back every step since the last commit. */
  cancel(): void;
  say(message: string): void;
}

function choiceMarkup({ id, type, label, options }: ChoiceControl): string {
  const name = escapeHtml(label);
  if (type === 'select') {
    return `
      <label class="field choice-field" data-field="${id}"><span class="field-label">${name}</span>
        <select>${options.map((option) => `<option value="${option.id}">${escapeHtml(option.label)}</option>`).join('')}</select>
      </label>`;
  }
  const chip = (option: ChoiceControl['options'][number]): string => {
    const swatch = option.swatch === undefined ? '' : ` style="background: ${escapeHtml(option.swatch)}"`;
    return type === 'swatches'
      ? `<button class="swatch" type="button" role="radio" data-option="${option.id}"><i${swatch}></i><span>${escapeHtml(option.label)}</span></button>`
      : `<button class="chip" type="button" role="radio" data-option="${option.id}">${escapeHtml(option.label)}</button>`;
  };
  return type === 'swatches'
    ? `<div class="chip-field" data-field="${id}" role="radiogroup" aria-label="${name}"><span class="field-label">${name}</span><div class="swatch-field">${options.map(chip).join('')}</div></div>`
    : `<div class="chip-field" data-field="${id}" role="radiogroup" aria-label="${name}"><span class="field-label">${name}</span><div class="chips">${options.map(chip).join('')}</div></div>`;
}

function controlMarkup(control: Control): string {
  const name = escapeHtml(control.label);
  switch (control.type) {
    case 'range':
      return scrubField(control);
    case 'number':
      return `
        <div class="number-field">${scrubField(control)}
          <button class="icon-button" type="button" data-step="-1" data-for="${control.id}" aria-label="Previous ${name}">${icon('minus')}</button>
          <button class="icon-button" type="button" data-step="1" data-for="${control.id}" aria-label="Next ${name}">${icon('plus')}</button>
        </div>`;
    case 'toggle':
      return `<label class="field toggle-field" data-field="${control.id}"><span class="field-label">${name}</span><input class="switch" type="checkbox" role="switch"></label>`;
    default:
      return choiceMarkup(control);
  }
}

const isChanged = (project: Project, start: Project, control: Control): boolean => control.read(project) !== control.read(start);

function restored(project: Project, start: Project, control: Control): Project {
  return (control.write as (project: Project, value: unknown) => Project)(project, control.read(start));
}

/** Shows the parameters of the open tab, or those the search finds. */
export class Inspector {
  private readonly body: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly scrubs: ScrubFields;
  private groups: readonly ControlGroup[] = [];
  private controls = new Map<string, Control>();
  private layout = '';
  private tab: TabId = 'look';

  public constructor(element: HTMLElement, private readonly host: InspectorHost, private readonly preferences: UiPreferences) {
    element.innerHTML = `
      <div class="panel-tools">
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search settings" aria-label="Search settings" enterkeyhint="search"></label>
        <button class="icon-button" type="button" data-inspect="vary" aria-label="Vary the unlocked groups">${icon('shuffle')}</button>
      </div>
      <div class="panel-scroll"></div>`;
    this.body = element.querySelector('.panel-scroll') as HTMLElement;
    this.search = element.querySelector('input') as HTMLInputElement;
    this.scrubs = new ScrubFields(this.body, {
      control: (id) => {
        const control = this.controls.get(id);
        return control?.type === 'range' || control?.type === 'number' ? control : undefined;
      },
      value: (control) => control.read(host.project()),
      change: (control, value, commit) => host.change(control.write(host.project(), value), commit),
      reset: (control) => host.change(restored(host.project(), startingPoint(host.project()), control), true),
      cancel: () => host.cancel()
    });
    this.search.addEventListener('input', () => {
      this.refresh();
      this.body.scrollTop = 0;
    });
    this.body.addEventListener('change', (event) => this.handleChange(event));
    element.addEventListener('click', (event) => this.handleClick(event));
    const vary = element.querySelector('[data-inspect="vary"]') as HTMLElement;
    // Before anything is varied one sees what a lock will keep.
    for (const [name, on] of [['pointerenter', true], ['focus', true], ['pointerleave', false], ['blur', false]] as const) vary.addEventListener(name, () => element.classList.toggle('is-varying', on));
  }

  public show(tab: TabId): void {
    this.tab = tab;
    this.search.value = '';
    this.refresh();
    this.body.scrollTop = 0;
  }

  /** The group with the seed, when it is locked: then nobody may roll another one. */
  public get lockedSeed(): string | null {
    const group = this.host.groups().find(({ controls }) => controls.some(({ label }) => label === 'Seed'));
    return group && this.preferences.locked.has(group.id) ? group.label : null;
  }

  /** Lights up what a lock kept, for as long as it takes to see it. */
  public showLocks(): void {
    this.body.classList.remove('has-kept');
    void this.body.offsetWidth;
    this.body.classList.add('has-kept');
  }

  /** Gives a running drag up. False when there is none. */
  public cancel(): boolean {
    return this.scrubs.cancel();
  }

  public render(): void {
    if (this.scrubs.active) this.sync();
    else this.refresh();
  }

  private get query(): string {
    return this.search.value.trim().toLowerCase();
  }

  private visibleGroups(): ControlGroup[] {
    const groups = this.host.groups();
    const { query } = this;
    if (query === '') return groups.filter(({ tab }) => tab === this.tab);
    const matches = (text: string): boolean => text.toLowerCase().includes(query);
    return groups
      .map((group) => (matches(group.label) ? group : { ...group, controls: group.controls.filter(({ label, words = '' }) => matches(`${label} ${words}`)) }))
      .filter(({ controls }) => controls.length > 0);
  }

  private refresh(): void {
    this.groups = this.visibleGroups();
    this.controls = new Map(this.groups.flatMap(({ controls }) => controls.map((control) => [control.id, control] as const)));
    const showLighting = this.host.lighting && (this.query ? 'lighting quality bounce shadows reflections probes ambient occlusion voxel gi'.includes(this.query) : this.tab === 'light');
    const layout = String(showLighting) + JSON.stringify(this.groups.map(({ id, note, controls }) => [id, note, controls.map((control) => [control.id, control.label, 'options' in control ? control.options.map((option) => option.id) : 0])]));
    if (layout !== this.layout) {
      this.layout = layout;
      this.body.innerHTML = this.groups.length > 0
        ? this.groups.map((group) => this.groupMarkup(group)).join('')
        : `<p class="empty-state">${this.query === '' ? 'Nothing to set here for this design.' : `No setting is called “${escapeHtml(this.query)}”.<br>Try “moss”, “roof” or “sun”.`}</p>`;
      if (showLighting && this.host.lighting) {
        if (!this.groups.length) this.body.replaceChildren();
        this.body.prepend(this.host.lighting);
      }
    }
    this.sync();
  }

  private groupMarkup({ id, label, note, controls }: ControlGroup): string {
    const name = escapeHtml(label);
    const lockable = controls.some((control) => control.fixed !== true && control.type !== 'toggle');
    return `
      <section class="group" data-group="${id}">
        <header class="group-heading">
          <button class="group-title" type="button" data-inspect="fold">${icon('chevron')}<span>${name}</span><i class="changed-mark" title="Changed from the preset"></i></button>
          <button class="icon-button" type="button" data-inspect="reset" title="Back to the preset" aria-label="Reset ${name}">${icon('reset')}</button>
          ${lockable ? `<button class="icon-button" type="button" data-inspect="lock" title="Keep this group when varying" aria-label="Lock ${name}">${icon('unlock')}</button>` : ''}
        </header>
        <div class="group-body">${note === undefined ? '' : `<p class="group-note">${escapeHtml(note)}</p>`}${controls.map(controlMarkup).join('')}</div>
      </section>`;
  }

  /** Brings every shown control in step with the project. */
  private sync(): void {
    const project = this.host.project();
    const start = startingPoint(project);
    for (const { id, folded = false, controls } of this.groups) {
      const section = this.body.querySelector<HTMLElement>(`[data-group="${id}"]`);
      if (!section) continue;
      const open = this.query !== '' || this.preferences.folded.has(id) === folded;
      const locked = this.preferences.locked.has(id);
      section.classList.toggle('is-open', open);
      section.classList.toggle('is-locked', locked);
      section.classList.toggle('is-changed', controls.some((control) => isChanged(project, start, control)));
      section.querySelector('[data-inspect="fold"]')?.setAttribute('aria-expanded', String(open));
      const lock = section.querySelector('[data-inspect="lock"]');
      if (lock && lock.getAttribute('aria-pressed') !== String(locked)) {
        lock.setAttribute('aria-pressed', String(locked));
        lock.innerHTML = icon(locked ? 'lock' : 'unlock');
      }
      for (const control of controls) this.syncControl(section, control, project, start);
    }
  }

  private syncControl(section: HTMLElement, control: Control, project: Project, start: Project): void {
    const field = section.querySelector<HTMLElement>(`[data-field="${control.id}"]`);
    if (!field) return;
    if (control.type === 'range' || control.type === 'number') {
      syncScrubField(field, control, control.read(project), control.read(start));
      return;
    }
    field.classList.toggle('is-changed', isChanged(project, start, control));
    if (control.type === 'toggle') {
      (field.querySelector('input') as HTMLInputElement).checked = control.read(project);
    } else if (control.type === 'select') {
      (field.querySelector('select') as HTMLSelectElement).value = control.read(project);
    } else {
      const value = control.read(project);
      for (const button of field.querySelectorAll<HTMLElement>('[data-option]')) button.setAttribute('aria-checked', String(button.dataset.option === value));
    }
  }

  private handleChange(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    const control = this.controls.get(target.closest<HTMLElement>('[data-field]')?.dataset.field ?? '');
    if (control?.type === 'toggle') this.host.change(control.write(this.host.project(), (target as HTMLInputElement).checked), true);
    else if (control?.type === 'select') this.host.change(control.write(this.host.project(), target.value), true);
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;
    const project = this.host.project();
    const option = target.closest<HTMLElement>('[data-option]')?.dataset.option;
    if (option !== undefined) {
      const control = this.controls.get(target.closest<HTMLElement>('[data-field]')?.dataset.field ?? '');
      if (control?.type === 'chips' || control?.type === 'swatches') this.host.change(control.write(project, option), true);
      return;
    }
    const step = target.closest<HTMLElement>('[data-step]');
    if (step) {
      const control = this.controls.get(step.dataset.for ?? '');
      if (control?.type === 'number') {
        const { min, max } = control.range;
        this.host.change(control.write(project, Math.min(max, Math.max(min, control.read(project) + Number(step.dataset.step)))), true);
      }
      return;
    }
    const action = target.closest<HTMLElement>('[data-inspect]')?.dataset.inspect;
    if (action === 'vary') {
      const { project: next, varied, kept } = shuffled(project, this.groups, this.preferences.locked, Math.random);
      if (kept.length > 0) this.showLocks();
      if (varied.length > 0) this.host.change(next, true);
      if (varied.length === 0) this.host.say(kept.length > 0 ? `Locked: ${kept.join(', ')}. Open a lock to vary it.` : 'There is nothing to vary here.');
      else if (kept.length > 0) this.host.say(`Varied ${varied.join(', ')}. Kept ${kept.join(', ')}: locked.`);
      return;
    }
    const id = target.closest<HTMLElement>('[data-group]')?.dataset.group;
    const group = this.groups.find((entry) => entry.id === id);
    if (!group || !action) return;
    if (action === 'reset') {
      const start = startingPoint(project);
      this.host.change(group.controls.reduce((next, control) => restored(next, start, control), project), true);
    } else {
      this.preferences.flip(action === 'lock' ? 'locked' : 'folded', group.id);
      this.sync();
    }
  }
}
