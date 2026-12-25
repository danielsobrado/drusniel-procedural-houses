import { Group, Mesh, type Material, type Object3D } from 'three/webgpu';
import { acquireWallMaterials } from '../../kernel/construction/render/wallMaterials.js';
import type { HousePart } from '../HouseMesh';
import { wallParts, type WallMesh, type WallPiece } from '../walls/generateWall';
import type { Wall } from '../walls/Wall';
import { createHouseGeometry } from './houseGeometry';
import { HOUSE_WEATHER, type HouseWeather } from './houseWeather';

export interface WallObjectOptions {
  readonly weather?: HouseWeather;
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
  dispose(): void;
}

interface Shown {
  readonly piece: WallPiece & { readonly parts: readonly HousePart[] };
  readonly group: Group;
}

interface Dress {
  readonly id: string;
  readonly materials: Readonly<Record<string, Material>>;
  release(): void;
}

/** The wall a mesh belongs to, for picking. */
export function wallIdOf(object: Object3D): string | undefined {
  return object.userData.wallId as string | undefined;
}

export function createWallObject(wall: Wall, mesh: WallMesh, { weather = HOUSE_WEATHER }: WallObjectOptions = {}): WallObject {
  const object = new Group();
  object.name = 'wall';
  const shown = new Map<string, Shown>();
  let present = wall;
  let shownMesh = mesh;
  let dress = acquireWallMaterials(wall, weather) as unknown as Dress;

  function show(piece: Shown['piece']): Shown {
    const group = new Group();
    group.name = piece.id;
    for (const part of piece.parts) {
      const child = new Mesh(createHouseGeometry(part), dress.materials[part.slot]);
      child.name = part.slot;
      child.castShadow = child.receiveShadow = true;
      child.userData.wallId = present.id;
      group.add(child);
    }
    object.add(group);
    return { piece, group };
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
      const now = show({ id, key, parts });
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

