import { noteFlue } from '../OpenHouseMode.js';
import { beveledBox, cylinder } from '../ProceduralWorkshopGeometry.js';
import { detailedEnvelope, shadeVertices } from '../../craft/Weathering.js';
import { craft } from '../../craft/settings.generated.js';
import { addForgeAnvil, detailedProp } from '../CraftGeometry.js';
import { jointCore } from '../ProceduralWorkshopMasonry.js';
import { packCourse, stackCourses, stackOnFooting } from '../ProceduralWorkshopCoursePacker.js';
import { createRandom, mixSeed } from '../ProceduralRandom.js';
import { beamBetween, boxFacades, facadeBeam, facadePoint } from './HouseFacade.js';

/** Keep authored masonry stacks intact; vary the visible crown only. */
export function tradeChimneyPots(architecture, authoredPots) {
  if (!architecture?.entranceTreatment) return authoredPots;
  switch (architecture.chimneyStyle) {
    case 'forge-flue': return authoredPots === 0 ? 0 : 1;
    case 'double-hearth': return 2;
    case 'stone-stack': return 1;
    case 'none': return 0;
    default: return authoredPots;
  }
}

/**
 * A coursed stone chimney stack with chunky corner quoin boulders, a stepped
 * necking band, a coping slab and clay pots.
 *
 * Each face is laid with the same packed courses as the walls, around a mortar
 * core, so the stack reads as built stone rather than a textured box.
 */
/** How far the pots and their hood stand over the stack. */
const POT_TOP = 0.82;

export function buildChimney(kit, spec) {
  kit.lane('chimney', () => raiseChimney(kit, spec));
}

