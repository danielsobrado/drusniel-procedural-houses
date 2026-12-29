import defaults from '../../config/lighting.generated.json';
import type { Bake } from '../../library/houseMessages';

const params = import.meta.env.DEV ? new URLSearchParams(locationSearch()) : new URLSearchParams();
function locationSearch() {
  return typeof location === 'undefined' ? '' : location.search;
}
const profile = params.get('lighting') ?? defaults.profile;
const trial = params.get('trial');
export const forcedGL = params.get('backend') === 'webgl2';
export const lighting = {
  ...defaults,
  profile,
  correctPools: params.has('lighting') ? profile !== 'legacy' : defaults.correctPools,
  correctVisibility: params.has('lighting') ? profile !== 'legacy' : defaults.correctVisibility,
  localTransport: params.has('lighting') ? ['balanced', 'high', 'ultra'].includes(profile) : defaults.localTransport,
  trial: trial ?? (defaults.contact ? 'contact' : defaults.reflections ? 'ssr' : defaults.probeTrial ? 'probes' : defaults.voxelTrial ? 'voxel' : '')
};
export function bakeFor(webgpu: boolean): Bake {
  if (lighting.localTransport && webgpu && !['voxel', 'probes'].includes(lighting.trial)) return 'transport';
  return lighting.correctVisibility ? 'visible' : 'legacy';
}
