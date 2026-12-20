import { fileURLToPath } from 'node:url';

import { mergeConfig } from 'vite';
import { sampleAppViteConfig } from 'sample-app-shared/tooling/vite.config.shared.js';

const compat = (file: string) =>
  fileURLToPath(new URL(`./src/compat/${file}`, import.meta.url));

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
        { find: /^@uirouter\/core$/, replacement: compat('uirouter-core.ts') },
        { find: /^lit-ui-router$/, replacement: compat('lit-ui-router.ts') },
      ],
    },
  },
);
