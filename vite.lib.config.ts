import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const THIRD_PARTY = [['polygon-clipping', 'LICENSE.md'], ['straight-skeleton', 'LICENSE'], ['splaytree', 'Readme.md'], ['robust-predicates', 'LICENSE']] as const;

/** Ships the licences of the code that ends up in the chunks. */
function thirdPartyLicences(): Plugin {
  return {
    name: 'third-party-licences',
    generateBundle() {
      const licences = THIRD_PARTY.map(([name, file]) => {
        const text = readFileSync(new URL(`./node_modules/${name}/${file}`, import.meta.url), 'utf8');
        // One of them keeps its licence at the end of its readme.
        return `${name}\n\n${text.slice(Math.max(0, text.indexOf('## License')))}`;
      });
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_LICENSES.txt',
        source: licences.join('\n\n')
      });
    }
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [thirdPartyLicences()],
  build: {
    outDir: 'package-dist',
    emptyOutDir: true,
    lib: {
      entry: {
        index: fileURLToPath(new URL('./src/library/index.ts', import.meta.url)),
        three: fileURLToPath(new URL('./src/library/three/index.ts', import.meta.url)),
        presets: fileURLToPath(new URL('./src/library/presets.ts', import.meta.url)),
        collision: fileURLToPath(new URL('./src/library/collision.ts', import.meta.url)),
        walls: fileURLToPath(new URL('./src/library/walls/index.ts', import.meta.url)),
        kernel: fileURLToPath(new URL('./src/library/kernel.ts', import.meta.url)),
        'walls-worker': fileURLToPath(new URL('./src/library/walls/worker.ts', import.meta.url)),
        worker: fileURLToPath(new URL('./src/library/worker.ts', import.meta.url))
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`
    },
    rolldownOptions: {
      external: ['three', 'three/tsl', 'three/webgpu', /^three\/addons\//]
    }
  }
});
