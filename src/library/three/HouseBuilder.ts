import { generateHouseLevels } from '../generateHouse';
import type { HouseLevel, HouseMesh } from '../HouseMesh';
import type { HouseReply, HouseRequest } from '../houseMessages';
import { serializeHouseRecipe, type HouseRecipe } from '../HouseRecipe';

export interface HouseBuilderOptions {
  /** Makes one worker. Leave it out to build on the page's own thread. */
  readonly createWorker?: () => Worker;
  /** How many houses may be built at once. */
  readonly workers?: number;
}

export interface HouseBuildRequest {
  readonly levels?: readonly HouseLevel[];
  readonly components?: boolean;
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

export function createHouseBuilder(options: HouseBuilderOptions = {}): HouseBuilder {
  const { createWorker, workers = 1 } = options;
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
    async build(recipe, { levels = NEAR_ONLY, components = false, signal } = {}) {
      if (disposed) throw new Error('This house builder is closed.');
      signal?.throwIfAborted();
      if (!createWorker) {
        await Promise.resolve();
        signal?.throwIfAborted();
        return generateHouseLevels(recipe, levels, components);
      }
      return new Promise((resolve, reject) => {
        const request = { id: nextId, recipe: serializeHouseRecipe(recipe), levels, components };
        nextId += 1;
        queue.push({ request, signal, resolve, reject });
        pump();
      });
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
