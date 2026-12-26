import { defineConfig } from 'vitest/config';
import { thumbnailWriter } from './scripts/thumbnail-writer';

export default defineConfig({
  base: './',
  plugins: [thumbnailWriter()],
  server: { watch: { ignored: ['**/public/thumbnails/**'] } },
  resolve: { dedupe: ['three'] },
  optimizeDeps: { include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/exporters/GLTFExporter.js'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
  test: {
    include: ['tests/**/*.test.{ts,js}'],
    exclude: ['tests/every/**'],
    testTimeout: 90_000
  }
});
