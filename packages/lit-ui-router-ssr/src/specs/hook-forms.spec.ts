// Every html-returning hook crossed with every form it may return: a form has one outcome, whichever hook returns it.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  element,
  elements,
  hasAttribute,
  outline,
  parseMarkup,
} from '@tools/lit-test-env/ssr-tree.ts';
import type { DocumentFragment } from '@tools/lit-test-env/ssr-tree.ts';
import { UIRouterLit } from 'lit-ui-router/pure';
import { createServerRouter } from 'ui-router-server';
import { installServerLocation } from 'ui-router-server/location';
import { build } from 'vite';
import type { Plugin } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

import { signatureAttribute } from '../signature.js';
import { definePrerender, serverRouterPlugin } from '../vite.js';
import type { PrerenderScriptOptions } from '../vite.js';
import { formOptions } from './vite-build/form-hooks.js';
import type { FormHook } from './vite-build/form-hooks.js';
import { forms } from './vite-build/forms.js';
import { mounts } from './vite-build/routes.js';

type Form = keyof typeof forms;

interface HookCase {
  hook: FormHook;
  /** The hook as an error names it. */
  label: string;
  file: string;
}

const HOOKS: HookCase[] = [
  { hook: 'template', label: 'prerender: `template`', file: 'index.html' },
  {
    hook: 'renderShell',
    label: 'prerender: `renderShell`',
    file: 'index.html',
  },
  { hook: '404 document', label: 'prerender: `template`', file: '404.html' },
  { hook: 'head', label: 'definePrerender: `head`', file: 'index.html' },
  { hook: 'document', label: 'prerender: `document`', file: 'index.html' },
];

const root = path.join(import.meta.dirname, 'vite-build');

/** Runs a definePrerender entry, as the build's worker does, and returns the page. */
const viaEntry = async (
  { hook, file }: HookCase,
  form: Form,
  base = '/',
  overrides: Partial<PrerenderScriptOptions> = {},
): Promise<string> => {
  const files = new Map<string, string>();
  const router = installServerLocation(new UIRouterLit(), { baseHref: base });

  for (const { name, url } of mounts['/'].routes)
    router.stateRegistry.register({ name, url });
  router.urlService.rules.otherwise({ state: 'notFound' });

  await definePrerender(() => ({
    mounts,
    router,
    paths: ['/'],
    ...formOptions(hook, forms[form]),
    ...overrides,
  }))({
    outDir: '',
    base,
    shellHtml: await readFile(path.join(root, 'index.html'), 'utf8'),
    write: (name, text) => void files.set(name.replace(/^\//, ''), text),
  });

  return files.get(file)!;
};

const outDirs: string[] = [];

afterAll(() =>
  Promise.all(outDirs.map((dir) => rm(dir, { recursive: true, force: true }))),
);

/** Names the hook and the form to `prerender-form.ts`. */
const cell = (hook: FormHook, form: Form): Plugin => {
  const resolved = '\0virtual:cell';

  return {
    name: 'fixture-cell',
    resolveId: (id) => (id === 'virtual:cell' ? resolved : undefined),
    load: (id) =>
      id === resolved
        ? `export const hook = ${JSON.stringify(hook)}; export const form = ${JSON.stringify(form)};`
        : undefined,
  };
};

/** The page a real `vite build` writes, or the error the prerender script failed with. */
const viaBuild = async (
  { hook, file }: HookCase,
  form: Form,
): Promise<string> => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'lit-ui-router-ssr-forms-'));
  outDirs.push(outDir);

  try {
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
      plugins: [
        cell(hook, form),
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: './prerender-form.ts',
        }),
      ],
    });
  } catch (error) {
    // SAFETY: `vite build` rejects with an `Error`, whose cause is the script's own.
    throw (error as Error).cause;
  }

  return readFile(path.join(outDir, file), 'utf8');
};

/** Settles a page and checks it. */
type Outcome = (page: Promise<string>, hook: HookCase) => Promise<void>;

const parsed = async (page: Promise<string>): Promise<DocumentFragment> => {
  const tree = parseMarkup(await page);

  // A string body is written as it is, never drawn by lit.
  expect(
    elements(tree, 'script').some((script) =>
      hasAttribute(script, signatureAttribute),
    ),
  ).toBe(false);

  return tree;
};

/** The page holds one `tag` with the text, which a second escape would have changed. */
const written =
  (tag: string): Outcome =>
  async (page) => {
    const tree = await parsed(page);

    expect(elements(tree, tag)).toHaveLength(1);
    expect(outline(element(tree, tag)).join('')).toBe('a & <b>');
  };

/** The page holds the `Suspense` fallback, not its content. */
const fallback: Outcome = async (page) => {
  expect(elements(await parsed(page), 'p').map(outline)).toEqual([['loading']]);
};

