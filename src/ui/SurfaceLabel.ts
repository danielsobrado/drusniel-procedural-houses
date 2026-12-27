import { icon } from './icons';

/** Names what the pointer is over, and once tells a newcomer what can be tapped. */
export class SurfaceLabel {
  private readonly name = document.createElement('p');
  private readonly hint = document.createElement('div');

  public constructor(parent: HTMLElement, onDismiss: () => void) {
    this.name.className = 'surface-label';
    this.name.hidden = true;
    this.name.setAttribute('aria-hidden', 'true');
    this.hint.className = 'surface-hint';
    this.hint.hidden = true;
    this.hint.innerHTML = `<span>Tap the roof, a wall or a window</span><button class="icon-button" type="button" aria-label="Close this hint">${icon('close')}</button>`;
    parent.append(this.name, this.hint);
    this.hint.addEventListener('click', ({ target }) => {
      if ((target as HTMLElement).closest('button')) onDismiss();
    });
  }

  /** At a place of the stage, CSS pixels. */
  public point(text: string | null, x = 0, y = 0): void {
    this.name.hidden = text === null;
    if (text === null) return;
    this.name.textContent = text;
    this.name.classList.toggle('is-left', x > (this.name.parentElement?.clientWidth ?? 0) * 0.65);
    this.name.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }

  public advise(at: { readonly x: number; readonly y: number } | null): void {
    this.hint.hidden = at === null;
    if (at) this.hint.style.transform = `translate(${at.x.toFixed(0)}px, ${at.y.toFixed(0)}px)`;
  }
}
