#!/usr/bin/env node
// Reads the declarations a consumer's own build emits from our types. run.ts
// sees diagnostics only, and a type printed as an import of a package's
// `dist/shared` file raises none.

import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import manifest from './package.json' with { type: 'json' };

const here = import.meta.dirname;

// `typescript` is the repo's own; each `typescript-*` alias is an older leg.
const VERSIONS = Object.keys(manifest.devDependencies).filter((name) =>
  /^typescript(-|$)/.test(name),
);

const SPREADS_CONFIG = 'emit-text/tsconfig.fixture.json';

// Apps without @uirouter/core. They load every package run.ts's coreless registry programs do.
const CORELESS_CONFIGS = [
  'registry-registered',
  'registry-unregistered',
].flatMap((dir) => [
  `coreless/${dir}/tsconfig.fixture.skiplib.json`,
  `coreless/${dir}/tsconfig.fixture.skiplib.nodenext.json`,
]);

// Apps that declare the type of a snapshot's transition, whose programs skip no declaration on their own.
const TRANSITION_CONFIGS = ['runtime', 'coreless'].flatMap((dir) => [
  `registry-transition/${dir}/tsconfig.fixture.json`,
  `registry-transition/${dir}/tsconfig.fixture.nodenext.json`,
]);

/** The declarations `version` emits for a project, by file name. */
function emit(version: string, config: string): Map<string, string> {
  const outDir = mkdtempSync(join(tmpdir(), 'dts-emit-text-'));

  try {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        join(here, 'node_modules', version, 'bin/tsc'),
        '--project',
        join(here, config),
        '--noEmit',
        'false',
        '--emitDeclarationOnly',
        '--skipLibCheck',
        '--rootDir',
        here,
        '--outDir',
        outDir,
      ],
      { encoding: 'utf8' },
    );

    if (status !== 0)
      throw new Error(`${version} ${config}: tsc failed\n${stdout}${stderr}`);

    return new Map(
      globSync('**/*.d.ts', { cwd: outDir }).map((file) => [
        file,
        readFileSync(join(outDir, file), 'utf8'),
      ]),
    );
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

// A path into a package's `dist` is no entry point: the next release may move the file.
function privatePaths(texts: Map<string, string>): string[] {
  if (texts.size === 0) throw new Error('the program emitted nothing');

  return [...texts].flatMap(([file, text]) =>
    [...text.matchAll(/["'][^"']*\/dist\/[^"']*["'][^;\s]*/g)].map(
      ([path]) => `${file}: ${path}`,
    ),
  );
}

function report(version: string, wrong: string[], promise: string): void {
  if (wrong.length === 0) {
    console.log(`✔ ${version} emit-text: ${promise}`);

    return;
  }

  console.error(`✖ ${version} emit-text\n  ${wrong.join('\n  ')}`);
  process.exitCode = 1;
}

const main = (): void => {
  const versions = process.argv.includes('--versions=current')
    ? ['typescript']
    : VERSIONS;

  for (const version of versions) {
    const spreads = emit(version, SPREADS_CONFIG).get('emit-text/spreads.d.ts');

    report(
      version,
      misprints(spreads ?? ''),
      'undeclared data prints as unknown',
    );

    for (const config of [...CORELESS_CONFIGS, ...TRANSITION_CONFIGS])
      report(
        version,
        privatePaths(emit(version, config)),
        `${config} names no file in a package's dist`,
      );
  }
};

if (import.meta.main) main();
