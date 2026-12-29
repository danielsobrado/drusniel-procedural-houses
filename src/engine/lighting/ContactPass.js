import { RenderPipeline } from 'three/webgpu';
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
    return { render: () => pipeline.render(), dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
