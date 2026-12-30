import { BufferGeometry, IndirectStorageBufferAttribute, Matrix4, StorageBufferAttribute, StorageInstancedBufferAttribute, Vector4 } from 'three/webgpu';
import { Fn, If, atomicAdd, atomicLoad, atomicStore, dot, float, instanceIndex, storage, uint, uniform, uniformArray, vec4 } from 'three/tsl';
import { craft } from '../../kernel/craft/settings.generated.js';

const { projection, crowd } = craft;
const commandWords = 5;

export function supportsIndirect(renderer, count, minimum = crowd.gpuMinimum) {
  return crowd.indirect && count > 0 && count >= minimum && renderer?.initialized && renderer.backend?.isWebGPUBackend === true;
}

// Keep draw commands local to the crowd. Static vertex and index buffers belong to the design.
export function geometryView(source) {
  const view = new BufferGeometry();
  view.index = source.index;
  view.attributes = { ...source.attributes };
  view.boundingBox = source.boundingBox;
  view.boundingSphere = source.boundingSphere;
  return view;
}

export function indirectCrowd(renderer, levels, spheres, matrices, windows) {
  const count = spheres.length;
  const buffers = [];
  const keep = attribute => {
    buffers.push(attribute);
    return attribute;
  };
  const input = keep(new StorageBufferAttribute(count, 16));
  const bounds = keep(new StorageBufferAttribute(count, 4));
  const status = keep(new StorageBufferAttribute(count, 2));
  matrices.forEach((matrix, i) => {
    matrix.toArray(input.array, i * 16);
    const { center, radius } = spheres[i];
    bounds.setXYZW(i, center.x, center.y, center.z, radius);
  });
  const placements = storage(input, 'mat4', count).toReadOnly();
  const local = storage(bounds, 'vec4', count).toReadOnly();
  const flags = storage(status, 'vec2', count).toReadOnly();
  const selected = storage(keep(new StorageBufferAttribute(count, 2, Uint32Array)), 'uvec2', count);
  const counters = storage(keep(new StorageBufferAttribute(levels.length, 1, Uint32Array)), 'uint', levels.length).toAtomic();
  const planes = uniformArray(Array.from({ length: 6 }, () => new Vector4()), 'vec4');
  const world = uniform(new Matrix4());
  const depthRow = uniform(new Vector4());
  const perspective = uniform(0);
  const scale = uniform(1);
  const focal = uniform(1);
  const id = instanceIndex;
  const reset = Fn(() => { atomicStore(counters.element(id), uint(0)); })().compute(levels.length);
  const classify = Fn(() => {
    const sphere = local.element(id);
    const center = world.mul(vec4(sphere.xyz, 1)).toVar();
    const radius = sphere.w.mul(scale);
    const visible = flags.element(id).x.greaterThan(0).toVar();
    for (let i = 0; i < 6; i++) {
      If(dot(planes.element(i), center).lessThan(radius.negate()), () => { visible.assign(false); });
    }
    const record = selected.element(id);
    record.y.assign(uint(count));
    If(visible, () => {
      const depth = perspective.greaterThan(0).select(dot(depthRow, center).sub(radius), float(1));
      const budget = depth.mul(projection.errorPixels);
      const choice = uint(0).toVar();
      for (let i = 1; i < levels.length; i++) {
        const margin = record.x.greaterThanEqual(uint(i)).select(float(1 + projection.hysteresis), float(1));
        If(focal.mul(scale).mul(levels[i].error).lessThanEqual(budget.mul(margin)), () => { choice.assign(uint(i)); });
      }
      record.x.assign(choice);
      record.y.assign(atomicAdd(counters.element(choice), uint(1)));
    });
  })().compute(count);

  const scatter = levels.map(({ meshes }, level) => {
    const matrix = keep(new StorageInstancedBufferAttribute(count, 16));
    const gain = windows && meshes.some(mesh => mesh.geometry.hasAttribute('houseLamp')) ?
      keep(new StorageInstancedBufferAttribute(count, 1)) : null;
    const words = new Uint32Array(meshes.length * commandWords);
    const indirect = keep(new IndirectStorageBufferAttribute(words, 1));
    meshes.forEach((mesh, part) => {
      const geometry = mesh.geometry;
      words[part * commandWords] = geometry.index?.count ?? geometry.attributes.position.count;
      geometry.setIndirect(indirect, part * commandWords * words.BYTES_PER_ELEMENT);
      if (gain && geometry.hasAttribute('houseLamp')) geometry.setAttribute('houseLamp', gain);
      mesh.instanceMatrix = matrix;
      mesh.visible = true;
      mesh.count = count;
    });
    const output = storage(matrix, 'mat4', count);
    const lamps = gain && storage(gain, 'float', count);
    const commands = storage(indirect, 'uint', words.length);
    return Fn(() => {
      If(id.equal(uint(0)), () => {
        const total = atomicLoad(counters.element(level)).toVar();
        meshes.forEach((_, part) => commands.element(part * commandWords + 1).assign(total));
      });
      const record = selected.element(id);
      If(record.x.equal(uint(level)).and(record.y.lessThan(uint(count))), () => {
        output.element(record.y).assign(placements.element(id));
        if (lamps) lamps.element(record.y).assign(flags.element(id).y);
      });
    })().compute(count);
  });
  const passes = [reset, classify, ...scatter];
  const lastView = new Matrix4();
  const lastProjection = new Matrix4();
  return {
    update(camera, group, frustum, pixels, size, visible, dirty) {
      if (!dirty && pixels === focal.value && world.value.equals(group.matrixWorld) &&
          lastView.equals(camera.matrixWorldInverse) && lastProjection.equals(camera.projectionMatrix)) return;
      lastView.copy(camera.matrixWorldInverse);
      lastProjection.copy(camera.projectionMatrix);
      if (dirty) {
        visible.forEach((on, i) => status.setXY(i, Number(on), windows ? windows(i) : 1));
        status.needsUpdate = true;
      }
      world.value.copy(group.matrixWorld);
      frustum.planes.forEach(({ normal, constant }, i) => planes.array[i].set(normal.x, normal.y, normal.z, constant));
      const m = camera.matrixWorldInverse.elements;
      depthRow.value.set(-m[2], -m[6], -m[10], -m[14]);
      perspective.value = Number(camera.projectionMatrix.elements[15] === 0);
      scale.value = size;
      focal.value = pixels;
      renderer.compute(passes);
    },
    dispose() {
      for (const pass of passes) pass.dispose();
      for (const buffer of buffers) buffer.dispose();
      for (const { meshes } of levels) for (const { geometry } of meshes) {
        geometry.attributes = {};
        geometry.index = null;
        geometry.dispose();
      }
    }
  };
}
