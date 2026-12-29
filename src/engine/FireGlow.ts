import { receivers, surfaceBelow, type Receiver } from './lighting/fireReceivers';
import { lighting } from './lighting/LightingPolicy';
import * as THREE from 'three/webgpu';
import { FLAT_LAND, type Land } from '../app/land';
import { attribute, color, float, fract, hash, instanceIndex, length, mix, sin, smoothstep, uniform, uv } from 'three/tsl';

/** Metres of ground that one flame lights. */
const POOL = 4.6;
const HALO = 1.5;
/** A fire so many metres over the ground throws no pool on it. */
const HIGH = 3.4;
/** Linear light of a common flame, and how much of it a coloured one throws on the ground: the eye takes green for far brighter than red. */
const COLD = 0.4, EMBER = [1, 0.254, 0.034] as const;
/** Rays and rings of a pool, which lies on uneven ground. */
const RAYS = 20;
const RINGS = 6;
/** How wide and tall a flame is at most, and how much of it is under the middle of the fire. */
const FLAME = { wide: 0.42, tall: 0.72, under: 0.16 };

export interface Fire { readonly x: number; readonly y: number; readonly z: number;
  /** 1 for a torch. */
  readonly size: number;
  /** Whether one sees it burn: a lantern's is behind glass. */
  readonly open: boolean;
  /** Linear light it burns in, when it is not that of a common flame. */
  readonly color?: readonly [number, number, number] | null }