function raiseChimney(kit, { x, z, width = 0.9, depth = 0.9, y0, y1, pots = 2 }) {
  noteFlue(x, z, y1 + (tradeChimneyPots(kit.recipe.houseArchitecture, pots) > 0 ? POT_TOP : 0));
  const shell = 0.2;
  const box = { x0: x - width / 2, x1: x + width / 2, z0: z - depth / 2, z1: z + depth / 2, y0, y1 };
  kit.solids.push({ name: 'chimney', ...box });
  // Of the stone itself, close behind its faces: render would show white in every joint.
  kit.add('stone', jointCore(kit, beveledBox({
    width: width - 0.066,
    height: y1 - y0,
    depth: depth - 0.066,
    position: [x, (y0 + y1) / 2, z],
    detail: 1,
  })));
  if (kit.sketch) {
    if (tradeChimneyPots(kit.recipe.houseArchitecture, pots) > 0) kit.stone({ width: width * 0.6, height: POT_TOP, depth: 0.24, position: [x, y1 + POT_TOP / 2, z] });
    return;
  }
  const height = y1 - y0;
  const random = createRandom(mixSeed(kit.recipe.seed, kit.seedOffset() + 0xc413));
  const long = [width, depth].map((side) => Math.min(0.42, side * 0.44)), short = [width, depth].map((side) => Math.min(0.27, side * 0.3));
  const facades = Object.values(boxFacades({ ...box, thickness: shell }));
  // One stack of courses for all four faces. Each corner is a single block, long on one face and short on the other,
  // and the next course turns it about: the bond that holds a real stack together.
  for (const [row, course] of (y0 < 0 ? stackOnFooting(height, 0.31, random, -y0) : stackCourses(height, 0.31, random)).entries()) {
    const y = y0 + course.y, joints = { x: true, up: true, down: true };
    const lay = (params, category = 'field') => kit.stone({ height: course.height - 0.007, joints, ...params }, { category, heightRatio: course.y / height });
    const reach = (sx, sz, axis) => ((row + (sx > 0) + (sz > 0) + axis) % 2 ? long : short)[axis];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [across, along] = [reach(sx, sz, 0), reach(sx, sz, 1)];
      lay({
        width: across - 0.006, depth: along - 0.006, joints: { up: true, down: true },
        position: [x + sx * (width - across) / 2, y, z + sz * (depth - along) / 2],
      }, 'boulder');
    }
    for (const facade of facades) {
      const axis = facade.side === 'left' || facade.side === 'right' ? 1 : 0;
      const at = (u) => { const [px, , pz] = facadePoint(facade, u, 0, 0); return reach(px - x, pz - z, axis); };
      const start = at(0), end = facade.length - at(facade.length);
      for (const stone of packCourse({ span: end - start, targetWidth: 0.34, minWidth: 0.16, random }).stones) {
        lay({
          width: stone.width - 0.006, depth: shell,
          position: facadePoint(facade, (start + end) / 2 + stone.center, y, -shell / 2 - 0.004), rotation: [0, facade.yaw, 0],
        });
      }
    }
  }
  // Stepped corbelled stone necking band under the coping slab.
  kit.stone({
    width: width + 0.1,
    height: 0.13,
    depth: depth + 0.1,
    position: [x, y1 - 0.06, z],
    batter: 0.08,
  }, { category: 'coping', heightRatio: 0.94 });
  kit.stone({
    width: width + 0.22,
    height: 0.15,
    depth: depth + 0.22,
    position: [x, y1 + 0.075, z],
    batter: 0.12,
  }, { category: 'coping', heightRatio: 1 });
  pots = tradeChimneyPots(kit.recipe.houseArchitecture, pots);
  for (let index = 0; index < pots; index += 1) {
    const offset = pots === 1 ? 0 : (index / (pots - 1) - 0.5) * width * 0.5;
    const px = x + offset;
    const pot = geometry => {
      kit.shade(geometry,'stone',1);
      if (detailedEnvelope(kit.recipe)) {
        shadeVertices(geometry,(_,y) => craft.wear.soot*Math.max(0,(y-y1-0.18)/0.42)**2);
      }
      kit.add('stone',geometry);
    };
    pot(cylinder({
      radius: 0.1,
      radiusTop: 0.09,
      radiusBottom: 0.12,
      height: 0.44,
      position: [px, y1 + 0.36, z],
      sides: 18,
    }));
    // Flared clay/stone chimney pot collar rim.
    pot(cylinder({
      radius: 0.12,
      radiusTop: 0.125,
      radiusBottom: 0.105,
      height: 0.07,
      position: [px, y1 + 0.57, z],
      sides: 18,
    }));
    // Forged iron rain/spark hood on the primary flue pot.
    if (index === 0) {
      for (const [sx, sz] of [[-0.08, -0.08], [0.08, -0.08], [0.08, 0.08], [-0.08, 0.08]]) {
        kit.add('metal', beamBetween([px + sx, y1 + 0.58, z + sz], [px + sx * 1.1, y1 + 0.72, z + sz * 1.1], 0.016));
      }
      kit.add('metal', cylinder({
        radius: 0.001,
        radiusTop: 0.015,
        radiusBottom: 0.19,
        height: 0.11,
        position: [px, y1 + 0.77, z],
        sides: 4,
        rotation: [0, Math.PI / 4, 0],
      }));
    }
  }
}

/** Metres the lowest course of a stone flight reaches into the ground. */
const FLIGHT_FOOTING = 0.25;
/** Risers in one course of a stone flight's body, and the treads one of its stones is long: from, and how many more. */
const COURSE_RISERS = 2, STONE_TREADS = [2, 1.4];

/**
 * The body under a stone flight and its landing: level courses of staggered stones, each course starting where the
 * steps have risen clear of it. `at(along)` is the plan point that far up the flight.
 */
function layFlightBody(kit, { at, yaw, base, rise, tread, end, steps, width }) {
  const course = rise * COURSE_RISERS, seed = kit.nextSeed;
  for (let row = 0; (row + 1) * COURSE_RISERS < steps; row += 1) {
    const bottom = base + row * course - (row === 0 ? FLIGHT_FOOTING : 0), top = base + (row + 1) * course;
    let along = (row + 1) * COURSE_RISERS * tread;
    for (let stone = 0; end - along > 0.02; stone += 1) {
      const dice = Math.abs(Math.sin(seed + row * 12.9898 + stone * 78.233) * 43758.5453) % 1;
      const wanted = tread * (STONE_TREADS[0] + dice * STONE_TREADS[1]) * (stone === 0 && row % 2 ? 0.6 : 1);
      // What is left at the end is never a sliver.
      const length = end - along - wanted < tread ? end - along : wanted;
      const [x, z] = at(along + length / 2);
      kit.stone({ width, height: top - bottom, depth: length, position: [x, (top + bottom) / 2, z], rotation: [0, yaw, 0] },
        { category: 'ashlar', heightRatio: row * COURSE_RISERS / steps });
      along += length;
    }
  }
}

