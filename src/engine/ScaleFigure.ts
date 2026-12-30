import * as THREE from 'three/webgpu';
import type { ScalePersonHandle } from '../../town/ScalePerson';

/**
 * A 1.75 m villager from the NPC Lab (`@drusniel/procedural-npc`) that shows how large a house is.
 * Loads asynchronously from `town/ScalePerson` so the core house library stays dependency-free.
 */
export class ScaleFigure extends THREE.Group {
  private person: ScalePersonHandle | null = null;
  private loading: Promise<void> | null = null;

  public constructor() {
    super();
    this.name = 'scale-figure';
  }

  /** Lazily loads the full-detail NPC Lab character the first time the figure is shown. */
  public ensure(renderer: THREE.WebGPURenderer, onReady: () => void): void {
    if (this.person || this.loading) return;
    this.loading = import('../../town/ScalePerson')
      .then(({ createScalePerson }) => createScalePerson(renderer))
      .then((person) => {
        this.person = person;
        this.add(person.object);
        onReady();
      })
      .catch(() => {
        this.loading = null;
      });
  }

  /** Advances gentle idle breathing without forcing extra render settle frames when still. */
  public update(seconds: number, still: boolean): boolean {
    if (!this.person || !this.visible) return false;
    if (still) {
      this.person.hold();
      return false;
    }
    this.person.update(seconds);
    return true;
  }

  public dispose(): void {
    this.person?.dispose();
    this.person = null;
  }
}

export function createScaleFigure(): ScaleFigure {
  return new ScaleFigure();
}
