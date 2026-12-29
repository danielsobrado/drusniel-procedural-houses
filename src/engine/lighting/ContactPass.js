import { RenderPipeline, RendererUtils } from 'three/webgpu';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

export function contactPass({ renderer, scene, camera }, scale) {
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
      RendererUtils.saveRendererState(renderer, saved);
      const xr = renderer.xr.enabled;
      try {
        pipeline.render();
      } catch (error) {
        RendererUtils.restoreRendererState(renderer, saved);
        renderer.xr.enabled = xr;
        throw error;
      }
    }
    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
