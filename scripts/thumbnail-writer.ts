import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const FOLDER = new URL('../public/thumbnails/', import.meta.url);
const LARGEST = 200_000;

/** While developing, keeps the pictures that /?thumbnails renders. */
export function thumbnailWriter(): Plugin {
  return {
    name: 'thumbnail-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__thumbnail/', (request, response) => {
        const id = (request.url ?? '').slice(1);
        if (request.method === 'GET' && id === '') {
          readdir(FOLDER).catch(() => []).then((files: string[]) => {
            response.setHeader('content-type', 'application/json');
            response.end(JSON.stringify(files.map((file) => file.replace(/\.webp$/u, ''))));
          });
          return;
        }
        const fromHere = request.headers.origin === `http://${request.headers.host}`;
        if (request.method !== 'POST' || !fromHere || !/^[a-z0-9-]{1,80}$/u.test(id)) {
          response.statusCode = 400;
          response.end();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        request.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size <= LARGEST) chunks.push(chunk);
        });
        request.on('end', () => {
          const save = async (): Promise<void> => {
            if (size > LARGEST) throw new Error('The picture is too large.');
            await mkdir(FOLDER, { recursive: true });
            await writeFile(fileURLToPath(new URL(`${id}.webp`, FOLDER)), Buffer.concat(chunks));
          };
          save().then(() => { response.statusCode = 204; }, () => { response.statusCode = 500; }).finally(() => response.end());
        });
      });
    }
  };
}
