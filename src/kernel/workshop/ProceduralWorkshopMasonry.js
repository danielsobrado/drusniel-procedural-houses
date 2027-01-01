import { beveledBox, beveledQuadPrism } from './ProceduralWorkshopGeometry.js';
import { packCourse, stackCourses } from './ProceduralWorkshopCoursePacker.js';

export { stackCourses };
import {
  offsetAlongLocalZ,
  pillowedBevelRatio,
  stoneJitter,
  stoneQuadCorners,
} from './ProceduralWorkshopIrregularity.js';
import { applyUnitShading, hasImportedAlbedoFamily } from './ProceduralWorkshopMaterials.js';
import { createRandom, mixSeed } from './ProceduralRandom.js';
import { shadeVertices } from '../craft/Weathering.js';
import { craft } from '../craft/settings.generated.js';
import { wornStone } from './WornStoneGeometry.js';
import { isStreetDetail } from './WorkshopGeometryMode.js';
import { chippedCorners, toneStone } from './ProceduralWorkshopStoneAgeing.js';
import { bedAtOpenings, fittedRuns, jointsWithin, ringLength, runEdge } from './ProceduralWorkshopCourseRuns.js';

/**
 * Shared coursed-masonry primitives.
 *
 * Every workshop archetype that lays field stone — castle walls, towers, the
 * manor plinth and the village houses' stone storeys — goes through these, so
 * per-unit shaping stays inside the course band the packer assigned and
 * structural dressings keep their reduced jitter (04-…md §6, §8, §19).
 */

/** From this detail on stones are worn blocks (WornStoneGeometry); below it, and in a street, plain bevelled ones. */
const WORN_DETAIL = 2;
/** Share of its stand out of the wall that a stone laid close against its neighbours keeps. */
const FLUSH = 0.4;
/** Dressed stones are less worn than field stones. */
const WEAR_OF = Object.freeze({ boulder: 1.15, quoin: 0.9, coping: 0.85, ashlar: 0.7, voussoir: 0.8, merlon: 0.85 });

/** Stones of one wall come from several beds of the quarry: a rosy, a grey, an ochre and a pale one, each lighter or darker. */
const PLAIN_BED = Object.freeze([1, 1, 1]);
const BEDS = Object.freeze([PLAIN_BED, [1.12, 0.9, 0.84], [0.86, 0.95, 1.16], [1.08, 0.98, 0.78], [1.12, 1.12, 1.16]]);
const BED_LIGHT = Object.freeze([0.68, 1.16]);

function bedTone(recipe, stableIndex) {
  const hash = mixSeed(recipe.seed ^ 0x3bed5, stableIndex);
  const light = BED_LIGHT[0] + (BED_LIGHT[1] - BED_LIGHT[0]) * ((hash >>> 8 & 255) / 255);
  return BEDS[(hash >>> 16) % BEDS.length].map((channel) => channel * light);
}

/** Widest a tower's stones are aimed at, as a share of its radius. */
const MAX_RING_STONE = 0.28;

/** A place on a ring `length` round, as it lies either side of its front. */
const wrapped = (x, length) => x - Math.round(x / length) * length;

/** Smallest field stone a packed course may emit, before mortar inset. */
export const MIN_COURSE_STONE_WIDTH = 0.28;

export function openingHalfWidth(opening, y) {
  const localY = y - opening.bottom;
  if (localY < 0 || localY > opening.springHeight + opening.radius) return 0;
  if (opening.rectangular) return opening.width / 2;
  if (localY <= opening.springHeight) return opening.width / 2;
  const archY = localY - opening.springHeight;
  return Math.sqrt(Math.max(0, opening.radius ** 2 - archY ** 2));
}

export function isInsideOpening(opening, x, y, stoneHalfWidth = 0) {
  const halfWidth = openingHalfWidth(opening, y);
  return halfWidth > 0 && Math.abs(x - opening.centerX) < halfWidth + stoneHalfWidth * 0.35;
}

/** Moves a stone back into its wall. */
function setBack(shaped, distance) {
  const back = offsetAlongLocalZ(shaped.rotation, -distance);
  shaped.position = shaped.position.map((value, axis) => value + back[axis]);
  shaped.protrusion -= distance;
}

/**
 * Returns the shaped parameters so callers can record surface relief.
 * `aged` is what the years did to this stone (createStoneAgeing), or null.
 */
