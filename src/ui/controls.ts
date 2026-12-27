import type { Project } from '../app/Project';
import type { TabId } from '../config/labConfig';

export interface Range {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

interface Named {
  readonly id: string;
  readonly label: string;
  /** More words that the search finds it by. */
  readonly words?: string;
  /** Left alone when the group is varied. */
  readonly fixed?: boolean;
}

export interface RangeControl extends Named {
  /** `number` has no more or less, such as a seed. */
  readonly type: 'range' | 'number';
  readonly range: Range;
  read(project: Project): number;
  write(project: Project, value: number): Project;
}

export interface ToggleControl extends Named {
  readonly type: 'toggle';
  read(project: Project): boolean;
  write(project: Project, value: boolean): Project;
}

export interface Option {
  readonly id: string;
  readonly label: string;
  /** A CSS background for its chip. */
  readonly swatch?: string;
}

export interface ChoiceControl extends Named {
  readonly type: 'chips' | 'swatches' | 'select';
  readonly options: readonly Option[];
  read(project: Project): string;
  write(project: Project, value: string): Project;
}

export type Control = RangeControl | ToggleControl | ChoiceControl;

export interface ControlGroup {
  readonly id: string;
  readonly tab: TabId;
  readonly label: string;
  readonly note?: string;
  readonly folded?: boolean;
  readonly controls: readonly Control[];
}

const digits = (step: number): number => (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);

export function formatValue(value: number, { step }: Range): string {
  return value.toFixed(digits(step));
}

export function snapToRange(value: number, { min, max, step }: Range): number {
  const snapped = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(4));
}

/** What came of varying some groups. */
export interface Shuffle {
  readonly project: Project;
  /** Names of the groups that were varied, and of those that a lock kept. */
  readonly varied: readonly string[];
  readonly kept: readonly string[];
}

const canVary = ({ controls }: ControlGroup): boolean => controls.some((control) => control.fixed !== true && control.type !== 'toggle');

/** Varies every group that is not locked. */
export function shuffled(project: Project, groups: readonly ControlGroup[], locked: ReadonlySet<string>, random: () => number): Shuffle {
  const able = groups.filter(canVary);
  const open = able.filter(({ id }) => !locked.has(id));
  return {
    project: open.flatMap(({ controls }) => controls).reduce((next, control) => varied(next, control, random), project),
    varied: open.map(({ label }) => label), kept: able.filter(({ id }) => locked.has(id)).map(({ label }) => label)
  };
}

/** Another value for a control: near the present one for a range, any for a choice. */
export function varied(project: Project, control: Control, random: () => number): Project {
  if (control.fixed) return project;
  if (control.type === 'toggle') return project;
  if (control.type === 'range' || control.type === 'number') {
    const { min, max } = control.range;
    const value = control.type === 'number' ? min + random() * (max - min) : control.read(project) + (random() - 0.5) * (max - min) * 0.5;
    return control.write(project, snapToRange(value, control.range));
  }
  const { options } = control as ChoiceControl;
  const option = options[Math.floor(random() * options.length)];
  return option ? (control as ChoiceControl).write(project, option.id) : project;
}
