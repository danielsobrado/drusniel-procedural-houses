import { RenderPipeline } from 'three/webgpu';
import { pass, uniform } from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { restorePassState, savePassState } from './passState.js';
import type { LabStage } from '../LabStage';

const DEFAULT_FOCUS_DISTANCE = 26;
const MIN_FOCUS_DISTANCE = 4;
const MAX_FOCUS_DISTANCE = 120;
/** World-unit depth falloff: keeps foreground meadow, wildflowers, and focal cottage crisp while softening distant trees (20m+ behind) into bokeh. */
const FOCAL_LENGTH = 26;
/** Unitless bokeh radius tuned for painterly watercolor background bokeh without blurring foreground flora. */
const BOKEH_SCALE = 2.1;
/** Slight closer focus bias so the sharp depth zone spans from foreground wildflowers through the entire focal cottage. */
const FOCUS_DISTANCE_BIAS = 0.86;

export interface DofPassHandle {
  render(): void;
  dispose(): void;
}

export function dofPass(stage: LabStage): DofPassHandle {
  const { renderer, scene, camera } = stage;
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const focusDistance = uniform(DEFAULT_FOCUS_DISTANCE);
  let effect: ReturnType<typeof dof> | undefined;

  const dispose = (): void => {
    pipeline.dispose();
    effect?.dispose();
    scenePass.dispose();
  };

  try {
    const scenePassColor = scenePass.getTextureNode();
    const scenePassViewZ = scenePass.getViewZNode();
    effect = dof(scenePassColor, scenePassViewZ, focusDistance, FOCAL_LENGTH, BOKEH_SCALE);
    pipeline.outputNode = effect;

    const saved: Record<string, unknown> = {};
    const render = (): void => {
      const distance = stage.camera.position.distanceTo(stage.controls.target);
      focusDistance.value = Math.min(MAX_FOCUS_DISTANCE, Math.max(MIN_FOCUS_DISTANCE, distance * FOCUS_DISTANCE_BIAS));
      savePassState(stage, saved);
      try {
        pipeline.render();
      } catch (error) {
        restorePassState(stage, saved);
        throw error;
      }
    };

    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
