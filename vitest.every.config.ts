import { defineConfig } from 'vitest/config';

/** `npm run test:every`: builds and walks all designs, which takes minutes. */
export default defineConfig({ test: { include: ['tests/every/*.test.ts'], maxWorkers: 8 } });
