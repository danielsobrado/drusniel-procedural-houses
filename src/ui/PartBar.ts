import type { ExtensionKind } from '../library/index';

/** A part that can be taken hold of. */
export interface PartChoice {
  readonly id: string;
  readonly label: string;
  /** `house` for what was designed: that can be pulled, not taken away. */
  readonly kind: 'house' | ExtensionKind;
}

export type PartAction = 'wing' | 'lean-to' | 'turn' | 'raise' | 'remove';

export interface PartBarHost {
  select(id: string): void;
  act(action: PartAction): void;
}

const HINT = 'Drag a grip';

/** Parts of the house and what can be built on it, below the stage while it is pulled. */
export class PartBar {
  private readonly bar = document.createElement('section');
  private readonly message = document.createElement('p');
  private readonly rows = document.createElement('div');
  private shown = '';

  public constructor(parent: HTMLElement, host: PartBarHost) {
    this.bar.className = 'wall-bar part-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Parts of the house');
    this.message.className = 'wall-hint';
    this.message.setAttribute('role', 'status');
    this.rows.className = 'part-rows';
    this.bar.append(this.message, this.rows);
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { part, act } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      if (part !== undefined) host.select(part);
      else if (act !== undefined) host.act(act as PartAction);
    });
  }

  public setVisible(visible: boolean): void {
    this.bar.hidden = !visible;
    if (!visible) this.say(null);
  }

  /** From its top to the bottom of the stage, pixels. 0 when it is not there. */
  public get covers(): number {
    return this.bar.hidden ? 0 : (this.bar.parentElement?.getBoundingClientRect().bottom ?? 0) - this.bar.getBoundingClientRect().top;
  }

  /** Says what stood in the way, until the next thing works. */
  public say(message: string | null): void {
    this.message.textContent = message ?? HINT;
    this.bar.classList.toggle('is-refused', message !== null);
  }

  public render(parts: readonly PartChoice[], selected: string | null): void {
    const kind = parts.find(({ id }) => id === selected)?.kind;
    const chip = (act: PartAction, label: string): string => `<button class="chip" type="button" data-act="${act}">${label}</button>`;
    const html = `
      <div class="wall-options"><div class="chips" role="radiogroup" aria-label="Part">${parts.map(({ id, label }) => `<button class="chip" type="button" role="radio" data-part="${id}" aria-checked="${id === selected}">${label}</button>`).join('')}</div></div>
      <div class="wall-options"><div class="chips">${chip('wing', '+ Wing')}${chip('lean-to', '+ Lean-to')}${kind && kind !== 'house' ? chip('turn', 'Other side') + (kind === 'wing' ? chip('raise', 'Storeys') : '') + chip('remove', 'Remove') : ''}</div></div>`;
    if (html === this.shown) return;
    // The button that was pressed keeps the focus of the keyboard.
    const { part, act } = (document.activeElement as HTMLElement | null)?.dataset ?? {};
    const held = this.bar.contains(document.activeElement);
    this.shown = html;
    this.rows.innerHTML = html;
    if (held) (this.rows.querySelector<HTMLElement>(part !== undefined ? `[data-part="${selected}"]` : `[data-act="${act}"]`) ?? this.rows.querySelector<HTMLElement>('[aria-checked="true"]'))?.focus();
  }
}
