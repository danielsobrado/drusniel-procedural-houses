import { openingShape } from './OpeningShape.js';
import { boxFacades } from './HouseFacade.js';
import { SIDES, storeyHostId } from './HouseStoreys.js';

/** Which way along a wall its openings are counted, against the way a place on it is told: to the right for front and back, to the front for left and right. */
export const TURNED = Object.freeze({ front: 1, left: 1, back: -1, right: -1 });
/** Wall kept to the end of a facade, and over an opening. */
const CORNER = 0.12;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** Openings of a village design after somebody moved them by hand, with the doorways that paths cut. The names of all others stay. */
export function editOpenings(storeys, openings, edits) {
  const moved = new Map(Object.entries(edits?.openings ?? {}).map(([name, edit]) => [name.slice(name.indexOf('/') + 1), edit]));
  const cuts = edits?.cuts ?? [];
  if (moved.size === 0 && cuts.length === 0) return openings;
  const walls = new Map(storeys.flatMap((storey) => {
    const facades = boxFacades(storey.box);
    return SIDES.filter((side) => !(storey.skip ?? []).includes(side)).map((side) => [storeyHostId(storey, side), { side, storey, length: facades[side].length, height: storey.box.y1 - storey.box.y0 }]);
  }));
  const placed = openings.map((opening) => {
    const edit = moved.get(opening.key), wall = walls.get(opening.hostId);
    if (!edit || !wall) return opening;
    const width = clamp(opening.width + edit.wide, 0.3, wall.length * 0.42), height = clamp(opening.springHeight + opening.radius + edit.tall, 0.35, wall.height - 0.2);
    const reach = Math.max(0, wall.length / 2 - width / 2 - CORNER);
    return Object.freeze({
      ...opening, placed: true,
      ...openingShape({ centerX: clamp(opening.centerX + edit.along * TURNED[wall.side], -reach, reach), bottom: clamp(opening.bottom + edit.up, 0, wall.height - height - CORNER), width, height, arch: !opening.rectangular, door: opening.door }),
    });
  });
  const made = cuts.flatMap((cut) => {
    const storey = storeys.find(({ id }) => id === cut.host);
    if (!storey || (storey.skip ?? []).includes(cut.side)) return [];
    const passage = cut.kind === 'arch';
    return [Object.freeze({
      ...openingShape({ centerX: cut.at * TURNED[cut.side], bottom: 0, width: cut.width, height: cut.height, arch: passage, door: !passage }),
      componentId: cut.id, componentLabel: passage ? 'Archway' : 'Door to the path', key: cut.id, hostId: storeyHostId(storey, cut.side), placed: true, ...(passage ? { passage: true } : {}),
    })];
  });
  // Where a path goes in there is no window and no smaller door.
  const free = placed.filter((opening) => !made.some((cut) => cut.hostId === opening.hostId && opening.bottom < cut.springHeight + cut.radius + 0.1
    && Math.abs(cut.centerX - opening.centerX) < (cut.width + opening.width) / 2 + 0.12));
  return [...free, ...made];
}
