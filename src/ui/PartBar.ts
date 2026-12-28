import type { ExtensionKind } from '../library/index';
import { icon } from './icons';

/** A part that can be taken hold of. */
export interface PartChoice {
  readonly id: string;
  readonly label: string;
  /** `house` for what was designed: that can be pulled, not taken away. */
  readonly kind: 'house' | ExtensionKind;
  /** It stands open on posts. */
  readonly posts?: boolean;
}

export type PartAction = 'wing' | 'lean-to' | 'porch' | 'turn' | 'raise' | 'posts' | 'remove';

export interface PartBarHost {
  select(id: string): void;
  act(action: PartAction): void;
  /** Something is done with the window in hand. */
  opening(action: OpeningAction): void;
  /** Whether a pull is taken to what it nearly meets. */
  join(on: boolean): void;
  close(): void;
}

/** A window or a door in hand. */
export interface OpeningChoice {
  readonly door: boolean;
  readonly moved: boolean;
}

export type OpeningAction = 'restore' | 'let-go';

const NO_GRIPS = 'These walls stay as they are. Build on to them.';

/** Parts of the house and what can be built on it, below the stage while it is pulled. */
export class PartBar {
  private readonly bar = document.createElement('section');
  private readonly message = document.createElement('p');
  private readonly rows = document.createElement('div');
  private joins = true;
  private shown = '';
  private hint = '';
  private refusal: string | null = null;

  public constructor(parent: HTMLElement, host: PartBarHost) {
    this.bar.className = 'wall-bar part-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Parts of the house');
    this.message.className = 'wall-hint';
    this.message.setAttribute('role', 'status');
    this.rows.className = 'part-rows';
    const head = document.createElement('header');
    head.innerHTML = `<button class="icon-button" type="button" data-close aria-label="Done" title="Done (Escape)">${icon('check')}</button>`;
    head.insertAdjacentHTML('afterbegin', '<button class="chip" type="button" data-join aria-pressed="true" title="A pull stops where it meets the eaves, a corner or another part. Shift does the opposite">Join to the house</button>');
    head.prepend(this.message);
    this.bar.append(head, this.rows);
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { part, act, close, join, opening } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      if (close !== undefined) host.close();
      else if (join !== undefined) {
        this.joins = !this.joins;
        this.bar.querySelector('[data-join]')?.setAttribute('aria-pressed', String(this.joins));
        host.join(this.joins);
      } else if (opening !== undefined) host.opening(opening as OpeningAction);
      else if (part !== undefined) host.select(part);
      else if (act !== undefined) host.act(act as PartAction);
    });
  }

  public setVisible(visible: boolean): void {
    this.bar.hidden = !visible;
    if (!visible) this.say(null);
  }

  /** From its top to the bottom of the stage, pixels. 0 when it is not there. */
  public get covers(): number {
    const { top, height } = this.bar.getBoundingClientRect();
    // A bar that is not drawn has no height, and covers nothing.
    return height === 0 ? 0 : (this.bar.parentElement?.getBoundingClientRect().bottom ?? 0) - top;
  }

  /** Says what stood in the way, until the next thing works. */
  public say(message: string | null): void {
    this.refusal = message;
    this.message.textContent = message ?? this.hint;
    this.bar.classList.toggle('is-refused', message !== null);
  }

  public render(parts: readonly PartChoice[], selected: string | null, hint: string | null, opening: OpeningChoice | null = null): void {
    this.hint = opening ? (opening.door ? 'Drag the door along its wall' : 'Drag the window, or an arrow to make it larger') : hint ? `${hint}, or a window` : NO_GRIPS;
    this.say(this.refusal);
    const { kind, posts = false } = parts.find(({ id }) => id === selected) ?? {};
    const chip = (act: PartAction, label: string, more = ''): string => `<button class="chip" type="button" data-act="${act}"${more}>${label}</button>`;
    const html = opening ? `
      <div class="wall-options"><div class="chips"><button class="chip" type="button" data-opening="let-go">Back to the house</button>${opening.moved ? '<button class="chip" type="button" data-opening="restore">Put it back</button>' : ''}</div></div>` : `
      <div class="wall-options"><div class="chips" role="radiogroup" aria-label="Part">${parts.map(({ id, label }) => `<button class="chip" type="button" role="radio" data-part="${id}" aria-checked="${id === selected}">${label}</button>`).join('')}</div></div>
      <div class="wall-options"><div class="chips">${chip('wing', '+ Wing')}${chip('lean-to', '+ Lean-to')}${chip('porch', '+ Porch')}${kind && kind !== 'house' ? chip('turn', 'Other side') + (kind === 'wing' ? chip('raise', 'Storeys') : '') + chip('posts', 'On posts', ` aria-pressed="${posts}"`) + chip('remove', 'Remove') : ''}</div></div>`;
    if (html === this.shown) return;
    // The button that was pressed keeps the focus of the keyboard.
    const { part, act } = (document.activeElement as HTMLElement | null)?.dataset ?? {};
    const held = this.bar.contains(document.activeElement);
    this.shown = html;
    this.rows.innerHTML = html;
    if (held) (this.rows.querySelector<HTMLElement>(part !== undefined ? `[data-part="${selected}"]` : `[data-act="${act}"]`) ?? this.rows.querySelector<HTMLElement>('[aria-checked="true"]'))?.focus();
  }
}
