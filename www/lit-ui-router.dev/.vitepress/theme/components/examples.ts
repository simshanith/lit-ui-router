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

const REPO_TREE =
  'https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples';

const GITHUB_TREE =
  'https://github.com/simshanith/lit-ui-router/tree/main/examples';

export function githubTreeSrc(name: ExampleName): string {
  return `${GITHUB_TREE}/${name}`;
}

/** The page of a built example; `devtools` adds the `?devtools` that mounts its `ui-router-devtools` panel. */
export function staticSrc(
  name: DevtoolsExampleName,
  options?: { devtools?: boolean },
): string;
export function staticSrc(
  name: ExampleName,
  options?: { devtools?: false },
): string;
export function staticSrc(
  name: ExampleName,
  { devtools = false }: { devtools?: boolean } = {},
): string {
  return `/examples/${name}/${devtools ? '?devtools' : ''}`;
}

export function stackblitzEmbedSrc(
  name: ExampleName,
  file: string = EXAMPLES[name].file,
  view?: StackBlitzView,
): string {
  const url = new URL(`${REPO_TREE}/${name}`);
  url.searchParams.set('embed', '1');
  url.searchParams.set('file', file);

  if (view) url.searchParams.set('view', view);

  return url.toString();
}

export function stackblitzOpenSrc(
  name: ExampleName,
  file: string = EXAMPLES[name].file,
): string {
  const url = new URL(`${REPO_TREE}/${name}`);
  url.searchParams.set('file', file);

  return url.toString();
}
