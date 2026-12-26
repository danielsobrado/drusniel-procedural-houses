import config from './interiors.generated.json';
import type { RoomUse } from './rooms';
import { stuff, type Stuff } from './stuff';

interface StyleRow {
  readonly frame: string;
  readonly top: string;
  readonly beam: string;
  readonly boards: string;
  readonly ceiling: string;
  readonly stone: string;
  readonly flags: string;
  readonly metal: string;
  readonly pot: string;
  readonly glass: string;
  readonly linen: string;
  readonly cloths: readonly string[];
  readonly clays: readonly string[];
  readonly floor: string;
  readonly extras: Readonly<Record<string, readonly string[]>>;
}

/** What things in the rooms of a region are made of. */
export interface RoomStyle {
  /** Legs, posts and rails. */
  readonly frame: Stuff;
  /** Table tops and counters: scrubbed, and worn by hands. */
  readonly top: Stuff;
  readonly end: Stuff;
  readonly beam: Stuff;
  readonly boards: Stuff;
  readonly ceiling: Stuff;
  readonly stone: Stuff;
  readonly flags: Stuff;
  readonly metal: Stuff;
  readonly pot: Stuff;
  readonly glass: Stuff;
  readonly linen: Stuff;
  readonly cloths: readonly Stuff[];
  readonly clays: readonly Stuff[];
  /** Whether the ground floor of a trade is laid with stone. */
  readonly flagged: boolean;
  readonly extras: Readonly<Record<string, readonly string[]>>;
}

const fits = (pattern: string, text: string): boolean => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/gu, '\\$&')).join('.*')}$`, 'u').test(text);

/** What a design is for and where it stands. Undefined when nothing is known of it. */
export function contextOf(design: string): { region?: string; use?: string } | undefined {
  const use = config.uses.find((row) => fits(row.design, design))?.use;
  const region = config.regions.find((row) => fits(row.design, design))?.region;
  return use || region ? { ...(region ? { region } : {}), ...(use ? { use } : {}) } : undefined;
}

/** What one volume of a design is for, when that is not what the whole is for. */
export function volumeUse(volume: string): RoomUse | undefined {
  return config.volumes.find((row) => fits(row.volume, volume))?.use as RoomUse | undefined;
}

const styles = new Map<string, RoomStyle>();

export function roomStyle(region = 'common'): RoomStyle {
  const known = styles.get(region);
  if (known) return known;
  const rows = config.styles as unknown as Readonly<Record<string, Partial<StyleRow>>>;
  const row = { ...rows.common, ...rows[region] } as StyleRow;
  const style: RoomStyle = {
    frame: stuff(row.frame, 'timber'), top: stuff(row.top, 'scrubbed'), end: stuff(row.top, 'end'), beam: stuff(row.beam, 'timber'),
    boards: stuff(row.boards, 'trodden'), ceiling: stuff(row.ceiling, 'timber'), stone: stuff(row.stone, 'stone'), flags: stuff(row.flags, 'flags'),
    metal: stuff(row.metal, 'iron'), pot: stuff(row.pot, 'copper'), glass: stuff(row.glass, 'glass'), linen: stuff(row.linen, 'cloth'),
    cloths: row.cloths.map((color) => stuff(color, 'cloth')), clays: row.clays.map((color) => stuff(color, 'glaze')),
    flagged: row.floor === 'flags', extras: row.extras
  };
  styles.set(region, style);
  return style;
}
