import type { HouseWeatherValues } from './houseWeather';
import raw from './looks.generated.json';

/** Ways to finish the same house: `config/looks.yaml`. */
export type HouseLookId = 'designed' | 'storybook' | 'street';
/** What a look sets on a house's weather. */
export type HouseLookValues = Pick<HouseWeatherValues, 'calm' | 'relief' | 'fine' | 'chroma' | 'timber' | 'traces' | 'amber'>;

export const HOUSE_LOOKS: Readonly<Record<HouseLookId, { readonly label: string } & HouseLookValues>> = raw;

/** The values of a look, for `HouseWeather.set`: nothing is rebuilt. */
export function houseLook(id: HouseLookId): HouseLookValues {
  const { label: _, ...values } = HOUSE_LOOKS[id];
  return values;
}
