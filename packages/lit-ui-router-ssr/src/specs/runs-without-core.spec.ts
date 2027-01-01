// Proves that nothing a runtime render runs asks for `@uirouter/core`, which is installed here; not what a package manager installs.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { element, parseMarkup, text } from '@tools/lit-test-env/ssr-tree.ts';
import { describe, expect, it } from 'vitest';

const packageDir = path.resolve(import.meta.dirname, '../..');

const fixtures = path.join(import.meta.dirname, 'runs-without-core');

// `--import` awaits the shim; its graph has a top-level await, which a sibling static import would not wait for.
const DOM_SHIM = '@lit-labs/ssr/lib/install-global-dom-shim.js';

const blockCore = pathToFileURL(path.join(fixtures, 'block-core.ts')).href;

/** What a node child printed, with core blocked. */
const runBlocked = (condition: string, ...args: string[]): string => {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      `--conditions=${condition}`,
      `--import=${blockCore}`,
      `--import=${DOM_SHIM}`,
      ...args,
    ],
    { cwd: packageDir, encoding: 'utf8' },
  );

  expect(status, stderr).toBe(0);

  return stdout;
};

/** What render.ts prints. */
interface Rendered {
  built: string;
  pages: Record<string, string>;
  coreRequests: string[];
}

describe.each([
  ['production', 'dist/index.js'],
  ['development', 'dist/development/index.js'],
])('with @uirouter/core blocked, the %s build', (condition, entry) => {
  it('renders a ui-router-runtime app', () => {
    // SAFETY: render.ts prints this shape.
    const { built, pages, coreRequests } = JSON.parse(
      runBlocked(condition, path.join(fixtures, 'render.ts')),
    ) as Rendered;

    expect(built).toBe(pathToFileURL(path.join(packageDir, entry)).href);
    expect(coreRequests).toEqual([]);
    expect(Object.keys(pages)).toEqual([
      'renderToString',
      'prerender',
      'definePrerender',
    ]);

    for (const markup of Object.values(pages))
      expect(text(element(parseMarkup(markup), 'p')).trim()).toBe(
        'sheet 7B solar',
      );
  });

  it('fails to load ui-router-server/location, which needs core', () => {
    const script = `
      const { coreRequests } = await import('${blockCore}');
      const message = await import('ui-router-server/location').then(
        () => 'loaded',
        (error) => error.message,
      );
      console.log(JSON.stringify({ message, requests: coreRequests.length }));`;

    expect(
      JSON.parse(
        runBlocked(condition, '--input-type=module', '--eval', script),
      ),
    ).toEqual({ message: 'blocked @uirouter/core', requests: 1 });
  });
});
