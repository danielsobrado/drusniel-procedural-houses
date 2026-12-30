import * as THREE from 'three/webgpu';
import { mixSeed } from './ProceduralRandom.js';
import { projectedUvAt } from './WorkshopProjectedUv.js';

/**
 * A hand-cut block for near views, made as a mason makes one: a box, and planes that take pieces off it. Broad planes a few
 * degrees apart dress the face, every arris is broken by two cuts of uneven width, and here and there a corner is gone.
 * What is left between the planes is always convex, so nothing can fold, and each cut keeps its crisp border.
 *
 * Afterwards the whole stone wavers a little. That hangs on the place along its wall and not on the stone, so two neighbours
 * waver together and their joint stays as narrow as it was laid, and a wall that moves aside for a wider house stays as it was.
 */

/** Width of a broken arris: share of the stone's shorter side, its bounds in metres, and least and most of it on one edge. */
const ARRIS = Object.freeze({ share: 0.062, least: 0.006, most: 0.018, uneven: [0.25, 1.4] });
/** How much the two cuts of an arris turn away from each other. */
const TURN = 0.09;
/** Long tapering flakes: share of the face's edges that lost one, how steeply it runs along the edge, and its width in arrises. */
const SPALL = Object.freeze({ chance: 0.4, slope: [0.12, 0.4], width: [1.2, 2] });
/** Share of front corners knocked off, and how deep, as a share of the shorter side. */
const CHIP = Object.freeze({ chance: 0.38, depth: [0.05, 0.15] });
/** Planes that dress the face: their slope, and the most any of them takes off at the edge, metres. */
const DRESS = Object.freeze({ slope: [0.035, 0.11], most: 0.02 });
/** The border of every cut near the face is broken at this spacing and frayed by this much, metres: no chisel leaves a ruled line. */
const FRAY = Object.freeze({ step: 0.06, by: 0.0042 });
/** Metres a stone wavers. */
const WAVER = 0.007;
/** Walls are told apart by this much turn; a stone's own is far less. */
const WALL_TURN = Math.PI / 32;
/** Colour, against the face: fresh stone in the cuts, shade in the joint, and one dressed plane against the next. */
const FRESH = 0.16, JOINT_SHADE = 0.42, PLANE_TONE = 0.07;

const EMPTY = Object.freeze([]);
const FACE = 0, CUT = 1;
const lerp = (a, b, t) => a + (b - a) * t;

/** Slow waves over a wall, −1..1: the same for whatever stands there. */
const wave = (along, y, phase) => (
  Math.sin(along * 9.1 + y * 5.3 + phase) + Math.sin(along * -6.7 + y * 13.9 + phase * 2.3)
) / 2;

/** Numbers of one stone's own, 0..1. */
function lanes(seed, index) {
  const hash = mixSeed(seed ^ 0x77a1b3, index);
  let at = 0;
  return () => { at += 1; return (mixSeed(hash, at) >>> 8 & 65535) / 65535; };
}

/** The part of a polygon behind a plane `[nx, ny, nz, offset]`: the polygon itself when nothing of it is cut away. */
function behind(polygon, plane) {
  // Plain loops: a stone takes some four hundred of these cuts.
  const nx = plane[0], ny = plane[1], nz = plane[2], offset = plane[3], count = polygon.length;
  let cut = 0;
  while (cut < count && nx * polygon[cut][0] + ny * polygon[cut][1] + nz * polygon[cut][2] <= offset) cut += 1;
  if (cut === count) return polygon;
  if (!cut) {
    let inside = 1;
    while (inside < count && nx * polygon[inside][0] + ny * polygon[inside][1] + nz * polygon[inside][2] > offset) inside++;
    if (inside === count) return EMPTY;
  }
  const kept = [];
  let from = polygon[count - 1], before = nx * from[0] + ny * from[1] + nz * from[2] - offset;
  for (let index = 0; index < count; index += 1) {
    const to = polygon[index], after = nx * to[0] + ny * to[1] + nz * to[2] - offset;
    if ((before > 0) !== (after > 0)) {
      const t = before / (before - after);
      kept.push([lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)]);
    }
    if (after <= 0) kept.push(to);
    from = to; before = after;
  }
  return kept;
}

/** A square on a plane, far larger than a stone, counter-clockwise from outside. */
function sheet([nx, ny, nz, offset], size) {
  const side = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny];
  const long = Math.hypot(...side), u = side.map((value) => value / long * size);
  const v = [(ny * u[2] - nz * u[1]), (nz * u[0] - nx * u[2]), (nx * u[1] - ny * u[0])];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [nx * offset + u[0] * a + v[0] * b, ny * offset + u[1] * a + v[1] * b, nz * offset + u[2] * a + v[2] * b]);
}

/** A plane by its direction and a point on it. */
function planeAt(x, y, z, through, kind, tone = 1) {
  const long = Math.hypot(x, y, z), n = [x / long, y / long, z / long];
  return Object.assign([...n, n[0] * through[0] + n[1] * through[1] + n[2] * through[2]], { kind, tone });
}

