import { fileURLToPath } from 'node:url';

/** The `typescript` tsc, whose content mapper protocol arrived in 7.1. */
export const tsc: string = fileURLToPath(
  new URL('bin/tsc', import.meta.resolve('typescript/package.json')),
);
