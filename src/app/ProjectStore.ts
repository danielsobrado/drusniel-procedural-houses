import { LAB } from '../config/labConfig';
import { normalizeProject, startProject, type Project } from './Project';

/** Why the browser does not keep the project: no room is left, or it does not allow it at all. */
export type StorageTrouble = 'full' | 'refused';
/** What was kept last time but could not be read stays under this name, for whoever wants to rescue it. */
const DAMAGED = `${LAB.app.storageKey}.damaged`;

type Listener = (project: Project, before: Project) => void;

/** The project on stage, with undo, and a copy kept in the browser. */
export class ProjectStore {
  private present: Project;
  private past: Project[] = [];
  private future: Project[] = [];
  /** Where the running drag began. */
  private pending: Project | null = null;
  private readonly listeners: Listener[] = [];
  private trouble: StorageTrouble | null = null;
  /** Hears when the browser stops keeping the project, and with null when it does so again. */
  public onTrouble: ((trouble: StorageTrouble | null) => void) | null = null;
  /** Hears every committed step (update, undo, redo) for troubleshooting/repro recording. */
  public onCommit: ((after: Project, before: Project, source: 'update' | 'undo' | 'redo') => void) | null = null;

  public constructor(project: Project) {
    this.present = project;
  }

  public get project(): Project {
    return this.present;
  }

  public get canUndo(): boolean {
    return this.past.length > 0 || this.pending !== null;
  }

  public get canRedo(): boolean {
    return this.future.length > 0;
  }

  public onChange(listener: Listener): void {
    this.listeners.push(listener);
  }

  /** Steps with `commit` false belong to one drag and are undone together. */
  public update(next: Project, commit = true): void {
    const before = this.present;
    this.pending ??= before;
    this.present = next;
    if (commit) {
      const changed = this.pending !== next && JSON.stringify(this.pending) !== JSON.stringify(next);
      const committedFrom = this.pending;
      if (changed) {
        this.past.push(this.pending);
        this.past.splice(0, this.past.length - LAB.limits.history);
        this.future = [];
      }
      this.pending = null;
      this.keep();
      if (changed && committedFrom) this.onCommit?.(next, committedFrom, 'update');
    }
    this.tell(before);
  }

  /** Gives a running drag up: back to where it began, and nothing to undo. */
  public cancel(): void {
    const { pending, present } = this;
    this.pending = null;
    if (!pending || pending === present) return;
    this.present = pending;
    this.tell(present);
  }

  /** Takes the last step back for good, because it could not be built. */
  public reject(failed: Project): void {
    if (this.present !== failed || this.pending) return;
    this.undo();
    this.future = [];
    this.tell(this.present);
  }

  public undo(): void {
    if (this.pending) this.update(this.present);
    const before = this.present;
    const last = this.past.pop();
    if (!last) return;
    this.future.push(before);
    this.present = last;
    this.keep();
    this.onCommit?.(last, before, 'undo');
    this.tell(before);
  }

  public redo(): void {
    const before = this.present;
    const next = this.future.pop();
    if (!next) return;
    this.past.push(before);
    this.present = next;
    this.keep();
    this.onCommit?.(next, before, 'redo');
    this.tell(before);
  }

  private tell(before: Project): void {
    for (const listener of this.listeners) listener(this.present, before);
  }

  private keep(): void {
    let trouble: StorageTrouble | null = null;
    try {
      window.localStorage.setItem(LAB.app.storageKey, JSON.stringify(this.present));
    } catch (error) {
      trouble = (error as Error | null)?.name === 'QuotaExceededError' ? 'full' : 'refused';
    }
    if (trouble === this.trouble) return;
    this.trouble = trouble;
    this.onTrouble?.(trouble);
  }

  /** Whether somebody has been here before. */
  public static get used(): boolean {
    try {
      return window.localStorage.getItem(LAB.app.storageKey) !== null;
    } catch {
      return false;
    }
  }

  /** The project of the last visit. One that cannot be read is put aside, not written over. */
  public static stored(): { readonly project: Project; readonly damaged: boolean } {
    let text: string | null = null;
    try {
      text = window.localStorage.getItem(LAB.app.storageKey);
      return { project: text ? normalizeProject(JSON.parse(text)) : startProject(), damaged: false };
    } catch {
      try {
        if (text) window.localStorage.setItem(DAMAGED, text);
      } catch {
        // There is no room for it.
      }
      return { project: startProject(), damaged: text !== null };
    }
  }
}
