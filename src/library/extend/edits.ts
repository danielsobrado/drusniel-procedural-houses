import { normalizeHouseEdits as normalize } from '../../kernel/workshop/village/HouseEdits.js';
import rules from './extensions.generated.json';

export type ExtensionKind = 'wing' | 'lean-to';
export type HouseSide = 'front' | 'back' | 'left' | 'right';

/** A wing or a lean-to against one wall of a house. Lengths are metres. */
export interface HouseExtension {
  /** Lasting: paint and moves hang on it. */
  readonly id: string;
  readonly kind: ExtensionKind;
  /** The part of the house it stands against. */
  readonly host: string;
  readonly side: HouseSide;
  /** Its middle along that wall, from the middle of the wall: to the right for front and back, to the front for left and right. */
  readonly at: number;
  readonly width: number;
  /** How far it stands out. */
  readonly depth: number;
  /** From the top of its walls to its ridge, or to where a lean-to meets the house. */
  readonly rise: number;
  readonly storeys: number;
  /** The low wall of a lean-to. */
  readonly height: number;
  /** Its lowest storey is open and stands on posts: a roof to walk under, or rooms above a passage. */
  readonly posts?: true;
}

/**
 * How far the walls of a part are pulled out, and how much higher its ridge is. A round part is made `wide` across and its walls `tall`;
 * `x` and `z` move any part over the ground, and `turn` rotates it in degrees, in the frame of the house.
 */
export type HouseStretch = { readonly [Way in HouseSide | 'rise' | 'wide' | 'tall' | 'x' | 'z' | 'turn']?: number };

/** How far a window or a door was moved along and up its wall, and how much larger it was made, metres. */
export interface HouseOpeningEdit {
  readonly along: number;
  readonly up: number;
  readonly wide: number;
  readonly tall: number;
}

/** A door or an archway that a path cuts into a wall at the ground. `at`: its middle along the wall, as for an extension. */
export interface HouseCut {
  readonly id: string;
  readonly host: string;
  readonly side: HouseSide;
  readonly kind: 'door' | 'arch';
  readonly at: number;
  readonly width: number;
  readonly height: number;
}

export interface HouseEdits {
  /** By the part of the house: the front wing of a cottage, or a volume of a free-form house. */
  readonly stretches: Readonly<Record<string, HouseStretch>>;
  readonly extensions: readonly HouseExtension[];
  /** By the part an opening is in and its lasting name, as `editableOpenings` tells it. */
  readonly openings?: Readonly<Record<string, HouseOpeningEdit>>;
  readonly cuts?: readonly HouseCut[];
}

export type HouseEditsInput = {
  readonly stretches?: Readonly<Record<string, HouseStretch>>;
  readonly extensions?: readonly (Omit<HouseExtension, 'storeys' | 'height'> & Partial<HouseExtension>)[];
  readonly openings?: Readonly<Record<string, Partial<HouseOpeningEdit>>>;
  readonly cuts?: readonly HouseCut[];
};

export const NO_EDITS: HouseEdits = Object.freeze({ stretches: Object.freeze({}), extensions: Object.freeze([]) });

type Range = readonly number[];

export interface ExtensionRules {
  readonly label: string;
  readonly width: Range;
  readonly depth: Range;
  readonly rise: Range;
  readonly starts: { readonly width: number; readonly depth: number };
  readonly pitch: number;
}

/** `config/extensions.yaml`, which says what each number is. */
export const RULES: {
  readonly snap: number;
  readonly most: number;
  readonly corner: number;
  readonly door: number;
  readonly ahead: number;
  readonly under: number;
  readonly joins: number;
  readonly ridge: number;
  readonly bay: { readonly room: number; readonly gap: number };
  readonly kinds: { readonly wing: ExtensionRules; readonly 'lean-to': ExtensionRules & { readonly wall: number; readonly open: number } };
  readonly porch: { readonly width: number; readonly depth: number };
  readonly stretch: { readonly least: number; readonly most: number; readonly ridge: Range };
  readonly round: { readonly width: Range; readonly height: Range; readonly ridge: Range; readonly away: number };
  readonly window: { readonly corner: number; readonly gap: number; readonly sill: number; readonly width: Range; readonly height: Range };
  readonly passage: { readonly door: number; readonly side: number; readonly arch: number; readonly pier: number; readonly corner: number; readonly height: Range; readonly over: number; readonly slant: number };
  readonly wing: { readonly width: Range; readonly depth: Range; readonly ridge: Range };
} = rules;


/** Checks edits. Throws an Error that names what is wrong. */
export function normalizeHouseEdits(input: HouseEditsInput | null | undefined): HouseEdits {
  return (normalize(input) as HouseEdits | null) ?? NO_EDITS;
}

export const isEdited = ({ stretches, extensions, openings, cuts }: HouseEdits): boolean => extensions.length > 0 || Object.keys(stretches).length > 0 || openings !== undefined || cuts !== undefined;
export const snap = (value: number): number => Number((Math.round(value / RULES.snap) * RULES.snap).toFixed(3));
export const clamp = (value: number, [low, high]: readonly number[]): number => Math.min(high as number, Math.max(low as number, value));
