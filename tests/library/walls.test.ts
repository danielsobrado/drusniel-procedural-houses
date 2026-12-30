import { describe, expect, it } from 'vitest';
import { createHouseWallSegments, pushOutOfWalls } from '../../src/library/collision';
import {
  addWallPoint, buildWallPiece, carveWalls, drawTerrace, drawWall, generateWall, levelWallTop, moveWall, moveWallPoint, openWall, parseWalls, planWall, pointOnWall, raiseWall, removeWallPoint,
  sampleWallGround, serializeWalls, snapWallPoint, wallCrossesItself, wallHeightAt, wallLength, wallParts, withWallLook, WALL_STYLES, type Wall
} from '../../src/library/walls/index';
import { createWallBuilder, createWallObject, exportWallsGlb, wallTriangles } from '../../src/library/three/index';

const wave = Array.from({ length: 60 }, (_, i) => ({ x: i * 0.25 - 7, z: Math.sin(i / 9) * 2 }));
const straight = (id = 'wall-1'): Wall => drawWall([{ x: -6, z: 0 }, { x: 6, z: 0 }], { id, shape: 'line' }) as Wall;

describe('drawing walls', () => {
  it('follows the hand, draws lines and closes rings', () => {
    const wall = drawWall(wave, { id: 'a' }) as Wall;
    expect(wallLength(wall)).toBeGreaterThan(14.75);
    expect(wall.path.closed).toBe(false);
    expect(wallLength(straight())).toBeCloseTo(12, 2);
    const ring = drawWall([{ x: 0, z: 0 }, { x: 3, z: 0 }], { id: 'c', shape: 'circle' }) as Wall;
    expect(ring.path.closed).toBe(true);
    expect(wallLength(ring)).toBeCloseTo(Math.PI * 6, 0);
    expect(drawWall([{ x: 0, z: 0 }, { x: 0.1, z: 0 }], { id: 'd' })).toBeNull();
  });

  it('tells when a wall crosses itself', () => {
    const eight = Array.from({ length: 50 }, (_, i) => ({ x: Math.sin(1 + i / 8) * 5, z: Math.sin(2 + i / 4) * 4 }));
    expect(wallCrossesItself(drawWall(eight, { id: 'e' }) as Wall)).toBe(true);
    expect(wallCrossesItself(straight())).toBe(false);
  });

  it('survives a file', () => {
    const wall = openWall(drawWall(wave, { id: 'a' }) as Wall, { x: 0, z: 0 }, { kind: 'arch' });
    expect(parseWalls(serializeWalls([wall]))).toEqual([wall]);
    expect(() => parseWalls('{"format":"other"}')).toThrow(/no walls/);
  });
});

