import { DataTexture } from 'three/webgpu';
import { expect, test } from 'vitest';
import { Shelf } from '../../src/engine/Shelf';
import { createSharedMaps } from '../../src/kernel/workshop/SharedMaps.js';

function thing(bytes: number): { readonly bytes: number; gone: number; dispose(): void } {
  return { bytes, gone: 0, dispose() { this.gone += 1; } };
}

test('a shelf holds so many bytes, and what lay longest goes first', () => {
  const shelf = new Shelf<ReturnType<typeof thing>>(100);
  const [a, b, c] = [thing(40), thing(40), thing(40)];
  shelf.put('a', a);
  shelf.put('b', b);
  expect(shelf.take('a')).toBe(a);
  shelf.put('a', a);
  shelf.put('c', c);
  expect([a.gone, b.gone, c.gone]).toEqual([0, 1, 0]);
  expect(shelf.bytes).toBe(80);
  expect(shelf.take('b')).toBeUndefined();
  shelf.clear();
  expect([a.gone, b.gone, c.gone, shelf.bytes]).toEqual([1, 1, 1, 0]);
});

test('a surface is uploaded once, stays while somebody uses it and goes when there is no room', () => {
  const gone: string[] = [];
  const make = (name: string) => () => {
    const texture = new DataTexture(new Uint8Array(4 * 64), 8, 8);
    texture.addEventListener('dispose', () => gone.push(name));
    return texture;
  };
  const maps = createSharedMaps(400);
  const [first, second] = [maps.take('a', make('a')), maps.take('a', make('again'))];
  expect(second.texture).toBe(first.texture);
  expect(maps.stats.saved).toBeGreaterThan(0);
  first.release();
  first.release();
  expect(maps.stats.idle).toBe(0);
  second.release();
  expect(gone).toEqual([]);
  // Taken up again from what was kept.
  const third = maps.take('a', make('again'));
  expect(third.texture).toBe(first.texture);
  const other = maps.take('b', make('b'));
  other.release();
  third.release();
  expect(gone).toEqual(['b']);
  expect(maps.stats.textures).toBe(1);
});
