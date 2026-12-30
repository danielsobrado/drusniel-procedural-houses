import type { LabStage } from '../LabStage';
import { dofPass, type DofPassHandle } from './DofPass';
import { lighting, resolveLighting, selectLighting, type Profile } from './LightingPolicy';

export class LightingDisplay {
  private revision = 0;
  private contact?: ReturnType<typeof import('./ContactPass.js').contactPass>;
  private dof?: DofPassHandle;
  private dofEnabled = false;
  private dofPaused = false;
  private failure = '';
  private strikes = 0;
  private dofStrikes = 0;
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
      this.dof?.dispose();
      this.dof = undefined;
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

  public setDof(enabled: boolean): void {
    this.dofEnabled = enabled;
    this.dofPaused = false;
    this.dofStrikes = 0;
    if (!enabled) {
      this.dof?.dispose();
      this.dof = undefined;
    }
    this.stage.invalidate();
  }

  public dispose(): void {
    this.revision++;
    this.loading = false;
    this.contact?.dispose();
    this.contact = undefined;
    this.dof?.dispose();
    this.dof = undefined;
    this.dofEnabled = false;
    this.dofPaused = false;
    this.dofStrikes = 0;
    this.changed = () => {};
  }

  /** Two strained measurements in a row pause contact shading or DoF; a good one in between clears the first. */
  public pressure(strained: boolean): void {
    if (this.contact) {
      this.strikes = strained ? this.strikes + 1 : 0;
      if (this.strikes < 2) return;
      this.failure = 'Contact shading paused to keep frame rate stable';
      this.contact.dispose();
      this.contact = undefined;
      this.changed();
      this.stage.invalidate();
      return;
    }
    if (!this.dof) return;
    this.dofStrikes = strained ? this.dofStrikes + 1 : 0;
    if (this.dofStrikes < 2) return;
    this.dofPaused = true;
    this.dof.dispose();
    this.dof = undefined;
    this.stage.invalidate();
  }

  private fallback(error: unknown): void {
    this.failure = 'Contact shading unavailable';
    console.warn(this.failure, error);
    this.contact?.dispose();
    this.contact = undefined;
    this.changed();
  }

  private fallbackDof(error: unknown): void {
    console.warn('Depth of field unavailable', error);
    this.dofPaused = true;
    this.dof?.dispose();
    this.dof = undefined;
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
    if (this.dofEnabled && !this.dofPaused) {
      try {
        this.dof ??= dofPass(this.stage);
        this.dof.render();
        return;
      } catch (error) {
        this.fallbackDof(error);
      }
    }
    this.stage.renderer.render(this.stage.scene, this.stage.camera);
  }
}
