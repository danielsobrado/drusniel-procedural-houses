import { createRandom, mixSeed } from '../ProceduralRandom.js';
import { houseDressing, risesStraight } from './HouseDressing.js';

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

/** Where an outside chimney stands against the wall of a house, as its middle and size; null for any other chimney. */
function gableFlue({ chimney, ridgeAlongX, width, depth }) {
  if (chimney !== 'gable') return null;
  return { x: ridgeAlongX ? width / 2 + 0.4 : 0, z: ridgeAlongX ? 0 : -depth / 2 - 0.4, width: 0.8, depth: 0.8 };
}

const LIMITS = Object.freeze({ width: [5, 16], depth: [4, 10], height: [3, 11] });
const MOST_STOREYS = 3;

const sized = ({ width, depth, height }) => ({
  width: clamp(width, ...LIMITS.width), depth: clamp(depth, ...LIMITS.depth), eave: clamp(height, ...LIMITS.height),
});
const storeysOf = ({ eave }) => (eave < 4.6 ? 1 : eave < 7.2 ? 2 : MOST_STOREYS);

/** Items for storeys that were not there when the dice were thrown, from a stream of their own. */
function upTo(count, thrown, draw, random) {
  const more = Array.from({ length: Math.max(0, MOST_STOREYS - thrown.length) }, () => draw(random));
  return [...thrown, ...more].slice(0, count);
}

const pickFrom = (items, random) => items[Math.floor(random() * items.length) % items.length];

/**
 * Throws the dice for a house of one size and lays the result out at another. What is thrown depends on the size, so a
 * house that is resized keeps the size of its first throw in `recipe.rolledAt`, and with it its wing, roof and windows.
 */
function rollGrammar(recipe) {
  const random = createRandom(mixSeed(recipe.seed, 0x6e11));
  const later = createRandom(mixSeed(recipe.seed, 0x6e12));
  const pick = (items) => pickFrom(items, random);
  const chance = (probability) => random() < probability;
  const thrown = sized(recipe.rolledAt ?? recipe);
  const { width, depth, eave } = sized(recipe);
  const [floors, storeys] = [storeysOf(thrown), storeysOf({ eave })];
  const ridgeAlongX = thrown.width >= thrown.depth ? !chance(0.2) : chance(0.2);
  // A front wing's cross roof needs the main ridge to run along the front.
  const wing = ridgeAlongX && thrown.width >= 7 && chance(0.35) ? pick(['left', 'right']) : null;
  const hipped = chance(0.3);
  const jetty = (from) => pickFrom([0, 0.2, 0.35], from);
  const brace = (from) => pickFrom(['none', 'diagonal', 'cross'], from);
  const post = (from) => 1.2 + from() * 1.0;
  const groundWall = chance(0.72) ? 'stone' : pick(['plaster', 'boards']);
  const upperWall = chance(0.85) ? 'plaster' : 'boards';
  const groundShare = 0.9 + (floors === 1 ? later : random)() * 0.3;
  return {
    width,
    depth,
    eave,
    storeys,
    groundWall,
    upperWall,
    groundHeight: storeys === 1 ? eave : clamp(eave / storeys * groundShare, 2.3, 3.6),
    // A front wing and a front jetty would collide, so a winged house jetties at the back only.
    jetties: upTo(storeys - 1, Array.from({ length: floors - 1 }, () => jetty(random)), jetty, later),
    frontJetty: !wing,
    braces: upTo(storeys, Array.from({ length: floors }, () => brace(random)), brace, later),
    spacing: upTo(storeys, Array.from({ length: floors }, () => post(random)), post, later),
    shutters: chance(0.5),
    flowers: chance(0.5),
    ridgeAlongX,
    hip: hipped ? 0.4 + random() * 0.5 : 0,
    sweep: chance(0.6) ? random() * 0.55 : 0,
    sag: chance(0.3) ? random() * 0.3 : undefined,
    pitchScale: 0.9 + random() * 0.35,
    // Too narrow for its wing, a house goes without until it is wide enough again.
    wing: width >= 7 ? wing : null,
    wingWidth: clamp(width * (0.3 + random() * 0.12), 2.6, 4.5),
    wingDepth: clamp(depth * (0.4 + random() * 0.2), 2, 4),
    dormers: hipped ? pick([0, 1]) : pick([0, 1, 2]),
    chimney: pick(['gable', 'ridge', 'none']),
    doorAt: (random() - 0.5) * 0.5,
    windowSpacing: 2 + random() * 1.2,
    windowWidth: 0.7 + random() * 0.3,
    archedGround: chance(0.4),
  };
}

function applySettlementArchitecture(grammar, architecture) {
  if (!architecture?.roofForm) return grammar;
  const result = { ...grammar };
  switch (architecture.roofForm) {
    case 'hip':
      result.hip = 0.65;
      result.dormers = 0;
      break;
    case 'dormer-gable':
      result.hip = 0;
      result.dormers = 1;
      break;
    case 'steep-gable':
      result.hip = 0;
      result.dormers = 0;
      result.pitchScale = Math.max(grammar.pitchScale, 1.15);
      break;
    case 'shed':
      result.shed = true;
      result.hip = 0;
      result.dormers = 0;
      result.pitchScale = Math.min(grammar.pitchScale, 0.65);
      break;
    default:
      result.hip = 0;
      result.dormers = 0;
  }
  if (architecture.wallLayering === 'timber') result.upperWall = 'boards';
  else if (architecture.wallLayering === 'stone') result.upperWall = 'stone';
  else result.upperWall = 'plaster';
  if (architecture.chimneyStyle === 'none') result.chimney = 'none';
  else if (result.chimney === 'none') result.chimney = 'ridge';
  return result;
}

/** Stone corners rise straight from the ground, and half the houses trimmed in stone are rendered down to a footing. */
function applyDressing(grammar, recipe) {
  if (!risesStraight(recipe)) return grammar;
  const stoneTrim = houseDressing(recipe).trim === 'stone';
  return {
    ...grammar,
    jetties: grammar.jetties.map(() => 0),
    stoneTrim,
    groundWall: grammar.groundWall === 'boards' || (stoneTrim && mixSeed(recipe.seed, 0x57a1) % 2) ? 'plaster' : grammar.groundWall,
  };
}

export function resolveGeneratedHouseGrammar(recipe) {
  const rolled = applyDressing(rollGrammar(recipe), recipe);
  // The flue's place is kept even where a town builds without it, so one house has the same windows in every town.
  return { ...applySettlementArchitecture(rolled, recipe.houseArchitecture), flue: gableFlue(rolled) };
}
