import type { HousePart, HouseRecipe } from '../library/index';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';
import { materialOptions } from './materialOptions';

type Region = NonNullable<HousePart['region']>;

/** Below the stage while painting: names the part that was tapped and offers materials for it. */
export class PaintBar {
  private readonly bar = document.createElement('section');
  private region: Region | null = null;

  public constructor(parent: HTMLElement, onPick: (region: Region, material: string | null) => void, onClose: () => void) {
    this.bar.className = 'paint-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Paint');
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const button = (target as HTMLElement).closest<HTMLElement>('button');
      if (button?.dataset.material !== undefined && this.region) onPick(this.region, button.dataset.material || null);
      else if (button?.dataset.close !== undefined) onClose();
    });
  }

  public open(): void {
    this.bar.hidden = false;
    this.show(null, null);
  }

  public close(): void {
    this.bar.hidden = true;
    this.region = null;
  }

  public show(region: Region | null, recipe: HouseRecipe | null): void {
    const same = region?.id === this.region?.id;
    const scroll = this.bar.querySelector('.paint-materials')?.scrollLeft ?? 0;
    this.region = region;
    const chosen = region && recipe ? recipe.materialAreaOverrides[region.id] ?? '' : '';
    const chip = (id: string, label: string, swatch: string): string =>
      `<button class="swatch" type="button" data-material="${id}" aria-checked="${id === chosen}" role="radio"><i style="background: ${escapeHtml(swatch)}"></i><span>${escapeHtml(label)}</span></button>`;
    this.bar.innerHTML = `
      <header><p><strong>${region ? escapeHtml(region.label) : 'Paint'}</strong> <span>${region ? 'Pick a material for it' : 'Tap a wall, roof or beam'}</span></p>
        <button class="icon-button" type="button" data-close aria-label="Stop painting">${icon('close')}</button></header>
      ${region && recipe ? `<div class="paint-materials" role="radiogroup" aria-label="Materials">${chip('', 'As designed', 'var(--raised-strong)')}${materialOptions(region.family, recipe).map(({ id, label, swatch }) => chip(id, label, swatch ?? '')).join('')}</div>` : ''}`;
    if (same) this.bar.querySelector('.paint-materials')?.scrollTo(scroll, 0);
  }
}
