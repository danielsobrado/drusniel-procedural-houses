import { Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Sphere, Vector3, type Camera, type Mesh } from 'three/webgpu';
import type { HouseLevel, HouseMesh } from '../HouseMesh';
import type { GroundContact } from './groundContact';
import { levelDistance, type HouseObject } from './houseObject';

/** What only a light sees: turn this layer on for the camera of its shadow. */
export const HOUSE_SHADOW_LAYER = 2;

export interface HouseCopy {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly yaw: number;
}

export interface HouseCrowdOptions {
  readonly windowLevel?: (copy: number) => number;
  readonly contact?: GroundContact;
  /** Multiplies the distances at which plainer levels take over. */
  readonly lodScale?: number;
}

/** Copies of one house, drawn together: one draw call for each of its parts, however many stand there. */
export interface HouseCrowd {
  readonly object: Object3D;
  /** Hides a copy, and its shadow, while something else stands in its place. */
  show(copy: number, visible: boolean): void;
  refreshWindows(): void;
  /** Call it before drawing. It picks a level for each copy and leaves out what the camera does not see. */
  update(camera: Camera): void;
  /** The house stays; its owner disposes of it. */
  dispose(): void;
}

/** A plainer level comes this share later than it goes. */
const LINGER = 0.08;

interface Level {
  readonly from: number;
  readonly meshes: readonly InstancedMesh[];
  shown: string;
}

export function createHouseCrowd(house: HouseObject, copies: readonly HouseCopy[], { contact, lodScale = 1, windowLevel }: HouseCrowdOptions = {}): HouseCrowd {
  const object = new Group();
  object.name = 'house-crowd';
  const place = new Object3D();
  const matrices = copies.map(({ x, y = 0, z, yaw }) => {
    place.position.set(x, y, z);
    place.rotation.y = yaw;
    place.updateMatrix();
    return place.matrix.clone();
  });
  const { min, max } = (house.meshes[0] as HouseMesh).bounds;
  const middle = new Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
  const spheres = matrices.map((matrix) => new Sphere(middle.clone().applyMatrix4(matrix), radius));
  const visible = copies.map(() => true);
  const all: InstancedMesh[] = [];

  const windows = new Map<InstancedMesh, InstancedBufferAttribute>();
  let windowRevision = 0;
  function instanced({ geometry, material, name, receiveShadow, userData }: Mesh): InstancedMesh {
    const scheduled = windowLevel && userData.housePart?.slot === 'recess';
    const mesh = new InstancedMesh(scheduled ? geometry.clone() : geometry, material, copies.length);
    if (scheduled) {
      const gain = new InstancedBufferAttribute(new Float32Array(copies.length),1);
      mesh.geometry.setAttribute('houseLamp',gain);
      windows.set(mesh,gain);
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
    from: levelDistance(mesh, house.meshes[0] as HouseMesh) * lodScale, meshes: partsOf(index).map(instanced), shown: ''
  }));
  // A shadow does not tell a bevelled stone from a plain one.
  const caster = Math.max(0, house.meshes.findIndex(({ level }: { level: HouseLevel }) => level === 'middle'));
  const shadow: Level = {
    from: 0, shown: '',
    meshes: partsOf(caster).filter(({ castShadow }) => castShadow).map((part) => {
      const mesh = instanced(part);
      Object.defineProperty(mesh.userData, 'proxyPart', { value: part.userData.housePart });
      mesh.castShadow = true;
      mesh.layers.set(HOUSE_SHADOW_LAYER);
      return mesh;
    })
  };
  const ground: Level | null = contact ? { from: 0, shown: '', meshes: [instanced(contact.mesh)] } : null;
  for (const mesh of ground?.meshes ?? []) {
    mesh.position.copy((contact as GroundContact).mesh.position);
    mesh.renderOrder = (contact as GroundContact).mesh.renderOrder;
  }

  function set(level: Level, wanted: readonly number[]): void {
    const key = wanted.join() + (windowLevel && level.meshes.some(mesh => windows.has(mesh)) ? '/' + windowRevision : '');
    if (key === level.shown) return;
    level.shown = key;
    for (const mesh of level.meshes) {
      const gain = windows.get(mesh);
      wanted.forEach((copy, index) => {
        mesh.setMatrixAt(index, matrices[copy] as Matrix4);
        if (gain && windowLevel) gain.setX(index, windowLevel(copy));
      });
      if (gain) gain.needsUpdate = true;
      mesh.count = wanted.length;
      mesh.visible = wanted.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function setStanding(): void {
    const standing = matrices.flatMap((_, copy) => (visible[copy] ? copy : []));
    set(shadow, standing);
    if (ground) set(ground, matrices.map((_, copy) => copy));
  }
  setStanding();

  const chosen = copies.map(() => 0);
  const [eye, view, frustum] = [new Vector3(), new Matrix4(), new Frustum()];
  return {
    object,
    refreshWindows() { windowRevision++; },
    show(copy, on) {
      if (visible[copy] === on) return;
      visible[copy] = on;
      setStanding();
    },
    update(camera) {
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      const wanted: number[][] = levels.map(() => []);
      spheres.forEach((sphere, copy) => {
        if (!visible[copy] || !frustum.intersectsSphere(sphere)) return;
        const away = eye.distanceTo(place.position.setFromMatrixPosition(matrices[copy] as Matrix4));
        let pick = 0;
        for (let level = 1; level < levels.length; level += 1) {
          const { from } = levels[level] as Level;
          if (away >= (level <= (chosen[copy] as number) ? from * (1 - LINGER) : from)) pick = level;
        }
        chosen[copy] = pick;
        wanted[pick]?.push(copy);
      });
      levels.forEach((level, index) => set(level, wanted[index] as number[]));
    },
    dispose() {
      object.removeFromParent();
      for (const mesh of windows.keys()) mesh.geometry.dispose();
      for (const mesh of all) mesh.dispose();
    }
  };
}
