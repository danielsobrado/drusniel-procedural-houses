import * as THREE from 'three/webgpu';
import type { HouseScene } from '../engine/HouseScene';
import type { LabStage } from '../engine/LabStage';
import { SurfaceView } from '../engine/SurfaceView';
import type { HouseBuilder } from '../library/three/index';
import type { HouseRecipe } from '../library/index';
import { SurfaceLabel } from '../ui/SurfaceLabel';
import type { Project } from './Project';
import { surfacesOf, titleOf, type Surface } from './surfaces';

const TAP_REACH = 7;
const TAP_MS = 450;

export interface SurfaceHost {
  project(): Project;
  /** `choose` keeps a surface lit, `paint` only flashes it, so that its colour can be judged, `part` asks for the building it is of. Null when there is nothing to point at. */
  purpose(): 'choose' | 'paint' | 'part' | null;
  /** A surface was tapped to take hold of what it belongs to. */
  part(surface: Surface): void;
  /** Fired after a tap or click resolves on the canvas, with the surface hit (or null on ground). */
  clicked?(surface: Surface | null, pointerType: string): void;
  /** Another surface was chosen, or none, or the list is there. */
  changed(): void;
  /** Whether a newcomer should be told what can be tapped. */
  advise(): boolean;
  advised(): void;
  report(error: unknown): void;
}

/**
 * Finds the surface under a pointer and keeps the chosen one through every rebuild. The house is drawn in as few pieces as can be;
 * its surfaces one by one are made only when somebody points at it.
 */
export class SurfaceTool {
  private readonly view: SurfaceView;
  private readonly label: SurfaceLabel;
  private surfaces: readonly Surface[] = [];
  private built: HouseRecipe | null = null;
  private building: { readonly recipe: HouseRecipe; readonly stop: AbortController; readonly done: Promise<void> } | null = null;
  private pointer: { readonly clientX: number; readonly clientY: number } | null = null;
  private picked: string | null = null;
  /** Where the chosen surface was tapped. None when it was chosen by name. */
  private spot: THREE.Vector3 | null = null;
  private asked = false;
  /** Milliseconds it took to find what is under the pointer, of the last moves. */
  public readonly costs: number[] = [];

