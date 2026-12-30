import { defineConfig } from 'vitest/config';
import { thumbnailWriter } from './scripts/thumbnail-writer';

export default defineConfig({
  base: './',
  plugins: [thumbnailWriter()],
  server: { watch: { ignored: ['**/public/thumbnails/**'] } },
  resolve: { dedupe: ['three'] },
  // The town's libraries are modules already. Everything they and the Lab need is named here: what is found late is bundled anew, and then the page
  // holds two copies of three.js that know nothing of each other's shaders.
  optimizeDeps: { exclude: ['@drusniel/procedural-npc', '@drusniel/procedural-stone', '@drusniel/procedural-valleys', 'procedural-texture-lab'], include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/exporters/GLTFExporter.js', 'three/addons/lighting/LightProbeGrid.js', 'three/addons/lighting/vxgi/VXGINode.js', 'three/addons/tsl/display/DepthOfFieldNode.js', 'three/addons/tsl/display/GTAONode.js', 'three/addons/tsl/display/SSRNode.js', 'three/addons/utils/BufferGeometryUtils.js', 'three/examples/jsm/controls/OrbitControls.js', 'polygon-clipping', 'straight-skeleton'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
  test: {
    include: ['tests/**/*.test.{ts,js}', 'town/tests/*.test.{ts,js}'],
    exclude: ['tests/every/**'],
    testTimeout: 90_000
  }
});
