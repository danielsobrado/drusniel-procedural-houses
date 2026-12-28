import raw from './sounds.generated.json';

export type CueId = keyof typeof raw.cues;
export type MusicId = keyof typeof raw.music;

export interface Cue {
  /** Loudness beside the others, 0 to 1. */
  readonly gain: number;
  /** Milliseconds before it may be heard again. */
  readonly gap: number;
  /** Recordings it is taken from. None until they are made. */
  readonly files?: readonly string[];
  /** Seconds into its recording where it begins, and how long it is. All of it when nothing is said. */
  readonly skip?: number;
  readonly length?: number;
  /** How much its pitch changes from one time to the next. */
  readonly vary: number;
}

export interface Music {
  readonly gain: number;
  /** What is heard when houses of this kind are worked on. */
  readonly frame: 'stone' | 'timber';
  /** What the names of its designs begin with. */
  readonly designs: readonly string[];
}

/** `config/sounds.yaml`, which says what each number is. */
export const SOUNDS: {
  readonly start: Loudness;
  readonly fade: number;
  readonly cues: Readonly<Record<CueId, Cue>>;
  readonly music: Readonly<Record<MusicId, Music>>;
} = raw as never;

/** 0 to 1 each. */
export interface Loudness {
  readonly sounds: number;
  readonly music: number;
}

export const CUES = Object.keys(raw.cues) as CueId[];
export const PIECES = Object.keys(raw.music) as MusicId[];
export const cueFiles = (id: CueId): string[] => (SOUNDS.cues[id].files ?? []).map((file) => `audio/${file}.mp3`);
export const musicFile = (id: MusicId): string => `audio/music/${id}.mp3`;
