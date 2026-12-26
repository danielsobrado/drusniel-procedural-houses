import { generateHouseLevels } from '../generateHouse';
import { meshBytes, type HouseLevel, type HouseMesh } from '../HouseMesh';
import type { HouseReply, HouseRequest } from '../houseMessages';
import { houseKey, type HouseStoreOptions } from '../houseStore';
import { serializeHouseRecipe, type HouseRecipe } from '../HouseRecipe';

export interface HouseBuilderOptions {
  /** Makes one worker. Leave it out to build on the page's own thread. */
  readonly createWorker?: () => Worker;
  /** How many houses may be built at once. */
  readonly workers?: number;
  /** Megabytes of finished houses kept at hand, so that undo and a second visit cost nothing. 0, the default, keeps none. */
  readonly memory?: number;
  /** Keep finished houses in the browser between visits. Needs `createWorker`: the worker reads and writes them. */
  readonly store?: HouseStoreOptions;
}

export interface HouseBuildRequest {
  readonly levels?: readonly HouseLevel[];
  readonly components?: boolean;
  /** Build it to be walked into; see `GenerateHouseOptions`. */
  readonly interior?: boolean;
  /** Dropping a request that has not started costs nothing. One that has started is finished and thrown away. */
  readonly signal?: AbortSignal;
}

const NEAR_ONLY: readonly HouseLevel[] = ['near'];

interface Job {
  readonly request: HouseRequest;
  readonly signal: AbortSignal | undefined;
  resolve(meshes: readonly HouseMesh[]): void;
  reject(reason: unknown): void;
}

interface Lane {
  readonly worker: Worker;
  job: Job | undefined;
}

/** Builds houses off the page's thread, a few at a time, in the order asked. */
export interface HouseBuilder {
  build(recipe: HouseRecipe, request?: HouseBuildRequest): Promise<readonly HouseMesh[]>;
  dispose(): void;
}

/** The meshes used last, up to so many bytes. */
function createHand(limit: number): { get(key: string): HouseMesh | undefined; put(key: string, mesh: HouseMesh): void } {
  const meshes = new Map<string, HouseMesh>();
  let bytes = 0;
  return {
    get(key) {
      const mesh = meshes.get(key);
      if (mesh) {
        meshes.delete(key);
        meshes.set(key, mesh);
      }
      return mesh;
    },
    put(key, mesh) {
      const size = meshBytes(mesh);
      if (size > limit || meshes.has(key)) return;
      meshes.set(key, mesh);
      bytes += size;
      for (const [oldest, old] of meshes) {
        if (bytes <= limit) break;
        meshes.delete(oldest);
        bytes -= meshBytes(old);
      }
    }
  };
}

export function createHouseBuilder(options: HouseBuilderOptions = {}): HouseBuilder {
  const { createWorker, workers = 1, memory = 0, store = null } = options;
  const hand = createHand(memory * 1e6);
  const lanes: Lane[] = [];
  let queue: Job[] = [];
  let nextId = 1;
  let disposed = false;

  function finish(lane: Lane, settle: (job: Job) => void): void {
    const { job } = lane;
    lane.job = undefined;
    if (job) settle(job);
    pump();
  }

  function openLane(create: () => Worker): Lane {
    const lane: Lane = { worker: create(), job: undefined };
    lane.worker.onmessage = ({ data }: MessageEvent<HouseReply>) => {
      if (data.id !== lane.job?.request.id) return;
      finish(lane, (job) => {
        if (job.signal?.aborted) job.reject(job.signal.reason);
        else if ('error' in data) job.reject(new Error(data.error));
        else job.resolve(data.meshes);
      });
    };
    // A worker that broke is not trusted with the next house.
    lane.worker.onerror = (event) => {
      event.preventDefault();
      lane.worker.terminate();
      lanes.splice(lanes.indexOf(lane), 1);
      finish(lane, (job) => job.reject(new Error(event.message || 'The house worker failed to start.')));
    };
    lanes.push(lane);
    return lane;
  }

  function pump(): void {
    if (disposed || !createWorker) return;
    queue = queue.filter((job) => {
      if (job.signal?.aborted) job.reject(job.signal.reason);
      return !job.signal?.aborted;
    });
    while (queue.length > 0) {
      const lane = lanes.find(({ job }) => job === undefined) ?? (lanes.length < Math.max(1, workers) ? openLane(createWorker) : undefined);
      if (!lane) return;
      lane.job = queue.shift() as Job;
      lane.worker.postMessage(lane.job.request);
    }
  }

  return {
    async build(recipe, { levels = NEAR_ONLY, components = false, interior = false, signal } = {}) {
      if (disposed) throw new Error('This house builder is closed.');
      signal?.throwIfAborted();
      const text = serializeHouseRecipe(recipe);
      const kept = levels.map((level) => hand.get(houseKey(text, level, components, interior)));
      const missing = levels.filter((_, index) => !kept[index]);
      if (missing.length === 0) return kept as HouseMesh[];
      const keep = (made: readonly HouseMesh[]): readonly HouseMesh[] => {
        for (const mesh of made) hand.put(houseKey(text, mesh.level, components, interior), mesh);
        return missing.length === levels.length ? made : levels.map((level, index) => kept[index] ?? (made.find((mesh) => mesh.level === level) as HouseMesh));
      };
      if (!createWorker) {
        await Promise.resolve();
        signal?.throwIfAborted();
        return keep(generateHouseLevels(recipe, missing, components, interior));
      }
      return new Promise<readonly HouseMesh[]>((resolve, reject) => {
        const request = { id: nextId, recipe: text, levels: missing, components, interior, store };
        nextId += 1;
        queue.push({ request, signal, resolve, reject });
        pump();
      }).then(keep);
    },
    dispose() {
      disposed = true;
      const reason = new Error('This house builder is closed.');
      for (const { worker, job } of lanes) {
        worker.terminate();
        job?.reject(reason);
      }
      for (const job of queue) job.reject(reason);
      lanes.length = 0;
      queue = [];
    }
  };
}
