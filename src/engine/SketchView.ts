import * as THREE from 'three/webgpu';
import type { HouseBounds, HouseSketch, SketchSlot } from '../library/index';
import { frameOf } from './sketchFrame';

const COLORS: Readonly<Record<SketchSlot, string>> = { wall: '#d8d2c4', roof: '#a9785c', opening: '#4a4f55', detail: '#9a7f60' };

/** The most beams a frame is drawn with. */
const BEAMS = 1600;

/** Space kept for a sketch that grows while it is pulled: another bay brings more windows. */
const ROOM = 1.5;

/** A clay model of a house while it is pulled to another size, with a line where the pulled side stood. */
export class SketchView {
  public readonly group = new THREE.Group();
  private readonly materials = Object.fromEntries(Object.entries(COLORS).map(([slot, color]) =>
    [slot, new THREE.MeshStandardNodeMaterial({ color, roughness: 0.95, flatShading: true })])) as unknown as Record<SketchSlot, THREE.Material>;
  /** What walls and roofs are filled with while their frame is shown. */
  private readonly veil = Object.fromEntries((['wall', 'roof'] as const).map((slot) =>
    [slot, new THREE.MeshStandardNodeMaterial({ color: COLORS[slot], roughness: 0.95, transparent: true, opacity: 0.16, depthWrite: false })])) as Partial<Record<SketchSlot, THREE.Material>>;
  private readonly beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ color: '#8a6440', roughness: 0.9 }), BEAMS);
  private readonly line = new THREE.LineBasicNodeMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthTest: false });
  private readonly model = new THREE.Group();
  /** A model stands there, not only the line. */
  public get shown(): boolean {
    return [...this.meshes.values()].some(({ visible }) => visible);
  }

  private readonly meshes = new Map<SketchSlot, THREE.Mesh>();
  private ghost: THREE.LineSegments | null = null;

  public constructor() {
    this.beams.castShadow = this.beams.receiveShadow = true;
    this.beams.frustumCulled = false;
    this.beams.visible = false;
    this.group.add(this.model, this.beams);
    this.group.visible = false;
  }

  /** Shows a sketch, or a plain block for a building that has none. With `framed` it is a frame of beams, as a carpenter would raise it. */
  public show(sketch: HouseSketch | null, room: HouseBounds, framed = false): void {
    const beams = framed && sketch ? sketch.parts.flatMap(({ slot, positions }) => (slot === 'wall' || slot === 'roof' ? frameOf(positions) : [])).slice(0, BEAMS) : [];
    this.beams.visible = beams.length > 0;
    this.beams.count = beams.length;
    beams.forEach((beam, index) => this.beams.setMatrixAt(index, beam));
    this.beams.instanceMatrix.needsUpdate = true;
    for (const mesh of this.meshes.values()) mesh.visible = false;
    if (sketch) for (const { slot, positions } of sketch.parts) this.fill(slot, positions);
    else {
      const block = blockOf(room);
      this.fill('wall', block.getAttribute('position').array as Float32Array);
      block.dispose();
    }
    for (const [slot, mesh] of this.meshes) {
      const veil = beams.length > 0 ? this.veil[slot] : undefined;
      mesh.material = veil ?? this.materials[slot];
      mesh.castShadow = !veil;
    }
    this.group.visible = true;
  }

  /** Marks where the pulled side stood, by the corners round it. */
  public remember(outline: readonly (readonly [number, number, number])[]): void {
    this.forget();
    const corners = outline.map(([x, y, z]) => new THREE.Vector3(x, Math.max(0.02, y), z));
    this.ghost = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(corners.flatMap((corner, index) => [corner, corners[(index + 1) % corners.length] as THREE.Vector3])), this.line);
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
    this.beams.visible = false;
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