/** The planes of one stone, `half` its half extents. */
function cutsOf(half, { random, wear, closedBack }) {
  const [hx, hy, hz] = half, short = Math.min(hx, hy, hz) * 2;
  const base = Math.min(ARRIS.most, Math.max(ARRIS.least, short * ARRIS.share)) * wear;
  const planes = [[1, 0, 0, hx], [-1, 0, 0, hx], [0, 1, 0, hy], [0, -1, 0, hy], [0, 0, 1, hz], [0, 0, -1, hz]].map((plane) => Object.assign(plane, { kind: FACE, tone: 1 }));

  const dressed = [];
  const dress = (sign) => {
    const start = random() * Math.PI * 2, count = 2 + (random() < 0.5 ? 1 : 0);
    for (let index = 0; index < count; index += 1) {
      const angle = start + (index + random() * 0.5) / count * Math.PI * 2, dx = Math.cos(angle), dy = Math.sin(angle);
      const reach = Math.abs(dx) * hx + Math.abs(dy) * hy, from = reach * lerp(0.05, 0.55, random());
      const slope = Math.min(lerp(...DRESS.slope, random()) * wear, DRESS.most / (reach - from));
      const plane = planeAt(dx * slope, dy * slope, sign, [dx * from, dy * from, sign * hz], FACE, 1 + PLANE_TONE * (random() * 2 - 1));
      planes.push(plane);
      dressed.push({ sign, plane });
    }
  };
  dress(1);
  if (!closedBack) dress(-1);
  /** Where the face stands over a point of its plane, once it is dressed. */
  const surface = (sign, x, y) => dressed.reduce((least, { sign: of, plane }) => (of === sign ? Math.min(least, (plane[3] - plane[0] * x - plane[1] * y) / Math.abs(plane[2])) : least), hz);

  const width = () => Math.min(short * 0.2, base * lerp(...ARRIS.uneven, random() ** 1.6));
  // An arris: `a` and `b` are the axes of the faces that meet there, `along` the third.
  const spall = (a, sa, b, sb, along, edge) => {
    if (random() > SPALL.chance * wear) return;
    const end = random() < 0.5 ? 1 : -1, direction = [0, 0, 0], through = [0, 0, 0];
    direction[a] = sa * lerp(0.5, 1.5, random()); direction[b] = sb; direction[along] = end * lerp(...SPALL.slope, random());
    through[a] = sa * (edge[0] - Math.min(short * 0.2, base * lerp(...SPALL.width, random()))); through[b] = sb * edge[1]; through[along] = end * half[along];
    planes.push(planeAt(...direction, through, CUT));
  };
  const arris = (a, sa, b, sb, along, edge) => {
    const w = width(), flat = lerp(0.7, 1.4, random());
    for (const turn of [random(), -random()]) {
      const direction = [0, 0, 0], through = [0, 0, 0];
      direction[a] = sa * flat; direction[b] = sb; direction[along] = turn * TURN;
      through[a] = sa * (edge[0] - w); through[b] = sb * edge[1];
      planes.push(planeAt(...direction, through, CUT));
    }
  };
  for (const sign of closedBack ? [1] : [1, -1]) {
    for (const side of [1, -1]) {
      arris(0, side, 2, sign, 1, [hx, surface(sign, side * hx, 0)]);
      arris(1, side, 2, sign, 0, [hy, surface(sign, 0, side * hy)]);
    }
  }
  for (const sx of [1, -1]) for (const sy of [1, -1]) arris(0, sx, 1, sy, 2, [hx, hy]);
  for (const side of [1, -1]) {
    spall(0, side, 2, 1, 1, [hx, surface(1, side * hx, 0)]);
    spall(1, side, 2, 1, 0, [hy, surface(1, 0, side * hy)]);
  }

  for (const sx of [1, -1]) for (const sy of [1, -1]) {
    if (random() > CHIP.chance * wear) continue;
    const plane = planeAt(sx * lerp(0.5, 1.2, random()), sy * lerp(0.5, 1.2, random()), lerp(0.5, 1.3, random()), [sx * hx, sy * hy, surface(1, sx * hx, sy * hy)], CUT);
    plane[3] -= short * lerp(...CHIP.depth, random());
    planes.push(plane);
  }
  return planes;
}

/**
 * @param {object} stone
 * @param {number[][]} stone.corners bottom left, bottom right, top right, top left in the plane of the face
 * @param {{ x?: boolean, up?: boolean, down?: boolean }} [stone.joints] sides that lie against a neighbour; one with
 *   neighbours left and right has its back in the wall, and no work is spent on that
 * @param {boolean} [stone.frayed] whether the borders of its cuts are broken up, which doubles its triangles
 * @param {number} [stone.edgeStep] maximum spacing along exposed cuts in metres
 * @returns {{ geometry: THREE.BufferGeometry, shade: Float32Array }} `shade` is one factor a vertex, for its colour
 */
