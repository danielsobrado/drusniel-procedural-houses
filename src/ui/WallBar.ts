import type { PathCrossing, WallOpeningKind, WallOpeningProfile, WallShape } from '../library/walls/index';
import { crossingWords } from './crossingWords';
import { icon, type IconName } from './icons';

export type WallTool = 'draw' | 'path' | 'terrace' | 'carve' | 'raise' | 'edit';

export interface WallToolState {
  readonly tool: WallTool;
  readonly shape: WallShape;
  readonly opening: WallOpeningKind;
  readonly profile: WallOpeningProfile;
  readonly radius: number;
  /** Metres, of the selected path and the next one. */
  readonly width: number;
  /** Metres that raised ground stands over what is round it. */
  readonly high: number;
  /** Ends of paths go to doors and other paths. */
  readonly snap: boolean;
}

/** `delete` takes away what is picked, or else the wall; `keep`, `shut` and `follow` decide about a path's gate. */
export type WallAction = 'delete' | 'level' | 'keep' | 'shut' | 'follow';

export interface WallPicked {
  readonly kind: 'wall' | 'point' | 'opening' | 'path' | 'terrace';
  readonly crossing: PathCrossing | null;
}

export const WALL_TOOLS: readonly { readonly id: WallTool; readonly label: string; readonly icon: IconName }[] = [
  { id: 'draw', label: 'Draw', icon: 'draw' }, { id: 'path', label: 'Path', icon: 'path' }, { id: 'terrace', label: 'Terrace', icon: 'terrace' }, { id: 'carve', label: 'Carve', icon: 'carve' },
  { id: 'raise', label: 'Raise', icon: 'raise' }, { id: 'edit', label: 'Edit', icon: 'edit' }
];
const HINTS: Readonly<Record<WallTool, string>> = {
  draw: 'Drag on the ground', path: 'Drag over the ground, through walls and into the house', terrace: 'Drag round the ground that should rise', carve: 'Tap a wall, or draw across it', raise: 'Press on a wall, drag up or down', edit: 'Tap a wall'
};
const PICKED = { wall: 'Drag points and openings, or the wall', path: 'Drag its points, or the path', terrace: 'Drag its points, or the ground' };

type Choice = readonly [value: string, label: string];
const SHAPES: readonly Choice[] = [['freehand', 'Freehand'], ['line', 'Line'], ['circle', 'Circle'], ['square', 'Square']];
const OPENINGS: readonly Choice[] = [['arch', 'Arch'], ['door', 'Door'], ['gate', 'Gate'], ['window', 'Window']];
const PROFILES: readonly Choice[] = [['round', 'Round'], ['pointed', 'Pointed'], ['segmental', 'Low arch'], ['flat', 'Flat']];
const WIDTHS: readonly Choice[] = [['1', 'Footpath'], ['1.6', 'Lane'], ['2.6', 'Cart track']];
const HEIGHTS: readonly Choice[] = [['0.8', 'Low'], ['1.6', 'Terrace'], ['3.2', 'Cliff']];
const RADII: readonly Choice[] = [['1.5', 'Narrow'], ['3', 'Medium'], ['6', 'Wide']];

export interface WallBarHost {
  change(state: Partial<WallToolState>): void;
  act(action: WallAction): void;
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
      if (set !== undefined) host.change({ [set]: set === 'radius' || set === 'width' || set === 'high' ? Number(value) : set === 'snap' ? value === 'true' : value });
      else if (act !== undefined) host.act(act as WallAction);
    });
  }

  public setVisible(visible: boolean): void {
    this.bar.hidden = !visible;
  }

  /** From its top to the bottom of the stage, pixels. 0 when it is not there. */
  public get covers(): number {
    const { top, height } = this.bar.getBoundingClientRect();
    // A bar that is not drawn has no height, and covers nothing.
    return height === 0 ? 0 : (this.bar.parentElement?.getBoundingClientRect().bottom ?? 0) - top;
  }

  public render(state: WallToolState, picked: WallPicked | null): void {
    const { tool } = state;
    const crossing = picked?.crossing ?? null;
    const chips = (set: keyof WallToolState, label: string, choices: readonly Choice[]): string =>
      `<div class="chips" role="radiogroup" aria-label="${label}">${choices.map(([value, name]) => `<button class="chip" type="button" role="radio" data-set="${set}" data-value="${value}" data-tip="${name}" aria-label="${name}" aria-checked="${String(state[set]) === value}"><span>${name}</span></button>`).join('')}</div>`;
    const toggle = `<button class="chip" type="button" role="switch" data-set="snap" data-value="${String(!state.snap)}" aria-checked="${String(state.snap)}" title="Ends go to doors and other paths. Hold Shift to leave it out once">Join doors and paths</button>`;
    const action = (act: WallAction, label: string): string => `<button class="chip" type="button" data-act="${act}">${label}</button>`;
    const decide: Readonly<Record<PathCrossing['state'], string>> = {
      open: action('keep', 'Keep this gate') + action('shut', 'Wall it up'), pinned: action('follow', 'Let it follow the path') + action('shut', 'Wall it up'),
      shut: action('follow', 'Open it again'), own: '', refused: ''
    };
    const options: Readonly<Record<WallTool, string>> = {
      draw: chips('shape', 'Shape', SHAPES),
      path: crossing ? decide[crossing.state] : chips('width', 'How wide', WIDTHS) + (picked?.kind === 'path' ? action('delete', 'Delete path') : chips('shape', 'Shape', SHAPES.slice(0, 2)) + toggle),
      terrace: chips('high', 'How high', HEIGHTS) + (picked?.kind === 'terrace' ? action('delete', 'Delete terrace') : chips('shape', 'Shape', [SHAPES[0]!, SHAPES[2]!, SHAPES[3]!])),
      carve: chips('opening', 'Opening', OPENINGS) + chips('profile', 'Top of the opening', PROFILES),
      raise: chips('radius', 'How wide', RADII) + (picked && picked.kind !== 'path' && picked.kind !== 'terrace' ? action('level', 'Level') : ''),
      edit: picked ? (picked.kind === 'path' || picked.kind === 'terrace' ? '' : action('level', 'Level top')) + action('delete', `Delete ${picked.kind}`) : ''
    };
    const hint = tool === 'path' && crossing ? crossingWords(crossing) : tool === 'edit' && picked ? PICKED[picked.kind === 'path' || picked.kind === 'terrace' ? picked.kind : 'wall'] : HINTS[tool];
    const { set, value, act } = (this.bar.contains(document.activeElement) ? document.activeElement as HTMLElement : this.bar).dataset;
    this.bar.innerHTML = `
      <div class="wall-options"><span class="wall-hint${crossing ? ' is-said' : ''}" role="status">${hint}</span>${options[tool]}</div>
      <div class="wall-tools" role="radiogroup" aria-label="Tool">${WALL_TOOLS.map(({ id, label, icon: name }, index) => `<button type="button" role="radio" data-set="tool" data-value="${id}" data-tip="${label} (${index + 1})" aria-label="${label}" aria-checked="${id === tool}">${icon(name)}<span>${label}</span></button>`).join('')}</div>`;
    // Whoever works with the keys stays where they were, or goes to what took its place.
    if (set !== undefined) this.bar.querySelector<HTMLElement>(`[data-set="${set}"][data-value="${value}"]`)?.focus();
    else if (act !== undefined) (this.bar.querySelector<HTMLElement>('[data-act]') ?? this.bar.querySelector<HTMLElement>('[aria-checked="true"]'))?.focus();
  }
}
