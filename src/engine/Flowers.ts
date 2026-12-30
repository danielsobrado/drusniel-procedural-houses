import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, distance, fract, mix, positionGeometry, sin, smoothstep, transformNormalToView, uniform, vec3 } from 'three/tsl';
import type { Palette } from '../config/labConfig';
import { TUFT } from './grassCells';

const LEAF = new THREE.Color('#4d7038');
/** Metres at which the last of them has shrunk to nothing. */
const REACH = 55;

/** A triangle fan or a spike, unit sized; `bloom` is 0 for the stem and 1 for the petals. */
type Model = { readonly positions: number[]; readonly bloom: number[] };

function add(model: Model, bloom: number, ...corners: readonly (readonly [number, number, number])[]): void {
  for (const corner of corners) {
    model.positions.push(...corner);
    model.bloom.push(bloom);
  }
}

/** Five petals in a shallow cup on a stem. */
function cup(): Model {
  const model: Model = { positions: [], bloom: [] };
  const rim = Array.from({ length: 5 }, (_, i) => [Math.cos(i * Math.PI * 0.4) * 0.34, 1.07, Math.sin(i * Math.PI * 0.4) * 0.34] as const);
  rim.forEach((corner, i) => add(model, 1, [0, 1, 0], rim[(i + 1) % 5] as typeof corner, corner));
  add(model, 0, [-0.03, 0, 0], [0.03, 0, 0], [0, 1, 0]);
  return model;
}

/** Florets in tiers up a stem, as lupins carry them. */
function spike(): Model {
  const model: Model = { positions: [], bloom: [] };
  for (let tier = 0; tier < 5; tier += 1) {
    const [y, r] = [0.5 + tier * 0.15, 0.2 - tier * 0.03];
    for (let side = 0; side < 3; side += 1) {
      const at = (turn: number): readonly [number, number, number] => [Math.cos(turn) * r, y, Math.sin(turn) * r];
      const turn = (side / 3) * Math.PI * 2 + tier;
      add(model, 0.72 + tier * 0.07, at(turn + 2.1), at(turn), [0, y + 0.24, 0]);
    }
  }
  add(model, 0, [-0.035, 0, 0], [0.035, 0, 0], [0, 0.7, 0]);
  return model;
}

/** What blooms in the meadow: one kind lies in carpets, the other stands in clumps between them. */
const KINDS = [
  { model: cup, most: 5200, size: [0.24, 0.44], grows: (drift: number) => drift > -0.12 },
  { model: spike, most: 800, size: [0.3, 0.52], grows: (drift: number) => drift < -0.6 }
] as const;

export class Flowers {
  public readonly object = new THREE.Group();

  private readonly kinds = KINDS.map(({ model, most }) => {
    const { positions, bloom } = model();
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    // Never read, but every lit material asks for one.
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute('bloom', new THREE.Float32BufferAttribute(bloom, 1));
    const places = new THREE.InstancedBufferAttribute(new Float32Array(most * TUFT), TUFT);
    geometry.setAttribute('place', places);
    geometry.instanceCount = 0;
    const color = uniform(new THREE.Color());
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
    const place = attribute<'vec4'>('place', 'vec4');
    const foot = vec3(place.x, place.z, place.y);
    const tone = fract(sin(place.x.mul(12.9898).add(place.y.mul(78.233))).mul(43758.5));
    const [c, s] = [cos(tone.mul(628)), sin(tone.mul(628))];
    const { x, y, z } = positionGeometry;
    const size = place.w.mul(smoothstep(REACH, REACH * 0.55, distance(cameraPosition, foot)));
    material.positionNode = vec3(x.mul(c).add(z.mul(s)).add(y.mul(tone.sub(0.5)).mul(0.24)), y, z.mul(c).sub(x.mul(s))).mul(size).add(foot);
    const petals = attribute<'float'>('bloom', 'float');
    material.colorNode = mix(uniform(LEAF), color.mul(tone.mul(0.34).add(0.78)).mul(petals), smoothstep(0, 0.5, petals));
    material.normalNode = transformNormalToView(vec3(0, 1, 0)).normalize();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.object.add(mesh);
    return { mesh, geometry, material, places, color, planted: 0 };
  });

  public constructor() {
    this.object.name = 'flowers';
  }

  /** Lets some of the tufts of a meadow bloom, `count` of them as Grass lays them out. */
  public plant(tufts: Float32Array, count: number): void {
    this.kinds.forEach((kind, index) => {
      const { most, size, grows } = KINDS[index] as (typeof KINDS)[number];
      kind.planted = 0;
      for (let i = 0; i < count && kind.planted < most; i += 1) {
        const [x, z, y] = [tufts[i * TUFT] as number, tufts[i * TUFT + 1] as number, tufts[i * TUFT + 2] as number];
        if (!grows(Math.sin(x * 0.41 + 2 * Math.sin(z * 0.23)) * Math.cos(z * 0.37 - x * 0.11))) continue;
        const luck = Math.abs(Math.sin(x * 127.1 + z * 311.7) * 43758.5) % 1;
        kind.places.array.set([x + 0.05, z + 0.05, y, size[0] + (size[1] - size[0]) * luck], kind.planted * TUFT);
        kind.planted += 1;
      }
      kind.places.needsUpdate = true;
    });
  }

  /** `amount` is how much of the meadow shows, 0 to 1. */
  public setLook(amount: number, flowers: Palette['flowers'] | undefined): void {
    this.kinds.forEach(({ mesh, geometry, color, planted }, index) => {
      geometry.instanceCount = Math.round(planted * Math.min(1, amount * (flowers?.share ?? 0) * 6));
      mesh.visible = geometry.instanceCount > 0;
      if (flowers) color.value.set(flowers.colors[index] as string);
    });
  }

  public dispose(): void {
    for (const { geometry, material } of this.kinds) {
      geometry.dispose();
      material.dispose();
    }
  }
}
