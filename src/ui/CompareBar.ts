import type { Difference } from '../app/compare';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';

export type Side = 'a' | 'b';

export interface CompareHost {
  show(side: Side): void;
  /** Gives the version on stage the shape or the materials of the other one. */
  take(what: 'shape' | 'materials'): void;
  /** Whether both are seen from the same place in the same light. */
  hold(on: boolean): void;
  close(): void;
}

export interface CompareView {
  readonly side: Side;
  readonly held: boolean;
  readonly differences: readonly Difference[];
}

/** Two versions of a design: which one is seen, in what they differ, and what to take from the other. */
export class CompareBar {
  private readonly bar = document.createElement('section');
  private open = false;
  private shown = '';

  public constructor(parent: HTMLElement, host: CompareHost) {
    this.bar.className = 'compare-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Compare two versions');
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { side, take, hold, list, close } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      if (side !== undefined) host.show(side as Side);
      else if (take !== undefined) host.take(take as 'shape' | 'materials');
      else if (hold !== undefined) host.hold(hold === 'on');
      else if (close !== undefined) host.close();
      else if (list !== undefined) {
        this.open = !this.open;
        this.bar.classList.toggle('is-open', this.open);
        this.bar.querySelector('[data-list]')?.setAttribute('aria-expanded', String(this.open));
      }
    });
  }

  public render(view: CompareView | null): void {
    this.bar.hidden = view === null;
    if (!view) {
      this.open = false;
      this.shown = '';
      return;
    }
    const { side, held, differences } = view;
    const other = side === 'a' ? 'B' : 'A';
    const tab = (id: Side): string => `<button type="button" data-side="${id}" aria-pressed="${side === id}">${id.toUpperCase()}</button>`;
    const count = differences.length;
    const html = `
      <div class="compare-row">
        <div class="segmented" role="group" aria-label="Version shown">${tab('a')}${tab('b')}</div>
        <button class="button" type="button" data-list aria-expanded="${this.open}">${count === 0 ? 'No difference' : `${count} ${count === 1 ? 'difference' : 'differences'}`}</button>
        <button class="icon-button" type="button" data-close aria-label="Keep this version" title="Keep this version">${icon('check')}</button>
      </div>
      <div class="compare-more">
        ${count === 0 ? '<p class="group-note">Change something, then switch between A and B.</p>' : `<table><thead><tr><th scope="col">Setting</th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody>${differences.map(({ label, a, b }) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(a)}</td><td>${escapeHtml(b)}</td></tr>`).join('')}</tbody></table>`}
        <div class="chips">
          <button class="chip" type="button" data-hold="${held ? 'off' : 'on'}" aria-pressed="${held}">Same view and light</button>
          ${count === 0 ? '' : `<button class="chip" type="button" data-take="shape">Shape of ${other}</button><button class="chip" type="button" data-take="materials">Materials of ${other}</button>`}
        </div>
      </div>`;
    if (html === this.shown) return;
    const focused = this.bar.contains(document.activeElement) ? { ...(document.activeElement as HTMLElement).dataset } : null;
    this.shown = html;
    this.bar.innerHTML = html;
    const [name, value] = Object.entries(focused ?? {})[0] ?? [];
    if (name) (this.bar.querySelector<HTMLElement>(`[data-${name}="${value}"]`) ?? this.bar.querySelector<HTMLElement>(`[data-${name}]`))?.focus();
  }
}
