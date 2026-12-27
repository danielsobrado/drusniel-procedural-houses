import { DefaultLoadingManager } from 'three/webgpu';

/** Tells when pictures for the materials begin to load, when all are there, and when one is missing. */
export function watchLoading(changed: (loading: boolean) => void, missing: (url: string) => void): void {
  DefaultLoadingManager.onStart = () => changed(true);
  DefaultLoadingManager.onLoad = () => changed(false);
  DefaultLoadingManager.onError = missing;
}
