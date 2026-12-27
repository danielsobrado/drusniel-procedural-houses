import { Color, type Vector3, type Vector4 } from 'three/webgpu';
import { MAX_SUN_SHAFTS, createSunShaftUniforms } from '../../kernel/materials/houseRooms.js';
import type { HouseInterior, HouseRoom, HouseRoomOpening } from '../interior/HouseInterior';
import type { HouseWalkMap } from '../walkMap';

const VECTORS = 4;
/** Below this share of sun through a hole there is no beam worth drawing. */
const LEAST = 0.04;
/** Shade is cool beside the sun. */
const WALLS = new Color(0.94, 1, 1.07);
/** Power of a sun whose beams are all worth their time. Behind clouds only the largest show. */
const FULL_SUN = 3;
const FEWEST = 2;
/** Metres below a floor from which its beams are drawn already, for who climbs up to it. */
const CLIMB = 0.9;
/** Points across a hole that are tried for shade: eaves, a wing, a neighbour's roof. */
const PROBES = [[-0.3, 0.25], [0.3, 0.3], [0, 0.55], [-0.3, 0.8], [0.3, 0.75]] as const;

/** Where a house stands and what is known of its inside. */
export interface ShaftSource {
  readonly interior: HouseInterior;
  readonly walk: HouseWalkMap;
  readonly x: number;
  /** Metres its ground lies above zero. */
  readonly y?: number;
  readonly z: number;
  readonly yaw: number;
}

export interface ShaftSun {
  /** Toward the sun, of length 1. */
  readonly from: Vector3;
  readonly color: Color;
  readonly power: number;
  /** Daylight without the sun, as bright as a white wall in the open would be; what of it gets in is handed on by the walls. */
  readonly daylight?: Color;
}

/** Sunbeams that fall into rooms. One set serves every open house: only the one somebody is at has beams. */
export interface SunShafts {
  /** How dusty the air is; 0 turns the beams off. */
  density: number;
  /** Lays the beams of a house. `shaded` tells whether something else stands before the sun at a point of the world. */
  aim(source: ShaftSource, sun: ShaftSun, shaded?: (x: number, y: number, z: number) => boolean): number;
  /** Call before a frame with where the camera is: who is in a room pays for the beams of that storey alone. Costs nothing while the storey is the same. */
  see(eye: { readonly x: number; readonly y: number; readonly z: number }): void;
  clear(): void;
}

interface Beam {
  readonly room: Pick<HouseRoom, 'floor' | 'ceiling'>;
  readonly opening: HouseRoomOpening;
  readonly strength: number;
  readonly deep: number;
  readonly slant: readonly [number, number];
}

/** A beam's shape in the house's own frame. `sun` points to the sun. */
export function sunBeam(room: Beam['room'], opening: HouseRoomOpening, sun: readonly [number, number, number]): Omit<Beam, 'strength'> | null {
  const [nx, nz] = opening.normal;
  const facing = sun[0] * nx + sun[2] * nz;
  if (facing < 0.03 || sun[1] <= 0) return null;
  // Along the wall, and down, for each metre into the room.
  const slant = [-(sun[0] * -nz + sun[2] * nx) / facing, -sun[1] / facing] as const;
  const top = opening.centre[1] + opening.height - room.floor;
  return { room, opening, slant, deep: Math.min(opening.reach, top / -slant[1]) };
}

const grey = ({ r, g, b }: Color): Color => new Color().setScalar(r * 0.3 + g * 0.59 + b * 0.11);

