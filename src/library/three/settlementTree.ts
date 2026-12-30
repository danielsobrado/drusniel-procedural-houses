import { Box3, Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type Camera } from 'three/webgpu';
import { craft } from '../../kernel/craft/settings.generated.js';
import { settlementMaterial } from '../../kernel/materials/settlement.js';
import { focalPixels } from './projectedDetail';
import { mergeSettlement, type ProxyPlacement } from './settlementGeometry';
import type { HouseWeather } from './houseWeather';

const cfg = craft.settlement;

export interface Entry extends ProxyPlacement {
  bounds: Sphere;
  hidden: boolean;
  switchTo(on: boolean): void;
}

interface Branch {
  begin: number;
  end: number;
  bounds: Sphere;
  error: number;
  children: Branch[];
  state: 'proxy' | 'crowd' | 'mixed';
}

function partition(entries: Entry[], begin: number, end: number): Branch {
  const box = new Box3();
  let error = 0;
  for (let i = begin; i < end; i++) {
    const entry = entries[i]!;
    box.expandByPoint(entry.bounds.center);
    error = Math.max(error,entry.error);
  }
  const axis = box.max.x - box.min.x >= box.max.z - box.min.z ? 'x' : 'z';
  const children: Branch[] = [];
  if (end - begin > 1) {
    const sorted = entries.slice(begin,end).sort((a,b) => a.copy[axis] - b.copy[axis]);
    sorted.forEach((entry,i) => entries[begin+i] = entry);
    const mid = (begin + end) >>> 1;
    children.push(partition(entries,begin,mid),partition(entries,mid,end));
  }
  const bounds = entries[begin]!.bounds.clone();
  for (let i = begin+1; i < end; i++) bounds.union(entries[i]!.bounds);
  return { begin, end, bounds, children, error, state: 'crowd' };
}

export function buildHierarchy(entries: Entry[], weather: HouseWeather, lodScale: number) {
  const object = new Group();
  const root = entries.length ? partition(entries,0,entries.length) : null;
  const buffer = root && mergeSettlement(entries);
  const proxy = buffer && new Mesh(buffer.geometry,[settlementMaterial(weather)]);
  if (proxy) {
    proxy.name = 'settlement-proxy';
    proxy.visible = false;
    proxy.frustumCulled = false;
    proxy.receiveShadow = true;
    object.add(proxy);
  }
  const view = new Matrix4(), frustum = new Frustum(), world = new Sphere();
  const previous = new Matrix4(), point = new Vector3();
  let hasHidden = false;
  let selected = 0, dirty = true, lastFocal = -1;

  function choose(branch: Branch, on: boolean) {
    const state = on ? 'proxy' : 'crowd';
    if (branch.state === state) return;
    branch.state = state;
    if (branch.children.length) {
      for (const child of branch.children) choose(child,on);
    } else {
      const entry = entries[branch.begin]!;
      entry.switchTo(on);
    }
  }

  function updateTree(camera: Camera, height?: number) {
    if (!root || !buffer || !proxy) return;
    camera.updateWorldMatrix(true,false);
    object.updateWorldMatrix(true,false);
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(object.matrixWorld);
    const focal = focalPixels(camera,height) * object.matrixWorld.getMaxScaleOnAxis() * lodScale;
    if (!dirty && lastFocal === focal && previous.equals(view)) return;
    previous.copy(view);
    lastFocal = focal;
    if (dirty) hasHidden = entries.some(entry => entry.hidden);
    dirty = false;
    frustum.setFromProjectionMatrix(view,camera.coordinateSystem);
    const perspective = camera.projectionMatrix.elements[15] === 0;
    const geometry = buffer.geometry;
    geometry.clearGroups();
    selected = 0;

    function append(begin: number, end: number) {
      const start = entries[begin]!.start;
      const last = entries[end-1]!;
      const count = last.start + last.count - start;
      const previousGroup = geometry.groups.at(-1);
      if (previousGroup && previousGroup.start + previousGroup.count === start) previousGroup.count += count;
      else geometry.addGroup(start,count,0);
      selected += end-begin;
    }

    function visit(branch: Branch) {
      if (!frustum.intersectsSphere(branch.bounds)) {
        choose(branch,false);
        return;
      }
      world.copy(branch.bounds).applyMatrix4(object.matrixWorld);
      const depth = perspective ? -point.copy(world.center).applyMatrix4(camera.matrixWorldInverse).z - world.radius : 1;
      const margin = branch.state === 'proxy' ? 1 + craft.projection.hysteresis : 1;
      if (depth > 0 && focal * branch.error <= cfg.pixelBudget * depth * margin) {
        choose(branch,true);
        if (!hasHidden) append(branch.begin, branch.end);
        else for (let i = branch.begin; i < branch.end; i++) {
          if (!entries[i]!.hidden) append(i,i+1);
        }
      } else if (branch.children.length) {
        branch.state = 'mixed';
        for (const child of branch.children) visit(child);
      } else choose(branch,false);
    }
    visit(root);
    proxy.visible = selected > 0;
  }

  return {
    object,
    get proxyStats() {
      return { eligible: entries.length, selected, bytes: buffer?.bytes ?? 0, draws: buffer?.geometry.groups.length ?? 0,
        triangles: (buffer?.geometry.groups.reduce((n,g) => n+g.count,0) ?? 0)/3 };
    },
    invalidate() { dirty = true; },
    refreshWindows() { buffer?.refreshWindows(); },
    update: updateTree,
    dispose() {
      object.removeFromParent();
      proxy?.material[0]?.dispose();
      buffer?.geometry.dispose();
    }
  };
}
