import * as THREE from 'three/webgpu';
import type { Alone, GroundSurface, TownCompany, TownOrder, TownWeather } from '../src/engine/TownCompany';
import { Folk } from './Folk';
import { Greenery } from './Greenery';
import { Rocks } from './Rocks';
import { Surfaces } from './Surfaces';

/** People, trees, rocks and ground for a village, from the libraries that make them for the game as well. */
class Town implements TownCompany {
  public readonly object = new THREE.Group();
  public ground: { readonly earth: GroundSurface; readonly paving: GroundSurface } | null = null;

  /** Milliseconds until each part stood, for measuring. */
  public readonly took: Record<string, number> = {};

  private readonly surfaces: Surfaces;
  private readonly folk: Folk;
  private readonly greenery: Greenery;
  private readonly rocks: Rocks;

  public constructor(renderer: THREE.WebGPURenderer, alone: Alone) {
    this.surfaces = new Surfaces(renderer, alone);
    this.folk = new Folk(renderer, alone);
    this.greenery = new Greenery(renderer);
    this.rocks = new Rocks(this.surfaces);
    this.object.add(this.folk.object, this.greenery.object, this.rocks.object);
  }

  public async settle(order: TownOrder, signal: AbortSignal): Promise<boolean> {
    const { earth, paving } = order.look;
    const from = performance.now();
    const timed = <Result>(what: string, work: Promise<Result>): Promise<Result> => work.finally(() => { this.took[what] = Math.round(performance.now() - from); });
    const [ground] = await Promise.all([
      timed('ground', Promise.all([this.surfaces.ground(earth), this.surfaces.ground(paving)])),
      timed('folk', this.folk.settle(order, signal)), timed('greenery', this.greenery.settle(order, signal)), timed('rocks', this.rocks.settle(order, signal))
    ]);
    if (signal.aborted) return false;
    this.ground = { earth: ground[0], paving: ground[1] };
    return true;
  }

  public setWeather(weather: TownWeather): void {
    this.greenery.setWeather(weather);
    this.rocks.setWeather(weather);
  }

  public update(seconds: number, camera: THREE.PerspectiveCamera): void {
    this.folk.update(seconds, camera);
    this.greenery.update(seconds, camera);
  }

  public clear(): void {
    this.folk.clear();
    this.greenery.clear();
    this.rocks.clear();
  }
}

export const createTown = (renderer: THREE.WebGPURenderer, alone: Alone): TownCompany => new Town(renderer, alone);