export function wornStone({ corners, depth, position, rotation, seed, index, wear = 1, joints = {}, frayed = true, edgeStep = FRAY.step }) {
  const step = Number.isFinite(edgeStep) ? Math.max(FRAY.step, edgeStep) : FRAY.step;
  const width = (corners[1][0] - corners[0][0] + corners[2][0] - corners[3][0]) / 2;
  const height = (corners[3][1] - corners[0][1] + corners[2][1] - corners[1][1]) / 2;
  const half = [width / 2, height / 2, depth / 2];
  const closedBack = Boolean(joints.x);
  const planes = cutsOf(half, { random: lanes(seed, index), wear, closedBack });
  const size = Math.hypot(width, height, depth) * 2;
  const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation));
  const point = new THREE.Vector3(), normal = new THREE.Vector3(), one = new THREE.Vector3(), two = new THREE.Vector3();
  // The way its wall runs: a stone itself is a little askew in it.
  const yaw = Math.round(rotation[1] / WALL_TURN) * WALL_TURN, alongX = Math.cos(yaw), alongZ = -Math.sin(yaw);
  const positions = [], normals = [], uvs = [], shade = [], uv = [0, 0];
  const sunk = Math.min(ARRIS.most, Math.min(...half) * 0.3);

  /** How deep a point lies in a joint: 0 at the open face, 1 where the neighbour closes it off. */
  const jointAt = ([x, y, z]) => {
    const near = (gap) => Math.max(0, 1 - gap / (sunk * 0.5));
    const closed = Math.max(joints.x ? near(half[0] - Math.abs(x)) : 0, joints.up ? near(half[1] - y) : 0, joints.down ? near(half[1] + y) : 0);
    return closed * Math.min(1, Math.max(0, (half[2] - Math.abs(z)) / sunk));
  };
  /** Whether an edge can be seen: it lies near an open face. Both facets that meet there say the same of it. */
  const shown = ([, , z]) => (closedBack ? z : Math.abs(z)) > half[2] - sunk * 1.2;
  const broken = (border) => {
    const points = [];
    for (let at = 0; at < border.length; at += 1) {
      const from = border[at], to = border[(at + 1) % border.length], [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
      points.push(from);
      const parts = shown(from) && shown(to) ? Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / step) : 1;
      for (let part = 1; part < parts; part += 1) points.push([from[0] + dx * part / parts, from[1] + dy * part / parts, from[2] + dz * part / parts]);
    }
    return points;
  };
  const place = (p) => {
    // Out of the upright box and into the four corners the course gave this stone.
    const phase = p[0] * 83 + p[1] * 67 + p[2] * 59 + index;
    const s = (p[0] + FRAY.by * Math.sin(phase)) / width + 0.5, t = (p[1] + FRAY.by * Math.sin(phase + 2.1)) / height + 0.5;
    const [a, b, c, d] = corners;
    point.set(lerp(lerp(a[0], b[0], s), lerp(d[0], c[0], s), t), lerp(lerp(a[1], b[1], s), lerp(d[1], c[1], s), t), p[2]).applyMatrix4(matrix);
    const x = point.x + position[0], y = point.y + position[1], z = point.z + position[2];
    const along = x * alongX + z * alongZ;
    return [x + wave(along, y, 0.7) * WAVER, y + wave(along, y, 2.9) * WAVER, z + wave(along, y, 5.1) * WAVER];
  };

  for (const plane of planes) {
    let polygon = sheet(plane, size);
    for (const other of planes) {
      if (other !== plane) polygon = behind(polygon, other);
      if (polygon.length < 3) break;
    }
    if (polygon.length < 3) continue;
    const border = frayed ? broken(polygon) : polygon;
    // A frayed one is fanned from its middle: from a corner, the points along one edge would make slivers.
    if (border.length > polygon.length) polygon = [[0, 1, 2].map((axis) => border.reduce((sum, p) => sum + p[axis], 0) / border.length), ...border, border[0]];
    const placed = polygon.map(place);
    normal.set(0, 0, 0);
    for (let i = 1; i + 1 < placed.length; i += 1) {
      one.fromArray(placed[i]).sub(point.fromArray(placed[0]));
      two.fromArray(placed[i + 1]).sub(point);
      normal.add(one.cross(two));
    }
    if (normal.lengthSq() < 1e-16) continue;
    normal.normalize();
    // By the plane, not by the corner: a facet would else be smeared between two projections.
    const laid = placed.map((p) => { projectedUvAt(uv, 0, p[0], p[1], p[2], normal.x, normal.y, normal.z); return [uv[0], uv[1]]; });
    const tones = polygon.map((p) => plane.tone * (1 + (plane.kind === CUT ? FRESH : 0)) * lerp(1, JOINT_SHADE, jointAt(p)));
    for (let i = 1; i + 1 < placed.length; i += 1) {
      for (let corner = 0; corner < 3; corner += 1) {
        const at = corner === 0 ? 0 : i + corner - 1, p = placed[at];
        positions.push(p[0], p[1], p[2]);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(laid[at][0], laid[at][1]);
        shade.push(tones[at]);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return { geometry, shade: new Float32Array(shade) };
}
