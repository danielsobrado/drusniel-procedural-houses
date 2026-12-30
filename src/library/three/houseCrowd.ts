import { geometryView, indirectCrowd, supportsIndirect } from './indirectCrowd.js';
import { Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Sphere, type WebGPURenderer, type Camera, type Mesh } from 'three/webgpu';
import type { HouseLevel, HouseMesh } from '../HouseMesh';
import type { GroundContact } from './groundContact';
import type { HouseObject } from './houseObject';
import { detailBounds, detailError, focalPixels, projectedLevel } from './projectedDetail';

/** What only a light sees: turn this layer on for the camera of its shadow. */
export const HOUSE_SHADOW_LAYER = 2;

export interface HouseCopy {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly yaw: number;
}

export interface HouseCrowdOptions {
  /** Initialized WebGPU renderer for large, static crowds. Omit to use CPU visibility. */
  readonly renderer?: WebGPURenderer;
  /** Minimum copies of this design for indirect drawing. */
  readonly gpuMinimum?: number;
  readonly windowLevel?: (copy: number) => number;
  readonly contact?: GroundContact;
  /** Multiplies the distances at which plainer levels take over. */
  readonly lodScale?: number;
}

/** Copies of one house, drawn together: one draw call for each of its parts, however many stand there. */
export interface HouseCrowd {
  readonly object: Object3D;
  readonly indirect: boolean;
  /** Hides a copy, and its shadow, while something else stands in its place. */
  show(copy: number, visible: boolean): void;
  /** The settlement takes over the colour pass. Ground contacts and cached shadows stay independent. */
  setProxied(copy: number, on: boolean): void;
  refreshWindows(): void;
  /** Call it before drawing. It picks a level for each copy and leaves out what the camera does not see. */
  update(camera: Camera, viewportHeight?: number): void;
  /** The house stays; its owner disposes of it. */
  dispose(): void;
}

interface Level {
  readonly error: number;
  readonly meshes: readonly InstancedMesh[];
  shown: number[];
  revision: number;
}

