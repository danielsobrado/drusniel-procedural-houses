import { addWallPatch } from './ShapeWallSurface.js';
import { shapeRandom } from './ShapeMesh.js';
import { buildShapeOpeningCraft } from './ShapeOpeningCraft.js';
import { JAMB_PROUD, openingStations, shapeOpeningRise } from './ShapeOpenings.js';
import { shapeStoneTint, shapeStoneTone } from './ShapeMasonryCourses.js';
import { isHouseOpen } from '../OpenHouseMode.js';
import { buildShapeOpenDoor, noteShapeOpening } from './ShapeOpenDoor.js';
import { sharedSides, windowGroups } from './ShapeWindowPairs.js';
import { isMonumentalGate, buildMonumentalGateArch, buildMonumentalGateDoors } from './ShapeGateArch.js';

function buildArchVoussoirs(plan, meshes, recipe, surface, o, dress) {
  if (recipe.detail < 2 || o.profile === 'square' || o.width < 0.45) return;
  const p = plan.primitive;
  const center = o.at * surface.length;
  const ultra = recipe.detail >= 3;
  const count = ultra
    ? Math.max(9, Math.min(17, Math.round(o.width / 0.16) | 1))
    : Math.max(7, Math.min(13, Math.round(o.width / 0.22) | 1));
  const springY = o.bottom + o.height - shapeOpeningRise(o);
  const fullDepth = p.kind === 'curved-wall' ? 0.1 : p.thickness + 0.14;
  const outerOff = p.thickness / 2 + 0.095;
  for (let i = 0; i < count; i++) {
    const u0 = center - o.width / 2 + (o.width * i) / count + 0.004;
    const u1 = center - o.width / 2 + (o.width * (i + 1)) / count - 0.004;
    const mid = (u0 + u1) / 2;
    const top = [u0, u1].map((u) => Math.max(springY, surface.gaps(u).find((g) => g.opening.id === o.id)?.top ?? o.bottom + o.height));
    const ceil = surface.ceiling ? surface.ceiling(mid) : p.height;
    if (Math.max(...top) >= ceil - 0.02) continue;
    const keystone = i === (count >> 1);
    const band = keystone ? 0.19 : 0.15;
    const proud = keystone ? 0.022 : 0;
    const tone = shapeStoneTone(recipe, plan, 'voussoir', `${o.id}:${i}`).map((v) => v * (keystone ? 1.07 : 1.02));
    for (const side of p.kind === 'curved-wall' ? [-1, 1] : [1]) {
      addWallPatch(
        meshes.trim,
        surface,
        u0,
        u1,
        top,
        top.map((y) => Math.min(ceil, y + band)),
        (outerOff + proud) * side,
        (fullDepth + proud) * side,
        tone,
        { bevel: true, bevelSize: 0.014, start: true, end: true },
      );
    }
  }
}

function buildOpeningMullions(meshes, surface, o, p, ceiling, dress) {
  if (!o.mullions || o.mullions === 'none') return;
  const center = o.at * surface.length;
  const topY = Math.min(ceiling, o.bottom + o.height - shapeOpeningRise(o) * 0.25) - 0.04;
  if (topY <= o.bottom + 0.15) return;
  if (o.mullions === 'post') {
    const wood = meshes.inserts ?? meshes.trim;
    wood.beam(surface.point(center, o.bottom + 0.02, 0.04), surface.point(center, topY, 0.04), 0.11, 0.11, [0.85, 0.85, 0.85]);
    const springY = o.bottom + o.height - shapeOpeningRise(o);
    if (springY > o.bottom + 0.5 && springY < topY - 0.15) {
      wood.beam(
        surface.point(center - o.width * 0.44, springY, 0.04),
        surface.point(center + o.width * 0.44, springY, 0.04),
        0.09,
        0.09,
        [0.82, 0.82, 0.82],
      );
    }
    return;
  }
  const metal = meshes.metal ?? meshes.inserts ?? meshes.trim;
  const bars = Math.max(2, Math.min(6, Math.round(o.width / 0.34)));
  for (let i = 1; i < bars; i++) {
    const u = center - o.width / 2 + (o.width * i) / bars;
    const barTop = Math.min(ceiling, surface.gaps(u).find((g) => g.opening.id === o.id)?.top ?? topY) - 0.03;
    if (barTop > o.bottom + 0.12) {
      metal.beam(surface.point(u, o.bottom + 0.02, 0.02), surface.point(u, barTop, 0.02), 0.035, 0.035, [0.46, 0.47, 0.48]);
    }
  }
  const midY = o.bottom + (topY - o.bottom) * 0.55;
  metal.beam(
    surface.point(center - o.width * 0.46, midY, 0.02),
    surface.point(center + o.width * 0.46, midY, 0.02),
    0.032,
    0.032,
    dress.map((c) => c * 0.5),
  );
}

