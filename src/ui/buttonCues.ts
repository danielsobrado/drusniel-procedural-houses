import type { CueId } from '../audio/soundConfig';

/** What pressing something in the interface sounds like, or null for what makes no sound. */
export function buttonCue(target: Element): CueId | null {
  const pressed = target.closest<HTMLElement>('button, input[type="checkbox"], summary, a');
  // A grip that is let go has a sound of its own.
  if (!pressed || pressed.matches('.size-handle')) return null;
  if (pressed.dataset.command === 'reroll') return 'dice';
  if (pressed.matches('[data-panel], [data-mode], [data-command="panels"], [data-command="help"], [data-command="credits"], [popovertarget], summary')) return 'page';
  return pressed.matches('input, [aria-pressed]') ? 'switch' : 'tap';
}
