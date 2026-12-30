import * as THREE from 'three/webgpu';
import { float, length, smoothstep, uv } from 'three/tsl';
import { livestock, townsfolk } from '@drusniel/procedural-npc/presets';
import { createNpcBuilder, createNpcCrowd, type CrowdPerson, type NpcBuilder, type NpcCrowd } from '@drusniel/procedural-npc/three';
import { seededRandom } from '../src/app/villageLayout';
import type { Alone, TownOrder } from '../src/engine/TownCompany';
import { meetings, roundTrip, type Place } from './routes';

const LOOKS = 10;
const BEASTS = 3;
/** Share of the people who stand and talk. */
const TALKERS = 0.4;
/** Radians a second somebody turns. */
const TURNING = 4;
/** Metres each way over which the slope under somebody is taken. */
const LEAN = 0.4;

interface Walker { readonly person: CrowdPerson; readonly street: number; way: Place[]; at: number; next: number }

/** The people and animals that are out: some stand together on the plaza, the others go up and down the streets. */
export class Folk {
  public readonly object = new THREE.Group();

  private readonly builder: NpcBuilder = createNpcBuilder({ createWorker: () => new Worker(new URL('./npc.worker.ts', import.meta.url), { type: 'module' }), workers: 2, cacheBytes: 96e6 });
  private readonly shade = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), shadeMaterial(), 256);
  private crowd: NpcCrowd | null = null;
  private walkers: Walker[] = [];
  private land: TownOrder['land'] = { at: () => 0, grid: null };
  private streets: TownOrder['plan'] | null = null;
  private random = seededRandom(1);

  public constructor(private readonly renderer: THREE.WebGPURenderer, private readonly alone: Alone) {
    this.shade.name = 'folk-shade';
    this.shade.frustumCulled = false;
    this.object.add(this.shade);
    this.clear();
  }

  public async settle({ look, plan, seed, folk, away, land }: TownOrder, signal: AbortSignal): Promise<void> {
    if (folk <= 0) {
      this.clear();
      return;
    }
    const name = `${look.culture}-${seed}`;
    const people = townsfolk(name, look.culture, Math.min(LOOKS, folk));
    const beasts = livestock(name, look.culture, Math.min(BEASTS, Math.ceil(folk / 8)));
    const looks = await Promise.all([...people, ...beasts].map((recipe) => this.builder.look(recipe, { signal, priority: 'variation' })));
    if (signal.aborted) return;
    this.clear();
    this.random = seededRandom(seed * 13 + 5);
    this.streets = plan;
    this.land = land;
    const crowd = createNpcCrowd(looks, { copies: 8, castShadow: false, materialMode: 'hybrid', materialOwner: this.renderer });
    this.crowd = crowd;
    const { random } = this;
    const talkers = meetings(plan, Math.round(folk * TALKERS), seed * 7 + 3, away);
    for (let one = 0; one < folk + beasts.length; one += 1) {
      const beast = one >= folk;
      const person = crowd.join(beast ? people.length + one - folk : one % people.length, 0, random());
      const place = beast ? undefined : talkers[one];
      if (place) {
        Object.assign(person, { x: place.x, z: place.z, yaw: place.yaw });
        person.play(place.talks && person.motion.clips.includes('talk') ? 'talk' : 'idle');
        continue;
      }
      const walker: Walker = { person, street: Math.floor(random() * plan.streets.length), way: [], at: 0, next: 1 };
      this.send(walker, walker.street);
      // They are on their way already when somebody first looks.
      walker.next = 1 + Math.floor(random() * (walker.way.length - 1));
      const [x, z] = walker.way[walker.next - 1] as Place;
      const [tx, tz] = walker.way[walker.next] as Place;
      Object.assign(person, { x, z, yaw: Math.atan2(tx - x, tz - z), speed: person.motion.pace * (0.85 + random() * 0.25) });
      person.play('walk');
      this.walkers.push(walker);
    }
    this.object.add(crowd);
    // Another village may have taken this one's place by then.
    await this.alone(async () => { if (this.crowd === crowd) await crowd.paint(this.renderer); });
  }

  public update(seconds: number, camera: THREE.Camera): void {
    if (!this.crowd) return;
    for (const walker of this.walkers) this.walk(walker, seconds);
    const { people } = this.crowd;
    const { land } = this;
    for (const person of people) person.y = land.at(person.x, person.z);
    this.crowd.update(seconds, camera);
    const matrix = new THREE.Matrix4();
    const [turn, up, lean, one] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
    this.shade.count = Math.min(people.length, 256);
    people.slice(0, 256).forEach(({ x, y, z }, index) => {
      // Their shade lies as the ground does.
      lean.set(land.at(x - LEAN, z) - land.at(x + LEAN, z), LEAN * 2, land.at(x, z - LEAN) - land.at(x, z + LEAN)).normalize();
      this.shade.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y + 0.02, z), turn.setFromUnitVectors(up, lean), one));
    });
    this.shade.instanceMatrix.needsUpdate = true;
  }

  public clear(): void {
    this.crowd?.removeFromParent();
    this.crowd?.dispose();
    this.crowd = null;
    this.walkers = [];
    this.shade.count = 0;
  }

  private send(walker: Walker, from: number): void {
    const plan = this.streets as TownOrder['plan'];
    const to = Math.floor(this.random() * plan.streets.length);
    walker.way = roundTrip(plan, from, to, 0.25 + this.random() * 0.7);
    walker.at = to;
    walker.next = 0;
  }

  private walk(walker: Walker, seconds: number): void {
    const { person } = walker;
    let left = (person.speed ?? person.motion.pace) * seconds;
    while (left > 0) {
      if (walker.next >= walker.way.length) this.send(walker, walker.at);
      const [x, z] = walker.way[walker.next] as Place;
      const run = Math.hypot(x - person.x, z - person.z);
      if (run > 0.05) {
        const wanted = Math.atan2(x - person.x, z - person.z);
        const turn = ((wanted - person.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        person.yaw += Math.sign(turn) * Math.min(Math.abs(turn), TURNING * seconds);
      }
      const step = Math.min(run, left);
      if (run > 0) {
        person.x += ((x - person.x) / run) * step;
        person.z += ((z - person.z) / run) * step;
      }
      left -= step;
      if (step >= run) walker.next += 1;
      else break;
    }
  }
}

/** Those who walk throw no shadow into the map, which is not drawn anew in every frame. This stands in for it. */
function shadeMaterial(): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: '#0c1018' });
  material.opacityNode = smoothstep(0.5, 0.08, length(uv().sub(0.5))).mul(float(0.5));
  return material;
}