export function addStone(target, recipe, params, stableIndex, heightRatio, category = 'field', aged = null) {
  const shaped = stoneJitter(recipe, params, stableIndex, category);
  const handCut = recipe.detail >= WORN_DETAIL && !isStreetDetail();
  if (handCut && params.joints) setBack(shaped, shaped.protrusion * (1 - FLUSH));
  // Laid against its neighbours, it is cut to fit them: the free outline of a loose stone would open the joint by centimetres.
  const [x, y] = [params.width / 2, params.height / 2];
  const cut = params.joints && !params.corners ? { ...params, corners: [[-x, -y], [x, -y], [x, y], [-x, y]] } : params;
  const corners = chippedCorners(stoneQuadCorners(recipe, cut, shaped, stableIndex, category), aged?.chip, [params.width, params.height]);
  if (aged?.recess) setBack(shaped, aged.recess);
  const worn = handCut
    ? wornStone({ ...shaped, corners, seed: recipe.seed, index: stableIndex, wear: WEAR_OF[category] ?? 1, joints: params.joints, frayed: recipe.archetype === 'house',
      edgeStep: recipe.detail === WORN_DETAIL && params.joints?.x ? craft.character.stoneEdgeStep : undefined })
    : null;
  const stone = applyUnitShading(
    worn?.geometry ?? beveledQuadPrism({
      ...params,
      ...shaped,
      corners,
      bevelRatio: pillowedBevelRatio(recipe, params, shaped, stableIndex, category),
      detail: recipe.detail,
    }),
    recipe,
    {
      stableIndex,
      heightRatio,
      protrusion: shaped.protrusion,
      depth: shaped.depth,
    },
  );
  if (worn) {
    const { array } = stone.getAttribute('color'), bed = aged || hasImportedAlbedoFamily(recipe, 'stone') ? PLAIN_BED : bedTone(recipe, stableIndex);
    for (let offset = 0; offset < array.length; offset += 1) array[offset] = Math.min(1, array[offset] * bed[offset % 3] * worn.shade[(offset / 3) | 0]);
  }
  target.push(aged ? toneStone(stone, aged.tone) : stone);
  return shaped;
}

/** A run narrower than this beside an opening is left as void rather than a sliver stone. */
const MIN_RUN_WIDTH = MIN_COURSE_STONE_WIDTH * 0.5;

/**
 * The stretches of one course left between its openings, along the wall.
 *
 * A course whose centre line crosses an opening stops exactly at its reveal.
 * Packing the full span and dropping stones whose centre fell inside an
 * opening left every stone straddling a jamb half in the void, so window and
 * door edges read as ragged steps.
 */
function courseRuns(width, y, openings) {
  const half = width / 2;
  const cuts = openings
    .map((opening) => {
      const halfWidth = openingHalfWidth(opening, y);
      return halfWidth > 0 ? [opening.centerX - halfWidth, opening.centerX + halfWidth] : null;
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0]);
  const runs = [];
  let cursor = -half;
  for (const [start, end] of cuts) {
    if (start > cursor) runs.push([cursor, Math.min(start, half)]);
    cursor = Math.max(cursor, end);
    if (cursor >= half) break;
  }
  if (cursor < half) runs.push([cursor, half]);
  return runs.filter(([start, end]) => end - start >= MIN_RUN_WIDTH);
}

/**
 * Stack uneven courses and boost the ground footing course so the wall rests on
 * broader, heavier base boulders while still filling `height` to the millimetre.
 */