export function buildShapeOpenings(plan, meshes, recipe, surface) {
  const p = plan.primitive;
  const dress = shapeStoneTint(recipe, plan);
  const fullDepth = p.kind === 'curved-wall' ? 0.09 : p.thickness + 0.14;
  const trim = (u0, u1, y0, y1, offset, thickness, color, caps) => {
    for (const side of p.kind === 'curved-wall' ? [-1, 1] : [1]) {
      addWallPatch(
        meshes.trim,
        surface,
        u0,
        u1,
        y0,
        y1,
        offset * side,
        thickness * side,
        color,
        { bevel: recipe.detail >= 2, ...caps },
      );
    }
  };
  const groups = p.kind === 'curved-volume' ? windowGroups(plan, surface) : [], shared = sharedSides(groups), ALONE = { before: false, after: false };
  for (const o of plan.openings ?? p.openings ?? []) {
    const beside = shared.get(o.id) ?? ALONE, joined = beside.before || beside.after;
    const center = o.at * surface.length;
    const half = o.width / 2;
    const ceil = surface.ceiling ? surface.ceiling(center) : p.height;
    const standsOpen = isHouseOpen() && o.role === 'door';
    if (isHouseOpen()) noteShapeOpening(plan, surface, o);
    if (standsOpen) buildShapeOpenDoor(plan, meshes, recipe, surface, o);
    if (isMonumentalGate(o)) {
      buildMonumentalGateArch(plan, meshes, recipe, surface, o);
      if (o.role === 'door' && !standsOpen) buildMonumentalGateDoors(plan, meshes, recipe, surface, o);
      if (!standsOpen) buildOpeningMullions(meshes, surface, o, p, ceil, dress);
    } else {
      const radius = shapeOpeningRise(o);
      const jambTop = Math.min(ceil, o.bottom + o.height - radius);
      const jambW = o.role === 'slit' ? 0.08 : 0.14;
      if (jambTop > o.bottom + 0.02) {
        if (!beside.before) trim(center - half - jambW, center - half + JAMB_PROUD, o.bottom, jambTop, p.thickness / 2 + 0.08, fullDepth, dress);
        if (!beside.after) trim(center + half - JAMB_PROUD, center + half + jambW, o.bottom, jambTop, p.thickness / 2 + 0.08, fullDepth, dress);
      }
      const fullSteps = o.role === 'door' ? Math.max(8, Math.ceil(o.width / 0.12)) : o.role === 'slit' ? 4 : 24;
      const stations = openingStations(o, recipe.detail, fullSteps);
      const steps = stations.length - 1;
      for (let i = 0; i < steps; i++) {
        const u0 = center - half + stations[i];
        const u1 = center - half + stations[i + 1];
        const top = [u0, u1].map(
          (u) => surface.gaps(u).find((g) => g.opening.id === o.id)?.top ?? Math.min(ceil, o.bottom + o.height),
        );
        if (!(o.profile === 'square' && o.bottom + o.height >= ceil)) {
          const capH = o.profile === 'square' ? 0.14 : 0.12;
          trim(
            u0 + (o.role === 'door' ? 0.004 : 0),
            u1 - (o.role === 'door' ? 0.004 : 0),
            top,
            top.map((y) => Math.min(ceil, y + capH)),
            p.thickness / 2 + 0.085,
            fullDepth,
            dress,
            { start: i === 0, end: i === steps - 1 },
          );
        }
        if (o.role === 'slit') {
          addWallPatch(meshes.walls, surface, u0, u1, o.bottom, top, -p.thickness / 2 + 0.06, 0.02, [0.06, 0.06, 0.07]);
        } else if (o.role !== 'arch' && !standsOpen) {
          const mesh = o.role === 'door' ? meshes.inserts : meshes.glazing;
          const tint = o.role === 'door'
            ? 0.72 + shapeRandom(recipe.seed, plan.id, 'door-planks', `${o.id}:${i}`) * 0.2
            : 0.78;
          addWallPatch(
            mesh,
            surface,
            u0 + (o.role === 'door' ? 0.004 : 0),
            u1 - (o.role === 'door' ? 0.004 : 0),
            o.bottom + 0.03,
            top.map((y) => y - 0.04),
            o.role === 'window' ? -0.02 : 0,
            0.025,
            [tint, tint, tint],
            // Glass is one sheet: a side between two strips would show in it as a stray line.
            o.role === 'window' ? { start: i === 0, end: i === steps - 1 } : {},
          );
        }
      }
      if (!joined && recipe.detail >= 2 && o.profile === 'square' && o.bottom + o.height < ceil - 0.18 && ['window', 'door', 'slit'].includes(o.role)) {
        const hoodY = Math.min(ceil, o.bottom + o.height + 0.13);
        trim(center - half - 0.13, center + half + 0.13, hoodY - 0.04, hoodY + 0.04, p.thickness / 2 + 0.135, 0.16, dress.map((c) => c * 1.04));
      }
      buildArchVoussoirs(plan, meshes, recipe, surface, o, dress);
      if (!standsOpen) buildOpeningMullions(meshes, surface, o, p, ceil, dress);
      if (!standsOpen) buildShapeOpeningCraft(o, meshes, surface, recipe);
    }
    if (o.role === 'door' || (o.role === 'arch' && o.bottom < 0.08 && p.elevation < 0.2)) {
      const count = o.role === 'door' ? 12 : 6;
      for (let i = 0; i < count; i++) {
        const a = center - half + (o.width * i) / count;
        const b = a + o.width / count;
        const worn = (u) => o.bottom + (o.role === 'arch' ? 0.06 : 0.045 - p.age * 0.026 * Math.sin(Math.PI * (u - center + half) / o.width) ** 2);
        const reach = o.role === 'arch' ? p.thickness / 2 + 0.28 : p.thickness / 2 + 0.25;
        const points = [
          surface.point(a, worn(a), reach),
          surface.point(b, worn(b), reach),
          surface.point(b, worn(b), -p.thickness / 2),
          surface.point(a, worn(a), -p.thickness / 2),
        ];
        meshes.trim.quad(...(surface.clockwise ? points : points.toReversed()), [0.88, 0.88, 0.85]);
      }
      if (o.role === 'arch' && p.kind === 'curved-volume') {
        trim(center - half - 0.1, center + half + 0.1, 0, 0.065, p.thickness / 2 + 0.28, p.thickness + 0.3, dress.map((c) => c * 0.94));
      }
    }
    if (!joined && (o.role === 'window' || o.role === 'slit')) {
      const sillPad = o.role === 'slit' ? 0.1 : 0.16;
      trim(
        center - half - sillPad,
        center + half + sillPad,
        o.bottom - 0.08,
        o.bottom + 0.02,
        p.thickness / 2 + (o.role === 'slit' ? 0.12 : 0.16),
        o.role === 'slit' ? 0.18 : 0.23,
        dress,
      );
    }
    if (o.role === 'window') {
      meshes.inserts.beam(
        surface.point(center, o.bottom + 0.03, 0.045),
        surface.point(center, Math.min(ceil, o.bottom + o.height) - 0.04, 0.045),
        0.06,
        0.06,
        dress,
      );
      // Glass follows the host curve, so its crossbar follows that same surface.
      const count = Math.max(2, Math.ceil(o.width / 0.065));
      const y = o.bottom + o.height * 0.5;
      for (let i = 0; i < count; i++) {
        const a = center - half + (o.width * i) / count;
        const b = center - half + (o.width * (i + 1)) / count;
        addWallPatch(meshes.inserts, surface, a, b, y - 0.0275, y + 0.0275, 0.075, 0.055, [1, 1, 1],
          { start: i === 0, end: i === count - 1, grainAlong: 'u' });
      }
    }
  }
  for (const group of groups) buildSharedSurround(group, { p, surface, trim, dress, detail: recipe.detail });
}

