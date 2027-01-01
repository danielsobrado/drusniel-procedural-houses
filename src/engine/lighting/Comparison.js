import { restorePassState, savePassState } from './passState.js';
import { Box3, DirectionalLight, Matrix4, Mesh, MeshStandardNodeMaterial, RenderPipeline, Scene, Vector3 } from 'three/webgpu';
import { builtinAOContext, builtinIndirectDiffuseContext, metalness, mrt, normalView, output, pass, roughness, screenUV, vec2, vec4 } from 'three/tsl';
import { lighting } from './LightingPolicy';

function proxies(stage, resources) {
  const scene = new Scene();
  let triangles = 0;
  stage.scene.updateMatrixWorld(true);
  stage.scene.traverseVisible((object) => {
    const part = object.userData.proxyPart ?? object.userData.housePart;
    if (!part || !['stone', 'wood', 'roof', 'mortar', 'metal', 'room'].includes(part.slot)) return;
    const material = new MeshStandardNodeMaterial();
    resources.push(material);
    material.color.copy(object.material.color);
    if (part.colors?.length) {
      const sum = new Vector3();
      for (let i = 0; i < part.colors.length; i += 3) {
        sum.x += part.colors[i];
        sum.y += part.colors[i + 1];
        sum.z += part.colors[i + 2];
      }
      sum.multiplyScalar(3 / part.colors.length);
      material.color.setRGB(sum.x, sum.y, sum.z);
    }
    material.side = object.material.side;
    const matrix = new Matrix4();
    for (let i = 0; i < (object.isInstancedMesh ? object.count : 1); i++) {
      const copy = new Mesh(object.geometry, material);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(object.matrixWorld);
      if (object.isInstancedMesh) {
        object.getMatrixAt(i, matrix);
        copy.matrix.multiply(matrix);
      }
      scene.add(copy);
      triangles += part.indices.length / 3;
    }
  });
  if (!triangles) throw Error('No static house proxy in this view');
  const box = new Box3().setFromObject(scene).expandByScalar(1);
  const { from, color, power } = stage.sunlight;
  const sun = new DirectionalLight(color, power);
  box.getCenter(sun.target.position);
  sun.position.copy(sun.target.position).addScaledVector(from, 50);
  scene.add(sun, sun.target);
  scene.updateMatrixWorld(true);
  return { scene, box, triangles };
}

function checkVolume(box, triangles, stage) {
  const n = lighting.voxelResolution;
  const spans = box.getSize(new Vector3()).toArray();
  const pitch = Math.max(...spans) / n;
  const m = 2 ** (Math.floor(Math.log2(n)) - 3);
  const cells = spans.map((s) => m * Math.ceil((Math.ceil(s / pitch) + 2) / m)).reduce((a, b) => a * b);
  const [w, h] = stage.drawnWith.pixels;
  const estimate = cells * 48 + triangles * 160 + w * h * 64;
  if (estimate > lighting.maxTrialMiB * 1024 ** 2 || triangles * 80 > stage.renderer.backend.device.limits.maxStorageBufferBindingSize)
    throw Error('Voxel comparison exceeds the configured memory budget');
  return estimate;
}

/** Isolated still comparisons. Never install an experimental graph in the interactive loop. */
export async function compareLighting(stage, mode) {
  if (stage.drawnWith.backend !== 'WebGPU') throw Error('Lighting comparison requires WebGPU');
  const { scene, camera, renderer } = stage;
  const saved = savePassState(stage);
  const revision = stage.lightingRevision;
  const check = () => {
    if (stage.lightingRevision !== revision) throw new Error('The scene changed. Capture the current lighting again.');
  };
  const resources = [];
  const pipeline = new RenderPipeline(renderer);
  const beauty = pass(scene, camera);
  resources.push(pipeline, beauty);
  let grid, proxyTriangles, estimatedBytes;
  const slices = [];
  try {
    pipeline.outputNode = beauty;
    if (mode === 'probes') {
      const { LightProbeGrid } = await import('three/addons/lighting/LightProbeGrid.js');
      const proxy = proxies(stage, resources);
      proxyTriangles = proxy.triangles;
      const size = proxy.box.getSize(new Vector3());
      grid = new LightProbeGrid(size.x, size.y, size.z, 8, 3, 8);
      resources.push(grid);
      proxy.box.getCenter(grid.position);
      for (let start = 0; start < 192; start += 8) {
        check();
        const before = performance.now();
        grid.bake(renderer, proxy.scene, { cubemapSize: 8, bounces: 0, pass: 0, start, count: 8 });
        await stage.finished();
        slices.push(performance.now() - before);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      check();
      scene.add(grid);
    } else if (mode === 'ssr') {
      const { ssr } = await import('three/addons/tsl/display/SSRNode.js');
      beauty.setMRT(mrt({ output, normal: normalView, metalrough: vec2(metalness, roughness) }));
      const surface = beauty.getTextureNode('metalrough');
      const reflection = ssr(beauty.getTextureNode(), beauty.getTextureNode('depth'), beauty.getTextureNode('normal'), {
        metalnessNode: surface.r,
        roughnessNode: surface.g,
        reflectNonMetals: true
      });
      reflection.resolutionScale = 0.5;
      reflection.quality.value = 0.5;
      resources.push(reflection);
      // Inspect the isolated contribution before enabling any specular replacement.
      pipeline.outputNode = vec4(reflection.rgb, 1);
    } else {
      const pre = pass(scene, camera);
      resources.push(pre);
      pre.transparent = false;
      pre.setMRT(mrt({ output: normalView }));
      const depth = pre.getTextureNode('depth'),
        normal = pre.getTextureNode();
      if (mode === 'contact') {
        const { ao } = await import('three/addons/tsl/display/GTAONode.js');
        const effect = ao(depth, normal, camera);
        resources.push(effect);
        effect.resolutionScale = 0.5;
        beauty.contextNode = builtinAOContext(effect.getTextureNode().sample(screenUV).r);
      } else if (mode === 'voxel') {
        const { vxgi } = await import('three/addons/lighting/vxgi/VXGINode.js');
        const proxy = proxies(stage, resources);
        proxyTriangles = proxy.triangles;
        estimatedBytes = checkVolume(proxy.box, proxy.triangles, stage);
        const effect = vxgi(depth, normal, proxy.scene, camera, lighting.voxelResolution);
        resources.push(effect);
        effect.volume.bounds.copy(proxy.box);
        effect.coneCount.value = 3;
        effect.bounces = 0;
        effect.aoMinVisibility.value = 1;
        effect.useTemporalFiltering = false;
        // Coverage takes from a surface's own ambient light what the occlusion did.
        beauty.contextNode = builtinIndirectDiffuseContext(
          vec4(effect.getGINode().sample(screenUV).rgb, effect.getAONode().sample(screenUV).r.oneMinus())
        );
      } else throw Error('Unknown lighting comparison');
    }
    check();
    renderer.info.reset();
    pipeline.render();
    const image = renderer.domElement.toDataURL('image/jpeg', 0.92);
    await stage.finished();
    check();
    return {
      mode,
      slices,
      proxyTriangles,
      estimatedBytes,
      image,
      drawCalls: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles
    };
  } finally {
    try {
      restorePassState(stage, saved);
    } finally {
      grid?.removeFromParent();
      for (const resource of resources.reverse()) resource.dispose?.();
    }
  }
}
