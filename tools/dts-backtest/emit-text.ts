#!/usr/bin/env node
// Reads the declarations a consumer's own build emits from our types. run.ts
// sees diagnostics only, and a type printed as an import of a package's
// `dist/shared` file raises none.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import manifest from './package.json' with { type: 'json' };

const here = import.meta.dirname;

// `typescript` is the repo's own; each `typescript-*` alias is an older leg.
const VERSIONS = Object.keys(manifest.devDependencies).filter((name) =>
  /^typescript(-|$)/.test(name),
);

function emit(version: string): string {
  const outDir = mkdtempSync(join(tmpdir(), 'dts-emit-text-'));

  try {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        join(here, 'node_modules', version, 'bin/tsc'),
        '--project',
        join(here, 'emit-text/tsconfig.fixture.json'),
        '--outDir',
        outDir,
      ],
      { encoding: 'utf8' },
    );

    if (status !== 0)
      throw new Error(`${version}: tsc failed\n${stdout}${stderr}`);

    return readFileSync(join(outDir, 'spreads.d.ts'), 'utf8');
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

// One entry per export whose `data` prints as anything but `unknown`.
function misprints(text: string): string[] {
  const exports = text.split(/^export declare const /m).slice(1);

  if (exports.length === 0) throw new Error('the fixture emitted no exports');

  return exports.flatMap((declaration) => {
    const printed = /\bdata\??: (.+?);?$/m.exec(declaration)?.[1] ?? 'nothing';
    const name = declaration.slice(0, declaration.indexOf(':'));

    return printed === 'unknown' ? [] : [`${name}: data: ${printed}`];
  });
}

const main = (): void => {
  const versions = process.argv.includes('--versions=current')
    ? ['typescript']
    : VERSIONS;

  for (const version of versions) {
    const wrong = misprints(emit(version));

    if (wrong.length === 0) {
      console.log(`✔ ${version} emit-text: undeclared data prints as unknown`);
      continue;
    }

    console.error(`✖ ${version} emit-text\n  ${wrong.join('\n  ')}`);
    process.exitCode = 1;
  }
};

if (import.meta.main) main();
