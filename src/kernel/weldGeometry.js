/**
 * The generators emit loose triangles. Welding gives every corner that is the same in place,
 * normal, coordinates and colour one vertex, so buffers shrink and the GPU can reuse its work.
 */
function hashWords(words, offset, count) {
  let hash = 2166136261;
  for (let i = 0; i < count; i += 1) hash = Math.imul(hash ^ words[offset + i], 16777619);
  hash ^= hash >>> 15;
  return (Math.imul(hash, 0x85ebca6b) ^ (hash >>> 13)) >>> 0;
}

/**
 * @param {{ positions: Float32Array, normals: Float32Array, uvs: ?Float32Array, colors: ?Float32Array, indices: ?ArrayLike<number> }} source
 * @returns {{ positions: Float32Array, normals: Float32Array, uvs: ?Float32Array, colors: ?Float32Array, indices: Uint16Array | Uint32Array }}
 */
export function weldGeometry(source) {
  const streams = [[source.positions, 3], [source.normals, 3], [source.uvs, 2], [source.colors, 3]].filter(([array]) => array);
  const stride = streams.reduce((sum, [, size]) => sum + size, 0);
  const count = source.positions.length / 3;
  const packed = new Float32Array(count * stride);
  let base = 0;
  for (const [array, size] of streams) {
    for (let vertex = 0; vertex < count; vertex += 1) {
      // Adding zero turns -0 into 0, which would otherwise keep equal corners apart.
      for (let k = 0; k < size; k += 1) packed[vertex * stride + base + k] = array[vertex * size + k] + 0;
    }
    base += size;
  }
  const words = new Uint32Array(packed.buffer);
  let capacity = 16;
  while (capacity < count * 2) capacity *= 2;
  const table = new Int32Array(capacity).fill(-1);
  const remap = new Uint32Array(count), kept = new Uint32Array(count);
  let unique = 0;
  for (let vertex = 0; vertex < count; vertex += 1) {
    const offset = vertex * stride;
    let slot = hashWords(words, offset, stride) & (capacity - 1);
    for (;;) {
      const found = table[slot];
      if (found < 0) {
        table[slot] = unique;
        kept[unique] = vertex;
        remap[vertex] = unique;
        unique += 1;
        break;
      }
      const other = kept[found] * stride;
      let same = true;
      for (let k = 0; k < stride; k += 1) if (words[other + k] !== words[offset + k]) { same = false; break; }
      if (same) { remap[vertex] = found; break; }
      slot = (slot + 1) & (capacity - 1);
    }
  }
  const take = (array, size) => {
    if (!array) return null;
    const result = new Float32Array(unique * size);
    for (let vertex = 0; vertex < unique; vertex += 1) for (let k = 0; k < size; k += 1) result[vertex * size + k] = array[kept[vertex] * size + k];
    return result;
  };
  const length = source.indices?.length ?? count;
  const indices = unique <= 65535 ? new Uint16Array(length) : new Uint32Array(length);
  for (let i = 0; i < length; i += 1) indices[i] = remap[source.indices ? source.indices[i] : i];
  return { positions: take(source.positions, 3), normals: take(source.normals, 3), uvs: take(source.uvs, 2), colors: take(source.colors, 3), indices };
}
