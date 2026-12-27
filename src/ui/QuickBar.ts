import { escapeHtml } from '../utils/html';
import { icon, type IconName } from './icons';

export type QuickAction = 'shape' | 'paint' | 'walk' | 'leave';

export interface QuickBarHost {
  act(action: QuickAction): void;
  /** A surface was chosen by name, or none. */
  choose(id: string | null): void;
  /** Somebody is about to choose by name. */
  list(): void;
}

export interface QuickBarView {
  readonly walking: boolean;
  readonly chosen: string | null;
  readonly surfaces: readonly { readonly id: string; readonly title: string }[];
}

const button = (action: QuickAction, name: IconName, label: string, title: string): string => `<button class="quick-action" type="button" data-quick="${action}" title="${title}">${icon(name)}<span>${label}</span></button>`;

/** The three things to do with a house, and what they will be done to. */
export class QuickBar {
  private readonly bar = document.createElement('section');
  private readonly select: HTMLSelectElement;
  private names = '';

  public constructor(parent: HTMLElement, host: QuickBarHost) {
    this.bar.className = 'quick-bar';
    this.bar.setAttribute('aria-label', 'What to do with the house');
    this.bar.innerHTML = `
      <div class="quick-surface"><select aria-label="Surface"></select><button class="icon-button" type="button" data-clear aria-label="Choose the whole house">${icon('close')}</button></div>
      <div class="quick-actions">${button('shape', 'resize', 'Shape', 'Pull it to another size or build on to it (S)')}${button('paint', 'paint', 'Paint', 'Give it another material (P)')}${button('walk', 'house', 'Walk', 'Go up to the door and inside')}${button('leave', 'close', 'Leave the walk', 'Back to where you were (Escape)')}</div>`;
    parent.append(this.bar);
    this.select = this.bar.querySelector('select') as HTMLSelectElement;
    for (const event of ['focus', 'pointerdown'] as const) this.select.addEventListener(event, () => host.list());
    this.select.addEventListener('change', () => host.choose(this.select.value || null));
    this.bar.addEventListener('click', ({ target }) => {
      const pressed = (target as HTMLElement).closest<HTMLElement>('button');
      if (pressed?.dataset.quick) host.act(pressed.dataset.quick as QuickAction);
      else if (pressed?.dataset.clear !== undefined) host.choose(null);
    });
  }

  public setVisible(visible: boolean): void {
    this.bar.hidden = !visible;
  }

  public render({ walking, chosen, surfaces }: QuickBarView): void {
    this.bar.classList.toggle('is-walking', walking);
    this.bar.classList.toggle('has-surface', chosen !== null);
    const names = `<option value="">Whole house</option>${surfaces.map(({ id, title }) => `<option value="${escapeHtml(id)}">${escapeHtml(title)}</option>`).join('')}`;
    if (names !== this.names) {
      this.names = names;
      this.select.innerHTML = names;
    }
    this.select.value = chosen ?? '';
  }
}
