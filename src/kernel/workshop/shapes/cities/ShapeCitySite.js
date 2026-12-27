import sites from '../config/sites.generated.json' with { type: 'json' };

/** Azgaar's 13 standard biomes, in its order: the place in the list is the id there. */
export const SITE_BIOMES = Object.freeze(Object.keys(sites.biomes));
export const SITE_TRAITS = Object.freeze(Object.keys(sites.traits));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Height, humidity and the way to the sea of a place, with what its biome has by itself for whatever is not said. */
export function siteNumbers({ biome, height, humidity, sea }) {
  const row = sites.biomes[biome];
  if (!row) throw new Error(`Unknown biome: ${biome}.`);
  const up = height ?? sites.start.height;
  return { warmth: row.warmth - (Math.max(0, up) / 1000) * sites.lapse, height: up, humidity: humidity ?? row.humidity, sea: sea ?? row.sea ?? sites.start.sea, timber: row.timber };
}

/** What a place comes to: each trait 0, 1 or 2. Places with the same traits get the same house. */
export function siteTraits(site) {
  const numbers = siteNumbers(site);
  return Object.fromEntries(Object.entries(sites.traits).map(([id, { of, above, below }]) => {
    const value = numbers[of];
    return [id, (above ?? below).filter((limit) => (above ? value > limit : value < limit)).length];
  }));
}

/** The weather a place lays on its houses, by name; to be added to what is there. */
export function siteWeather(site) {
  const traits = siteTraits(site);
  return Object.fromEntries(Object.entries(sites.weather).map(([id, by]) => [id,
    r3(Object.entries(by).reduce((sum, [trait, steps]) => sum + (traits[trait] > 0 ? steps[traits[trait] - 1] ?? steps[0] : 0), 0))]));
}

/** What a place does to the style of a realm: factors multiplied, amounts added, the rest taken over. */
export function siteChange(site, realm) {
  const traits = siteTraits(site);
  const total = { pitch: 1, overhang: 1, thickness: 1, base: 0, stilts: 0, ivy: 0, age: 0, set: [], tint: [], gloss: {} };
  const take = (row) => {
    if (!row) return;
    for (const key of ['pitch', 'overhang', 'thickness']) total[key] *= row[key] ?? 1;
    for (const key of ['base', 'stilts', 'ivy', 'age']) total[key] += row[key] ?? 0;
    if (row.set) total.set.push(row.set);
    if (row.tint) total.tint.push(...Object.entries(row.tint));
    Object.assign(total.gloss, row.gloss);
  };
  for (const trait of SITE_TRAITS) {
    if (traits[trait] === 0) continue;
    const own = sites.regions[realm]?.[trait]?.[traits[trait] - 1];
    // A realm that says how it answers one amount answers it instead of the common row.
    const common = sites.effects[trait][traits[trait] - 1];
    take(own ? { ...common, ...own, set: { ...common.set, ...own.set }, tint: { ...common.tint, ...own.tint } } : common);
  }
  for (const row of sites.together) {
    if ((!row.region || row.region === realm) && Object.entries(row.when).every(([trait, least]) => traits[trait] >= least)) take(row);
  }
  return total;
}

const NESTED = ['yard', 'wall'];

/** The style of a realm as it is built in a place. */
export function siteStyle(st, change) {
  const next = change.set.reduce((style, layer) => {
    const merged = { ...style, ...layer };
    for (const key of NESTED) if (layer[key]) merged[key] = { ...style[key], ...layer[key] };
    return merged;
  }, st);
  // Boards that became a wall of stone lie no more.
  const boarded = next.surface === 'planks';
  const { roof, base } = next;
  // Only light houses are lifted from the wet; stone ones get a higher foot, and what is lifted needs none.
  const stilts = r3(boarded ? clamp(next.stilts + change.stilts, 0, Math.max(next.stilts, 1.8)) : change.stilts < 0 ? 0 : next.stilts);
  return {
    ...next,
    thickness: r3(clamp(next.thickness * change.thickness, 0.12, 0.8)),
    ivy: r3(clamp(next.ivy + change.ivy, 0, 1)),
    age: r3(clamp(next.age + change.age, 0, 1)),
    stilts,
    base: base && change.base > 0 && stilts === 0 ? { ...base, height: r3(Math.min(1.6, base.height + change.base)) } : base,
    roof: roof.family === 'flat' ? roof : { ...roof, pitch: r3(clamp(roof.pitch * change.pitch, 0.2, 1.7)), overhang: r3(clamp(roof.overhang * change.overhang, 0.08, 1.4)) },
  };
}

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (from, to, share) => `#${parts(from).map((v, i) => Math.round(v + (parts(to)[i] - v) * share).toString(16).padStart(2, '0')).join('')}`;

/** The palette of a realm as a place colours it. */
export function sitePalette(palette, change) {
  const next = { ...palette };
  // Rock that a house was cut out of is the same rock in any weather.
  for (const [slot, [color, share]] of change.tint) if (next[slot]?.color && !next[slot].scan) next[slot] = { ...next[slot], color: mix(next[slot].color, color, share) };
  for (const [slot, roughness] of Object.entries(change.gloss)) if (next[slot]) next[slot] = { ...next[slot], roughness };
  return next;
}

/** A landmark that is drawn by hand keeps its plan; its roofs, walls and age follow the place. */
export function siteShapes(primitives, change) {
  return primitives.map((p) => {
    if (p.kind !== 'curved-volume') return p;
    const { roof } = p;
    return {
      ...p,
      ...(p.ivyDensity === undefined ? {} : { ivyDensity: r3(clamp(p.ivyDensity + change.ivy, 0, 1)) }),
      ...(p.age === undefined ? {} : { age: r3(clamp(p.age + change.age, 0, 1)) }),
      ...(!roof || roof.family === 'flat' || roof.rise === undefined ? {} : { roof: { ...roof, rise: r3(clamp(roof.rise * change.pitch, 0.4, 12)),
        ...(roof.overhang === undefined ? {} : { overhang: r3(clamp(roof.overhang * change.overhang, 0.08, 1.4)) }) } }),
    };
  });
}
