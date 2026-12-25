import type { WallOpeningKind, WallOpeningProfile, WallShape } from '../library/walls/index';
import { icon, type IconName } from './icons';

export type WallTool = 'draw' | 'carve' | 'raise' | 'edit';

export interface WallToolState {
  readonly tool: WallTool;
  readonly shape: WallShape;
  readonly opening: WallOpeningKind;
  readonly profile: WallOpeningProfile;
  readonly radius: number;
}

export const WALL_TOOLS: readonly { readonly id: WallTool; readonly label: string; readonly icon: IconName }[] = [
  { id: 'draw', label: 'Draw', icon: 'draw' }, { id: 'carve', label: 'Carve', icon: 'carve' },
  { id: 'raise', label: 'Raise', icon: 'raise' }, { id: 'edit', label: 'Edit', icon: 'edit' }
];
const HINTS: Readonly<Record<WallTool, string>> = {
  draw: 'Drag on the ground', carve: 'Tap a wall, or draw across it', raise: 'Press on a wall, drag up or down', edit: 'Tap a wall'
};
const PICKED = 'Drag points and openings, or the wall';

type Choice = readonly [value: string, label: string];
const SHAPES: readonly Choice[] = [['freehand', 'Freehand'], ['line', 'Line'], ['circle', 'Circle']];
const OPENINGS: readonly Choice[] = [['arch', 'Arch'], ['door', 'Door'], ['gate', 'Gate'], ['window', 'Window']];
const PROFILES: readonly Choice[] = [['round', 'Round'], ['pointed', 'Pointed'], ['segmental', 'Low arch'], ['flat', 'Flat']];
const RADII: readonly Choice[] = [['1.5', 'Narrow'], ['3', 'Medium'], ['6', 'Wide']];

export interface WallBarHost {
  change(state: Partial<WallToolState>): void;
  /** `delete` takes away what is picked, or else the wall. */
  act(action: 'delete' | 'level'): void;
}

/** The wall editor's tools, below the stage. */
export class WallBar {
  private readonly bar = document.createElement('section');

  public constructor(parent: HTMLElement, host: WallBarHost) {
    this.bar.className = 'wall-bar';
    this.bar.hidden = true;
    this.bar.setAttribute('aria-label', 'Wall tools');
    parent.append(this.bar);
    this.bar.addEventListener('click', ({ target }) => {
      const { set, value, act } = (target as HTMLElement).closest<HTMLElement>('button')?.dataset ?? {};
      if (set !== undefined) host.change({ [set]: set === 'radius' ? Number(value) : value });
      else if (act !== undefined) host.act(act as 'delete' | 'level');
    });
  }

  public setVisible(visible: boolean): void {
    this.bar.hidden = !visible;
  }

  public render(state: WallToolState, picked: 'wall' | 'point' | 'opening' | null): void {
    const { tool } = state;
    const chips = (set: keyof WallToolState, label: string, choices: readonly Choice[]): string =>
      `<div class="chips" role="radiogroup" aria-label="${label}">${choices.map(([value, name]) => `<button class="chip" type="button" role="radio" data-set="${set}" data-value="${value}" aria-checked="${String(state[set]) === value}">${name}</button>`).join('')}</div>`;
    const action = (act: string, label: string): string => `<button class="chip" type="button" data-act="${act}">${label}</button>`;
    const options: Readonly<Record<WallTool, string>> = {
      draw: chips('shape', 'Shape', SHAPES),
      carve: chips('opening', 'Opening', OPENINGS) + chips('profile', 'Top of the opening', PROFILES),
      raise: chips('radius', 'How wide', RADII) + (picked ? action('level', 'Level') : ''),
      edit: picked ? action('level', 'Level top') + action('delete', `Delete ${picked}`) : ''
    };
    this.bar.innerHTML = `
      <div class="wall-options"><span class="wall-hint">${tool === 'edit' && picked ? PICKED : HINTS[tool]}</span>${options[tool]}</div>
      <div class="wall-tools" role="radiogroup" aria-label="Tool">${WALL_TOOLS.map(({ id, label, icon: name }, index) => `<button type="button" role="radio" data-set="tool" data-value="${id}" aria-checked="${id === tool}" title="${label} (${index + 1})">${icon(name)}<span>${label}</span></button>`).join('')}</div>`;
  }
}
