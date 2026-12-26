export type Tone = readonly [number, number, number];

/** What the grain of a surface looks like, in the order the shader counts them. */
const PATTERNS = ['grain', 'weave', 'mineral', 'smooth', 'end'] as const;

/** Roughness, metalness, pattern, and how much use has done to it: paler wood, rust on iron, faded cloth. */
const SURFACES = {
  timber: [0.84, 0, 'grain', 0.25],
  scrubbed: [0.52, 0, 'grain', 0.8],
  trodden: [0.7, 0, 'grain', 0.55],
  end: [0.9, 0, 'end', 0.3],
  stone: [0.88, 0, 'mineral', 0.4],
  flags: [0.6, 0, 'mineral', 0.75],
  cloth: [0.95, 0, 'weave', 0.35],
  straw: [0.92, 0, 'weave', 0.7],
  glaze: [0.26, 0, 'smooth', 0.1],
  glass: [0.08, 0, 'smooth', 0],
  iron: [0.46, 0.7, 'mineral', 0.4],
  copper: [0.32, 0.8, 'smooth', 0.3],
  wax: [0.5, 0, 'smooth', 0],
  soot: [0.97, 0, 'mineral', 0],
  flour: [0.95, 0, 'smooth', 0],
  flame: [1, 0, 'smooth', 0]
} as const satisfies Readonly<Record<string, readonly [number, number, (typeof PATTERNS)[number], number]>>;

export type SurfaceName = keyof typeof SURFACES;

/** A colour and what it is the colour of. */
export interface Stuff {
  /** Linear. */
  readonly tone: Tone;
  /** Four bytes, as every vertex carries them. */
  readonly surface: readonly [number, number, number, number];
}

/** How many steps the pattern's byte is divided in. */
export const PATTERN_STEP = 51;

const linear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

/** Something made of a stuff in a colour, given as sRGB hex or as linear numbers. */
export function stuff(color: string | Tone, name: SurfaceName): Stuff {
  const [roughness, metalness, pattern, worn] = SURFACES[name];
  const tone = typeof color === 'string' ? ([1, 3, 5].map((at) => linear(parseInt(color.slice(at, at + 2), 16) / 255)) as unknown as Tone) : color;
  return { tone, surface: [Math.round(roughness * 255), Math.round(metalness * 255), PATTERNS.indexOf(pattern) * PATTERN_STEP, Math.round(worn * 255)] };
}

/** The same stuff, darker or lighter. */
export const shaded = ({ tone, surface }: Stuff, by: number): Stuff => ({ tone: tone.map((channel) => channel * by) as unknown as Tone, surface });

export const SOOT = stuff([0.022, 0.018, 0.015], 'soot');
export const WAX = stuff([0.72, 0.62, 0.42], 'wax');
export const FLOUR = stuff([0.62, 0.57, 0.47], 'flour');
export const STRAW = stuff([0.42, 0.3, 0.12], 'straw');
/** From the heart of a flame to its tips. */
export const FLAMES = [stuff([0.95, 0.5, 0.14], 'flame'), stuff([0.85, 0.24, 0.035], 'flame'), stuff([0.45, 0.07, 0.01], 'flame')] as const;
