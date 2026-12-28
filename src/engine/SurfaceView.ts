import * as THREE from 'three/webgpu';
import type { HousePart } from '../library/index';
import type { LabStage } from './LabStage';
import { rayDistance, runsOf, type PartRuns } from './partRay';

const COLOUR = '#f0c868';
const STRENGTH = { pointed: 0.22, chosen: 0.34 } as const;
const FLASH_SECONDS = 0.9;

export type Mark = keyof typeof STRENGTH;

function geometryOf({ positions, normals, indices }: HousePart): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function markMaterial(opacity: number): THREE.MeshBasicNodeMaterial {
  return new THREE.MeshBasicNodeMaterial({ color: COLOUR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** The surfaces of a house, unseen, for finding what is under a finger and for lighting it up. */
export class SurfaceView {
  private readonly group = new THREE.Group();
  private runs: readonly PartRuns[] = [];
  private readonly caster = new THREE.Raycaster();
  private readonly marks: Record<Mark, { readonly material: THREE.MeshBasicNodeMaterial; readonly group: THREE.Group; region: string | null }>;
  private left = 0;
  private readonly fade = (seconds: number): boolean => {
    if (this.left <= 0) return false;
    this.left -= seconds;
    this.marks.chosen.material.opacity = Math.max(0, STRENGTH.chosen * 1.7 * (this.left / FLASH_SECONDS));
    if (this.left <= 0) this.mark('chosen', null);
    return true;
  };

  public constructor(private readonly stage: LabStage, parent: THREE.Object3D) {
    const mark = (kind: Mark) => {
      const group = new THREE.Group();
      this.group.add(group);
      return { material: markMaterial(STRENGTH[kind]), group, region: null };
    };
    this.marks = { pointed: mark('pointed'), chosen: mark('chosen') };
    parent.add(this.group);
    stage.tasks.add(this.fade);
  }

  public set(parts: readonly HousePart[]): void {
    this.clear();
    this.runs = parts.map(runsOf);
  }

  public clear(): void {
    this.mark('pointed', null);
    this.mark('chosen', null);
    this.runs = [];
  }

  /** The surface at a place of the page, seen from the camera. */
  public pick(place: { readonly clientX: number; readonly clientY: number }): string | null {
    return this.meet(place).found;
  }

  /** How far away the house is at a place of the page. Infinite beside it. */
  public distance(place: { readonly clientX: number; readonly clientY: number }): number {
    return this.meet(place).nearest;
  }

  /** The place of the house at a place of the page, in the world, or null beside it. */
  public spot(place: { readonly clientX: number; readonly clientY: number }): THREE.Vector3 | null {
    const { nearest } = this.meet(place);
    return Number.isFinite(nearest) ? this.caster.ray.at(nearest, new THREE.Vector3()) : null;
  }

  private meet({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): { readonly found: string | null; readonly nearest: number } {
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect();
    this.caster.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), this.stage.camera);
    const { origin, direction } = this.caster.ray;
    let nearest = Infinity;
    let found: string | null = null;
    for (const run of this.runs) {
      const distance = rayDistance(run, origin.toArray(), direction.toArray(), nearest);
      if (distance < nearest) [nearest, found] = [distance, run.part.region?.id ?? null];
    }
    return { found, nearest };
  }

  /** Lights a surface up until another one is, or null. */
  public mark(kind: Mark, region: string | null): void {
    const mark = this.marks[kind];
    if (kind === 'chosen') {
      this.left = 0;
      mark.material.opacity = STRENGTH.chosen;
    }
    if (mark.region === region) return;
    mark.region = region;
    for (const child of mark.group.children) (child as THREE.Mesh).geometry.dispose();
    mark.group.clear();
    if (region !== null) for (const { part } of this.runs) if (part.region?.id === region) mark.group.add(new THREE.Mesh(geometryOf(part), mark.material));
    this.stage.look();
  }

  /** Lights a surface up for a moment, so that its own colour can be judged after. */
  public flash(region: string): void {
    this.mark('chosen', region);
    this.left = FLASH_SECONDS;
  }
}
