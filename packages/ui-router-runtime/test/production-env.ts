// node --import hook for the test scripts: in a `*.production.test.ts` process, every
// workspace source module reads `import.meta.env?.DEV` as false and
// `import.meta.env?.ERROR_CODES` as set, as dist/ (production) defines them, so specs
// reach the short-code branches, the shared matcher's included. The swap keeps each line's length,
// as V8 coverage maps offsets in the loaded text onto the file on disk.
import { registerHooks } from 'node:module';

const DEV_READ = 'import.meta.env?.DEV';

const PRODUCTION_READ = 'false'.padEnd(DEV_READ.length);

const ERROR_CODES_READ = 'import.meta.env?.ERROR_CODES';

const ERROR_CODES_SET = "'true'".padEnd(ERROR_CODES_READ.length);

if (process.argv.some((arg) => arg.endsWith('.production.test.ts')))
  registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);

      if (
        !url.endsWith('.ts') ||
        url.includes('/node_modules/') ||
        loaded.source === undefined
      )
        return loaded;

      // SAFETY: node's default load reads files as bytes; decode() throws on anything else
      const text = new TextDecoder().decode(loaded.source as Uint8Array);

      return {
        ...loaded,
        source: text
          .replaceAll(DEV_READ, PRODUCTION_READ)
          .replaceAll(ERROR_CODES_READ, ERROR_CODES_SET),
      };
    },
  });
