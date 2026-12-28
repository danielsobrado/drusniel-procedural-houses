import type { HouseRecipe } from '../library/index';
import { allOf, titleOf, type PaintScope, type Surface } from '../app/surfaces';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';
import { restOn } from './restOn';
import { materialOptions } from './materialOptions';

export interface PaintBarHost {
  /** Null gives back what it had by itself. */
  pick(scope: PaintScope, material: string | null): void;
  /** Shows the house with a material without deciding for it. `undefined` puts the old one back. */
  attempt(scope: PaintScope, material: string | null | undefined): void;
  close(): void;
}

export interface PaintBarView {
  readonly surface: Surface | null;
  readonly recipe: HouseRecipe;
  /** The surface has a material of its own, given by hand. */
  readonly painted: boolean;
}

/** Milliseconds a pointer rests on a swatch before its material is tried on. */
const REST = 140;

/** Below the stage while painting: names the surface, says where its material comes from and offers others. */
export class PaintBar {
  private readonly bar = document.createElement('section');
  private scope: PaintScope = 'face';
  private view: PaintBarView | null = null;
  /** The swatch that is tried on. */
  private tried: string | null = null;
  private readonly resting: { stop(): void };
  /** The bar itself moves the focus. */
  private refocusing = false;

  public constructor(parent: HTMLElement, private readonly host: PaintBarHost) {
    this.bar.className = 'paint-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Paint');
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { material, scope, close } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      this.takeOff();
      if (material !== undefined) host.pick(this.scope, material || null);
      else if (scope !== undefined) {
        this.scope = scope as PaintScope;
        if (this.view) this.show(this.view);
      } else if (close !== undefined) host.close();
    });
    const swatch = ({ target }: Event): string | undefined => (target as HTMLElement).closest<HTMLElement>('[data-material]')?.dataset.material;
    // A finger has no hover: a tap paints at once, and undo takes it back.
    this.resting = restOn(this.bar, swatch, (material) => this.rest(material), REST);
    this.bar.addEventListener('focusin', (event) => { if (!this.refocusing && (event.target as HTMLElement).matches(':focus-visible')) this.rest(swatch(event)); });
    this.bar.addEventListener('focusout', ({ relatedTarget }) => { if (!this.refocusing && !this.bar.contains(relatedTarget as Node | null)) this.takeOff(); });
  }

  /** What a colour or a material is given to. */
  public get reach(): PaintScope {
    return this.scope;
  }

  /** Pixels of the stage's foot that it covers. */
  public get covers(): number {
    return this.bar.hidden ? 0 : (this.bar.parentElement?.clientHeight ?? 0) - this.bar.offsetTop;
  }

  /** Puts the material back that the house had before one was tried on. */
  public takeOff(): void {
    this.resting.stop();
    if (this.tried === null) return;
    this.tried = null;
    this.host.attempt(this.scope, undefined);
  }

  private rest(material: string | undefined): void {
    if (material === this.tried) return;
    this.takeOff();
    if (material === undefined || !this.view?.surface) return;
    this.tried = material;
    this.host.attempt(this.scope, material || null);
    const name = [...this.bar.querySelectorAll<HTMLElement>('[data-material]')].find(({ dataset }) => dataset.material === material)?.textContent ?? '';
    (this.bar.querySelector('header p span') as HTMLElement).textContent = `${name} · tried on, tap to keep it`;
  }

  public close(): void {
    this.takeOff();
    this.bar.hidden = true;
    this.view = null;
    this.scope = 'face';
  }

  public show(view: PaintBarView): void {
    // The swatch under the pointer must stay the same element until it is pressed.
    if (this.tried !== null) return;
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
    this.refocusing = true;
    const [name, value] = (['material', 'scope'] as const).map((key) => [key, held[key]] as const).find(([, entry]) => entry !== undefined) ?? [];
    if (name) this.bar.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(value as string)}"]`)?.focus();
    this.refocusing = false;
  }
}
