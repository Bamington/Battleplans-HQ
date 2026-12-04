// Vitest reads this instead of vite.config.ts, so the tests run without the
// app's plugins (Tailwind, the game-art manifest) — none of which a pure
// function in src/lib needs. The first test runner in the monorepo; the
// generator in src/lib/pairings.ts is why.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
