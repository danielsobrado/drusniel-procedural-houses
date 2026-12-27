/** Writes what the library can be filtered by. tests/lab/library.test.ts says when it is stale. */
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
try {
  const { designTags } = await server.ssrLoadModule('/src/app/libraryTags.ts');
  const rows = Object.entries(designTags()).map(([id, tags]) => `  ${JSON.stringify(id)}: ${JSON.stringify(tags)}`);
  await writeFile(new URL('../src/config/library.generated.json', import.meta.url), `{\n${rows.join(',\n')}\n}\n`);
  console.log(`${rows.length} designs`);
} finally {
  await server.close();
}
