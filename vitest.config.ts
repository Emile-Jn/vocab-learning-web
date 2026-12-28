import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        test: {
          name: 'client',
          environment: 'jsdom',
          include: ['src/{client,shared}/**/*.test.{ts,tsx}'],
          setupFiles: ['src/client/test-setup.ts'],
          css: { include: /themes\.css/ }, // Read by the contrast test. Other styles stay empty.
          restoreMocks: true,
          unstubGlobals: true,
        },
      },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              bindings: {
                BETTER_AUTH_SECRET: 'test-only-secret-that-is-long-enough-0123456789',
                GITHUB_CLIENT_ID: 'github-test-id',
                GITHUB_CLIENT_SECRET: 'github-test-secret',
                GOOGLE_CLIENT_ID: '',
                GOOGLE_CLIENT_SECRET: '',
                DEV_LOGIN: 'true',
                TEST_MIGRATIONS: await readD1Migrations('./migrations'),
              },
            },
          })),
        ],
        test: { name: 'worker', include: ['test/**/*.test.ts'], setupFiles: ['test/setup.ts'] },
      },
    ],
  },
});
