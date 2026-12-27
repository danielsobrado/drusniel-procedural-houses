import { LAB } from '../config/labConfig';

const KEY = `${LAB.app.storageKey}.interface`;

/** Which groups this person keeps folded and locked, and what they need not be asked or told again. It belongs to the device, not the project. */
export class UiPreferences {
  public readonly folded: Set<string>;
  public readonly locked: Set<string>;
  private readonly answers: Record<string, boolean>;

  public constructor() {
    const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);
    let raw: Record<string, unknown> = {};
    try {
      raw = (JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null) ?? {};
    } catch {
      // Unreadable preferences are the same as none.
    }
    this.folded = new Set(strings(raw.folded));
    this.locked = new Set(strings(raw.locked));
    this.answers = Object.fromEntries(Object.entries(raw.answers ?? {}).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  }

  public flip(set: 'folded' | 'locked', id: string): void {
    const ids = this[set];
    if (!ids.delete(id)) ids.add(id);
    this.keep();
  }

  /** Something this person decided once, or `fallback` until then. */
  public answer(id: 'panels' | 'hinted', fallback: boolean): boolean {
    return this.answers[id] ?? fallback;
  }

  public decide(id: 'panels' | 'hinted', value: boolean): void {
    if (this.answers[id] === value) return;
    this.answers[id] = value;
    this.keep();
  }

  private keep(): void {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ folded: [...this.folded], locked: [...this.locked], answers: this.answers }));
    } catch {
      // The choice then lasts until reload.
    }
  }
}