describe('building walls', () => {
  it.each(WALL_STYLES.map(({ id }) => id))('builds %s at every level', (style) => {
    const wall = drawWall(wave.slice(0, 30), { id: 'a', look: { style, top: 'crenellated' } }) as Wall;
    const [near, far] = (['near', 'far'] as const).map((level) => generateWall(wall, { level }));
    expect(near?.stats.stones).toBeGreaterThan(10);
    expect(far?.stats.triangles).toBeLessThanOrEqual(near?.stats.triangles as number);
    for (const { positions, normals, indices } of wallParts(near as NonNullable<typeof near>).parts) {
      expect(normals.length).toBe(positions.length);
      expect(positions.every(Number.isFinite)).toBe(true);
      expect(Math.max(...indices)).toBeLessThan(positions.length / 3);
    }
  });

  it('builds one piece as it builds them all', () => {
    const wall = straight(), whole = generateWall(wall);
    const planned = planWall(wall, { maxModuleLength: 6 }).modules;
    expect(planned.map(({ id }) => id)).toEqual(whole.pieces.map(({ id }) => id));
    planned.forEach(({ placements, pathInterval, frame: { origin: [x, z] } }, index) => {
      const { meshes } = buildWallPiece({ record: wall, placements, moduleOrigin: { x, z }, pathInterval, lodBand: 'near', includeGrowth: true });
      const corners = (sum: number, mesh: (typeof meshes)[number]) => sum + (mesh.index ?? (mesh.attributes.position as { array: Float32Array }).array).length / (mesh.index ? 1 : 3);
      const indices = whole.pieces[index]?.parts?.reduce((sum, part) => sum + part.indices.length, 0);
      expect(meshes.reduce(corners, 0)).toBe(indices);
    });
  });

  it('builds the same stones twice, and again only what an edit touched', () => {
    const wall = straight();
    const first = generateWall(wall);
    const known = new Set(first.pieces.map(({ key }) => key));
    expect(generateWall(wall).pieces.map(({ key }) => key)).toEqual([...known]);
    expect(generateWall(wall, { known }).pieces.every(({ parts }) => parts === null)).toBe(true);
    const raised = generateWall(raiseWall(wall, { x: 5, z: 0 }, 1, { radius: 1 }), { known });
    const built = raised.pieces.filter(({ parts }) => parts !== null).length;
    expect(built).toBeGreaterThan(0);
    expect(built).toBeLessThan(raised.pieces.length);
    for (const look of [{ thickness: 1 }, { height: 4 }, { style: 'ashlar' }, { growth: false }] as const) {
      expect(generateWall(withWallLook(wall, look), { known }).pieces.every(({ parts }) => parts !== null), JSON.stringify(look)).toBe(true);
    }
  });

  it('stands on the land it is given', () => {
    const wall = straight();
    const lowest = (mesh: ReturnType<typeof generateWall>): number =>
      wallParts(mesh).parts.reduce((least, { positions }) => positions.reduce((low, value, i) => (i % 3 === 1 ? Math.min(low, value) : low), least), Infinity);
    const flat = lowest(generateWall(wall));
    expect(lowest(generateWall(wall, { ground: sampleWallGround(wall, () => 5) }))).toBeCloseTo(flat + 5, 3);
  });
});

describe('changing walls', () => {
  it('carves what a line crosses, and leaves other walls alone', () => {
    const [near, far] = [straight('near'), moveWall(straight('far'), 0, 30)];
    const [cut, same] = carveWalls([near, far], [{ x: 1, z: -3 }, { x: 1, z: 0 }, { x: 1, z: 3 }]);
    expect(cut?.features).toHaveLength(1);
    expect(cut?.features[0]?.kind).toBe('arch');
    expect(same).toBe(far);
    const [door] = carveWalls([near], [{ x: 1, z: -3 }, { x: 1, z: -0.4 }]);
    expect(door?.features[0]?.kind).toBe('door');
    const [window] = carveWalls([near], [{ x: 1, z: -3 }, { x: 1, z: 3 }], { kind: 'window' });
    expect(window?.features[0]?.kind).toBe('window');
  });

  it('lets a walker through an arch and not through the wall', () => {
    const wall = openWall(straight(), { x: 2, z: 0 }, { kind: 'arch' });
    const segments = createHouseWallSegments(wallParts(generateWall(wall, { level: 'far' })));
    const at = (x: number): number => Math.hypot(...pushOutOfWalls(segments, x, 0.4, 0.3).map((value, i) => value - [x, 0.4][i]!) as [number, number]);
    expect(at(2)).toBeLessThan(0.01);
    expect(at(-3)).toBeGreaterThan(0.05);
  });

  it('pushes colliding carved arches apart so their stone rings never overlap', () => {
    const first = openWall(straight(), { x: 0, z: 0 }, { kind: 'arch' });
    const both = openWall(first, { x: 0.4, z: 0 }, { kind: 'arch' });
    expect(both.features).toHaveLength(2);
    const [a, b] = both.features.map((f) => pointOnWall(both, f));
    const sep = Math.hypot(a!.x - b!.x, a!.z - b!.z);
    const minSep = (both.features[0]!.width + both.features[1]!.width) / 2 + 0.54;
    expect(sep).toBeGreaterThanOrEqual(minSep);
  });

  it('raises, lowers and levels the top', () => {
    const wall = straight();
    const middle = wallLength(wall) / 2;
    const before = wallHeightAt(wall, middle);
    const up = raiseWall(wall, { x: 0, z: 0 }, 1.5);
    expect(wallHeightAt(up, middle)).toBeCloseTo(before + 1.5, 1);
    expect(wallHeightAt(raiseWall(wall, { x: 0, z: 0 }, -1), middle)).toBeCloseTo(before - 1, 1);
    expect(levelWallTop(up).top.profile).toHaveLength(0);
    expect(wallHeightAt(withWallLook(up, { height: 4.6 }), middle)).toBeCloseTo(before + 3.5, 1);
  });

  it('moves, adds and removes points, and closes a loop on its own end', () => {
    const wall = drawWall([{ x: 0, z: 0 }, { x: 8, z: 0 }], { id: 'a', shape: 'line' }) as Wall;
    const more = addWallPoint(wall, { x: 4, z: 0.2 });
    expect(more.path.anchors).toHaveLength(3);
    const middle = more.path.anchors[1]!.id;
    expect(moveWallPoint(more, middle, { x: 4, z: 3 }).path.anchors[1]!.position).toEqual([4, 3]);
    expect(removeWallPoint(more, middle).path.anchors).toHaveLength(2);
    expect(() => removeWallPoint(wall, wall.path.anchors[0]!.id)).toThrow();
    const open = drawWall([{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 8 }, { x: 0, z: 8 }, { x: 0, z: 2 }], { id: 'b' }) as Wall;
    const last = open.path.anchors.at(-1)!.id;
    const snap = snapWallPoint(open, last, { x: 0.1, z: 0.1 });
    expect(snap?.closesLoop).toBe(true);
    expect(moveWallPoint(open, last, { x: 0.1, z: 0.1 }, snap).path.closed).toBe(true);
  });
});

