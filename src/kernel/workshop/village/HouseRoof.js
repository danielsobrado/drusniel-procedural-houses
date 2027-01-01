import { houseDressing } from './HouseDressing.js';
import { distanceBake } from '../WorkshopGeometryMode.js';
import { mapRoofCourses, roofRelief } from './RoofRelief.js';
import { repairField, ridgeCrest } from '../../craft/RoofCharacter.js';
import { ShapeMesh } from '../shapes/ShapeMesh.js';
import { detailedEnvelope, runoff, shadeVertices } from '../../craft/Weathering.js';
import { craft } from '../../craft/settings.generated.js';
import * as THREE from 'three/webgpu';
import {
  applyWorkshopProjectedUv,
  normalizeGeometry,
  quarterTurnUv,
} from '../ProceduralWorkshopGeometry.js';
import { hasLaidTiles } from '../ProceduralWorkshopMaterials.js';
import { beamBetween, facadeBeam, facadeAt } from './HouseFacade.js';
import { createRoofSurface } from './HouseRoofSurface.js';
import { roofCourses } from './RoofCourses.js';
export { TILES_PER_ROOF } from './RoofCourses.js';
import { addRoofTrim } from './HouseRoofTrim.js';

const DECK_THICKNESS = 0.12;
const TILE_THICKNESS = 0.07;
/** Metres between two tiles, and how unevenly a tiler lays them: the joint and the lower edge as shares of a tile, and the turn.
 * One in so many has slipped. */
const TILE_GAP = 0.006, TILE_JOINT = 0.13, TILE_DROP = 0.17, TILE_SKEW = 0.055, TILE_SLIPS = 16;

/**
 * Triangulate a (columns+1) × (rows+1) point grid, wound so its normals face
 * `outward`. Degenerate cells at a hip apex contribute zero area and no normal.
 */
function gridGeometry(points, columns, rows, outward) {
  const positions = new Float32Array(points.flat());
  const indices = [];
  const at = (column, row) => row * (columns + 1) + column;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      indices.push(at(column, row), at(column + 1, row), at(column, row + 1));
      indices.push(at(column + 1, row), at(column + 1, row + 1), at(column, row + 1));
    }
  }
  // Orient by the summed triangle normal rather than one sample, which may be degenerate.
  const total = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let index = 0; index < indices.length; index += 3) {
    a.fromArray(positions, indices[index] * 3);
    b.fromArray(positions, indices[index + 1] * 3);
    c.fromArray(positions, indices[index + 2] * 3);
    total.add(b.sub(a).cross(c.sub(a)));
  }
  if (total.dot(new THREE.Vector3(...outward)) < 0) {
    for (let index = 0; index < indices.length; index += 3) {
      [indices[index + 1], indices[index + 2]] = [indices[index + 2], indices[index + 1]];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return applyWorkshopProjectedUv(normalizeGeometry(geometry));
}

/** A thin vertical strip between an upper edge and the same edge lowered by the deck. */
function rimGeometry(edge, outward) {
  const points = [...edge, ...edge.map(([x, y, z]) => [x, y - DECK_THICKNESS, z])];
  return gridGeometry(points, edge.length - 1, 1, outward);
}

/**
 * The faces of a roof as parametric patches: `point(s, r)` with `s` across the
 * face from 0 to 1 and `r` from ridge (0) to eaves (1).
 */
function roofFaces(surface) {
  const faces = [];
  const { eaves, hipRun, ridgeHalf, halfLength } = surface;
  if (surface.shed) {
    return { faces: [{ kind: 'side', shed: true, span: () => 2 * halfLength,
      point: (s, r) => surface.toWorld((2 * s - 1) * halfLength, surface.height(r), surface.acrossAt(r)),
      outward: [-surface.acrossAxis[0], 0, -surface.acrossAxis[1]],
      alongOutward: [surface.alongAxis[0], 0, surface.alongAxis[1]],
    }], gabled: false, halfLength };
  }
  for (const side of [-1, 1]) {
    faces.push({
      kind: 'side',
      sign: side,
      span: (r) => 2 * (ridgeHalf + hipRun * r),
      point: (s, r) => {
        const half = ridgeHalf + hipRun * r;
        const a = -half + 2 * half * s;
        return surface.toWorld(a, surface.height(r, a), side * eaves * r);
      },
      outward: [surface.acrossAxis[0] * side, 0, surface.acrossAxis[1] * side],
      alongOutward: [surface.alongAxis[0], 0, surface.alongAxis[1]],
    });
  }
  if (hipRun > 1e-3) {
    for (const end of [-1, 1]) {
      faces.push({
        kind: 'hip',
        sign: end,
        span: (r) => 2 * eaves * r,
        point: (s, r) => {
          const c = -eaves * r + 2 * eaves * r * s;
          return surface.toWorld(end * (ridgeHalf + hipRun * r), surface.height(r, end * ridgeHalf), c);
        },
        outward: [surface.alongAxis[0] * end, 0, surface.alongAxis[1] * end],
      });
    }
  }
  return { faces, gabled: hipRun <= 1e-3, halfLength };
}

function deckGeometries(face, rows, columns, gabled) {
  const top = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      top.push(face.point(column / columns, row / rows));
    }
  }
  const bottom = top.map(([x, y, z]) => [x, y - DECK_THICKNESS, z]);
  const eaveEdge = top.slice(rows * (columns + 1));
  const result = [
    gridGeometry(top, columns, rows, [0, 1, 0]),
    gridGeometry(bottom, columns, rows, [0, -1, 0]),
    rimGeometry(eaveEdge, face.outward),
  ];
  if (distanceBake()) mapRoofCourses(result[0], face);
  if (face.shed) result.push(rimGeometry(top.slice(0, columns + 1), face.outward.map((v) => -v)));
  if ((gabled || face.shed) && face.kind === 'side') {
    for (const column of [0, columns]) {
      const edge = [];
      for (let row = 0; row <= rows; row += 1) edge.push(top[row * (columns + 1) + column]);
      const sign = column === 0 ? -1 : 1;
      result.push(rimGeometry(edge, face.alongOutward.map((value) => value * sign)));
    }
  }
  return result;
}