  public constructor(viewport: HTMLElement, private readonly stage: LabStage, private readonly house: HouseScene, private readonly builder: HouseBuilder, private readonly host: SurfaceHost) {
    this.view = new SurfaceView(stage, house.group);
    this.label = new SurfaceLabel(viewport, () => host.advised());
    const canvas = stage.renderer.domElement;
    let from: { x: number; y: number; at: number; id: number } | null = null;
    canvas.addEventListener('pointerdown', ({ clientX: x, clientY: y, timeStamp: at, pointerId: id, isPrimary, button }) => {
      from = isPrimary && button === 0 ? { x, y, at, id } : null;
      this.point(null);
    });
    canvas.addEventListener('pointerup', (event) => {
      const start = from;
      from = null;
      if (!start || start.id !== event.pointerId || !host.purpose()) return;
      if (event.timeStamp - start.at > TAP_MS || Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_REACH) return;
      const { clientX, clientY, pointerType } = event;
      void this.ready().then(() => {
        if (!host.purpose() || !this.built) return;
        const found = this.view.pick({ clientX, clientY });
        const matched = this.surfaces.find((surface) => surface.id === found) ?? null;
        if (host.purpose() !== 'part') {
          const spot = this.view.spot({ clientX, clientY });
          this.choose(found);
          this.spot = spot;
          host.clicked?.(matched, pointerType);
        } else if (matched) {
          host.part(matched);
        } else {
          host.clicked?.(null, pointerType);
        }
      });
    });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || event.buttons !== 0 || !host.purpose()) return;
      this.pointer = { clientX: event.clientX, clientY: event.clientY };
      this.asked = true;
      void this.ready();
    });
    canvas.addEventListener('pointerleave', () => this.point(null));
    // Once a frame is as often as anybody sees it.
    stage.tasks.add(() => this.follow());
  }

  public get chosen(): Surface | null {
    return this.surfaces.find(({ id }) => id === this.picked) ?? null;
  }

  /** What can be chosen by name. Empty until somebody points at the house or asks for it. */
  public get all(): readonly Surface[] {
    return this.surfaces;
  }

  /** The surface at a place of the page, once the surfaces are there. */
  public at(place: { readonly clientX: number; readonly clientY: number }): string | null {
    return this.view.pick(place);
  }

  /** World point on the house at a place of the page, or null beside it. */
  public spotAt(place: { readonly clientX: number; readonly clientY: number }): THREE.Vector3 | null {
    return this.built ? this.view.spot(place) : null;
  }

  /** How far away the house is at a place of the page, or null while its surfaces are not there. */
  public distance(place: { readonly clientX: number; readonly clientY: number }): number | null {
    return this.built ? this.view.distance(place) : null;
  }

  /** Where the chosen surface was tapped, on the stage in CSS pixels. */
  public get tapped(): { readonly x: number; readonly y: number } | null {
    if (!this.spot || this.picked === null) return null;
    const { x, y, z } = this.spot.clone().project(this.stage.camera);
    const { clientWidth: width, clientHeight: height } = this.stage.renderer.domElement;
    return z >= 1 ? null : { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
  }

  public choose(id: string | null): void {
    this.picked = id;
    this.spot = null;
    this.point(null);
    if (id !== null) this.host.advised();
    this.light(true);
    this.host.changed();
  }

  /** The house or what is done with it changed. */
  public refresh(): void {
    const recipe = this.house.finished?.recipe;
    if (!this.host.purpose()) this.point(null);
    if (this.built && this.built !== recipe) {
      this.view.clear();
      this.built = null;
      if (this.picked !== null) void this.ready();
    }
    this.light(false);
  }

  /** Makes the surfaces of the house on stage, unless they are there. */
  public async ready(): Promise<void> {
    const recipe = this.house.finished?.recipe;
    if (!recipe || this.built === recipe) return;
    if (this.building?.recipe !== recipe) {
      this.building?.stop.abort();
      const stop = new AbortController();
      this.building = { recipe, stop, done: this.build(recipe, stop.signal) };
    }
    await this.building?.done;
  }

  private async build(recipe: HouseRecipe, signal: AbortSignal): Promise<void> {
    try {
      const [mesh] = await this.builder.build(recipe, { levels: [this.host.project().level], components: true, signal });
      if (signal.aborted || !mesh || this.house.finished?.recipe !== recipe) return;
      this.view.set(mesh.parts);
      this.surfaces = surfacesOf(mesh.parts);
      this.built = recipe;
      this.asked = this.pointer !== null;
      // The next house may lack what was chosen in the last.
      if (this.picked !== null && !this.chosen) this.picked = null;
      this.light(false);
      this.host.changed();
    } catch (error) {
      if (!signal.aborted) this.host.report(error);
    } finally {
      if (this.building?.recipe === recipe) this.building = null;
    }
  }

  private light(anew: boolean): void {
    const purpose = this.host.purpose();
    if (purpose === 'choose') this.view.mark('chosen', this.picked);
    else if (purpose === 'paint' && anew && this.picked !== null) this.view.flash(this.picked);
    else if (purpose === null || !anew) this.view.mark('chosen', null);
  }

  private point(id: string | null): void {
    if (id === null) this.pointer = null;
    this.view.mark('pointed', id === this.picked ? null : id);
    this.stage.renderer.domElement.classList.toggle('is-pointing', id !== null);
    const surface = this.surfaces.find((entry) => entry.id === id);
    if (!surface || !this.pointer) {
      this.label.point(null);
      return;
    }
    const { left, top } = this.stage.renderer.domElement.getBoundingClientRect();
    this.label.point(titleOf(surface), this.pointer.clientX - left, this.pointer.clientY - top);
  }

  private follow(): boolean {
    this.advise();
    if (!this.asked || !this.pointer || !this.built || !this.host.purpose()) return false;
    this.asked = false;
    const start = performance.now();
    const id = this.view.pick(this.pointer);
    this.costs.push(performance.now() - start);
    this.costs.splice(0, this.costs.length - 1000);
    if (id === null) {
      const { pointer } = this;
      this.point(null);
      this.pointer = pointer;
    } else this.point(id);
    return false;
  }

  /** The hint stands over the ridge. */
  private advise(): void {
    const { finished } = this.house;
    if (!finished || this.host.purpose() !== 'choose' || !this.host.advise()) {
      this.label.advise(null);
      return;
    }
    const { min, max } = finished.bounds;
    const place = new THREE.Vector3((min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2).project(this.stage.camera);
    const { clientWidth: width, clientHeight: height } = this.stage.renderer.domElement;
    this.label.advise(place.z >= 1 ? null : { x: THREE.MathUtils.clamp(((place.x + 1) / 2) * width, 130, width - 130), y: THREE.MathUtils.clamp(((1 - place.y) / 2) * height, 120, height - 200) });
  }
}
