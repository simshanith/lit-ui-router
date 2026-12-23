// The specs of vite-build.spec.ts again, with the prerender script loaded through a Vite build environment.
import { afterAll } from 'vitest';

// `ui-router-server/vite`'s own switch between its two loaders: test scaffolding, not an option.
process.env.UI_ROUTER_SERVER_PRERENDER_LOADER = 'build';

afterAll(() => {
  delete process.env.UI_ROUTER_SERVER_PRERENDER_LOADER;
});

await import('./vite-build.spec.ts');