/**
 * A straight flight from `from` to `to` (world points; `to` is the top
 * landing). Stone flights are treads on a coursed body, which runs on under
 * `landing` metres of level top; timber flights are treads on a pair of strings.
 */
export function buildStairs(kit, from, to, options = {}) {
  kit.lane('stairs', () => layStairs(kit, from, to, options));
}

function layStairs(kit, from, to, { width = 1.1, steps = 8, material = 'stone', landing = 0 } = {}) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const [low, high] = [0, 2].map((axis) => [Math.min(from[axis], to[axis]) - width / 2, Math.max(from[axis], to[axis]) + width / 2]);
  kit.solids.push({ name: 'stair', x0: low[0], x1: low[1], z0: high[0], z1: high[1], y0: from[1], y1: to[1] });
  const run = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const rise = (to[1] - from[1]) / steps;
  const tread = run / steps;
  /** Where the courses under a step end: it is one block from there up. */
  const bed = (step) => from[1] + (step < COURSE_RISERS ? -FLIGHT_FOOTING : Math.floor(step / COURSE_RISERS) * COURSE_RISERS * rise);
  const at = (along) => [from[0] + dx / run * along, from[2] + dz / run * along];
  for (let step = 0; step < steps; step += 1) {
    const t = (step + 0.5) / steps;
    const top = from[1] + rise * (step + 1);
    const centre = [from[0] + dx * t, 0, from[2] + dz * t];
    if (material === 'stone') {
      const height = top - bed(step);
      kit.stone({
        width,
        height,
        depth: tread * 1.04,
        position: [centre[0], top - height / 2, centre[2]],
        rotation: [0, yaw, 0],
      }, { category: 'ashlar', heightRatio: step / steps });
    } else {
      kit.add('wood', beveledBox({
        width,
        height: 0.06,
        depth: tread * 1.1,
        position: [centre[0], top - 0.03, centre[2]],
        rotation: [0, yaw, 0],
        detail: 1,
      }));
    }
  }
  if (material === 'stone') {
    layFlightBody(kit, { at, yaw, base: from[1], rise, tread, end: run + landing, steps, width });
    if (landing > 0) {
      const under = bed(steps - 1), [x, z] = at(run + landing / 2);
      kit.stone({ width, height: to[1] - under, depth: landing, position: [x, (to[1] + under) / 2, z], rotation: [0, yaw, 0] }, { category: 'ashlar', heightRatio: 0.5 });
    }
  }
  if (material !== 'stone') {
    const side = [Math.cos(yaw), 0, -Math.sin(yaw)];
    for (const edge of [-1, 1]) {
      const offset = (width / 2 + 0.04) * edge;
      kit.add('wood', beamBetween(
        [from[0] + side[0] * offset, from[1] - 0.1, from[2] + side[2] * offset],
        [to[0] + side[0] * offset, to[1] - 0.05, to[2] + side[2] * offset],
        0.07,
        { depth: 0.22 },
      ));
    }
  }
}

/**
 * What a trade hangs over its door, cut in pale stone and let through the board so it shows on both
 * faces: pieces as [up, along, height, length], in metres from the board's middle.
 */