export function createHouseCrowd(house: HouseObject, copies: readonly HouseCopy[], { contact, lodScale = 1, windowLevel, renderer, gpuMinimum }: HouseCrowdOptions = {}): HouseCrowd {
  const indirect = !house.motion && !!supportsIndirect(renderer, copies.length, gpuMinimum) && house.levels.every(level => level.children.length > 0);
  const object = new Group();
  object.name = 'house-crowd';
  const place = new Object3D();
  const matrices = copies.map(({ x, y = 0, z, yaw }) => {
    place.position.set(x, y, z);
    place.rotation.y = yaw;
    place.updateMatrix();
    return place.matrix.clone();
  });
  const bounds = detailBounds(house.meshes);
  const spheres = matrices.map(matrix => bounds.clone().applyMatrix4(matrix));
  const visible = copies.map(() => true);
  const active = visible.slice();
  const proxied = new Uint8Array(copies.length);
  let proxyCount = 0;
  const all: InstancedMesh[] = [];

  const windows = new Map<InstancedMesh, InstancedBufferAttribute>();
  let windowRevision = 0;
  function instanced({ geometry, material, name, receiveShadow, userData }: Mesh, gpu = false): InstancedMesh {
    const scheduled = windowLevel && userData.housePart?.slot === 'recess';
    const mesh = new InstancedMesh(gpu ? geometryView(geometry) : scheduled ? geometry.clone() : geometry, material, copies.length);
    if (scheduled) {
      const gain = new InstancedBufferAttribute(new Float32Array(copies.length),1);
      mesh.geometry.setAttribute('houseLamp',gain);
      if (!gpu) windows.set(mesh,gain);
    }
    mesh.name = name;
    mesh.receiveShadow = receiveShadow;
    // Copies out of sight are left out one by one.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    all.push(mesh);
    object.add(mesh);
    return mesh;
  }
  const partsOf = (level: number): Mesh[] => (house.levels[level]?.children ?? []) as Mesh[];
  const levels: Level[] = house.meshes.map((mesh, index) => ({
    error: detailError(mesh, house.meshes[0] as HouseMesh, lodScale), meshes: partsOf(index).map(part => instanced(part, indirect)), shown: [], revision: 0
  }));
  levels.sort((a, b) => a.error - b.error);
  const errors = levels.map(level => level.error);
  // A shadow does not tell a bevelled stone from a plain one.
  const caster = Math.max(0, house.meshes.findIndex(({ level }: { level: HouseLevel }) => level === 'middle'));
  const shadow: Level = {
    error: 0, shown: [], revision: 0,
    meshes: partsOf(caster).filter(({ castShadow }) => castShadow).map((part) => {
      const mesh = instanced(part);
      Object.defineProperty(mesh.userData, 'proxyPart', { value: part.userData.housePart });
      mesh.castShadow = true;
      mesh.layers.set(HOUSE_SHADOW_LAYER);
      return mesh;
    })
  };
  const ground: Level | null = contact ? { error: 0, shown: [], revision: 0, meshes: [instanced(contact.mesh)] } : null;
  for (const mesh of ground?.meshes ?? []) {
    mesh.position.copy((contact as GroundContact).mesh.position);
    mesh.renderOrder = (contact as GroundContact).mesh.renderOrder;
  }

  function set(level: Level, wanted: readonly number[]): void {
    const changed = level.shown.length !== wanted.length || wanted.some((copy, i) => level.shown[i] !== copy);
    if (!changed && level.revision === windowRevision) return;
    level.revision = windowRevision;
    if (changed) level.shown = wanted.slice();
    for (const mesh of level.meshes) {
      const gain = windows.get(mesh);
      if (!changed && !gain) continue;
      for (let i = 0; i < wanted.length; i++) {
        const copy = wanted[i] as number;
        if (changed) mesh.setMatrixAt(i, matrices[copy] as Matrix4);
        if (gain && windowLevel) gain.setX(i, windowLevel(copy));
      }
      if (gain) gain.needsUpdate = true;
      if (changed) {
        mesh.count = wanted.length;
        mesh.visible = wanted.length > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function setStanding(): void {
    const standing = matrices.flatMap((_, copy) => (visible[copy] ? copy : []));
    set(shadow, standing);
    if (ground) set(ground, matrices.map((_, copy) => copy));
  }
  setStanding();

  const compute = indirect ? indirectCrowd(renderer, levels, spheres, matrices, windowLevel) : null;
  let dirty = true;
  const chosen = new Uint8Array(copies.length);
  const wanted: number[][] = levels.map(() => []);
  const [world, view, frustum] = [new Sphere(), new Matrix4(), new Frustum()];
  return {
    object, indirect,
    refreshWindows() { windowRevision++; dirty = true; },
    setProxied(copy, on) {
      if (proxied[copy] === Number(on)) return;
      proxied[copy] = Number(on);
      proxyCount += on ? 1 : -1;
      active[copy] = !!visible[copy] && !on;
      dirty = true;
    },
    show(copy, on) {
      if (visible[copy] === on) return;
      visible[copy] = on;
      active[copy] = on && !proxied[copy];
      dirty = true;
      setStanding();
    },
    update(camera, viewportHeight) {
      if (proxyCount === copies.length) {
        if (dirty) {
          for (const level of levels) {
            if (compute) for (const mesh of level.meshes) mesh.visible = false;
            else set(level, []);
          }
          dirty = false;
        }
        return;
      }
      camera.updateWorldMatrix(true, false);
      object.updateWorldMatrix(true, false);
      const scale = object.matrixWorld.getMaxScaleOnAxis();
      const focal = focalPixels(camera, viewportHeight);
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      if (compute) {
        if (dirty) for (const level of levels) for (const mesh of level.meshes) mesh.visible = true;
        compute.update(camera, object, frustum, focal, scale, active, dirty);
        dirty = false;
        return;
      }
      for (const list of wanted) list.length = 0;
      for (let copy = 0; copy < spheres.length; copy++) {
        if (!active[copy]) continue;
        const sphere = spheres[copy] as Sphere;
        world.center.copy(sphere.center).applyMatrix4(object.matrixWorld);
        world.radius = sphere.radius * scale;
        if (!frustum.intersectsSphere(world)) continue;
        const pick = projectedLevel(camera, world, focal, errors, chosen[copy] as number, scale);
        chosen[copy] = pick;
        wanted[pick]?.push(copy);
      }
      levels.forEach((level, index) => set(level, wanted[index] as number[]));
    },
    dispose() {
      object.removeFromParent();
      compute?.dispose();
      for (const mesh of windows.keys()) mesh.geometry.dispose();
      for (const mesh of all) mesh.dispose();
    }
  };
}
