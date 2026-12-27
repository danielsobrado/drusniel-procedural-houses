import type { HouseLevel, HouseMesh } from '../library/index';
import type { ExportGlbOptions } from '../library/three/index';
import { icon } from './icons';

const LEVELS: readonly { readonly id: HouseLevel; readonly label: string; readonly note: string }[] = [
  { id: 'near', label: 'Near', note: 'Everything, to walk up to' },
  { id: 'middle', label: 'Middle', note: 'Plain blocks, no ivy' },
  { id: 'far', label: 'Far', note: 'The body alone' }
];

const SURFACES = [
  { id: 'plain', label: 'Plain colours', note: 'Baked shade and no pictures: a small file' },
  { id: 'textured', label: 'Textured', note: 'Colour, relief, gloss and shade as maps, in the house\'s own palette' }
] as const;

/** Asks which level of detail to export and tells how heavy each is. */
export class ExportDialog {
  private readonly dialog = document.createElement('dialog');
  private level: HouseLevel = 'near';
  private textures = false;
  private going: AbortController | null = null;

  public constructor(parent: HTMLElement, onExport: (level: HouseLevel, options: ExportGlbOptions) => Promise<void>) {
    this.dialog.className = 'dialog export-dialog';
    this.dialog.setAttribute('aria-label', 'Export 3D model');
    parent.append(this.dialog);
    // Closing it calls the export off.
    this.dialog.addEventListener('close', () => this.going?.abort());
    this.dialog.addEventListener('click', ({ target }) => {
      const element = target as HTMLElement;
      if (element === this.dialog || element.closest('[data-close]')) this.dialog.close();
      const button = element.closest<HTMLButtonElement>('[data-export]');
      if (!button) return;
      button.disabled = true;
      const going = this.going = new AbortController();
      void onExport(this.level, { textures: this.textures, signal: going.signal }).finally(() => {
        button.disabled = false;
        if (this.going !== going) return;
        this.going = null;
        this.dialog.close();
      });
    });
    this.dialog.addEventListener('change', ({ target }) => {
      const { name, value } = target as HTMLInputElement;
      if (name === 'surface') this.textures = value === 'textured';
      else this.level = value as HouseLevel;
    });
  }

  /** A village is no model of its own: says so, and offers what there is. */
  public explain(): void {
    this.dialog.innerHTML = `
      <header><h2>Take the village with you</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">
        <p>A 3D model holds one house or a set of walls. A village has dozens of houses, people and land that a game draws in its own way, so there is no model of it.</p>
        <p class="group-note">Save the project to open this village again. For a model of one of its houses, pick the design in the library and export it.</p>
        <button class="button is-primary" type="button" data-command="save" data-close>${icon('save')}<span>Save project</span></button>
      </div>`;
    this.dialog.showModal();
  }

  public async open(build: () => Promise<readonly HouseMesh[]>): Promise<void> {
    this.draw(null);
    this.dialog.showModal();
    try {
      this.draw(await build());
    } catch (error) {
      this.dialog.close();
      throw error;
    }
  }

  private draw(meshes: readonly HouseMesh[] | null): void {
    this.dialog.innerHTML = `
      <header><h2>Export 3D model</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">
        <h3>Level of detail</h3>
        <div class="export-levels">${LEVELS.map(({ id, label, note }) => {
          const stats = meshes?.find(({ level }) => level === id)?.stats;
          return `<label class="export-level"><input type="radio" name="level" value="${id}" ${id === this.level ? 'checked' : ''}>
            <span>${label}<small>${note}</small></span>
            <output>${stats ? `${stats.triangles.toLocaleString('en')} triangles<small>${(stats.bytes / 1e6).toFixed(1)} MB in memory</small>` : 'Building…'}</output></label>`;
        }).join('')}</div>
        <h3>Surface</h3>
        <div class="export-levels">${SURFACES.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="surface" value="${id}" ${(id === 'textured') === this.textures ? 'checked' : ''}>
            <span>${label}<small>${note}</small></span></label>`).join('')}</div>
        <p class="group-note">Moss, rain, snow, sunbeams and the time of day are drawn by the library and stay behind. The recipe travels inside the file.</p>
        <button class="button is-primary" type="button" data-export ${meshes ? '' : 'disabled'}>${icon('cube')}<span>Export GLB</span></button>
      </div>`;
  }
}
