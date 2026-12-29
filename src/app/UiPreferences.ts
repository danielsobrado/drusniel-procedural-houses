import { isProfile, initialProfile, controlled, type Profile } from '../engine/lighting/LightingPolicy';
import type { SoundSettings } from '../audio/Sounds';
import { SOUNDS } from '../audio/soundConfig';
import { LAB } from '../config/labConfig';

const RECENT = 8;
const KEY = `${LAB.app.storageKey}.interface`;

/** Which groups this person keeps folded and locked, and what they need not be asked or told again. It belongs to the device, not the project. */
export class UiPreferences {
  public readonly folded: Set<string>;
  public readonly locked: Set<string>;
  /** Designs this person marked, and those they last took, the newest first. */
  public readonly favourites: Set<string>;
  public recent: readonly string[];
  public sound: SoundSettings;
  public lighting: Profile;
  private readonly answers: Record<string, boolean>;

  public constructor() {
    const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);
    let raw: Record<string, unknown> = {};
    try {
      raw = (JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null) ?? {};
    } catch {
      // Unreadable preferences are the same as none.
    }
    this.lighting = isProfile(raw.lighting) ? raw.lighting : initialProfile;
    this.folded = new Set(strings(raw.folded));
    this.locked = new Set(strings(raw.locked));
    this.favourites = new Set(strings(raw.favourites));
    this.recent = strings(raw.recent).slice(0, RECENT);
    const { sounds, music, muted } = (raw.sound ?? {}) as Record<string, unknown>;
    const share = (value: unknown, fallback: number): number => (typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback);
    this.sound = { sounds: share(sounds, SOUNDS.start.sounds), music: share(music, SOUNDS.start.music), muted: muted === true };
    this.answers = Object.fromEntries(Object.entries(raw.answers ?? {}).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  }

  public remember(design: string): void {
    if (this.recent[0] === design) return;
    this.recent = [design, ...this.recent.filter((id) => id !== design)].slice(0, RECENT);
    this.keep();
  }

  public setLighting(profile: Profile): void {
    if (controlled) return;
    this.lighting = profile;
    this.keep();
  }

  public setSound(sound: SoundSettings): void {
    this.sound = sound;
    this.keep();
  }

  public flip(set: 'folded' | 'locked' | 'favourites', id: string): void {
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
      window.localStorage.setItem(KEY, JSON.stringify({ folded: [...this.folded], locked: [...this.locked], favourites: [...this.favourites], recent: this.recent, sound: this.sound, lighting: this.lighting, answers: this.answers }));
    } catch {
      // The choice then lasts until reload.
    }
  }
}
