#!/usr/bin/env node
// Writes dist/tokens.css, the panel's colour tokens on :root, from the source the element's :host block is built from,
// and the declaration its export's `types` condition names, so TypeScript resolves the `.css` subpath as it does `.json`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { tokensCss } from '../src/tokens.ts';

const out = (file: string) =>
  fileURLToPath(new URL(`../dist/${file}`, import.meta.url));

const main = () => {
  mkdirSync(out(''), { recursive: true });
  writeFileSync(out('tokens.css'), tokensCss());
  writeFileSync(
    out('tokens.css.d.ts'),
    '// A stylesheet: imported for its custom properties, it exports nothing.\nexport {};\n',
  );
};

if (import.meta.main) main();
