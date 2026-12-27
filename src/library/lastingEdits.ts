import { manorOpeningKeys } from '../kernel/workshop/ProceduralMedievalGenerator.js';
import { houseOpenings } from '../kernel/workshop/village/HouseGenerator.js';
import { normalizeHouseRecipe, type HouseRecipeInput } from './HouseRecipe';

const NUMBERED = /^(?:door|window)-\d+(?=:|$)/u;

/**
 * Paint and moves used to be kept under an opening's number, and the numbers shift when a wall gets more windows. This
 * moves them to the lasting names of the same openings, as `shown` numbers them. Anything else stays as it is.
 */
export function withLastingEdits<T extends HouseRecipeInput>(input: T, shown: HouseRecipeInput = input): T {
  const edits = ['materialAreaOverrides', 'componentTransforms'] as const;
  if (!edits.some((field) => Object.keys(input[field] ?? {}).some((id) => NUMBERED.test(id)))) return input;
  const recipe = normalizeHouseRecipe(shown);
  if (recipe.composition.primitives.length > 0) return input;
  const pairs = recipe.archetype === 'house' ? (houseOpenings(recipe) as unknown as { componentId: string; key: string }[]).map(({ componentId, key }) => [componentId, key]) : recipe.archetype === 'manor' ? manorOpeningKeys(recipe) : [];
  const names = new Map(pairs as [string, string][]);
  const renamed = (id: string): string => id.replace(NUMBERED, (number) => names.get(number) ?? number);
  return {
    ...input,
    ...Object.fromEntries(edits.flatMap((field) => {
      const given = input[field];
      if (!given) return [];
      // A name that is there already is the later edit.
      return [[field, Object.fromEntries([...Object.entries(given).map(([id, edit]) => [renamed(id), edit]), ...Object.entries(given).filter(([id]) => !NUMBERED.test(id))])]];
    }))
  };
}
