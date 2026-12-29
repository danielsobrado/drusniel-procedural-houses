import { RendererUtils } from 'three/webgpu';

/** A failed scene pass can leave its AO context installed on the next ordinary draw. */
export function savePassState({ renderer, scene, camera }, state = {}) {
  RendererUtils.saveRendererAndSceneState(renderer, scene, state);
  state.context = renderer.contextNode;
  state.lighting = renderer.lighting;
  state.xr = renderer.xr.enabled;
  state.name = scene.name;
  state.mask = camera.layers.mask;
  return state;
}

export function restorePassState({ renderer, scene, camera }, state) {
  renderer.contextNode = state.context;
  renderer.lighting = state.lighting;
  renderer.xr.enabled = state.xr;
  scene.name = state.name;
  camera.layers.mask = state.mask;
  RendererUtils.restoreRendererAndSceneState(renderer, scene, state);
}
