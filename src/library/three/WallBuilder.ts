import { generateWall, type WallGround, type WallMesh } from '../walls/generateWall';
import type { Wall } from '../walls/Wall';
import type { WallReply, WallRequest } from '../walls/wallMessages';
import type { HouseLevel } from '../HouseMesh';

export interface WallBuilderOptions {
  /** Makes the worker. Leave it out to build on the page's own thread. */
  readonly createWorker?: () => Worker;
}

export interface WallBuildRequest {
  readonly level?: HouseLevel;
  /** From `WallObject.known()`: pieces that need not be built again. */
  readonly known?: ReadonlySet<string>;
  readonly ground?: WallGround | null;
}

/** Builds walls off the page's thread, in the order asked. */
export interface WallBuilder {
  build(wall: Wall, request?: WallBuildRequest): Promise<WallMesh>;
  dispose(): void;
}

const NOTHING: ReadonlySet<string> = new Set();

interface Job {
  resolve(mesh: WallMesh): void;
  reject(reason: unknown): void;
}

export function createWallBuilder({ createWorker }: WallBuilderOptions = {}): WallBuilder {
  const jobs = new Map<number, Job>();
  let worker: Worker | null = null;
  let nextId = 1;
  let disposed = false;

  function fail(reason: Error): void {
    worker?.terminate();
    worker = null;
    for (const { reject } of jobs.values()) reject(reason);
    jobs.clear();
  }

  function open(create: () => Worker): Worker {
    const opened = create();
    opened.onmessage = ({ data }: MessageEvent<WallReply>) => {
      const job = jobs.get(data.id);
      jobs.delete(data.id);
      if ('error' in data) job?.reject(new Error(data.error));
      else job?.resolve(data.mesh);
    };
    // A worker that broke is not trusted with the next wall.
    opened.onerror = (event) => {
      event.preventDefault();
      fail(new Error(event.message || 'The wall worker failed to start.'));
    };
    return opened;
  }

  return {
    async build(wall, { level = 'near', known = NOTHING, ground = null } = {}) {
      if (disposed) throw new Error('This wall builder is closed.');
      if (!createWorker) return generateWall(wall, { level, known, ground });
      worker ??= open(createWorker);
      const request: WallRequest = { id: nextId, wall, level, known: [...known], ground };
      nextId += 1;
      return new Promise((resolve, reject) => {
        jobs.set(request.id, { resolve, reject });
        worker?.postMessage(request);
      });
    },
    dispose() {
      disposed = true;
      fail(new Error('This wall builder is closed.'));
    }
  };
}