function faceBasis(face, s, r, span) {
  const epsilon = 1e-3;
  const p = new THREE.Vector3(...face.point(s, r));
  const down = new THREE.Vector3(...face.point(s, Math.min(1, r + epsilon)))
    .sub(new THREE.Vector3(...face.point(s, Math.max(0, r - epsilon))));
  const lateralStep = epsilon / Math.max(0.1, span);
  const lateral = new THREE.Vector3(...face.point(Math.min(1, s + lateralStep), r))
    .sub(new THREE.Vector3(...face.point(Math.max(0, s - lateralStep), r)));
  const z = down.normalize();
  let y = new THREE.Vector3().crossVectors(z, lateral).normalize();
  if (y.y < 0) y.negate();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  y = new THREE.Vector3().crossVectors(z, x).normalize();
  return { position: p, basis: new THREE.Matrix4().makeBasis(x, y, z), normal: y };
}

/** One tile a metre wide, its lower corners worn off. It lies on y with the lip toward +z. */
function tileBlank(depth) {
  const bevel = 0.02, half = depth / 2 - bevel, wide = 0.5 - bevel;
  const shape = new THREE.Shape([
    [-wide, half], [-wide, -half + 0.02], [-wide + 0.026, -half + 0.002], [wide - 0.034, -half - 0.003], [wide, -half + 0.017], [wide, half],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: TILE_THICKNESS - bevel * 2, steps: 1, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  geometry.translate(0, 0, bevel - TILE_THICKNESS / 2).rotateX(-Math.PI / 2);
  return applyWorkshopProjectedUv(normalizeGeometry(geometry));
}

/** Individual overlapping tiles, sized so each roof stays inside its budget. */
function addTiles(kit, faces, slantLength, { rows, width }) {
  const wobble = new THREE.Matrix4();
  const angles = new THREE.Euler();
  const size = new THREE.Vector3(1, 1, 1);
  const offset = new THREE.Vector3();
  // All tiles on a roof come from one mould. Copy only its buffers before laying and tinting.
  const blank = tileBlank(slantLength / rows * 1.55);
  const detailed = detailedEnvelope(kit.recipe);
  const age = kit.recipe.age ?? kit.recipe.weathering ?? 0.4;
  for (const face of faces) {
    const repair = repairField(kit.recipe, [kit.path, face.kind, face.sign], age);
    for (let row = 0; row < rows; row += 1) {
      const r = (row + 0.5) / rows;
      const span = face.span(r);
      const count = Math.max(1, Math.round(span / width));
      // Every other course begins with half a tile, so joints break and both verges stay straight.
      const joints = [0];
      for (let joint = row % 2 === 0 ? 1 : 0.5; joint < count - 0.25; joint += 1) joints.push((joint + (kit.random() - 0.5) * TILE_JOINT) / count);
      joints.push(1);
      for (let column = 0; column + 1 < joints.length; column += 1) {
        const s = (joints[column] + joints[column + 1]) / 2;
        const wide = Math.max(0.05, (joints[column + 1] - joints[column]) * span - TILE_GAP);
        const { position, basis, normal } = faceBasis(face, s, r, span);
        const tile = new THREE.BufferGeometry().copy(blank);
        const slipped = row + 1 < rows && kit.random() * TILE_SLIPS < 1 ? 0.16 : 0;
        const drop = ((kit.random() - 0.5) * TILE_DROP + slipped) * slantLength / rows;
        wobble.makeRotationFromEuler(angles.set(
          -0.055 - kit.random() * 0.075,
          (kit.random() - 0.5) * TILE_SKEW + slipped * 0.4,
          (kit.random() - 0.5) * 0.045,
        ));
        basis.multiply(wobble);
        const fresh = repair((s - 0.5) * span, rows - 1 - row);
        const damp = detailed && !fresh ? runoff(kit.recipe.seed, s * span, r, age) : 0;
        offset.set(0, 0, drop).applyMatrix4(basis);
        position.add(offset).addScaledVector(normal, TILE_THICKNESS / 2 + 0.012 + damp * craft.wear.tileLift);
        tile.applyMatrix4(basis.scale(size.set(wide, 1, 1)).setPosition(position));
        kit.shade(tile,'roof',1-r);
        if (fresh) {
          const color = tile.attributes.color;
          if (color) for (let i = 0; i < color.count; i++) {
            color.setXYZ(i, color.getX(i) * (1 + fresh), color.getY(i) * (1 + fresh * 0.72), color.getZ(i) * (1 + fresh * 0.38));
          }
        } else if (damp) shadeVertices(tile, () => damp);
        kit.add('roof',tile);
        kit.stats.roofTiles += 1;
      }
    }
  }
  blank.dispose();
}

function ridgeCaps(kit, surface) {
  const { ridgeHalf, hipRun, eaves } = surface;
  const ridgeEnd = hipRun > 1e-3 ? ridgeHalf : surface.halfLength;
  const segments = Math.max(3, Math.min(32, Math.round(2 * ridgeEnd / 0.42)));
  const points = [];
  for (let index = 0; index <= segments; index += 1) {
    const a = -ridgeEnd + 2 * ridgeEnd * index / segments;
    points.push(surface.toWorld(a, surface.ridgeHeight(a) + 0.04, 0));
  }
  for (let index = 1; index < points.length; index += 1) {
    kit.add('roof', beamBetween(points[index - 1], points[index], 0.2, { depth: 0.16 }));
  }
  if (hipRun <= 1e-3) return;
  if (detailedEnvelope(kit.recipe) && ridgeHalf * 2 >= craft.character.ridgeMin) {
    const crest = new ShapeMesh();
    ridgeCrest(crest, kit.recipe, kit.path, points[0], points.at(-1));
    kit.add('metal', crest.geometry());
  }
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      let previous = null;
      for (let step = 0; step <= 5; step += 1) {
        const r = step / 5;
        const point = surface.toWorld(end * (ridgeHalf + hipRun * r), surface.height(r, end * ridgeHalf) + 0.04, side * eaves * r);
        if (previous) kit.add('roof', beamBetween(previous, point, 0.16, { depth: 0.12 }));
        previous = point;
      }
    }
  }
}

