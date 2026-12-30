import { BufferAttribute, BufferGeometry, Color, type Mesh, type MeshStandardMaterial } from 'three/webgpu';
import { craft } from '../../kernel/craft/settings.generated.js';
import { textureMean } from '../../kernel/materials/houseMean.js';
import { detailError } from './projectedDetail';
import type { HouseObject } from './houseObject';
import type { HouseCopy } from './houseCrowd';

const cfg = craft.settlement;

export interface Shell {
  positions: Float32Array;
  paint: Uint8Array;
  indices: Uint32Array;
  error: number;
  lamps: number[];
}

// A common lattice across all parts keeps coincident roof and wall edges together.
export function settlementShell(house: HouseObject): Shell | null {
  const level = house.meshes.findIndex(mesh => mesh.level === 'far');
  const far = house.meshes[level];
  if (!far || house.motion || far.interior || far.stats.triangles < cfg.minimumTriangles) return null;
  const { min, max } = far.bounds;
  const span = max.map((x,i) => x - min[i]!);
  const step = Math.min(cfg.maxStepM, Math.max(cfg.minStepM, Math.max(...span) / cfg.gridSteps));
  const cells = span.map(size => Math.max(1, Math.ceil(size / step)));
  const pitch = span.map((size,i) => size / cells[i]!);
  const positions: number[] = [], paint: number[] = [], indices: number[] = [], lamps: number[] = [];
  const tint = new Color();
  const centres = new Map<number, number>();
  const sums: number[] = [], clusters: number[] = [];
  for (const [partIndex, part] of far.parts.entries()) {
    const child = house.levels[level]!.children[partIndex] as Mesh;
    const material = child.material as MeshStandardMaterial;
    tint.copy(material.color).multiply(textureMean(material.map));
    const lit = part.slot === 'recess' || part.slot === 'glow';
    const family = lit ? 255 : part.slot === 'roof' ? 1 : part.slot === 'wood' ? 2 :
      material.userData.houseFamily === 'plaster' ? 3 : part.slot === 'stone' || part.slot === 'mortar' ? 4 : 0;
    const keys = new Map<number,number>();
    const remap = new Uint32Array(part.positions.length / 3);
    const coord = (v: number, axis: number) => pitch[axis] ? Math.round((part.positions[v*3+axis]! - min[axis]!) / pitch[axis]!) : 0;
    for (let v = 0; v < remap.length; v++) {
      const x = coord(v,0), y = coord(v,1), z = coord(v,2);
      const key = (x * (cells[1]! + 1) + y) * (cells[2]! + 1) + z;
      let centre = centres.get(key);
      if (centre === undefined) {
        centre = sums.length;
        centres.set(key, centre);
        sums.push(0,0,0,0);
      }
      for (let c = 0; c < 3; c++) sums[centre+c] = sums[centre+c]! + part.positions[3*v+c]!;
      sums[centre+3] = sums[centre+3]! + 1;
      let id = keys.get(key);
      if (id === undefined) {
        id = positions.length / 3;
        keys.set(key,id);
        clusters.push(centre);
        positions.push(0,0,0);
        const ao = part.occlusion[v]! / 255;
        for (let c = 0; c < 3; c++) {
          const channel = (c === 0 ? tint.r : c === 1 ? tint.g : tint.b) * (part.colors?.[3*v+c] ?? 1) * ao;
          paint.push(Math.round(255 * Math.sqrt(Math.min(1, Math.max(0,channel)))));
        }
        paint.push(family);
        if (lit) lamps.push(id);
      }
      remap[v] = id;
    }
    const faces = new Set<number>();
    const stride = positions.length / 3;
    for (let i = 0; i < part.indices.length; i += 3) {
      const a = remap[part.indices[i]!]!, b = remap[part.indices[i+1]!]!, c = remap[part.indices[i+2]!]!;
      if (a === b || a === c || b === c) continue;
      const lo = Math.min(a,b,c), hi = Math.max(a,b,c);
      const key = (lo * stride + (a+b+c-lo-hi)) * stride + hi;
      if (faces.has(key)) continue;
      faces.add(key);
      indices.push(a,b,c);
    }
  }
  if (!indices.length || indices.length > far.stats.triangles * 3 * cfg.maxRatio) return null;
  // Move all material seams to the same centroid, preserving planar slopes.
  for (const [i, start] of clusters.entries()) {
    for (let c = 0; c < 3; c++) positions[3*i+c] = sums[start+c]! / sums[start+3]!;
  }
  // Even a very large landmark must reach its normal far level before it can join a proxy.
  const farThreshold = detailError(far,house.meshes[0]!,1) * cfg.pixelBudget / craft.projection.errorPixels;
  const error = Math.max(Math.hypot(...pitch) / 2, farThreshold);
  return { positions: new Float32Array(positions), paint: new Uint8Array(paint), indices: new Uint32Array(indices), error, lamps };
}

export interface ProxyPlacement {
  shell?: Shell;
  count: number;
  lamps: number[];
  error: number;
  copy: HouseCopy;
  windowLevel?: () => number;
  start: number;
  vertex: number;
}

export function mergeSettlement(ordered: ProxyPlacement[]) {
  const vertices = ordered.reduce((n,p) => n + p.shell!.positions.length/3,0);
  const count = ordered.reduce((n,p) => n + p.count,0);
  const xyz = new Float32Array(vertices*3);
  const paint = new BufferAttribute(new Uint8Array(vertices*4),4,true);
  const indices = vertices < 65536 ? new Uint16Array(count) : new Uint32Array(count);
  let start = 0, vertex = 0;
  for (const entry of ordered) {
    const { copy } = entry;
    const shell = entry.shell!;
    entry.shell = undefined;
    entry.vertex = vertex;
    entry.start = start;
    const cos = Math.cos(copy.yaw), sin = Math.sin(copy.yaw);
    paint.array.set(shell.paint, vertex*4);
    for (const index of shell.indices) indices[start++] = vertex + index;
    for (let j = 0; j < shell.positions.length; j += 3) {
      const x = shell.positions[j]!, z = shell.positions[j+2]!;
      xyz[3*vertex] = copy.x + cos*x + sin*z;
      xyz[3*vertex+1] = (copy.y ?? 0) + shell.positions[j+1]!;
      xyz[3*vertex+2] = copy.z + cos*z - sin*x;
      vertex++;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(xyz,3));
  geometry.setAttribute('proxyPaint',paint);
  geometry.setIndex(new BufferAttribute(indices,1));
  function refreshWindows() {
    paint.clearUpdateRanges();
    for (const { lamps, windowLevel, vertex } of ordered) {
      if (!windowLevel || !lamps.length) continue;
      const gain = Math.round(8 + Math.min(1, Math.max(0,windowLevel())) * 247);
      for (const i of lamps) paint.array[(vertex+i)*4+3] = gain;
      const first = lamps[0]!, last = lamps.at(-1)!;
      paint.addUpdateRange((vertex+first)*4,(last-first+1)*4);
    }
    if (paint.updateRanges.length) paint.needsUpdate = true;
  }
  refreshWindows();
  return { geometry, refreshWindows, bytes: xyz.byteLength + paint.array.byteLength + indices.byteLength };
}
