import type { HouseRecipe } from '../library/index';
import { allOf, titleOf, type PaintScope, type Surface } from '../app/surfaces';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';
import { materialOptions } from './materialOptions';

export interface PaintBarHost {
  /** Null gives back what it had by itself. */
  pick(scope: PaintScope, material: string | null): void;
  close(): void;
}

export interface PaintBarView {
  readonly surface: Surface | null;
  readonly recipe: HouseRecipe;
  /** The surface has a material of its own, given by hand. */
  readonly painted: boolean;
}

/** Below the stage while painting: names the surface, says where its material comes from and offers others. */
export class PaintBar {
  private readonly bar = document.createElement('section');
  private scope: PaintScope = 'face';
  private view: PaintBarView | null = null;

  public constructor(parent: HTMLElement, host: PaintBarHost) {
    this.bar.className = 'paint-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Paint');
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { material, scope, close } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      if (material !== undefined) host.pick(this.scope, material || null);
      else if (scope !== undefined) {
        this.scope = scope as PaintScope;
        if (this.view) this.show(this.view);
      } else if (close !== undefined) host.close();
    });
  }

  public close(): void {
    this.bar.hidden = true;
    this.view = null;
    this.scope = 'face';
  }

  public show(view: PaintBarView): void {
    const { surface, recipe, painted } = view;
    const same = surface?.id === this.view?.surface?.id;
    const scroll = this.bar.querySelector('.paint-materials')?.scrollLeft ?? 0;
    const held = this.bar.contains(document.activeElement) ? { ...(document.activeElement as HTMLElement).dataset } : null;
    this.view = view;
    this.bar.hidden = false;
    const options = surface ? materialOptions(surface.family, recipe) : [];
    const chip = (id: string, label: string, swatch: string, chosen: boolean): string =>
      `<button class="swatch" type="button" data-material="${escapeHtml(id)}" aria-checked="${chosen}" role="radio"><i style="background: ${escapeHtml(swatch)}"></i><span>${escapeHtml(label)}</span></button>`;
    const scope = (id: PaintScope, label: string): string => `<button type="button" data-scope="${id}" aria-pressed="${this.scope === id}">${label}</button>`;
    const material = options.find(({ id }) => id === surface?.preset)?.label;
    const state = !surface ? 'Tap a wall, roof or beam' : `${material ? `${material} · ` : ''}${painted ? 'its own' : 'as designed or as its kind'}`;
    this.bar.innerHTML = `
      <header><p role="status"><strong>${surface ? escapeHtml(titleOf(surface)) : 'Paint'}</strong> <span>${escapeHtml(state)}</span></p>
        ${surface ? `<div class="segmented" role="group" aria-label="What is painted">${scope('face', 'This one')}${scope('all', allOf(surface.family))}</div>` : ''}
        <button class="icon-button" type="button" data-close aria-label="Stop painting">${icon('close')}</button></header>
      ${surface ? `<div class="paint-materials" role="radiogroup" aria-label="Materials">${chip('', this.scope === 'face' ? 'Its old one' : 'As designed', 'var(--raised-strong)', false)}${options.map(({ id, label, swatch }) => chip(id, label, swatch ?? '', id === surface.preset)).join('')}</div>` : ''}`;
    if (same) this.bar.querySelector('.paint-materials')?.scrollTo(scroll, 0);
    if (!held) return;
    const [name, value] = (['material', 'scope'] as const).map((key) => [key, held[key]] as const).find(([, entry]) => entry !== undefined) ?? [];
    if (name) this.bar.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(value as string)}"]`)?.focus();
  }
}
