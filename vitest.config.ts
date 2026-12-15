import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Load the same `graphql` build as production. Vite would pick its development build for our code
  // but not for Yoga, and errors from one copy are not recognised by the other.
  ssr: { resolve: { conditions: ['module-sync', 'node', 'default'] } },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Integration tests share one database, so files must not run side by side.
    fileParallelism: false,
  },
});
