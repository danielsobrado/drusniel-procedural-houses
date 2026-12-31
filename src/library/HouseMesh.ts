import type { Transport } from './interior/transportSamples';
import type { HouseInterior } from './interior/HouseInterior';
import type { PartStones } from './walls/stones';

/** The family of materials a part is drawn with. */
export type HouseSlot = 'stone' | 'mortar' | 'wood' | 'roof' | 'metal' | 'foliage' | 'recess' | 'glow' | 'water' | 'room';

/**
 * How much of the house is built: everything; the same walls under a roof laid in courses, for a street of houses;
 * plain blocks without ivy and tiny fittings; its body alone; or, for a castle that is a landmark on the horizon, plain
 * walls under their merlons. What is no castle has nothing lighter than `far`, and gives that for `shell`.
 */
export type HouseLevel = 'near' | 'street' | 'middle' | 'far' | 'shell';

/** The levels at the recipe's own detail, from which nothing is taken away. */
export type FullLevel = 'near' | 'street';
export const isFullLevel = (level: HouseLevel): level is FullLevel => level === 'near' || level === 'street';

/** One buffer of triangles that share a material. Plain arrays, so it can cross to and from a worker. */
export interface HousePart {
  readonly relief?: 'tiles' | 'logs';
  readonly samples?: Uint16Array;
  readonly slot: HouseSlot;
  /** The material preset it wears, or null for the recipe's own look. */
  readonly preset: string | null;
  /** What a painted material is stored under in `materialAreaOverrides`. */
  readonly region: { readonly id: string; readonly label: string; readonly family: string } | null;
  /** The component it belongs to, when the house was built with `components`. */
  readonly component: string | null;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array | null;
  /** Linear RGB. */
  readonly colors: Float32Array | null;
  /** Baked cavity shade, 0 closed in to 255 open. */
  readonly occlusion: Uint8Array;
  /** In an open house, two bytes a vertex: the sky seen through doors and windows (255 outdoors), and firelight (255 is flame). */
  readonly room: Uint8Array | null;
  /** On what stands in the rooms, four bytes a vertex: roughness, metalness, pattern and wear. */
  readonly surface?: Uint8Array | null;
  readonly indices: Uint16Array | Uint32Array;
  /** Which stone, beam or tile each vertex belongs to: in a wall that was drawn, and in a house built with `pieces`. */
  readonly stones?: PartStones | null;
}

export interface HouseBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/** A wall, roof, door or window that can be told apart. */
export interface HouseComponent {
  readonly id: string;
  /** Names a door or window by its wall and its place in it. Unlike `id` it stays when another wall gets more of them. */
  readonly key: string;
  readonly label: string;
  readonly kind: string;
  readonly parent: string | null;
  /** Where it stands and turns, in the house's own frame. */
  readonly pivot: readonly [number, number, number];
  /** Radians about Y of the wall it sits in. */
  readonly yaw: number;
}

export interface HouseStats {
  readonly triangles: number;
  readonly vertices: number;
  readonly bytes: number;
  readonly stones: number;
  readonly buildMs: number;
  /** Milliseconds of each step of the build, for whoever measures it. */
  readonly steps: Readonly<Record<string, number>>;
}

/** A fire, a lantern or a smoking pot in the house's own frame. */
export interface HouseFire {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 1 for a torch, 0 where only smoke rises. */
  readonly size: number;
  /** 1 for as much smoke as a chimney gives. */
  readonly smoke: number;
  /** Whether one sees the flame: a lantern's is behind glass. */
  readonly open: boolean;
  /** Linear light it burns in, or null for a common flame. */
  readonly color: readonly [number, number, number] | null;
}

/** A finished house, free of any renderer. Metres, Y up, standing on y = 0. */
export interface HouseMesh {
  readonly level: HouseLevel;
  readonly parts: readonly HousePart[];
  readonly components: readonly HouseComponent[];
  readonly bounds: HouseBounds;
  /** The rooms behind the doors, when the house was built with `interior`. */
  readonly transport?: Transport;
  readonly interior: HouseInterior | null;
  /** The mouths of its chimneys, for smoke. */
  readonly chimneys: readonly (readonly [number, number, number])[];
  /** What burns or smokes in the open round it. */
  readonly fires: readonly HouseFire[];
  /** Places along the low edges of its roofs, where water drips and ice hangs: x, y, z of each. Empty for the `far` and the `shell` level. */
  readonly eaves: Float32Array;
  readonly stats: HouseStats;
}

/** Every array of a part. */
export function partArrays(part: Omit<HousePart, 'occlusion'> & Partial<Pick<HousePart, 'occlusion'>>): (Float32Array | Uint8Array | Uint16Array | Uint32Array)[] {
  return [part.samples, part.positions, part.normals, part.uvs, part.colors, part.occlusion, part.room, part.surface, part.indices, part.stones?.of, part.stones?.centres, part.stones?.heights].filter((array) => array !== null && array !== undefined);
}

type MeshBuffers = Pick<HouseMesh, 'parts'> & Partial<Pick<HouseMesh, 'transport' | 'eaves'>>;

/** What a mesh takes in memory: its buffers. */
export function meshBytes(mesh: MeshBuffers): number {
  return houseTransferables([mesh]).reduce((bytes, buffer) => bytes + buffer.byteLength, 0);
}

/** The buffers of a mesh, to hand over to another thread without copying them. */
export function houseTransferables(meshes: readonly MeshBuffers[]): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const { parts, transport, eaves } of meshes) {
    if (eaves) buffers.add(eaves.buffer as ArrayBuffer);
    if (transport) for (const data of Object.values(transport)) buffers.add(data.buffer);
    for (const part of parts) for (const array of partArrays(part)) buffers.add(array.buffer as ArrayBuffer);
  }
  return [...buffers];
}