function stackRubbleCourses(height, targetHeight, random, footingScale = 1.24) {
  const raw = stackCourses(height, targetHeight, random);
  if (raw.length < 2 || footingScale === 1) return raw;
  const weights = raw.map((course, index) => course.height * (index === 0 ? footingScale : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let bottom = 0;
  return weights.map((weight) => {
    const courseHeight = (weight / total) * height;
    const course = { y: bottom + courseHeight / 2, height: courseHeight };
    bottom += courseHeight;
    return course;
  });
}

/**
 * Deterministic bed-line wave and head-joint lean so adjacent stones in a
 * course share undulating horizontal beds and leaning vertical joints instead
 * of a rigid rectangular grid.
 */
function createCourseWave(seed, courseCount, amplitude = 0.022) {
  const bedWave = (courseIndex, x) => {
    if (courseIndex <= 0 || courseIndex >= courseCount) return 0;
    const h0 = mixSeed(seed ^ 0x3c6ef372, courseIndex * 11 + 1);
    const h1 = mixSeed(seed ^ 0xa54ff53a, courseIndex * 11 + 2);
    const phase0 = ((h0 & 255) / 255) * Math.PI * 2;
    const phase1 = ((h1 & 255) / 255) * Math.PI * 2;
    const freq0 = 0.72 + (((h0 >>> 8) & 255) / 255) * 0.55;
    const freq1 = 1.45 + (((h1 >>> 8) & 255) / 255) * 0.85;
    return amplitude * (0.62 * Math.sin(x * freq0 + phase0) + 0.38 * Math.sin(x * freq1 + phase1));
  };
  const headLean = (courseIndex, x) => {
    const key = Math.round(x * 200) ^ Math.imul(courseIndex + 1, 0x9e3779b1);
    const hash = mixSeed(seed ^ 0x510e527f, key);
    return ((((hash >>> 8) & 255) / 255) - 0.5) * 2 * 0.032;
  };
  return { bedWave, headLean };
}

/**
 * Lay packed field-stone courses along one planar wall.
 *
 * The wall runs along its local X, centred on (`centerX`, `centerZ`) and turned
 * by `yaw`; courses start at y = 0. `openings` are in the same along-wall
 * coordinate: a course crossing one is packed as separate runs that stop at
 * its reveal, so the opening is a real, clean-edged void rather than a panel
 * over solid masonry.
 *
 * A wall with nothing behind it (a house's, unlike a tower's) passes `bedding`:
 * a mortar bed is laid there behind each run, recessed into the joints, so a
 * joint shows bedding rather than the dark inside of the building.
 *
 * `fitted` lays the course beds at sills and crowns and cuts the end stones to
 * the arch, for walls whose openings have dressed surrounds. `ring`, a radius,
 * bends the wall into a tower round (`centerX`, `centerZ`): its outer face, with
 * openings given along it (unrolledOpenings). `ageing` is createStoneAgeing's.
 *
 * `stacked` are courses that other walls share, and `ends(row)` the two lengths at the ends of a
 * course that belong to corner blocks. A `butted` wall ends against others, so its bed runs up to them.
 */
export function buildWallCourses(recipe, {
  width = recipe.width,
  depth = recipe.depth,
  height = recipe.height,
  centerX = 0,
  centerZ = 0,
  openings = [],
  seedOffset = 0,
  yaw = 0,
  relief = null,
  rubble = recipe?.archetype === 'house',
  bedding = null,
  fitted = false,
  ring = 0,
  ageing = null,
  stacked: laid = null,
  ends = null,
  butted = false,
} = {}) {
  const random = createRandom(mixSeed(recipe.seed, seedOffset));
  const geometries = [];
  const baseCourseHeight = rubble
    ? 0.35 - recipe.detail * 0.024
    : 0.46 - recipe.detail * 0.04;
  const baseStoneWidth = rubble
    ? 0.56 - recipe.detail * 0.045
    : 0.84 - recipe.detail * 0.07;
  const minStoneWidth = rubble ? 0.22 : MIN_COURSE_STONE_WIDTH;
  const stacked = laid ?? stackRubbleCourses(height, baseCourseHeight, random, rubble ? 1.28 : 1.16);
  const courses = fitted ? bedAtOpenings(stacked, openings) : stacked;
  const span = ring ? ringLength(ring) : width;
  /** Where a stone centred `x` along the wall stands, and which way it faces. */
  const stand = (x, stoneDepth) => {
    if (!ring) return { x: centerX + Math.cos(yaw) * x, z: centerZ - Math.sin(yaw) * x, yaw };
    const angle = x / ring, out = ring - stoneDepth / 2;
    return { x: centerX + Math.sin(angle) * out, z: centerZ + Math.cos(angle) * out, yaw: angle };
  };
  const { bedWave, headLean } = createCourseWave(
    mixSeed(recipe.seed, seedOffset ^ 0x7f4a),
    courses.length,
    rubble ? 0.024 : 0.016,
  );
  const splitChance = rubble ? 0.32 : fitted ? 0.26 : 0.18;
  let stableIndex = seedOffset * 10000;

  // Joints of the course below, so this course can break bond against them
  // (04-…md §5) instead of faking a running bond by shrinking one stone.
  let previousJoints = [];
  const runsByCourse = [];
  /** What of a course is this wall's own: up to `most` metres of either end belong to a corner block. */
  const plainRuns = (row, y, most = Infinity) => {
    if (!ends) return courseRuns(width, y, openings);
    const [before, after] = ends(row).map((length) => Math.min(length, most));
    return courseRuns(width, y, openings).map(([start, end]) => [Math.max(start, before - width / 2), Math.min(end, width / 2 - after)])
      .filter(([start, end]) => end - start >= MIN_RUN_WIDTH);
  };

  for (let courseIndex = 0; courseIndex < courses.length; courseIndex += 1) {
    const { y: courseCenterY, height: actualCourseHeight } = courses[courseIndex];
    const footing = courseIndex === 0;
    const courseBottom = courseCenterY - actualCourseHeight / 2;
    const courseTop = courseCenterY + actualCourseHeight / 2;
    const drawnWidth = baseStoneWidth * (footing ? 1.26 : (0.86 + random() * 0.28));
    // Stones are flat: too long a one would stand off a tower's curve at its ends.
    const targetStoneWidth = ring ? Math.min(drawnWidth, ring * MAX_RING_STONE) : drawnWidth;
    const stones = [];
    const joints = [];
    const runs = fitted
      ? fittedRuns({ width: span, low: courseBottom, high: courseTop, openings, ring: ring > 0, phase: ring ? random() * span : 0 })
      : plainRuns(courseIndex, courseCenterY).map(([start, end]) => ({ start, end }));
    for (const { start, end, before, after } of runs) {
      const middle = (start + end) / 2;
      const run = packCourse({
        span: end - start,
        targetWidth: targetStoneWidth,
        minWidth: minStoneWidth,
        random,
        forbiddenJoints: jointsWithin(previousJoints, { start, end }, ring ? span : 0).map((joint) => joint - middle),
      });
      for (const [index, stone] of run.stones.entries()) {
        stones.push({
          center: stone.center + middle,
          width: stone.width,
          before: index === 0 ? before : null,
          after: index === run.stones.length - 1 ? after : null,
        });
      }
      for (const joint of run.joints) joints.push(joint + middle);
      if (ring && !before) joints.push(start);
    }
    previousJoints = joints;
    if (bedding) runsByCourse.push(plainRuns(courseIndex, courseCenterY, BED_RECESS));

    if (stones.length > 512) {
      throw new Error('Workshop stone packing exceeded its safety budget.');
    }

    const emitCell = (cellCenterX, cellWidth, cellBottom, cellTop, tiltL, tiltR, { before, after } = {}) => {
      const category = footing ? 'boulder' : rubble ? 'rubble' : 'field';
      const inset = 0.004 + random() * 0.007;
      const w = Math.max(0.11, cellWidth - inset);
      const h = Math.max(0.10, (cellTop - cellBottom) - inset * 0.78);
      const cellY = (cellBottom + cellTop) / 2;
      const x0 = cellCenterX - cellWidth / 2;
      const x1 = cellCenterX + cellWidth / 2;
      const dropL = bedWave(courseIndex, x0) * 0.55;
      const dropR = bedWave(courseIndex, x1) * 0.55;
      const liftL = bedWave(courseIndex + 1, x0) * 0.55;
      const liftR = bedWave(courseIndex + 1, x1) * 0.55;
      const halfW = w / 2;
      const halfH = h / 2;
      // An end stone is cut to the arch it meets instead of leaning like a joint.
      const reach = (edge, opening, y, side) => runEdge(edge, opening, y, { side, low: courseBottom, high: courseTop }) - edge;
      const corners = [
        [-halfW - (before ? -reach(x0, before, cellBottom, -1) : tiltL * 0.45), -halfH + dropL],
        [halfW - (after ? -reach(x1, after, cellBottom, 1) : tiltR * 0.45), -halfH + dropR],
        [halfW + (after ? reach(x1, after, cellTop, 1) : tiltR * 0.45), halfH + liftR],
        [-halfW + (before ? reach(x0, before, cellTop, -1) : tiltL * 0.45), halfH + liftL],
      ];
      const stoneDepth = depth * (footing ? 1.02 + random() * 0.04 : 0.94 + random() * 0.07);
      const place = stand(cellCenterX, stoneDepth);
      const aged = ageing?.({ index: stableIndex, width: w, height: h, u: ring ? wrapped(cellCenterX, span) : cellCenterX, v: cellY, face: !footing && !before && !after });
      const shaped = addStone(geometries, recipe, {
        width: w,
        height: h,
        depth: stoneDepth,
        corners,
        joints: { x: true, up: courseIndex < courses.length - 1, down: true },
        position: [place.x, cellY + (random() - 0.5) * 0.005, place.z],
        rotation: [0, place.yaw + (random() - 0.5) * 0.016, 0],
      }, stableIndex, cellY / height, category, aged);
      if (fitted) geometries.at(-1).userData.clearsOpenings = true;
      relief?.record(cellCenterX, cellY, shaped.protrusion);
      stableIndex += 1;
    };

    for (const stone of stones) {
      const x0 = stone.center - stone.width / 2;
      const x1 = stone.center + stone.width / 2;
      const tiltL = headLean(courseIndex, x0);
      const tiltR = headLean(courseIndex, x1);
      // In taller courses, split a fraction of stones horizontally into two
      // thinner stacked bricks (or a jumper + sneck pair) so courses break
      // out of continuous straight horizontal rows.
      const canSplitHoriz = !footing
        && actualCourseHeight >= 0.27
        && stone.width >= 0.34
        && random() < splitChance;
      if (canSplitHoriz) {
        const splitFraction = 0.38 + random() * 0.24;
        const splitY = courseBottom + actualCourseHeight * splitFraction;
        emitCell(stone.center, stone.width, courseBottom, splitY, tiltL * 0.6, tiltR * 0.6, stone);
        if (stone.width >= 0.56 && random() < 0.55) {
          const vSplit = 0.36 + random() * 0.28;
          const wLeft = stone.width * vSplit;
          const wRight = stone.width - wLeft;
          const midTilt = headLean(courseIndex + 7, x0 + wLeft);
          emitCell(x0 + wLeft / 2, wLeft, splitY, courseTop, tiltL * 0.5, midTilt * 0.5, { before: stone.before });
          emitCell(x1 - wRight / 2, wRight, splitY, courseTop, midTilt * 0.5, tiltR * 0.5, { after: stone.after });
        } else {
          emitCell(stone.center, stone.width, splitY, courseTop, tiltL * 0.6, tiltR * 0.6, stone);
        }
      } else {
        emitCell(stone.center, stone.width, courseBottom, courseTop, tiltL, tiltR, stone);
      }
    }
  }
  if (bedding) bedding.push(...layBedding(courses, runsByCourse, { width, depth, centerX, centerZ, yaw, butted }));
  return geometries;
}

/** How far the bed stands back from the courses, at their faces and at their ends: the depth of a raked joint. */
export const BED_RECESS = 0.05;
/** Thinnest and shortest bed laid, in metres. */
const MIN_BED = 0.02;
/** Two lengths nearer than this are one, in metres. */
const EDGE = 1e-6;

/** What shows between a house's stones: lime and the dust of the stones, a little darker than they are. */
export function jointCore(kit, geometry) {
  // On a number of its own: one drawn from the kit would lay every later stone anew.
  return shadeVertices(applyUnitShading(geometry, kit.recipe, { stableIndex: 0 }), () => 0.25);
}

/**
 * Mortar behind the courses, one box per run, merged up the wall while the runs
 * stay the same, so it stops where the stones stop at every opening.
 */
function layBedding(courses, runsByCourse, { width, depth, centerX, centerZ, yaw, butted }) {
  const beds = [];
  /** Whether the end of a run is hidden: by the wall it butts against, or by the corner block it is already cut back to. */
  const isCovered = (edge) => {
    const inset = width / 2 - Math.abs(edge);
    return inset < EDGE ? butted : inset <= BED_RECESS + EDGE;
  };
  const covers = (a, b) => b.every(([s, e]) => a.some(([from, to]) => from <= s && to >= e));
  /** Where two beds meet, the wider one stops short, so that none shows level with the stones of a sill or a head. */
  const meeting = (y, below, above) => y + (covers(below, above) ? -BED_RECESS : covers(above, below) ? BED_RECESS : 0);
  const sameRuns = (a, b) => a.length === b.length && a.every(([s, e], i) => s === b[i][0] && e === b[i][1]);
  for (let first = 0; first < courses.length;) {
    let last = first;
    while (last + 1 < courses.length && sameRuns(runsByCourse[last + 1], runsByCourse[first])) last += 1;
    const foot = courses[first].y - courses[first].height / 2, head = courses[last].y + courses[last].height / 2;
    const bottom = first > 0 ? meeting(foot, runsByCourse[first - 1], runsByCourse[first]) : foot;
    const top = last + 1 < courses.length ? meeting(head, runsByCourse[last], runsByCourse[last + 1]) : head;
    for (const [start, end] of runsByCourse[first]) {
      const from = start + (isCovered(start) ? 0 : BED_RECESS), to = end - (isCovered(end) ? 0 : BED_RECESS);
      if (to - from < MIN_BED || top - bottom < MIN_BED) continue;
      const middle = (from + to) / 2;
      beds.push(beveledBox({
        width: to - from,
        height: top - bottom,
        depth: Math.max(MIN_BED, depth - BED_RECESS * 2),
        position: [centerX + Math.cos(yaw) * middle, (bottom + top) / 2, centerZ - Math.sin(yaw) * middle],
        rotation: [0, yaw, 0],
        detail: 1,
        bevelRatio: 0.01,
      }));
    }
    first = last + 1;
  }
  return beds;
}