export function createSunShafts(): SunShafts {
  const uniforms = createSunShaftUniforms();
  const beams = uniforms.beams.array as unknown as Vector4[];
  /** Every beam of the house that was aimed at, the strongest first, and which of them are drawn. */
  let laid: readonly Beam[] = [];
  let source: ShaftSource | null = null;
  let drawn = '';
  let most = MAX_SUN_SHAFTS;

  const storey = (eye: Parameters<SunShafts['see']>[0]): ((beam: Beam) => boolean) => {
    if (!source) return () => true;
    const { interior, x, y = 0, z, yaw } = source;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const [px, pz] = [(eye.x - x) * cos - (eye.z - z) * sin, (eye.x - x) * sin + (eye.z - z) * cos];
    const level = ({ floor, ceiling }: Beam['room']): boolean => eye.y - y > floor - CLIMB && eye.y - y < ceiling + 0.3;
    const indoors = interior.rooms.some((room) => level(room) && px > room.bounds[0] && px < room.bounds[2] && pz > room.bounds[1] && pz < room.bounds[3]);
    return indoors ? ({ room }) => level(room) : () => true;
  };

  const draw = (wanted: (beam: Beam) => boolean): number => {
    const kept = laid.map((beam, index) => ({ ...beam, index })).filter(wanted).slice(0, most);
    const key = kept.map(({ index }) => index).join(' ');
    if (key === drawn || !source) return kept.length;
    drawn = key;
    const { x, y = 0, z, yaw } = source;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    kept.forEach(({ opening, slant, deep, strength }, index) => {
      const { centre, normal, width, height, kind } = opening;
      const turn = (px: number, pz: number): [number, number] => [px * cos + pz * sin, -px * sin + pz * cos];
      const [cx, cz] = turn(centre[0], centre[2]);
      const [rx, rz] = turn(-normal[1], normal[0]);
      const [ix, iz] = turn(-normal[0], -normal[1]);
      const at = index * VECTORS;
      beams[at]?.set(x + cx, y + centre[1] + height / 2, z + cz, width / 2);
      beams[at + 1]?.set(rx, rz, ix, iz);
      beams[at + 2]?.set(slant[0], slant[1], height / 2, deep);
      beams[at + 3]?.set(strength, kind === 'window' ? 1 : 0, 0, 0);
    });
    uniforms.count.value = kept.length;
    return kept.length;
  };

  const shafts: SunShafts = {
    get density() {
      return uniforms.density.value as number;
    },
    set density(value) {
      uniforms.density.value = value;
    },
    aim(house, { from, color, power, daylight }, shaded) {
      const { interior, walk, x, y = 0, z, yaw } = house;
      if (daylight) (uniforms.room.value as Color).copy(daylight).lerp(grey(daylight), 0.6).multiply(WALLS);
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      const sun = [from.x * cos - from.z * sin, from.y, from.x * sin + from.z * cos] as const;
      const found = interior.rooms.flatMap((room) => room.openings.flatMap((opening): Beam[] => {
        const beam = sunBeam(room, opening, sun);
        if (!beam) return [];
        const { centre, normal, width, height, depth } = opening;
        const out = depth / 2 + 0.22;
        const open = PROBES.filter(([across, up]) => {
          const px = centre[0] + normal[0] * out - normal[1] * width * across;
          const pz = centre[2] + normal[1] * out + normal[0] * width * across;
          const py = centre[1] + height * up;
          if (walk.blocks(px, py, pz, ...sun)) return false;
          return !shaded?.(x + px * cos + pz * sin, y + py, z - px * sin + pz * cos);
        }).length / PROBES.length;
        const facing = sun[0] * normal[0] + sun[2] * normal[1];
        return open * facing < LEAST ? [] : [{ ...beam, strength: open * Math.min(1, facing * 2.2) }];
      }));
      found.sort((a, b) => b.strength * b.opening.width * b.opening.height - a.strength * a.opening.width * a.opening.height);
      laid = found;
      most = Math.min(MAX_SUN_SHAFTS, Math.max(FEWEST, Math.round(MAX_SUN_SHAFTS * power / FULL_SUN)));
      source = house;
      drawn = '-';
      (uniforms.direction.value as Vector3).copy(from).negate();
      (uniforms.color.value as Color).copy(color).multiplyScalar(power);
      return draw(() => true);
    },
    see(eye) {
      if (laid.length > 0) draw(storey(eye));
    },
    clear() {
      laid = [];
      source = null;
      drawn = '';
      uniforms.count.value = 0;
    }
  };
  nodes.set(shafts, uniforms);
  return shafts;
}

const nodes = new WeakMap<SunShafts, ReturnType<typeof createSunShaftUniforms>>();

/** The shader's side of a set of beams. */
export function shaftUniforms(shafts: SunShafts): object | null {
  return nodes.get(shafts) ?? null;
}

/** The beams of every open house that was not given its own. */
export const HOUSE_SUN_SHAFTS = createSunShafts();
