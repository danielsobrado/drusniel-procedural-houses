import type { Dye } from '../config/labConfig';
import { escapeHtml } from '../utils/html';
import { restOn } from './restOn';

export interface DyeRingHost {
  /** Null gives back what the surface had by itself. */
  pick(dye: string | null): void;
  /** Shows the house with a colour without deciding for it. `undefined` puts the old one back. */
  attempt(dye: string | null | undefined): void;
}

/** Pixels from the middle of the ring to the middle of a colour, and from there to the edge of the stage. */
const RADIUS = 76;
const KEEP = RADIUS + 26;
/** Milliseconds a pointer rests on a colour before it is tried on. */
const REST = 120;

/** The colours of a people in a ring round the place that was tapped. In its middle the wall stays in sight. */
export class DyeRing {
  private readonly ring = document.createElement('div');
  private tried: string | null = null;
  private readonly resting: { stop(): void };
  private shown = '';

  public constructor(private readonly parent: HTMLElement, private readonly host: DyeRingHost) {
    this.ring.className = 'dye-ring';
    this.ring.hidden = true;
    this.ring.setAttribute('role', 'radiogroup');
    this.ring.setAttribute('aria-label', 'Colours');
    parent.append(this.ring);
    const dyeAt = ({ target }: Event): string | undefined => (target as HTMLElement).closest<HTMLElement>('[data-dye]')?.dataset.dye;
    this.ring.addEventListener('click', (event) => {
      const id = dyeAt(event);
      if (id === undefined) return;
      this.takeOff();
      host.pick(id || null);
    });
    // A finger has no hover: a tap paints at once, and undo takes it back.
    this.resting = restOn(this.ring, dyeAt, (id) => this.rest(id), REST);
  }

  public show(dyes: readonly Dye[], chosen: string | null): void {
    // The colour under the pointer must stay the same element until it is pressed.
    if (this.tried !== null) return;
    const all = [...dyes.map(({ id, label, color }) => ({ id, label, color })), { id: '', label: 'As it was', color: '' }];
    const key = JSON.stringify([all, chosen]);
    if (key === this.shown) return;
    const fresh = this.shown === '';
    this.shown = key;
    this.ring.innerHTML = all.map(({ id, label, color }, index) => {
      // The way back lies at the foot of the ring.
      const turn = ((index + 1) / all.length) * Math.PI * 2 + Math.PI / 2;
      return `<button type="button" role="radio" data-dye="${escapeHtml(id)}" aria-checked="${id !== '' && id === chosen}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" style="--x: ${(Math.cos(turn) * RADIUS).toFixed(1)}px; --y: ${(Math.sin(turn) * RADIUS).toFixed(1)}px${color ? `; --dye: ${escapeHtml(color)}` : ''}"></button>`;
    }).join('');
    this.ring.classList.toggle('is-fresh', fresh);
  }

  /** At a place of the stage in CSS pixels, or null to put it away. `foot` pixels below are covered by something else. */
  public place(at: { readonly x: number; readonly y: number } | null, foot = 0): void {
    if (!at) {
      if (this.ring.hidden) return;
      this.takeOff();
      this.ring.hidden = true;
      this.shown = '';
      return;
    }
    const { clientWidth: width, clientHeight: height } = this.parent;
    const within = (value: number, least: number, most: number): number => Math.min(Math.max(least, most), Math.max(least, value));
    this.ring.hidden = false;
    this.ring.style.transform = `translate(${within(at.x, KEEP, width - KEEP).toFixed(1)}px, ${within(at.y, KEEP, height - foot - KEEP).toFixed(1)}px)`;
  }

  /** Puts the colour back that the surface had before one was tried on. */
  public takeOff(): void {
    this.resting.stop();
    if (this.tried === null) return;
    this.tried = null;
    this.host.attempt(undefined);
  }

  private rest(id: string | undefined): void {
    if (id === this.tried) return;
    this.takeOff();
    if (id === undefined) return;
    this.tried = id;
    this.host.attempt(id || null);
  }
}
