import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { DefaultTheme } from 'vitepress';
import * as v from 'valibot';

import { elementReference } from '../catalog/references.ts';
import type { DocsLine } from './lines.ts';
import { flattenGroups } from './reference-sidebar.ts';

/** The variable that hands a line's build its `LineBuild`, as JSON. */
export const LINE_BUILD = 'WWW_DOCS_LINE';

const LineBuild = v.object({
  line: v.object({
    package: v.string(),
    id: v.string(),
    tag: v.string(),
    router: v.number(),
  }),
  /** The repository checked out at the line's tag, with the package's API reference generated. */
  checkout: v.string(),
  /** The version an install command names for each package. */
  pins: v.record(v.string(), v.string()),
});

/** What one build of a line reads. */
export type LineBuild = v.InferOutput<typeof LineBuild>;

/** The build the environment asks for. */
export function readLineBuild(
  env: Readonly<Record<string, string | undefined>>,
): LineBuild {
  const raw = env[LINE_BUILD];

  if (!raw) throw new Error(`${LINE_BUILD} is unset: run docs-snapshot.ts`);

  return v.parse(LineBuild, JSON.parse(raw));
}

/** The docs site in a checkout. */
export const siteIn = (checkout: string): string =>
  join(checkout, 'www/lit-ui-router.dev');

/** A line's sidebar, by its unversioned links: the package page, then its custom elements page and its reference as the tag generated it. */
export function lineSidebar(
  { package: name }: DocsLine,
  site: string,
): DefaultTheme.SidebarItem[] {
  const file = join(site, 'reference', name, 'typedoc-sidebar.json');

  // SAFETY: typedoc-vitepress-theme emits typedoc-sidebar.json as SidebarItem[]
  const members = JSON.parse(
    readFileSync(file, 'utf8'),
  ) as DefaultTheme.SidebarItem[];

  const elements = elementReference(name);

  return [
    { text: 'Package', items: [{ text: name, link: `/packages/${name}` }] },
    {
      text: 'API',
      items: [
        {
          text: name,
          link: `/reference/${name}/`,
          collapsed: false,
          items: [
            ...(elements ? [{ text: 'Elements', link: elements.link }] : []),
            ...flattenGroups(members),
          ],
        },
      ],
    },
  ];
}
