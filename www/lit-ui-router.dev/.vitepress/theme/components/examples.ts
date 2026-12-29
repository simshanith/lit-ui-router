// The manifest lives with the examples it describes; build-embeds.ts and
// vite.config.ts derive from the same one. Re-exported here so doc components
// keep importing their embed data from the theme.
import {
  EXAMPLES,
  type DevtoolsExampleName,
  type ExampleName,
} from 'examples/embeds';

export { EXAMPLES, type DevtoolsExampleName, type ExampleName };

/** `default`, which is also omitting it, shows both panes only when wide. */
export type StackBlitzView = 'default' | 'editor' | 'preview';

/** Which copy of the examples a page embeds and links. */
export interface ExampleCopy {
  /** The git ref of the source. */
  ref: string;
  /** The base the built examples sit under. */
  base: string;
}

const MAIN: ExampleCopy = { ref: 'main', base: '/' };

const sourcePath = (name: ExampleName, { ref }: ExampleCopy): string =>
  `simshanith/lit-ui-router/tree/${ref}/examples/${name}`;

const stackblitzUrl = (name: ExampleName, copy: ExampleCopy): URL =>
  new URL(`https://stackblitz.com/github/${sourcePath(name, copy)}`);

export function githubTreeSrc(name: ExampleName, copy = MAIN): string {
  return `https://github.com/${sourcePath(name, copy)}`;
}

/** The page of a built example; `devtools` adds the `?devtools` that mounts its `ui-router-devtools` panel. */
export function staticSrc(
  name: DevtoolsExampleName,
  options?: { devtools?: boolean; copy?: ExampleCopy },
): string;
export function staticSrc(
  name: ExampleName,
  options?: { devtools?: false; copy?: ExampleCopy },
): string;
export function staticSrc(
  name: ExampleName,
  {
    devtools = false,
    copy = MAIN,
  }: { devtools?: boolean; copy?: ExampleCopy } = {},
): string {
  return `${copy.base}examples/${name}/${devtools ? '?devtools' : ''}`;
}

export function stackblitzEmbedSrc(
  name: ExampleName,
  file: string = EXAMPLES[name].file,
  view?: StackBlitzView,
  copy = MAIN,
): string {
  const url = stackblitzUrl(name, copy);
  url.searchParams.set('embed', '1');
  url.searchParams.set('file', file);

  if (view) url.searchParams.set('view', view);

  return url.toString();
}

export function stackblitzOpenSrc(
  name: ExampleName,
  file: string = EXAMPLES[name].file,
  copy = MAIN,
): string {
  const url = stackblitzUrl(name, copy);
  url.searchParams.set('file', file);

  return url.toString();
}