/** The run fails with an error that names the hook, the page and its file, over the reason. */
const refused =
  (what: string, reason: string): Outcome =>
  async (page, { label, file }) => {
    // The 404 document's path is a probe.
    const at = file === '404.html' ? '/__ui-router-server-probe__' : '/';

    await expect(page).rejects.toMatchObject({
      message: `${label} returned ${what} for '${at}' (${file}): ${reason}`,
      cause: { message: reason },
    });
  };

const unresolved = refused(
  'unresolved content',
  'lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`; resolve it before returning it',
);

const NO_HTML =
  'lit-ui-router-ssr: a `hono/jsx/dom` element has no html to write; return an element from `hono/jsx`, or a string';

const noHtml = refused('a `hono/jsx/dom` element', NO_HTML);

const holdsNoHtml = refused(
  'an array that holds a `hono/jsx/dom` element',
  NO_HTML,
);

const FOREIGN =
  'lit-ui-router-ssr: an object with the fields of a `hono/jsx` element but not both of its `toString` and `toStringToBuffer` methods may hold unescaped text; return an element from `hono/jsx`, or a string';

const foreign = refused(
  'an object that looks like a `hono/jsx` element',
  FOREIGN,
);

const holdsForeign = refused(
  'an array that holds an object that looks like a `hono/jsx` element',
  FOREIGN,
);

const unjoined = refused(
  'an array that holds hono html',
  'lit-ui-router-ssr: an array of elements or `html` results is not joined; return one element, fragment or `html` result around the items, none of them a lit template',
);

const unawaited = refused(
  'an array that holds a promise',
  'lit-ui-router-ssr: a promise in an array is not awaited; await each item before you return the array',
);

const unread = refused(
  'a web `ReadableStream`',
  'lit-ui-router-ssr: a web `ReadableStream` is not read; return an element or an awaited string',
);

const ownError: Outcome = async (page) => {
  await expect(page).rejects.toMatchObject({ message: 'no copy' });
};

const OUTCOMES = {
  'a primitive string': written('p'),
  'an html result': written('p'),
  'a promised html result': written('p'),
  'raw(…)': written('p'),
  'a JSX element': written('p'),
  'a promised JSX element': written('p'),
  'a JSX fragment': written('p'),
  'a function component': written('p'),
  'an async function component': written('p'),
  'an element around an async component': written('p'),
  'an element around a promise': written('p'),
  'html around an element': written('p'),
  'a <title> element': written('title'),

  'html around a Suspense': unresolved,
  'a Suspense': unresolved,
  'an element holding a Suspense': unresolved,
  'an element around an unresolved promise': unresolved,
  'hono/css in html': unresolved,
  'hono/css in an element': unresolved,
  'a <title> in an async component': unresolved,

  'raw(…) around an unresolved result': fallback,
  'an element around an awaited unresolved result': fallback,

  'a hono/jsx/dom element': noHtml,
  'a promised hono/jsx/dom element': noHtml,

  'a look-alike of an element': foreign,
  'a spread copy of an element': foreign,
  'an array of look-alikes': holdsForeign,
  'an array of an element and a look-alike': holdsForeign,
  'an array of an element and a hono/jsx/dom element': holdsNoHtml,

  'an array of elements': unjoined,
  'an array of html results': unjoined,
  'an array of an element and a lit template': unjoined,
  'an array of hono/jsx/dom elements': holdsNoHtml,
  'an element deep in an array': unjoined,
  'a promised array of elements': unjoined,
  'an array of promised elements': unawaited,
  'an array of promised lit templates': unawaited,
  'an array of an element and a promise': unawaited,
  'a stream': unread,

  'a component that throws': ownError,
} satisfies Record<Form, Outcome>;

// SAFETY: the keys of an object literal, which `Object.keys` types as strings.
describe.each(Object.keys(forms) as Form[])('%s', (form) => {
  it.each(HOOKS)('from $hook', async (hook) => {
    await OUTCOMES[form](viaEntry(hook, form), hook);
  });

  it('from head, in a vite build', async () => {
    const hook = HOOKS.find(({ hook: name }) => name === 'head')!;

    await OUTCOMES[form](viaBuild(hook, form), hook);
  });
});

describe('under a base the listed paths include', () => {
  it.each(HOOKS.filter(({ file }) => file !== '404.html'))(
    'names the page of $hook without the base',
    async (hook) => {
      const page = viaEntry(hook, 'a Suspense', '/solar/', {
        paths: ['/solar/about'],
        pathsIncludeBase: true,
      });

      await expect(page).rejects.toThrow(
        `${hook.label} returned unresolved content for '/about' (about/index.html): `,
      );
    },
  );
});
