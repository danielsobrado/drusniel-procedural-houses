import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import { describe, expect, test } from 'vitest';
import {
  interiorMappedRoom,
  interiorRoomAtlas,
  intersectRoomBox,
} from '../../src/kernel/materials/interiorMapping.js';
import { glazeWindowRecess } from '../../src/kernel/materials/windowGlass.js';

describe('intersectRoomBox', () => {
  test('straight-on ray hits the back wall at centre with t equal to depth', () => {
    const unitHit = intersectRoomBox({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(unitHit.face).toBe('back');
    expect(unitHit.u).toBeCloseTo(0.5, 6);
    expect(unitHit.v).toBeCloseTo(0.5, 6);
    expect(unitHit.t).toBeCloseTo(1, 6);

    const deepHit = intersectRoomBox({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, 1.35);
    expect(deepHit.face).toBe('back');
    expect(deepHit.u).toBeCloseTo(0.5, 6);
    expect(deepHit.v).toBeCloseTo(0.5, 6);
    expect(deepHit.t).toBeCloseTo(1.35, 6);
  });

  test('angled rays hit left, right, ceiling, and floor faces with bounded u, v and finite positive t', () => {
    const cases = [
      {
        label: 'left',
        origin: { x: 0, y: 0.1, z: 0 },
        dir: { x: -1, y: 0, z: -1 },
        expectedFace: 'left' as const,
        expectedU: 0.5,
        expectedV: 0.6,
        expectedT: 0.5,
      },
      {
        label: 'right',
        origin: { x: 0, y: -0.15, z: 0 },
        dir: { x: 1, y: 0, z: -1 },
        expectedFace: 'right' as const,
        expectedU: 0.5,
        expectedV: 0.35,
        expectedT: 0.5,
      },
      {
        label: 'ceiling',
        origin: { x: -0.2, y: 0, z: 0 },
        dir: { x: 0, y: 1, z: -1 },
        expectedFace: 'ceiling' as const,
        expectedU: 0.3,
        expectedV: 0.5,
        expectedT: 0.5,
      },
      {
        label: 'floor',
        origin: { x: 0.25, y: 0, z: 0 },
        dir: { x: 0, y: -1, z: -1 },
        expectedFace: 'floor' as const,
        expectedU: 0.75,
        expectedV: 0.5,
        expectedT: 0.5,
      },
    ];

    for (const c of cases) {
      const hit = intersectRoomBox(c.origin, c.dir, 1);
      expect(hit.face, c.label).toBe(c.expectedFace);
      expect(hit.u, c.label).toBeCloseTo(c.expectedU, 6);
      expect(hit.v, c.label).toBeCloseTo(c.expectedV, 6);
      expect(hit.t, c.label).toBeCloseTo(c.expectedT, 6);
      expect(hit.u, c.label).toBeGreaterThanOrEqual(0);
      expect(hit.u, c.label).toBeLessThanOrEqual(1);
      expect(hit.v, c.label).toBeGreaterThanOrEqual(0);
      expect(hit.v, c.label).toBeLessThanOrEqual(1);
      expect(Number.isFinite(hit.t), c.label).toBe(true);
      expect(hit.t, c.label).toBeGreaterThan(0);
    }
  });

  test('grazing near-parallel rays do not produce NaN or Infinity', () => {
    const rays = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: -1e-9 },
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0.2, z: -1e-9 },
      { x: 0, y: -1, z: 0 },
    ];

    for (const dir of rays) {
      const hit = intersectRoomBox({ x: 0.1, y: -0.1, z: 0 }, dir, 1.35);
      expect(Number.isFinite(hit.u)).toBe(true);
      expect(Number.isFinite(hit.v)).toBe(true);
      expect(Number.isFinite(hit.t)).toBe(true);
      expect(hit.u).toBeGreaterThanOrEqual(0);
      expect(hit.u).toBeLessThanOrEqual(1);
      expect(hit.v).toBeGreaterThanOrEqual(0);
      expect(hit.v).toBeLessThanOrEqual(1);
      expect(hit.t).toBeGreaterThan(0);
    }
  });
});

describe('interiorRoomAtlas', () => {
  test('returns a cached shared THREE.Texture safely in headless Node', () => {
    const first = interiorRoomAtlas();
    const second = interiorRoomAtlas();

    expect(first).toBeInstanceOf(THREE.Texture);
    expect(first.userData.sharedSurface).toBe(true);
    expect(first.name).toBe('interior-room-atlas');
    expect(second).toBe(first);
  });
});

describe('TSL shader composition', () => {
  test('interiorMappedRoom builds dayRoom and litRoom TSL nodes without throwing', () => {
    const result = interiorMappedRoom({
      dusk: float(0.5),
      fire: float(0.5),
      lamp: float(1),
      evening: float(1),
    });

    expect(result.dayRoom).toBeDefined();
    expect(result.dayRoom).not.toBeNull();
    expect(result.litRoom).toBeDefined();
    expect(result.litRoom).not.toBeNull();
  });

  test('glazeWindowRecess populates PBR and emissive TSL nodes on MeshStandardNodeMaterial', () => {
    const material = new THREE.MeshStandardNodeMaterial();
    const mockWeather = {
      dusk: float(0.5),
      heraldry: float(1),
      amber: float(0.25),
    };

    glazeWindowRecess(material, mockWeather, null);

    expect(material.colorNode).toBeTruthy();
    expect(material.roughnessNode).toBeTruthy();
    expect(material.metalnessNode).toBeTruthy();
    expect(material.emissiveNode).toBeTruthy();
  });
});
