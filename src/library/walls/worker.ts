import type { HouseMesh } from '../HouseMesh';
import { houseTransferables } from '../HouseMesh';
import { generateWall, wallParts } from './generateWall';
import type { WallReply, WallRequest } from './wallMessages';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WallRequest>) => void) | null;
  postMessage(message: WallReply, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data: { id, wall, level, known, ground } }) => {
  try {
    const mesh = generateWall(wall, { level, known: new Set(known), ground });
    scope.postMessage({ id, mesh }, houseTransferables([wallParts(mesh) as HouseMesh]));
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
