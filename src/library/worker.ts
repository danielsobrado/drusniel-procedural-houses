import { generateHouseLevels } from './generateHouse';
import { houseTransferables, type HouseMesh } from './HouseMesh';
import { parseHouseRecipe } from './HouseRecipe';
import { withPieces } from './housePieces';
import type { HouseReply, HouseRequest } from './houseMessages';
import { houseKey, openHouseStore, type HouseStore } from './houseStore';

interface WorkerScope {
  onmessage: ((event: MessageEvent<HouseRequest>) => void) | null;
  postMessage(message: HouseReply, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
const stores = new Map<string, HouseStore>();

async function build({ recipe, levels, components, interior, bake = 'legacy', store: options }: HouseRequest): Promise<HouseMesh[]> {
  if (!['legacy','visible','transport'].includes(bake)) throw new Error('Invalid light bake');
  const fresh = (wanted: HouseRequest['levels']): HouseMesh[] => generateHouseLevels(parseHouseRecipe(recipe), wanted, components, interior, bake);
  if (!options) return fresh(levels);
  const store = stores.get(options.name) ?? openHouseStore(options);
  stores.set(options.name, store);
  const keyOf = (level: HouseRequest['levels'][number]): string => houseKey(recipe, level, components, interior, bake);
  const kept = await Promise.all(levels.map((level) => store.get(keyOf(level))));
  const missing = levels.filter((_, index) => !kept[index]);
  if (missing.length === 0) return kept as HouseMesh[];
  const made = new Map(fresh(missing).map((mesh) => [mesh.level, mesh]));
  await Promise.all([...made].map(([level, mesh]) => store.put(keyOf(level), mesh)));
  return levels.map((level, index) => kept[index] ?? (made.get(level) as HouseMesh));
}

scope.onmessage = async ({ data }) => {
  try {
    const built = await build(data);
    // What is kept in the browser has none: they are found quickly, and most houses never move.
    const meshes = data.pieces ? built.map(withPieces) : built;
    scope.postMessage({ id: data.id, meshes }, houseTransferables(meshes));
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