/** The facade of a gable end, with u = 0 at the corner where c = +halfDepth. */
function gableFacade(surface, end) {
  const normal = [surface.alongAxis[0] * end, surface.alongAxis[1] * end];
  const corner = surface.toWorld(end * surface.halfSpan, 0, end * surface.halfDepth);
  return facadeAt([corner[0], corner[2]], normal, surface.halfDepth * 2, surface.wallTop, surface.ridgeHeight(end * surface.halfSpan));
}

function gableProfile(surface, end, drop) {
  const samples = 10;
  const points = [];
  for (let index = 0; index <= samples * 2; index += 1) {
    const r = surface.wallRatio * Math.abs(index - samples) / samples;
    const side = index < samples ? 1 : -1;
    points.push([side * surface.eaves * r, surface.height(r, end * surface.halfSpan) - drop]);
  }
  return points;
}

/** Metres a gable's infill stands behind the wall it laps, so the two never share a face. */
const GABLE_SETBACK = 0.006;

/** Triangular (or bell-cast) infill closing a gable end under the roof deck. */
function gablePanel(kit, surface, end, material, thickness = 0.2) {
  const shape = new THREE.Shape();
  const profile = gableProfile(surface, end, 0.03);
  profile.forEach(([c, y], index) => {
    const x = -end * c;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.translate(0, 0, -thickness / 2);
  const along = new THREE.Vector3(surface.alongAxis[0] * end, 0, surface.alongAxis[1] * end);
  const across = new THREE.Vector3(-surface.acrossAxis[0] * end, 0, -surface.acrossAxis[1] * end);
  const origin = surface.toWorld(end * (surface.halfSpan - thickness / 2 - GABLE_SETBACK), 0, 0);
  geometry.applyMatrix4(new THREE.Matrix4()
    .makeBasis(across, new THREE.Vector3(0, 1, 0), along)
    .setPosition(origin[0], 0, origin[2]));
  const infill = applyWorkshopProjectedUv(normalizeGeometry(geometry));
  // Boarded gables are upright boards, grained up the gable like the walls below.
  kit.add(material === 'boards' ? 'wood' : 'mortar', material === 'boards' ? quarterTurnUv(infill) : infill);
}

/** King post, collar and raking members on a plastered gable. */
function gableTimbers(kit, surface, end) {
  const facade = gableFacade(surface, end);
  const size = 0.17;
  const beam = (a, b, thick = size) => kit.add('wood', facadeBeam(facade, a, b, thick, { proud: 0.09 }));
  const halfDepth = surface.halfDepth;
  const ridge = surface.ridgeHeight(end * surface.halfSpan);
  // The tie beam sits just under the wall top: at the corners the roof deck
  // meets the wall line at exactly `wallTop`, so anything above it shows
  // through the tiles as a stub.
  // It is thick enough to bed on the top rail of the wall below.
  const tie = size * 1.6;
  const tieY = surface.wallTop - tie / 2 - 0.03;
  beam([0, tieY, 0.02], [halfDepth * 2, tieY, 0.02], tie);
  beam([halfDepth, tieY, 0.02], [halfDepth, ridge - 0.12, 0.02]);
  const collarY = surface.wallTop + (ridge - surface.wallTop) * 0.45;
  const collarR = Math.min(surface.wallRatio, surface.distanceAtHeight(collarY + 0.1, end * surface.halfSpan));
  const collarHalf = collarR * surface.eaves;
  // In a low gable it would lie on the tie beam but for a sliver of plaster.
  if (collarY - tieY > size * 2.6) beam([halfDepth - collarHalf, collarY, 0.02], [halfDepth + collarHalf, collarY, 0.02]);
  // Raking members follow the verge under the deck. A member's vertical
  // extent grows as 1/cos(pitch), so on a steep bell-cast gable a fixed drop
  // let it break through the tiles; it drops by the slope of each stretch.
  const samples = 8;
  const line = Array.from({ length: samples + 1 }, (_, index) => {
    const at = (step) => surface.height(surface.wallRatio * step / samples, end * surface.halfSpan);
    const from = Math.min(index, samples - 1);
    const slope = Math.atan2(Math.abs(at(from + 1) - at(from)), surface.wallRatio * surface.eaves / samples);
    return [surface.wallRatio * surface.eaves * index / samples, at(index) - 0.13 - size / 2 / Math.cos(slope)];
  });
  for (const sign of [-1, 1]) {
    const points = line.map(([across, y]) => [halfDepth + sign * across, y, 0.03]);
    kit.add('wood', facadeBeam(facade, points[0], points.at(-1), size, { proud: 0.09, via: points.slice(1, -1) }));
  }
}

/** Close the raised wall and the two triangular ends below a mono-pitch deck. */
function shedInfill(kit, surface, material) {
  const { halfSpan: a, halfDepth: c, wallTop, alongAxis, acrossAxis } = surface;
  const slot = material === 'boards' ? 'wood' : 'mortar';
  const addPanel = (from, to, outward) => {
    const inset = 0.12;
    const point = ([u, v], top, offset) => {
      const world = surface.toWorld(u, top ? Math.max(wallTop, surface.height(surface.ridgeDistance(u, v)) - 0.03) : wallTop - 0.03, v);
      return [world[0] - outward[0] * offset, world[1], world[2] - outward[2] * offset];
    };
    for (const offset of [0, inset]) {
      const points = [point(from, false, offset), point(to, false, offset), point(from, true, offset), point(to, true, offset)];
      const geometry = gridGeometry(points, 1, 1, outward.map((v) => offset ? -v : v));
      kit.add(slot, material === 'boards' ? quarterTurnUv(geometry) : geometry);
    }
  };
  // Against a taller wall there is nothing to close.
  if (!surface.leaning) addPanel([-a, c], [a, c], [acrossAxis[0], 0, acrossAxis[1]]);
  for (const end of [-1, 1]) {
    addPanel([end * a, -c], [end * a, c], [alongAxis[0] * end, 0, alongAxis[1] * end]);
  }
}

/**
 * Build a pitched village roof and return its surface, so dormers and
 * chimneys can be fitted to it.
 *
 * `gableEnds` maps 'start' (−a) and 'end' (+a) to 'plaster', 'boards' or null
 * (open — for an end that runs into another roof). Hipped roofs have no gables.
 */
export function buildRoof(kit, spec, options = {}) {
  return kit.lane(`${kit.structure?.id ?? ''} roof`, () => layRoof(kit, spec, options));
}

function layRoof(kit, spec, { gableEnds = { start: 'plaster', end: 'plaster' }, gableFrame = false } = {}) {
  // A hand-built ridge is never quite straight: a few centimetres of settle
  // unless the design asks for its own sag.
  const span = Math.min(1.5, (spec.x1 - spec.x0 + spec.z1 - spec.z0) / 12);
  const settle = craft.groups.envelope ? craft.character.settle * (kit.recipe.age ?? kit.recipe.weathering ?? 0.4) : 0;
  const sag = spec.sag ?? Math.min(spec.rise * 0.15, (0.04 + kit.random() * 0.08 + settle) * span);
  const surface = createRoofSurface({ ...spec, sag });
  kit.roofs.push(surface);
  const { faces, gabled } = roofFaces(surface);
  const rows = surface.sweep > 0.01 ? 8 : 2;
  for (const face of faces) {
    const columns = Math.max(2, Math.ceil(face.span(1) / 0.9));
    kit.addAll('roof', deckGeometries(face, rows, columns, gabled));
  }
  if (!kit.sketch) dressRoof(kit, surface, faces, { gabled, gableEnds });
  if (surface.shed) {
    shedInfill(kit, surface, kit.recipe.walls === 'logs' || gableEnds.start === 'boards' ? 'boards' : 'plaster');
  } else if (gabled) {
    for (const [key, end] of [['start', -1], ['end', 1]]) {
      // A log-built town boards its gables: plaster over logs is a different house.
      const material = gableEnds[key] === 'plaster' && kit.recipe.walls === 'logs' ? 'boards' : gableEnds[key];
      if (!material) continue;
      gablePanel(kit, surface, end, material);
      if (gableFrame && material === 'plaster' && !kit.sketch && houseDressing(kit.recipe).trim === 'timber') gableTimbers(kit, surface, end);
    }
  }
  return surface;
}

/** Ridge, tiles or battens, and the timbers under the eaves. */
function dressRoof(kit, surface, faces, { gabled, gableEnds }) {
  if (!surface.shed) ridgeCaps(kit, surface);
  const slantLength = surface.shed
    ? Math.hypot(surface.run, surface.rise * surface.run / (2 * surface.halfDepth))
    : Math.hypot(surface.eaves, surface.rise * surface.eaves / surface.halfDepth);
  // Wings and dormers share the house's budget: past it, a roof is laid in battens.
  const courses = hasLaidTiles(kit.recipe) && roofCourses(faces, slantLength, kit.stats.roofTiles);
  if (courses) addTiles(kit, faces, slantLength, courses);
  else if (!distanceBake()) kit.add('roof', roofRelief(faces, slantLength, faceBasis));
  addRoofTrim(kit, surface, faces, { gabled, gableEnds, deck: DECK_THICKNESS });
}