/** Discs that follow the ground, all in one piece. */
function poolGeometry(fires: readonly Fire[], land: Land, placements: readonly Receiver[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const owners: number[] = [];
  const tints: number[] = [];
  const indices: number[] = [];
  const hit = receivers(lighting.correctPools ? placements : []);
  const visible: boolean[] = [];
  fires.forEach(({ x, y, z, size, color: tint }, fire) => {
    const ground = land.at(x,z);
    const base = lighting.correctPools ? surfaceBelow(hit,x,z,y,ground) : ground;
    if (y-base >= HIGH) return;
    const first = owners.length;
    const budget = indices.length + 3 * lighting.poolTriangles;
    const vertex = (u: number, v: number) => {
      const px = x + u * POOL * size, pz = z + v * POOL * size;
      const landY = land.at(px,pz);
      const py = lighting.correctPools ? surfaceBelow(hit,px,pz,y,landY) : landY;
      positions.push(px, (Number.isFinite(py) ? py : landY) + 0.03, pz);
      visible.push(!lighting.correctPools || (py < y && !Number.isFinite(hit([x,y,z],[px,py+0.03,pz]))));
      uvs.push(0.5 + u / 2, 0.5 + v / 2);
      owners.push(fire);
      tints.push(...(tint?.map((value) => value * COLD) ?? EMBER));
      return owners.length-1;
    };
    for (let ring = 0; ring <= RINGS; ring++) {
      for (let ray = 0; ray < RAYS; ray++) {
        const angle = ray / RAYS * Math.PI * 2;
        vertex(Math.sin(angle)*ring/RINGS,Math.cos(angle)*ring/RINGS);
      }
    }
    const mids = new Map<number,number>();
    const middle = (a:number,b:number) => {
      const key = Math.min(a,b)*0x1000000+Math.max(a,b);
      const found = mids.get(key);
      if (found !== undefined) return found;
      const id = vertex(uvs[a*2]! + uvs[b*2]! - 1,uvs[a*2+1]! + uvs[b*2+1]! - 1);
      mids.set(key,id);
      return id;
    };
    const span = (a:number,b:number) => Math.hypot(positions[a*3]!-positions[b*3]!,positions[a*3+2]!-positions[b*3+2]!);
    const emit = (a:number,b:number,c:number,depth=0):void => {
      if (!lighting.correctPools) { indices.push(a,b,c); return; }
      if (indices.length >= budget || (!visible[a] && !visible[b] && !visible[c])) return;
      const at = (k:number) => (positions[a*3+k]!+positions[b*3+k]!+positions[c*3+k]!)/3;
      const u = at(0), h = at(1), v = at(2);
      const ab=span(a,b),bc=span(b,c),ca=span(c,a);
      const longest = Math.max(ab,bc,ca);
      const aligned = (i:number,j:number) => {
        const mid=middle(i,j);
        return visible[mid] && Math.abs(positions[mid*3+1]!-(positions[i*3+1]!+positions[j*3+1]!)/2)<=lighting.poolToleranceM;
      };
      if (visible[a] && visible[b] && visible[c] && aligned(a,b) && aligned(b,c) && aligned(c,a) &&
          Math.abs(h-0.03-surfaceBelow(hit,u,v,y,land.at(u,v))) <= lighting.poolToleranceM &&
          !Number.isFinite(hit([x,y,z],[u,h,v]))) {
        indices.push(a,b,c);
        return;
      }
      if (depth >= lighting.poolDepth || longest <= lighting.poolEdgeM) return;
      const [i,j,k] = longest===ab ? [a,b,c] as const : longest===bc ? [b,c,a] as const : [c,a,b] as const;
      const mid=middle(i,j);
      emit(i,mid,k,depth+1);
      emit(mid,j,k,depth+1);
    };
    const last = owners.length;
    for(let i=first+RAYS;i<last;i++) {
      const next = (i-first+1)%RAYS === 0 ? i-RAYS+1 : i+1;
      emit(i-RAYS,i,next);
      if (i>=first+2*RAYS || !lighting.correctPools) emit(i-RAYS,next,next-RAYS);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('fire', new THREE.Float32BufferAttribute(owners, 1));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Flames on torches and braziers, and after dark the light round them: a pool on the ground and a halo in the air. Three draws and no lamps. */
export class FireGlow {
  public readonly object = new THREE.Group();

  private readonly time = uniform(0);
  private readonly dark = uniform(0);
  private pools: THREE.Mesh | null = null;
  private halos: THREE.InstancedMesh | null = null;
  private flames: THREE.InstancedMesh | null = null;
  private burning: readonly Fire[] = [];
  private fires: readonly Fire[] = [];
  private dusk = 0;

  /** Lights these fires and puts out all others. */
  public set(fires: readonly Fire[], land: Land = FLAT_LAND, placements: readonly Receiver[] = []): void {
    this.dispose();
    if (fires.length === 0) return;
    const pools = new THREE.Mesh(poolGeometry(fires, land, placements), this.material(0.5, 2, float(attribute<'float'>('fire', 'float'))));
    pools.frustumCulled = false;
    const halo = new THREE.PlaneGeometry(HALO, HALO);
    halo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(fires.flatMap(({ color: tint }) => [...(tint ?? EMBER)])), 3));
    const halos = new THREE.InstancedMesh(halo, this.material(0.75, 2.6, float(instanceIndex)), fires.length);
    fires.forEach(({ x, y, z }, index) => halos.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, y, z)));
    pools.name = 'fire-pools';
    halos.name = 'fire-halos';
    // Ground between two of its points may rise over it.
    Object.assign(pools.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
    pools.renderOrder = 3;
    halos.renderOrder = 4;
    this.fires = fires;
    this.pools = pools;
    this.halos = halos;
    this.object.add(pools, halos);
    this.burning = fires.filter(({ open }) => open);
    if (this.burning.length > 0) {
      this.flames = new THREE.InstancedMesh(new THREE.PlaneGeometry(FLAME.wide, FLAME.tall).translate(0, FLAME.tall / 2 - FLAME.under, 0), this.flameMaterial(), this.burning.length);
      this.flames.name = 'fire-flames';
      this.flames.renderOrder = 5;
      this.flames.frustumCulled = false;
      this.object.add(this.flames);
    }
    this.setDusk(this.dusk);
  }

  /** 0 by day, 1 at night. */
  public setDusk(dusk: number): void {
    this.dusk = dusk;
    this.dark.value = Math.max(0, (dusk - 0.2) / 0.8);
    for (const light of [this.pools, this.halos]) if (light) light.visible = this.dark.value > 0;
  }

  /** Flickers, and turns flames and halos to the viewer. */
  public update(seconds: number, camera: THREE.Camera): void {
    this.time.value += seconds;
    const matrix = new THREE.Matrix4();
    if (this.flames) {
      const [turn, up] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
      this.burning.forEach(({ x, y, z, size }, index) => {
        turn.setFromAxisAngle(up, Math.atan2(camera.position.x - x, camera.position.z - z));
        this.flames?.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3().setScalar(size)));
      });
      this.flames.instanceMatrix.needsUpdate = true;
    }
    if (!this.halos?.visible) return;
    this.fires.forEach(({ x, y, z, size }, index) => this.halos?.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y, z), camera.quaternion, new THREE.Vector3().setScalar(size))));
    this.halos.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const mesh of [this.pools, this.halos, this.flames]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      (mesh?.material as THREE.Material | undefined)?.dispose();
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    this.pools = this.halos = this.flames = null;
    this.fires = this.burning = [];
  }

  /** Tongues that lick upward: broad and yellow at the foot, red and torn at the tips. */
  private flameMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.fog = false;
    const phase = hash(instanceIndex).mul(40);
    const up = uv().y;
    const wave = (often: number, fast: number) => sin(up.mul(often).sub(this.time.mul(fast)).add(phase));
    const across = uv().x.sub(0.5).add(wave(7, 6).mul(up).mul(0.09)).add(wave(17, 11).mul(up).mul(0.04));
    // Three tongues side by side, each as tall as it likes at the moment.
    const tongue = (at: number, tall: number, wide: number, fast: number) => {
      const top = sin(this.time.mul(fast).add(phase.mul(1.3 + at))).mul(0.12).add(tall);
      const high = up.div(top);
      const half = smoothstep(-0.25, 0.22, high).mul(high.oneMinus().max(0).pow(0.8)).mul(wide);
      return smoothstep(0, 0.07, half.sub(across.sub(at).abs()));
    };
    const body = tongue(0, 0.86, 0.24, 5.3).max(tongue(-0.17, 0.6, 0.15, 7.1)).max(tongue(0.18, 0.55, 0.15, 6.2));
    const heat = body.mul(smoothstep(0.85, 0.05, up));
    material.colorNode = mix(mix(color('#d8330a'), color('#ff8a1c'), smoothstep(0.1, 0.5, heat)), color('#ffe08a'), smoothstep(0.55, 1, heat)).mul(1.5);
    material.opacityNode = body.mul(0.9).mul(smoothstep(0, 0.12, up));
    return material;
  }

  private material(strength: number, falloff: number, which: ReturnType<typeof float>): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    material.colorNode = attribute<'vec3'>('tint', 'vec3');
    material.fog = false;
    const phase = hash(which).mul(20);
    const flicker = sin(this.time.mul(7).add(phase)).mul(0.07).add(sin(this.time.mul(17).add(phase.mul(1.7))).mul(0.05)).add(fract(phase).mul(0.15)).add(0.85);
    const near = smoothstep(0.5, 0, length(uv().sub(0.5))).pow(float(falloff));
    material.opacityNode = near.mul(strength).mul(this.dark).mul(flicker);
    return material;
  }
}