/** One sill, one lintel and a mullion between, for windows that stand side by side. Their jambs at both ends are their own. */
function buildSharedSurround(group, { p, surface, trim, dress, detail }) {
  const first = group[0], last = group.at(-1), { opening } = first, out = p.thickness / 2;
  const [from, to] = [first.u - first.opening.width / 2, last.u + last.opening.width / 2];
  const top = opening.bottom + opening.height, ceiling = Math.min(...group.map(({ u }) => surface.ceiling?.(u) ?? p.height)), spring = Math.min(ceiling, top - shapeOpeningRise(opening));
  const square = opening.profile === 'square';
  group.slice(1).forEach(({ opening: next, u }, index) => {
    const before = group[index], a = before.u + before.opening.width / 2 - JAMB_PROUD, b = u - next.width / 2 + JAMB_PROUD;
    trim(a, b, opening.bottom, spring, out + 0.1, p.thickness + 0.16, dress);
    // Below an arch it ends in a small capital, under a lintel it runs up to it.
    if (square) { if (top < ceiling) trim(a, b, top, Math.min(ceiling, top + 0.14), out + 0.085, p.thickness + 0.14, dress); }
    else trim(a - 0.03, b + 0.03, spring - 0.02, Math.min(ceiling, spring + 0.08), out + 0.13, 0.2, dress.map((v) => v * 1.05));
  });
  if (detail >= 2 && square && top < ceiling - 0.18) {
    const hood = Math.min(ceiling, top + 0.13);
    trim(from - 0.13, to + 0.13, hood - 0.04, hood + 0.04, out + 0.135, 0.16, dress.map((v) => v * 1.04));
  }
  trim(from - 0.16, to + 0.16, opening.bottom - 0.09, opening.bottom + 0.02, out + 0.18, 0.26, dress);
}
