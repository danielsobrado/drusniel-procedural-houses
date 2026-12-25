import { setHouseTextureBase as setBase } from '../../kernel/assets/assetUrl.js';

/**
 * Where the scanned textures are served: the folder with `settlement/`, `locations/` and `stone-grain.webp`.
 * The package does not carry them. Without them only the stone's fine grain and the scanned material
 * presets are missing.
 */
export function setHouseTextureBase(url: string): void {
  setBase(url);
}
