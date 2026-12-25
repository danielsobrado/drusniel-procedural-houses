/**
 * Where the optional scanned textures live. The generators work without them; only the
 * scanned material presets and the stone grain ask for files, on first use.
 */
let base = '/textures/';

/** @param {string} url folder that holds `settlement/`, `locations/` and `stone-grain.webp`; with or without its last slash */
export function setHouseTextureBase(url) {
  if (typeof url !== 'string' || url.length === 0) throw new Error('The texture base must be a URL or a path.');
  base = url.endsWith('/') ? url : `${url}/`;
}

export function houseTextureUrl(path) {
  return `${base}${path.replace(/^\/+/, '')}`;
}
