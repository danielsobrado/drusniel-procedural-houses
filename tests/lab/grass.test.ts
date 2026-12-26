import { PerspectiveCamera } from 'three/webgpu';
import { expect, test } from 'vitest';
import { GRASS_REACHES, GrassCells, TUFT } from '../../src/engine/grassCells';

const SIDE = 60;
const tufts = new Float32Array(SIDE * SIDE * TUFT);
for (let i = 0; i < SIDE * SIDE; i += 1) tufts.set([(i % SIDE) - SIDE / 2 + 0.5, Math.floor(i / SIDE) - SIDE / 2 + 0.5, 0, 0.3], i * TUFT);

function look(from: readonly [number, number, number], share = 1) {
  const cells = new GrassCells();
  cells.fill(tufts, SIDE * SIDE);
  const camera = new PerspectiveCamera(40, 1.6, 0.1, 500);
  camera.position.set(...from);
  camera.lookAt(0, 0, 0);
  const buffers = GRASS_REACHES.map(() => new Float32Array(tufts.length));
  return { cells, camera, buffers, counts: cells.collect(camera, share, buffers) as readonly number[] };
}

test('every tuft in sight is drawn, by the kind its distance asks for', () => {
  const { camera, buffers, counts } = look([0, 2, 14]);
  const held = buffers.map((buffer, kind) => new Set(Array.from({ length: counts[kind] as number }, (_, i) => `${buffer[i * TUFT]} ${buffer[i * TUFT + 1]}`)));
  for (let x = -2.5; x < 3; x += 1) for (let z = -20.5; z < 5; z += 1) {
    const away = Math.hypot(x - camera.position.x, camera.position.y, z - camera.position.z);
    const kind = GRASS_REACHES.findIndex((reach) => away < reach);
    expect(held[kind]?.has(`${x} ${z}`), `${x} ${z}`).toBe(true);
  }
});

test('what lies behind the camera is left out, and the same view costs nothing twice', () => {
  const { cells, camera, buffers, counts } = look([0, 2, 0.1]);
  expect(counts.reduce((sum, count) => sum + count, 0)).toBeLessThan((SIDE * SIDE) / 2);
  expect(cells.collect(camera, 1, buffers)).toBeNull();
  camera.position.x += 0.01;
  expect(cells.collect(camera, 1, buffers)).toBeNull();
  expect(cells.collect(camera, 0.5, buffers)).not.toBeNull();
});

test('a thinner meadow is a part of the full one, spread over all of it', () => {
  const full = look([0, 60, 0.1]), thin = look([0, 60, 0.1], 0.5);
  const sum = (counts: readonly number[]) => counts.reduce((all, count) => all + count, 0);
  expect(sum(thin.counts) / sum(full.counts)).toBeCloseTo(0.5, 1);
});
