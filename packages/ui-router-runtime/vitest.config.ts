import { defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import { playwright } from '@vitest/browser-playwright';

// Key caches by the API port so concurrent turbo tasks never share a Vite dep-optimizer dir.
const cacheKey = process.env.VITEST_BROWSER_API_PORT ?? 'default';

// The node suites run under node --test; vitest runs only the specs that need a real Navigation API.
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
    include: ['test/browser/**/*.spec.ts'],
    // Files run in sibling iframes, and history.back() walks the joint session history, so one file's Back can traverse another's iframe.
    fileParallelism: false,
    api: process.env.VITEST_BROWSER_API_PORT
      ? { port: Number(process.env.VITEST_BROWSER_API_PORT) }
      : undefined,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({}),
      instances: [
        { name: 'chrome', browser: 'chromium', headless: true },
        { name: 'firefox', browser: 'firefox', headless: true },
        { name: 'safari', browser: 'webkit', headless: true },
      ],
    },
  },
});
