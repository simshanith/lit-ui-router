import { fileURLToPath } from 'node:url';

import { mergeConfig } from 'vite';
import { sampleAppViteConfig } from 'sample-app-shared/tooling/vite.config.shared.js';

const uirouterCore = fileURLToPath(
  new URL('./src/compat/uirouter-core.ts', import.meta.url),
);

export default mergeConfig(
  sampleAppViteConfig({
    configUrl: import.meta.url,
    serverPort: 5177,
    previewPort: 4177,
  }),
  {
    // Every importer, the workspace packages' dist included, gets the runtime in place of core.
    resolve: {
      alias: [
        { find: /^@uirouter\/core$/, replacement: uirouterCore },
        { find: /^lit-ui-router$/, replacement: 'lit-ui-router/runtime' },
      ],
    },
  },
);
