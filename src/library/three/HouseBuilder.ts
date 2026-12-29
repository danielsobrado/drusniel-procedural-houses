import { generateHouseLevels } from '../generateHouse';
import { meshBytes, type HouseLevel, type HouseMesh } from '../HouseMesh';
import type { HouseReply, HouseRequest } from '../houseMessages';
import { houseKey, type HouseStoreOptions } from '../houseStore';
import { serializeHouseRecipe, type HouseRecipe } from '../HouseRecipe';
import { withPieces } from '../housePieces';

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
  readonly bake?: 'legacy' | 'visible' | 'transport';
  /** Tell its stones, beams and tiles apart, for `createHouseObject` to move them. */
  readonly pieces?: boolean;
  /** Leaves this request alone; whoever else asked for the same house still gets it. What has not started is dropped. */
  readonly signal?: AbortSignal;
}

const NEAR_ONLY: readonly HouseLevel[] = ['near'];

/** One key for each mesh at hand. A house whose pieces are known is another mesh. */
const keyAtHand = (recipe: string, level: HouseLevel, components: boolean, interior: boolean, pieces: boolean, bake?: HouseRequest['bake']): string => `${pieces ? 'p' : ''}${houseKey(recipe, level, components, interior, bake)}`;

/** Somebody who waits for a house. Whoever leaves takes nothing from the others. */
interface Waiter {
  resolve(meshes: readonly HouseMesh[]): void;
  reject(reason: unknown): void;
}

interface Job {
  readonly key: string;
  readonly request: HouseRequest;
  readonly waiters: Set<Waiter>;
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
  /** Jobs that wait or run, by what they build. The same house asked for twice is built once. */
  const open = new Map<string, Job>();
  let nextId = 1;
  let disposed = false;

  function settle(job: Job, notify: (waiter: Waiter) => void): void {
    open.delete(job.key);
    for (const waiter of job.waiters) notify(waiter);
    job.waiters.clear();
  }

  function retire(lane: Lane, error: unknown): void {
    const index = lanes.indexOf(lane);
    if (index < 0) return;
    lanes.splice(index, 1);
    const { job } = lane;
    lane.job = undefined;
    lane.worker.terminate();
    if (job) settle(job, (waiter) => waiter.reject(error));
  }

  function openLane(create: () => Worker): Lane {
    const lane: Lane = { worker: create(), job: undefined };
    lane.worker.onmessage = ({ data }: MessageEvent<HouseReply>) => {
      const { job } = lane;
      if (disposed || !job || data.id !== job.request.id) return;
      const { recipe, components, interior, pieces, bake } = job.request;
      if ('meshes' in data) {
        for (const mesh of data.meshes) hand.put(keyAtHand(recipe, mesh.level, components, interior, pieces, bake), mesh);
      }
      lane.job = undefined;
      settle(job, (waiter) => ('error' in data ? waiter.reject(new Error(data.error)) : waiter.resolve(data.meshes)));
      pump();
    };
    const failed = (message: string) => {
      retire(lane, new Error(message));
      pump();
    };
    lane.worker.onerror = (event) => {
      event.preventDefault();
      failed(event.message || 'The house worker failed to start.');
    };
    lane.worker.onmessageerror = () => failed('The house worker response could not be read.');
    lanes.push(lane);
    return lane;
  }

  function pump(): void {
    if (disposed || !createWorker) return;
    while (queue.length > 0) {
      let lane = lanes.find(({ job }) => job === undefined);
      if (!lane && lanes.length >= Math.max(1, workers)) return;
      const job = queue.shift()!;
      try {
        lane ??= openLane(createWorker);
        lane.job = job;
        lane.worker.postMessage(job.request);
      } catch (error) {
        if (lane) retire(lane, error);
        else settle(job, (waiter) => waiter.reject(error));
      }
    }
  }

  function order(asked: Omit<HouseRequest, 'id'>, signal: AbortSignal | undefined): Promise<readonly HouseMesh[]> {
    const key = [asked.levels, asked.components, asked.interior, asked.pieces, asked.bake ?? 'legacy', asked.recipe].join('|');
    let job = open.get(key);
    if (!job) {
      job = { key, request: { id: nextId, ...asked }, waiters: new Set() };
      nextId += 1;
      open.set(key, job);
      queue.push(job);
    }
    const { waiters } = job;
    return new Promise((resolve, reject) => {
      const leave = (): void => {
        waiters.delete(waiter);
        reject(signal?.reason as Error);
        const at = waiters.size === 0 ? queue.findIndex((queued) => queued.key === key) : -1;
        // Once it runs it is finished: it goes to the hand, where undo finds it.
        if (at < 0) return;
        queue.splice(at, 1);
        open.delete(key);
      };
      const done = <T>(settle: (value: T) => void) => (value: T): void => {
        signal?.removeEventListener('abort', leave);
        settle(value);
      };
      const waiter: Waiter = { resolve: done(resolve), reject: done(reject) };
      waiters.add(waiter);
      signal?.addEventListener('abort', leave, { once: true });
      pump();
    });
  }

  return {
    async build(recipe, { levels = NEAR_ONLY, components = false, interior = false, pieces = false, bake = 'legacy', signal } = {}) {
      if (disposed) throw new Error('This house builder is closed.');
      signal?.throwIfAborted();
      const text = serializeHouseRecipe(recipe);
      const kept = levels.map((level) => hand.get(keyAtHand(text, level, components, interior, pieces, bake)));
      const missing = levels.filter((_, index) => !kept[index]);
      if (missing.length === 0) return kept as HouseMesh[];
      const whole = (made: readonly HouseMesh[]): readonly HouseMesh[] => (missing.length === levels.length
        ? made : levels.map((level, index) => kept[index] ?? (made.find((mesh) => mesh.level === level) as HouseMesh)));
      if (!createWorker) {
        await Promise.resolve();
        if (disposed) throw new Error('This house builder is closed.');
        signal?.throwIfAborted();
        const built = generateHouseLevels(recipe, missing, components, interior, bake);
        const made = pieces ? built.map(withPieces) : built;
        for (const mesh of made) hand.put(keyAtHand(text, mesh.level, components, interior, pieces, bake), mesh);
        return whole(made);
      }
      return whole(await order({ recipe: text, levels: missing, components, interior, pieces, bake, store }, signal));
    },
    dispose() {
      disposed = true;
      const reason = new Error('This house builder is closed.');
      for (const { worker, job } of lanes) {
        worker.terminate();
        for (const waiter of job?.waiters ?? []) waiter.reject(reason);
      }
      for (const { waiters } of queue) for (const waiter of waiters) waiter.reject(reason);
      open.clear();
      lanes.length = 0;
      queue = [];
    }
  };
}
