import { generateHouseLevels } from './generateHouse';
import { houseTransferables } from './HouseMesh';
import { parseHouseRecipe } from './HouseRecipe';
import type { HouseReply, HouseRequest } from './houseMessages';

interface WorkerScope {
  onmessage: ((event: MessageEvent<HouseRequest>) => void) | null;
  postMessage(message: HouseReply, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  try {
    const recipe = parseHouseRecipe(data.recipe);
    const meshes = generateHouseLevels(recipe, data.levels, data.components);
    scope.postMessage({ id: data.id, meshes }, houseTransferables(meshes));
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
