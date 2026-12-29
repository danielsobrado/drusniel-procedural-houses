import defaults from '../../config/lighting.generated.json';
import type { Bake } from '../../library/houseMessages';

export const profiles = ['legacy', 'performance', 'balanced', 'high', 'ultra'] as const;
export type Profile = (typeof profiles)[number];
export function isProfile(value: unknown): value is Profile {
  return profiles.some((profile) => profile === value);
}

const params = new URLSearchParams(import.meta.env.DEV && typeof location !== 'undefined' ? location.search : '');
const override = params.get('lighting');
const trial = params.get('trial');
export const forcedGL = params.get('backend') === 'webgl2';
export const controlled = isProfile(override);
export const initialProfile: Profile = isProfile(override) ? override : isProfile(defaults.profile) ? defaults.profile : 'legacy';
export const lighting = {
  ...defaults,
  profile: initialProfile,
  get correctPools(): boolean {
    return this.profile !== 'legacy';
  },
  trial: trial ?? ''
};

export function resolveLighting(profile: Profile, webgpu: boolean, comparison = '', failure = '') {
  const transport = profile === 'balanced' || profile === 'high' || profile === 'ultra';
  const proxy = comparison === 'voxel' || comparison === 'probes';
  const reason = transport && !webgpu ? 'Room bounce requires WebGPU' : proxy ? 'World lighting comparison' : failure;
  const effective = transport && (!webgpu || proxy) ? 'performance' : failure && transport ? 'balanced' : profile;
  const bake: Bake = effective === 'legacy' ? 'legacy' : effective === 'performance' ? 'visible' : 'transport';
  const contact = !comparison && (effective === 'high' || effective === 'ultra');
  return { requested: profile, effective, reason, bake, contact };
}

export function selectLighting(profile: Profile) {
  lighting.profile = profile;
}
