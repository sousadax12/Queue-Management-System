import { defineConfig } from 'vitest/config';

// Run through `pnpm test:emulator` (firebase emulators:exec sets the emulator host variables).
export default defineConfig({
  test: {
    include: ['test/emulator/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
