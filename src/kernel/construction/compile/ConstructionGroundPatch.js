/** Metres past the wall's faces that its stones, rubble and growth may look for the ground. */
const MARGIN = 3;

/**
 * Heights of the land under a wall, on a grid, as plain data that can cross to a worker.
 *
 * @param {{ minX: number, maxX: number, minZ: number, maxZ: number }} bounds
 * @param {(x: number, z: number) => number} heightAt
 * @param {number} tileSize metres between two samples
 */
export function createConstructionGroundPatch(bounds, heightAt, tileSize = 1) {
  const minX = Math.floor((bounds.minX - MARGIN) / tileSize);
  const maxX = Math.ceil((bounds.maxX + MARGIN) / tileSize);
  const minZ = Math.floor((bounds.minZ - MARGIN) / tileSize);
  const maxZ = Math.ceil((bounds.maxZ + MARGIN) / tileSize);
  const width = maxX - minX + 1, height = maxZ - minZ + 1;
  const values = new Float64Array(width * height);
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      values[row * width + column] = heightAt((minX + column) * tileSize, (minZ + row) * tileSize);
    }
  }
  return { minX, minZ, width, height, tileSize, values };
}

/** Reads a patch between its samples. Without one the land is flat at y = 0. */
export function constructionGroundSampler(patch) {
  if (!patch) return () => 0;
  return (worldX, worldZ) => {
    const x = worldX / patch.tileSize - patch.minX, z = worldZ / patch.tileSize - patch.minZ;
    const column = Math.floor(x), row = Math.floor(z);
    if (column < 0 || row < 0 || column + 1 >= patch.width || row + 1 >= patch.height) {
      throw new Error('A wall was built outside the ground it was given.');
    }
    const offset = row * patch.width + column;
    const at = (index) => patch.values[index];
    const near = at(offset) + (at(offset + 1) - at(offset)) * (x - column);
    const far = at(offset + patch.width) + (at(offset + patch.width + 1) - at(offset + patch.width)) * (x - column);
    return near + (far - near) * (z - row);
  };
}
