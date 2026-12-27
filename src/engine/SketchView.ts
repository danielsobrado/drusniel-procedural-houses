import * as THREE from 'three/webgpu';
import type { HouseBounds, HouseSketch, SketchSlot } from '../library/index';

const COLORS: Readonly<Record<SketchSlot, string>> = { wall: '#d8d2c4', roof: '#a9785c', opening: '#4a4f55', detail: '#9a7f60' };

/** Space kept for a sketch that grows while it is pulled: another bay brings more windows. */
const ROOM = 1.5;

/** A clay model of a house while it is pulled to another size, with a line where the pulled side stood. */
export class SketchView {
  public readonly group = new THREE.Group();
  private readonly materials = Object.fromEntries(Object.entries(COLORS).map(([slot, color]) =>
    [slot, new THREE.MeshStandardNodeMaterial({ color, roughness: 0.95, flatShading: true })])) as unknown as Record<SketchSlot, THREE.Material>;
  private readonly line = new THREE.LineBasicNodeMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthTest: false });
  private readonly model = new THREE.Group();
  /** A model stands there, not only the line. */
  public get shown(): boolean {
    return [...this.meshes.values()].some(({ visible }) => visible);
  }

  private readonly meshes = new Map<SketchSlot, THREE.Mesh>();
  private ghost: THREE.LineSegments | null = null;

  public constructor() {
    this.group.add(this.model);
    this.group.visible = false;
  }

  /** Shows a sketch, or a plain block for a building that has none. */
  public show(sketch: HouseSketch | null, room: HouseBounds): void {
    for (const mesh of this.meshes.values()) mesh.visible = false;
    if (sketch) for (const { slot, positions } of sketch.parts) this.fill(slot, positions);
    else {
      const block = blockOf(room);
      this.fill('wall', block.getAttribute('position').array as Float32Array);
      block.dispose();
    }
    this.group.visible = true;
  }

  /** Marks where the side that is pulled along `axis` (0 to 2) stood, or how high the house was. */
  public remember({ min, max }: HouseBounds, axis: 0 | 1 | 2): void {
    this.forget();
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [0 | 1 | 2, 0 | 1 | 2];
    const corners = [[min[u], min[v]], [max[u], min[v]], [max[u], max[v]], [min[u], max[v]]].map(([a, b]) => {
      const point = new THREE.Vector3();
      point.setComponent(axis, max[axis]);
      point.setComponent(u, a as number);
      point.setComponent(v, b as number);
      point.y = Math.max(0.02, point.y);
      return point;
    });
    this.ghost = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(corners.flatMap((corner, index) => [corner, corners[(index + 1) % 4] as THREE.Vector3])), this.line);
    this.ghost.renderOrder = 5;
    this.group.add(this.ghost);
    this.group.visible = true;
  }

  public clear(): void {
    this.empty();
    this.forget();
    this.group.visible = false;
  }

  /** Writes into the buffers of the last sketch: new ones for every frame would cost more than the sketch. */
  private fill(slot: SketchSlot, positions: Float32Array): void {
    let mesh = this.meshes.get(slot);
    if (!mesh || mesh.geometry.getAttribute('position').array.length < positions.length) {
      mesh?.geometry.dispose();
      mesh?.removeFromParent();
      mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.materials[slot]);
      for (const name of ['position', 'normal']) {
        mesh.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(Math.ceil((positions.length * ROOM) / 9) * 9), 3).setUsage(THREE.DynamicDrawUsage));
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.meshes.set(slot, mesh);
      this.model.add(mesh);
    }
    const { geometry } = mesh;
    const [places, normals] = [geometry.getAttribute('position'), geometry.getAttribute('normal')] as [THREE.BufferAttribute, THREE.BufferAttribute];
    (places.array as Float32Array).set(positions);
    writeNormals(positions, normals.array as Float32Array);
    places.needsUpdate = true;
    normals.needsUpdate = true;
    geometry.setDrawRange(0, positions.length / 3);
    mesh.visible = true;
  }

  private empty(): void {
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.clear();
  }

  private forget(): void {
    this.ghost?.geometry.dispose();
    this.ghost?.removeFromParent();
    this.ghost = null;
  }
}

function blockOf({ min, max }: HouseBounds): THREE.BufferGeometry {
  const size = [max[0] - min[0], max[1] - Math.max(0, min[1]), max[2] - min[2]] as const;
  const box = new THREE.BoxGeometry(...size).translate(min[0] + size[0] / 2, Math.max(0, min[1]) + size[1] / 2, min[2] + size[2] / 2);
  const block = box.toNonIndexed();
  box.dispose();
  return block;
}

/** One normal for each triangle of three separate corners. */
function writeNormals(positions: Float32Array, normals: Float32Array): void {
  const at = (index: number): number => positions[index] as number;
  for (let i = 0; i < positions.length; i += 9) {
    const [ax, ay, az] = [at(i + 3) - at(i), at(i + 4) - at(i + 1), at(i + 5) - at(i + 2)];
    const [bx, by, bz] = [at(i + 6) - at(i), at(i + 7) - at(i + 1), at(i + 8) - at(i + 2)];
    const [x, y, z] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const length = Math.hypot(x, y, z) || 1;
    for (let corner = i; corner < i + 9; corner += 3) {
      normals[corner] = x / length;
      normals[corner + 1] = y / length;
      normals[corner + 2] = z / length;
    }
  }
}
