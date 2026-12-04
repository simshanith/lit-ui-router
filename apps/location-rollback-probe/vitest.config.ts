import { defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import { playwright } from '@vitest/browser-playwright';

const cacheKey = process.env.VITEST_BROWSER_API_PORT ?? 'default';

export default defineConfig({
  cacheDir: `node_modules/.vite-${cacheKey}`,
  test: {
    // github-actions precedes the failure banner; hanging-process logs open handles in CI
    reporters: [
      ...(process.env.GITHUB_ACTIONS === 'true'
        ? [new GithubActionsReporter({ jobSummary: { enabled: false } })]
        : []),
      'default',
      ...(process.env.CI ? (['hanging-process'] as const) : []),
    ],
    globals: true,
    include: ['src/specs/**/*.spec.ts'],
    api: process.env.VITEST_BROWSER_API_PORT
      ? { port: Number(process.env.VITEST_BROWSER_API_PORT) }
      : undefined,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({}),
      instances: [
        { name: 'chrome', browser: 'chromium' },
        { name: 'firefox', browser: 'firefox' },
        { name: 'safari', browser: 'webkit' },
      ],
    },
  },
});
