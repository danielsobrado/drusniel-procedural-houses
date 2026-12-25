import { defineConfig } from 'vite';

export default defineConfig({
  // The linked package lies outside this folder, and brings no three.js of its own.
  resolve: { dedupe: ['three'] },
  build: { target: 'es2022' },
  server: { fs: { allow: ['../..'] } }
});