describe('showing walls', () => {
  it('swaps only the pieces that changed', async () => {
    const builder = createWallBuilder();
    const wall = straight();
    const object = createWallObject(wall, await builder.build(wall));
    const before = [...object.object.children];
    const height = object.mesh.bounds.max[1];
    expect(wallTriangles(object)).toBeGreaterThan(0);
    const next = raiseWall(wall, { x: 5, z: 0 }, 1, { radius: 1 });
    expect(object.update(next, await builder.build(next, { known: object.known() }))).toHaveLength(0);
    const kept = object.object.children.filter((child) => before.includes(child));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(before.length);
    expect(object.mesh.bounds.max[1]).toBeGreaterThan(height + 0.4);
    object.dispose();
    builder.dispose();
    await expect(builder.build(wall)).rejects.toThrow(/closed/);
  });

  it('exports what it shows', async () => {
    // GLTFExporter reads its blobs with a FileReader, which Node lacks.
    class Reader {
      public result: unknown = null;
      public onloadend: (() => void) | null = null;
      public readAsArrayBuffer(blob: Blob): void {
        void blob.arrayBuffer().then((buffer) => {
          this.result = buffer;
          this.onloadend?.();
        });
      }
    }
    Object.assign(globalThis, { FileReader: Reader });
    const wall = straight();
    const object = createWallObject(wall, generateWall(wall, { level: 'far' }));
    const text = await (await exportWallsGlb([object])).text();
    expect(text.startsWith('glTF')).toBe(true);
    expect(text).toContain('drusniel-walls');
    object.dispose();
  });

  it('draws a closed square wall and square terrace from centre outward', () => {
    const wall = drawWall([{ x: 0, z: 0 }, { x: 4, z: 2 }], { id: 'square-wall', shape: 'square' });
    expect(wall).not.toBeNull();
    expect(wall!.path.closed).toBe(true);
    expect(wall!.path.anchors).toHaveLength(4);
    expect(wall!.path.segments).toHaveLength(4);
    expect(wall!.path.anchors.map((a) => a.position)).toEqual([[-4, -4], [4, -4], [4, 4], [-4, 4]]);
    const terrace = drawTerrace([{ x: 0, z: 0 }, { x: 3, z: 1 }], { id: 'square-terrace', shape: 'square', height: 1.6 });
    expect(terrace).not.toBeNull();
    expect(terrace!.path.closed).toBe(true);
    expect(terrace!.dimensions.height).toBe(1.6);
  });
});
