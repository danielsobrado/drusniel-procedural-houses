import { LAB } from '../config/labConfig';

const KEY = `${LAB.app.storageKey}.interface`;

/** Which groups this person keeps folded and locked. It belongs to the device, not the project. */
export class UiPreferences {
  public readonly folded: Set<string>;
  public readonly locked: Set<string>;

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
  }

  public flip(set: 'folded' | 'locked', id: string): void {
    const ids = this[set];
    if (!ids.delete(id)) ids.add(id);
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ folded: [...this.folded], locked: [...this.locked] }));
    } catch {
      // The choice then lasts until reload.
    }
  }
}
