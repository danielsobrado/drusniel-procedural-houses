import { seededRandom, type VillagePlan } from '../src/app/villageLayout';

export type Place = readonly [x: number, z: number];
export interface Stander { readonly x: number; readonly z: number; readonly yaw: number; readonly talks: boolean }

/** Metres from the middle of a street, on the right, and how far inside the plaza's rim people go round. */
const LANE = 1.15;
const RIM = 3.1;
const SHOULDER = 0.75;

const angleOf = ([x, z]: Place): number => Math.atan2(x, z);

/** The way from the plaza up a street and back on the other side, then round to the mouth of another street. */
export function roundTrip(plan: VillagePlan, from: number, to: number, share: number): Place[] {
  const street = plan.streets[from] as VillagePlan['streets'][number];
  const last = Math.max(1, Math.round((street.points.length - 1) * share));
  const lane = (index: number, side: number): Place => {
    const [ax, az] = street.points[Math.max(0, index - 1)] as Place;
    const [bx, bz] = street.points[Math.min(street.points.length - 1, index + 1)] as Place;
    const [x, z] = street.points[index] as Place;
    const run = Math.hypot(bx - ax, bz - az) || 1;
    return [x - ((bz - az) / run) * LANE * side, z + ((bx - ax) / run) * LANE * side];
  };
  const out = Array.from({ length: last + 1 }, (_, index) => lane(index, 1));
  const back = Array.from({ length: last + 1 }, (_, index) => lane(last - index, -1));
  const start = angleOf(street.points[0] as Place);
  const end = angleOf((plan.streets[to] as VillagePlan['streets'][number]).points[0] as Place);
  // The shorter way round, or once round everything when it ends where it began.
  let turn = ((end - start + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (from === to) turn = Math.PI * 2;
  const steps = Math.max(2, Math.ceil(Math.abs(turn) / 0.25));
  const reach = plan.plaza - RIM;
  const round = Array.from({ length: steps + 1 }, (_, step): Place => {
    const angle = start + (turn * step) / steps;
    return [Math.sin(angle) * reach, Math.cos(angle) * reach];
  });
  return [...out, ...back, ...round];
}

/** Places on the plaza where two or three stand together, clear of every wall. */
export function meetings(plan: VillagePlan, count: number, seed: number, away: (x: number, z: number) => number): Stander[] {
  const random = seededRandom(seed);
  const standing: Stander[] = [];
  for (let attempt = 0; standing.length < count && attempt < count * 30; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const reach = plan.plaza - RIM + 0.5 - random() * 2.4;
    const [x, z] = [Math.sin(angle) * reach, Math.cos(angle) * reach];
    if (away(x, z) < 1.5 || standing.some((other) => Math.hypot(other.x - x, other.z - z) < 3)) continue;
    const size = Math.min(count - standing.length, 2 + Math.floor(random() * 2));
    const turn = random() * Math.PI * 2;
    for (let one = 0; one < size; one += 1) {
      const at = turn + (one / Math.max(2, size)) * Math.PI * 2;
      // Everybody faces the middle of their circle.
      standing.push({ x: x + Math.sin(at) * SHOULDER, z: z + Math.cos(at) * SHOULDER, yaw: at + Math.PI, talks: one === 0 || random() < 0.4 });
    }
  }
  return standing;
}

/** Where things of nature stand: thin between the houses, thicker beyond them, never on a street or against a wall. */
export function wildPlaces(plan: VillagePlan, count: number, seed: number, clear: number, reach: number, away: (x: number, z: number) => number, toStreet: (x: number, z: number) => number): Place[] {
  const random = seededRandom(seed);
  const places: Place[] = [];
  for (let attempt = 0; places.length < count && attempt < count * 40; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const far = plan.plaza + 2 + random() ** 0.75 * (plan.radius + reach - plan.plaza);
    const [x, z] = [Math.sin(angle) * far, Math.cos(angle) * far];
    // Between the houses only one in five is left standing.
    if (far < plan.radius * 0.8 && random() > 0.2) continue;
    if (away(x, z) < clear || toStreet(x, z) < 2.6 + clear * 0.4) continue;
    if (places.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < clear * 0.7)) continue;
    places.push([x, z]);
  }
  return places;
}