const SIGN_DEVICES = Object.freeze({
  tankard: [[-0.03, -0.03, 0.24, 0.17], [0.115, -0.03, 0.055, 0.2], [0.05, 0.105, 0.032, 0.09], [-0.09, 0.105, 0.032, 0.09], [-0.02, 0.14, 0.15, 0.032]],
  scales: [[0, 0, 0.32, 0.03], [-0.165, 0, 0.032, 0.16], [0.13, 0, 0.03, 0.42], [0.05, -0.19, 0.14, 0.014], [0.05, 0.19, 0.14, 0.014], [-0.03, -0.19, 0.036, 0.15], [-0.03, 0.19, 0.036, 0.15]],
});

/** A Skyrim-style framed signboard hung from an ornate forged-iron scroll bracket, with its trade's device. */
export function buildHangingSign(kit, facade, u, y, { out = 1.0, device = null } = {}) {
  // Wall mounting plate & horizontal cantilever bar with finial tip.
  kit.add('metal', facadeBeam(facade, [u, y - 0.52, 0.01], [u, y + 0.12, 0.01], 0.085, { proud: 0.03 }));
  kit.add('metal', facadeBeam(facade, [u, y, 0], [u, y, out + 0.12], 0.048, { proud: 0.048 }));
  // Curved forged-iron diagonal scroll brace.
  kit.add('metal', facadeBeam(facade, [u, y - 0.48, 0.02], [u, y - 0.2, out * 0.28], 0.032, { proud: 0.032 }));
  kit.add('metal', facadeBeam(facade, [u, y - 0.2, out * 0.28], [u, y, out * 0.64], 0.032, { proud: 0.032 }));
  const cz = out * 0.58;
  const boardCentre = facadePoint(facade, u, y - 0.44, cz);
  for (const offset of [-0.24, 0.24]) {
    const hook = facadePoint(facade, u, y, cz + offset);
    kit.add('metal', beamBetween(hook, [hook[0], y - 0.16, hook[2]], 0.022));
  }
  // Recessed signboard panel + heavy timber perimeter frame + iron corner straps.
  kit.add('wood', beveledBox({
    width: 0.055,
    height: 0.56,
    depth: 0.72,
    position: boardCentre,
    rotation: [0, facade.yaw, 0],
    detail: 1,
    bevelRatio: 0.14,
  }));
  for (const [up, along, height, depth] of SIGN_DEVICES[device] ?? []) {
    kit.add('stone', beveledBox({
      width: 0.084, height, depth, position: facadePoint(facade, u, y - 0.44 + up, cz + along), rotation: [0, facade.yaw, 0], detail: 1, bevelRatio: 0.2,
    }));
  }
  for (const dy of [-0.26, 0.26]) {
    kit.add('wood', beveledBox({
      width: 0.088,
      height: 0.068,
      depth: 0.76,
      position: facadePoint(facade, u, y - 0.44 + dy, cz),
      rotation: [0, facade.yaw, 0],
      detail: 1,
      bevelRatio: 0.18,
    }));
  }
  for (const dz of [-0.34, 0.34]) {
    kit.add('wood', beveledBox({
      width: 0.088,
      height: 0.58,
      depth: 0.068,
      position: facadePoint(facade, u, y - 0.44, cz + dz),
      rotation: [0, facade.yaw, 0],
      detail: 1,
      bevelRatio: 0.18,
    }));
    for (const dy of [-0.26, 0.26]) {
      kit.add('metal', beveledBox({
        width: 0.102,
        height: 0.085,
        depth: 0.11,
        position: facadePoint(facade, u, y - 0.44 + dy, cz + dz * 0.92),
        rotation: [0, facade.yaw, 0],
        detail: 1,
        bevelRatio: 0.15,
      }));
    }
  }
}

