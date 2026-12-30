import type { WallLook, WallOpeningKind, WallOpeningProfile, WallShape } from '../library/walls/index';
import raw from './lab.generated.json';

export type TabId = 'look' | 'shape' | 'surface' | 'material' | 'scene' | 'light';
export type TimeId = keyof typeof raw.times;
export type GroundId = keyof typeof raw.grounds;
export type PeopleId = keyof typeof raw.peoples;
export type PaletteId = keyof typeof raw.palettes;

export interface TimeOfDay {
  readonly label: string;
  /** Degrees above the horizon, and round the compass. */
  readonly sun: number;
  readonly turn: number;
  readonly sunColor: string;
  readonly sunPower: number;
  readonly skyTop: string;
  readonly skyLow: string;
  readonly ground: string;
  readonly fill: number;
  readonly exposure: number;
  readonly dusk: number;
  readonly fog: number;
}

/** One set of colours for all of a scene: `config/lab.yaml` says what each does. */
export interface Palette {
  readonly label: string;
  readonly paint: Readonly<Record<'plaster' | 'timber' | 'roof' | 'stone', string>>;
  readonly grass: readonly [string, string];
  readonly flowers: { readonly share: number; readonly colors: readonly [string, string] };
  readonly woods: readonly [string, string];
  readonly air: string;
}

export interface GroundLook {
  readonly label: string;
  readonly color: string;
  readonly second: string;
  readonly blades: boolean;
}

export interface Climate {
  /** Snow that lies, and that falls, 0 to 1. */
  readonly snow?: number;
  readonly flakes?: number;
  readonly time?: TimeId;
}

/** What the other Drusniel libraries add to a village. The names are theirs. */
export interface TownLook {
  readonly culture: Exclude<PeopleId, 'village'>;
  readonly trees: readonly string[];
  readonly plants: readonly string[];
  /** How thick the woods are: 1 unless told. */
  readonly woods?: number;
  readonly earth: string;
  readonly paving: string;
  /** The ground beyond a paved village. */
  readonly land: GroundId;
  readonly rocks: { readonly shapes: readonly string[]; readonly surface: string; readonly moss: number };
}

export interface People {
  readonly label: string;
  readonly palette: PaletteId;
  readonly houses: readonly string[];
  readonly centre: readonly string[];
  readonly props: readonly string[];
  readonly ground: GroundId;
  /** How uneven their land is, 0 to 1. */
  readonly hills: number;
  /** The weather of their land, where it is not like everywhere else. */
  readonly climate?: Climate;
}

/** A colour that a people paints with. */
export interface Dye {
  readonly id: string;
  readonly label: string;
  readonly color: string;
}

export interface HelpSection {
  readonly title: string;
  readonly rows: readonly (readonly [string, string])[];
}

export interface WallExample {
  readonly id: string;
  readonly label: string;
  /** Whether the house on stage stands with them. */
  readonly house: boolean;
  readonly walls: readonly {
    readonly shape?: WallShape;
    readonly points: readonly (readonly [number, number])[];
    readonly look: Partial<WallLook>;
    readonly openings: readonly { readonly at: readonly [number, number]; readonly kind: WallOpeningKind; readonly profile?: WallOpeningProfile; readonly y?: number }[];
  }[];
  readonly paths?: readonly { readonly points: readonly (readonly [number, number])[]; readonly width: number }[];
  readonly terraces?: readonly { readonly shape?: 'freehand' | 'circle' | 'square'; readonly points: readonly (readonly [number, number])[]; readonly height: number; readonly look?: Partial<WallLook> }[];
}

interface LabConfig {
  readonly woodland: typeof raw.woodland;
  readonly approach: typeof raw.approach;
  readonly app: { readonly name: string; readonly storageKey: string; readonly startPreset: string; readonly startSeed: number };
  readonly limits: { readonly shareLink: number; readonly history: number };
  readonly tabs: readonly { readonly id: TabId; readonly label: string }[];
  readonly times: Readonly<Record<TimeId, TimeOfDay>>;
  readonly palettes: Readonly<Record<PaletteId, Palette>>;
  readonly grounds: Readonly<Record<GroundId, GroundLook>>;
  readonly peoples: Readonly<Record<PeopleId, People>>;
  readonly towns: Readonly<Record<PeopleId, TownLook>>;
  readonly walls: { readonly look: WallLook; /** How raised ground is held, by how the names of a people's designs begin. */ readonly terraces: Readonly<Record<string, Partial<WallLook>>>; readonly examples: readonly WallExample[] };
  /** By how the names of a people's designs begin. */
  readonly dyes: Readonly<Record<string, readonly Dye[]>>;
  readonly walk: { readonly eye: number; readonly radius: number; readonly view: number; readonly speed: number; readonly run: number };
  readonly help: readonly HelpSection[];
}

export const LAB = raw as unknown as LabConfig;
