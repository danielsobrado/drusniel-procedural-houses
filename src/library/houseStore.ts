import { GENERATOR_VERSION } from './generatorVersion.generated';
import type { HouseLevel, HouseMesh } from './HouseMesh';

/** Where finished houses are kept between visits. */
export interface HouseStoreOptions {
  /** The database's name. Apps with different names do not see each other's houses. */
  readonly name: string;
  /** Oldest houses go once they take more than this together. */
  readonly megabytes?: number;
}

/** Finished meshes by what they were made from. Never throws: a store that does not work only finds nothing. */
export interface HouseStore {
  get(key: string): Promise<HouseMesh | null>;
  /** Resolves when the mesh is copied: its buffers may then be given away. Writing goes on behind it. */
  put(key: string, mesh: HouseMesh): Promise<void>;
}

const MESHES = 'meshes';
const USES = 'uses';
const MEGABYTE = 1e6;
const DEFAULT_MEGABYTES = 160;
/** Room made at once when the store is full, so that not every new house has to clear some. */
const SPARE = 0.8;

interface Use {
  readonly key: string;
  readonly bytes: number;
  readonly at: number;
}

/** One key for each level of a house. A changed generator changes every key. */
export function houseKey(recipe: string, level: HouseLevel, components: boolean, interior: boolean): string {
  return `${GENERATOR_VERSION}|${level}|${components && level === 'near' ? 'c' : ''}${interior && level === 'near' ? 'i' : ''}|${recipe}`;
}

/** What a mesh takes in memory: its buffers. */
export function meshBytes({ parts }: HouseMesh): number {
  return parts.reduce((sum, part) => sum + [part.positions, part.normals, part.uvs, part.colors, part.occlusion, part.room, part.indices]
    .reduce((bytes, array) => bytes + (array?.byteLength ?? 0), 0), 0);
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

async function open(name: string): Promise<IDBDatabase> {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(MESHES);
    request.result.createObjectStore(USES, { keyPath: 'key' });
  };
  const database = await done(request);
  // Another tab with a newer page may have to change it.
  database.onversionchange = () => database.close();
  return database;
}

export function openHouseStore({ name, megabytes = DEFAULT_MEGABYTES }: HouseStoreOptions): HouseStore {
  const limit = megabytes * MEGABYTE;
  let database: Promise<IDBDatabase | null> | null = null;
  const opened = (): Promise<IDBDatabase | null> => (database ??= typeof indexedDB === 'undefined' ? Promise.resolve(null) : open(name).catch(() => null));

  async function makeRoom(db: IDBDatabase): Promise<void> {
    const uses = await done(db.transaction(USES).objectStore(USES).getAll() as IDBRequest<Use[]>);
    let bytes = uses.reduce((sum, use) => sum + use.bytes, 0);
    const old = uses.filter(({ key }) => !key.startsWith(`${GENERATOR_VERSION}|`));
    if (bytes <= limit && old.length === 0) return;
    const transaction = db.transaction([MESHES, USES], 'readwrite');
    const drop = (use: Use): void => {
      transaction.objectStore(MESHES).delete(use.key);
      transaction.objectStore(USES).delete(use.key);
      bytes -= use.bytes;
    };
    // Nobody can ask for what an older generator made.
    old.forEach(drop);
    if (bytes > limit) {
      for (const use of uses.filter((entry) => !old.includes(entry)).sort((a, b) => a.at - b.at)) {
        if (bytes <= limit * SPARE) break;
        drop(use);
      }
    }
    await finished(transaction);
  }

  return {
    async get(key) {
      const db = await opened();
      if (!db) return null;
      try {
        const mesh = await done(db.transaction(MESHES).objectStore(MESHES).get(key) as IDBRequest<HouseMesh | undefined>);
        if (!mesh) return null;
        db.transaction(USES, 'readwrite').objectStore(USES).put({ key, bytes: meshBytes(mesh), at: Date.now() } satisfies Use);
        return mesh;
      } catch {
        return null;
      }
    },
    async put(key, mesh) {
      const db = await opened();
      const bytes = meshBytes(mesh);
      if (!db || bytes > limit) return;
      try {
        const transaction = db.transaction([MESHES, USES], 'readwrite');
        transaction.objectStore(MESHES).put(mesh, key);
        transaction.objectStore(USES).put({ key, bytes, at: Date.now() } satisfies Use);
        // A full disk or a private window: the house is simply built again next time.
        void finished(transaction).then(() => makeRoom(db)).catch(() => undefined);
      } catch {
        // The database was closed under us.
      }
    }
  };
}