/** An open lean-to on posts against a facade, roofed with boards. */
export function buildLeanTo(kit, facade, { u0, u1, reach, high, low, posts = 3 }) {
  const corners = [
    facadePoint(facade, u0, high, 0),
    facadePoint(facade, u1, high, 0),
    facadePoint(facade, u1, low, reach),
    facadePoint(facade, u0, low, reach),
  ];
  const boards = Math.max(4, Math.round((u1 - u0) / 0.28));
  for (let index = 0; index < boards; index += 1) {
    const u = u0 + (u1 - u0) * (index + 0.5) / boards;
    kit.add('wood', facadeBeam(facade, [u, high + 0.04, -0.05], [u, low + 0.04, reach + 0.25], (u1 - u0) / boards * 0.96, { proud: 0.05 }));
  }
  kit.add('wood', beamBetween(corners[3], corners[2], 0.16, { depth: 0.2 }));
  for (let index = 0; index < posts; index += 1) {
    const u = u0 + 0.12 + (u1 - u0 - 0.24) * index / Math.max(1, posts - 1);
    const foot = facadePoint(facade, u, -0.3, reach - 0.1);
    const head = facadePoint(facade, u, low - 0.1, reach - 0.1);
    kit.add('wood', beamBetween(foot, head, 0.18));
    kit.add('wood', facadeBeam(facade, [u, low - 0.1, 0], [u, low - 0.1, reach - 0.1], 0.14, { proud: 0.14 }));
    kit.add('wood', beamBetween(
      facadePoint(facade, u, low - 0.8, reach - 0.1),
      facadePoint(facade, u, low - 0.15, reach - 0.8),
      0.1,
    ));
  }
}

/** A stone forge hearth with glowing coals, and an anvil on a timber block. */
export function buildForge(kit, facade, u, reach) {
  return kit.lane('forge', () => layForge(kit, facade, u, reach));
}

function layForge(kit, facade, u, reach) {
  const hearth = facadePoint(facade, u, 0.38, reach * 0.4);
  kit.stone({
    width: 1.5,
    height: 0.9,
    depth: 1.0,
    position: [hearth[0], 0.3, hearth[2]],
    rotation: [0, facade.yaw, 0],
  }, { category: 'ashlar', heightRatio: 0.2 });
  for (let index = 0; index < 7; index += 1) {
    const coal = facadePoint(facade, u + (kit.random() - 0.5) * 0.8, 0.78, reach * 0.4 + (kit.random() - 0.5) * 0.5);
    kit.add('glow', beveledBox({
      width: 0.16 + kit.random() * 0.1,
      height: 0.07,
      depth: 0.14 + kit.random() * 0.1,
      position: coal,
      rotation: [0, kit.random() * Math.PI, 0],
      detail: 1,
      bevelRatio: 0.3,
    }));
  }
  const anvil = facadePoint(facade, u + 1.6, 0, reach * 0.55);
  if (detailedProp(kit)) return addForgeAnvil(kit,anvil,facade.yaw);
  kit.add('wood', cylinder({ radius: 0.24, height: 0.5, position: [anvil[0], 0.25, anvil[2]], sides: 10 }));
  kit.add('metal', beveledBox({ width: 0.22, height: 0.2, depth: 0.5, position: [anvil[0], 0.6, anvil[2]], rotation: [0, facade.yaw, 0], detail: 1 }));
  kit.add('metal', beveledBox({ width: 0.3, height: 0.12, depth: 0.72, position: [anvil[0], 0.76, anvil[2]], rotation: [0, facade.yaw, 0], detail: 1 }));
}

/** A raised plank deck on posts. Boards run across x with ragged ends. */
export function buildDeck(kit, spec) {
  kit.lane('deck', () => layDeck(kit, spec));
}

function layDeck(kit, { x0, x1, z0, z1, y }) {
  const board = 0.3;
  for (let x = x0; x < x1 - 0.05; x += board + 0.03) {
    const start = z0 - kit.random() * 0.35;
    const end = z1 + kit.random() * 0.35;
    kit.add('wood', beveledBox({
      width: board,
      height: 0.07,
      depth: end - start,
      position: [x + board / 2, y - 0.035, (start + end) / 2],
      detail: 1,
      bevelRatio: 0.15,
    }));
  }
  for (const z of [z0 + 0.2, z1 - 0.2]) {
    kit.add('wood', beamBetween([x0, y - 0.16, z], [x1, y - 0.16, z], 0.2));
    for (let x = x0 + 0.2; x <= x1 - 0.1; x += 1.6) {
      kit.add('wood', beamBetween([x, -0.4, z], [x, y - 0.25, z], 0.2));
    }
  }
}
