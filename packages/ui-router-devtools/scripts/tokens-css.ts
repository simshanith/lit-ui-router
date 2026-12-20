#!/usr/bin/env node
// Writes dist/tokens.css, the panel's colour tokens on :root, from the source the element's :host block is built from.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { tokensCss } from '../src/tokens.ts';

const main = () => {
  mkdirSync(fileURLToPath(new URL('../dist/', import.meta.url)), {
    recursive: true,
  });
  writeFileSync(
    fileURLToPath(new URL('../dist/tokens.css', import.meta.url)),
    tokensCss(),
  );
};

if (import.meta.main) main();
