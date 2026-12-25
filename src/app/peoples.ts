import { HOUSE_PRESETS } from '../library/presets';

/** Preset ids that fit any of the patterns, where `*` stands for any text. */
export function matchPresets(patterns: readonly string[]): string[] {
  const tests = patterns.map((pattern) =>
    new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.\\+?^${}()|[\]]/g, '\\$&')).join('.*')}$`));
  return HOUSE_PRESETS.filter(({ id }) => tests.some((test) => test.test(id))).map(({ id }) => id);
}
