// The specs of vite-prerender.test.ts again, with the prerender script loaded through a Vite build environment.
import { describe } from 'node:test';

describe('with the build-environment loader', async () => {
  // The plugin's own switch between its two loaders: test scaffolding, not an option.
  process.env.UI_ROUTER_SERVER_PRERENDER_LOADER = 'build';

  await import('./vite-prerender.test.ts');
});
