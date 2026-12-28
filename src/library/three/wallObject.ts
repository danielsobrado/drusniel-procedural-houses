import { Group, Mesh, type Material, type Object3D } from 'three/webgpu';
import { acquireWallMaterials } from '../../kernel/construction/render/wallMaterials.js';
import type { HousePart } from '../HouseMesh';
import { wallParts, type WallMesh, type WallPiece } from '../walls/generateWall';
import type { Wall } from '../walls/Wall';
import { createHouseGeometry } from './houseGeometry';
import { HOUSE_WEATHER, type HouseWeather } from './houseWeather';
import { dressStones, knocks, planWays, posesAt, stillWays, type StonePose, type StoneWays } from './stoneMotion';

export interface WallObjectOptions {
  readonly weather?: HouseWeather;
  /** Stones travel to their places. Call `advance` on every frame while it says so. */
  readonly moving?: boolean;
}

export interface WallObject {
  /** Stands where the wall's points say, in their own coordinates. */
  readonly object: Object3D;
  readonly wall: Wall;
  readonly mesh: WallMesh;
  readonly materials: readonly Material[];
  /** Keys of the pieces it shows. Give them to the builder, and only what changed is built. */
  known(): ReadonlySet<string>;
  /** Shows a wall as it is now. Returns the pieces that stand where none stood before. */
  update(wall: Wall, mesh: WallMesh): readonly Object3D[];
  /** Lets time pass for stones on their way. Says how many knocked against another, and whether any still moves. */
  advance(seconds: number): { readonly knocks: number; readonly moving: boolean };
  dispose(): void;
}

/** Metres the filling stands back behind stones that move. */
const SUNK = 0.09;

interface Shown {
  readonly piece: WallPiece & { readonly parts: readonly HousePart[] };
  readonly group: Group;
  readonly ways: StoneWays | null;
  /** Height of the wall here before, beside what it is now: the filling follows the stones. */
  readonly grown: number;
  readonly foot: number;
  /** Seconds since its stones set out. */
  age: number;
}

interface Dress {
  readonly id: string;
  readonly materials: Readonly<Record<string, Material>>;
  release(): void;
}

/** Its lowest and highest point. */
function reachOf({ parts }: Shown['piece']): readonly [number, number] {
  let [low, high] = [Infinity, -Infinity];
  for (const { slot, positions } of parts) {
    if (slot === 'foliage') continue;
    for (let i = 1; i < positions.length; i += 3) {
      low = Math.min(low, positions[i] as number);
      high = Math.max(high, positions[i] as number);
    }
  }
  return low <= high ? [low, high] : [0, 0];
}

/** The wall a mesh belongs to, for picking. */
export function wallIdOf(object: Object3D): string | undefined {
  return object.userData.wallId as string | undefined;
}

export function createWallObject(wall: Wall, mesh: WallMesh, { weather = HOUSE_WEATHER, moving = false }: WallObjectOptions = {}): WallObject {
  const object = new Group();
  object.name = 'wall';
  const shown = new Map<string, Shown>();
  let present = wall;
  let shownMesh = mesh;
  let dress = acquireWallMaterials(wall, weather) as unknown as Dress;

  function show(piece: Shown['piece'], old: Shown | undefined, poses: readonly StonePose[]): Shown {
    const group = new Group();
    group.name = piece.id;
    const stone = piece.parts.find(({ slot }) => slot === 'stone');
    const stones = stone?.stones ?? null;
    const ways = stones && (moving ? planWays(stones, poses, Math.random) : stillWays(stones));
    for (const part of piece.parts) {
      const geometry = createHouseGeometry(part);
      if (part.slot === 'stone') dressStones(geometry, part === stone ? stones : null, ways);
      const child = new Mesh(geometry, dress.materials[part.slot]);
      child.name = part.slot;
      child.castShadow = child.receiveShadow = true;
      child.userData.wallId = present.id;
      group.add(child);
    }
    object.add(group);
    const [foot, top] = reachOf(piece);
    const before = old ? reachOf(old.piece)[1] : foot;
    const now: Shown = { piece, group, ways, foot, grown: moving ? Math.min(1, Math.max(0.01, (before - foot) / Math.max(0.01, top - foot))) : 1, age: 0 };
    pose(now);
    return now;
  }

  /** Tells the stones their age, and brings the filling and what grows on it up with them. */
  function pose({ group, ways, age, grown, foot }: Shown): void {
    const share = Math.min(1, age / Math.max(0.01, ways?.end ?? 0));
    const height = share >= 1 ? 1 : grown + (1 - grown) * share * share;
    for (const child of group.children) {
      child.userData.stoneAge = age;
      if (child.name === 'stone') continue;
      child.scale.y = height;
      child.position.y = foot * (1 - height);
      if (child.name === 'mortar') child.userData.stoneDepth = share >= 1 ? 0 : SUNK * Math.min(1, (1 - share) * 3);
    }
  }

  function advance(seconds: number): { knocks: number; moving: boolean } {
    let count = 0;
    let still = true;
    for (const piece of shown.values()) {
      const end = piece.ways?.end ?? 0;
      if (piece.age > end) continue;
      const before = piece.age;
      piece.age += seconds;
      if (piece.ways) count += knocks(piece.ways, before, piece.age);
      if (piece.age <= end) still = false;
      pose(piece);
    }
    return { knocks: count, moving: !still };
  }

  function drop({ group }: Shown): void {
    group.removeFromParent();
    for (const child of group.children) (child as Mesh).geometry.dispose();
  }

  function update(next: Wall, { pieces, ...rest }: WallMesh): readonly Object3D[] {
    const before = dress;
    present = next;
    dress = acquireWallMaterials(next, weather) as unknown as Dress;
    const fresh: Object3D[] = [];
    const wanted = new Set(pieces.map(({ id }) => id));
    // Stones may go from one piece to the next.
    const leaving = moving ? [...shown].filter(([id, { piece }]) => pieces.find((other) => other.id === id)?.key !== piece.key) : [];
    const poses = leaving.flatMap(([, { ways, age }]) => (ways ? posesAt(ways, age) : []));
    for (const [id, old] of shown) {
      if (wanted.has(id)) continue;
      drop(old);
      shown.delete(id);
    }
    for (const { id, key, parts } of pieces) {
      const old = shown.get(id);
      if (old?.piece.key === key) {
        if (dress.id !== before.id) for (const child of old.group.children) (child as Mesh).material = dress.materials[child.name] as Material;
        continue;
      }
      if (!parts) throw new Error(`Piece ${id} of ${next.id} was not built and is not shown.`);
      if (old) drop(old);
      const now = show({ id, key, parts }, old, poses);
      shown.set(id, now);
      if (!old) fresh.push(now.group);
    }
    before.release();
    shownMesh = { ...rest, pieces: [...shown.values()].map(({ piece }) => piece) };
    return fresh;
  }

  update(wall, mesh);
  return {
    object,
    get wall() {
      return present;
    },
    get mesh() {
      return shownMesh;
    },
    get materials() {
      return Object.values(dress.materials);
    },
    known: () => new Set([...shown.values()].map(({ piece }) => piece.key)),
    update,
    advance,
    dispose() {
      object.removeFromParent();
      for (const piece of shown.values()) drop(piece);
      shown.clear();
      dress.release();
    }
  };
}

/** Triangles in everything a wall shows; `stats` counts only the last build. */
export function wallTriangles({ mesh }: WallObject): number {
  return wallParts(mesh).parts.reduce((sum, { indices }) => sum + indices.length / 3, 0);
}

