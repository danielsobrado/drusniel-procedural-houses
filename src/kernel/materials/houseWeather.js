import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** What a house's surroundings do to its surfaces. A change costs nothing: no shader is rebuilt. */
export const HOUSE_WEATHER_DEFAULTS = Object.freeze({
  /** 0 by day, 1 when the windows are lit. */
  dusk: 0,
  /** 0 bare to 1 thick on everything that faces up. */
  snow: 0,
  /** 0 dry to 1 soaked. */
  wet: 0,
  /** Multipliers on the moss, the dirt and the cracks that the recipe's weathering gives. */
  moss: 1,
  grime: 1,
  wear: 1,
  /** How much of the ground rain has splashed on the foot of the walls, and moss grown there. */
  soil: 1,
  /** How the surfaces are finished: config/looks.yaml says what each does. */
  calm: 0,
  relief: 1,
  fine: 1,
  chroma: 1,
  timber: 1,
  traces: 1,
  amber: 0,
  heraldry: 0,
  /** How far surfaces that nobody gave a material take the colours of `paints`. */
  paint: 0,
});
/** Earth, until one says what the house stands on. */
const EARTH = [0.17, 0.118, 0.068];

/** A set of weather uniforms. Give one to several houses and they share their weather. */
export function createHouseWeather(values = {}) {
  const nodes = Object.fromEntries(Object.entries({ ...HOUSE_WEATHER_DEFAULTS, ...values }).map(([name, value]) => [name, uniform(value)]));
  return Object.freeze({
    ...nodes,
    /** The colour of the ground, linear. */
    soilColor: uniform(new THREE.Color(...EARTH)),
    /** What each family of surfaces is painted, linear. */
    paints: Object.freeze(Object.fromEntries(['plaster', 'timber', 'roof', 'stone'].map((name) => [name, uniform(new THREE.Color(1, 1, 1))]))),
    set(next) {
      for (const [name, value] of Object.entries(next)) {
        if (!(name in HOUSE_WEATHER_DEFAULTS)) throw new Error(`Unknown weather value: ${name}.`);
        if (!Number.isFinite(value)) throw new Error(`Weather ${name} must be a number.`);
        nodes[name].value = value;
      }
    },
  });
}

/** Used by every house that is not given a weather of its own. */
export const HOUSE_WEATHER = createHouseWeather();
