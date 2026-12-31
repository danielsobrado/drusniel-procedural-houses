import { LOD, Sphere, Vector3, type Camera } from 'three/webgpu';
import { craft } from '../../kernel/craft/settings.generated.js';
import type { HouseMesh } from '../HouseMesh';

const settings = craft.projection;
export type ViewportHeight = number | (() => number);

export function detailBounds(meshes: readonly HouseMesh[]): Sphere {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const v = new Vector3();
  for (const { bounds } of meshes) {
    low.min(v.fromArray(bounds.min));
    high.max(v.fromArray(bounds.max));
  }
  const radius = high.distanceTo(low) / 2;
  return new Sphere(low.add(high).multiplyScalar(0.5), radius);
}

/** Conservative feature size in local metres, calibrated by the largest extent of the design. */
export function detailError(mesh: HouseMesh, reference: HouseMesh, scale: number): number {
  const { min, max } = reference.bounds;
  const extent = Math.max(settings.minimumSize, max[0]-min[0], max[1]-min[1], max[2]-min[2]);
  const fraction = { near: 0, street: 0, middle: settings.middleError, far: settings.farError, shell: settings.shellError }[mesh.level];
  return extent * fraction * scale;
}

export function focalPixels(camera: Camera, height?: ViewportHeight): number {
  const pixels = typeof height === 'function' ? height() : height;
  const viewport = pixels && Number.isFinite(pixels) && pixels > 0 ? pixels : settings.referenceHeight;
  return Math.abs(camera.projectionMatrix.elements[5]) * viewport / 2;
}

export function projectedLevel(camera: Camera, sphere: Sphere, focal: number, errors: readonly number[], previous: number, scale: number): number {
  const m = camera.matrixWorldInverse.elements;
  const {x,y,z} = sphere.center;
  const perspective = camera.projectionMatrix.elements[15] === 0;
  const depth = perspective ? -(m[2]*x + m[6]*y + m[10]*z + m[14]) - sphere.radius : 1;
  if (depth <= 0) return 0;
  const budget = settings.errorPixels * depth;
  let level = 0;
  for (let i = 1; i < errors.length; i++) {
    const threshold = i <= previous ? 1 + settings.hysteresis : 1;
    if ((errors[i] as number) * scale * focal <= budget * threshold) level = i;
    else break;
  }
  return level;
}

export class ProjectedHouseLOD extends LOD {
  private selected = 0;
  private readonly world = new Sphere();
  public constructor(private readonly bounds: Sphere, private readonly errors: number[], private readonly height?: ViewportHeight) {
    super();
  }
  public override clone(): this {
    return new ProjectedHouseLOD(this.bounds.clone(), this.errors.slice(), this.height).copy(this) as this;
  }
  public override getCurrentLevel(): number { return this.selected; }
  public override update(camera: Camera): void {
    this.world.copy(this.bounds).applyMatrix4(this.matrixWorld);
    this.selected = projectedLevel(camera, this.world, focalPixels(camera, this.height), this.errors, this.selected, this.matrixWorld.getMaxScaleOnAxis());
    for (let i = 0; i < this.levels.length; i++) this.levels[i]!.object.visible = i === this.selected;
  }
}
