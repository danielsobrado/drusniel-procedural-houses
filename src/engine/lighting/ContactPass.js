import { restorePassState, savePassState } from './passState.js';
import { RenderPipeline } from 'three/webgpu';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

export function contactPass(stage, scale) {
  const { renderer, scene, camera } = stage;
  const pipeline = new RenderPipeline(renderer);
  const depth = pass(scene, camera);
  const beauty = pass(scene, camera);
  let effect;
  const dispose = () => {
    pipeline.dispose();
    beauty.dispose();
    effect?.dispose();
    depth.dispose();
  };
  try {
    depth.transparent = false;
    depth.setMRT(mrt({ output: normalView }));
    effect = ao(depth.getTextureNode('depth'), depth.getTextureNode(), camera);
    effect.resolutionScale = scale;
    beauty.contextNode = builtinAOContext(effect.getTextureNode().sample(screenUV).r);
    pipeline.outputNode = beauty;
    const saved = {};
    function render() {
      savePassState(stage, saved);
      try {
        pipeline.render();
      } catch (error) {
        restorePassState(stage, saved);
        throw error;
      }
    }
    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
