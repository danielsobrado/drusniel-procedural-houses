import type { LabStage } from '../LabStage';
import { lighting, resolveLighting, selectLighting, type Profile } from './LightingPolicy';

export class LightingDisplay {
  private revision = 0;
  private contact?: ReturnType<typeof import('./ContactPass.js').contactPass>;
  private failure = '';
  private strikes = 0;
  public loading = false;
  public changed = () => {};

  public constructor(private readonly stage: LabStage) {}

  public get state() {
    return resolveLighting(lighting.profile, this.stage.drawnWith.backend === 'WebGPU', lighting.trial, this.failure);
  }

  public async apply(profile: Profile): Promise<void> {
    const revision = ++this.revision;
    this.contact?.dispose();
    this.contact = undefined;
    this.failure = '';
    this.strikes = 0;
    selectLighting(profile);
    this.loading = this.state.contact;
    this.changed();
    this.stage.invalidate();
    if (!this.loading) return;
    try {
      const { contactPass } = await import('./ContactPass.js');
      if (revision !== this.revision) return;
      this.contact = contactPass(this.stage, profile === 'ultra' ? lighting.scales[0] : lighting.scales.at(-1));
    } catch (error) {
      if (revision === this.revision) this.fallback(error);
    } finally {
      if (revision === this.revision) {
        this.loading = false;
        this.changed();
        this.stage.invalidate();
      }
    }
  }

  public dispose(): void {
    this.revision++;
    this.loading = false;
    this.contact?.dispose();
    this.contact = undefined;
    this.changed = () => {};
  }

  /** Two strained measurements in a row pause contact shading; a good one in between clears the first. */
  public pressure(strained: boolean): void {
    if (!this.contact) return;
    this.strikes = strained ? this.strikes + 1 : 0;
    if (this.strikes < 2) return;
    this.failure = 'Contact shading paused to keep frame rate stable';
    this.contact.dispose();
    this.contact = undefined;
    this.changed();
    this.stage.invalidate();
  }

  private fallback(error: unknown): void {
    this.failure = 'Contact shading unavailable';
    console.warn(this.failure, error);
    this.contact?.dispose();
    this.contact = undefined;
    this.changed();
  }

  public draw(): void {
    if (this.contact) {
      try {
        this.contact.render();
        return;
      } catch (error) {
        this.fallback(error);
      }
    }
    this.stage.renderer.render(this.stage.scene, this.stage.camera);
  }
}
