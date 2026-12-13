import type { DefaultTheme } from 'vitepress';

import { isPackageName, packagePagePath } from '../catalog/packages.ts';

/**
 * The companion references are small, and their kind categories (Classes,
 * Interfaces, …) are generic — unlike the flagship's semantic categories
 * (Core, Components, …). Flatten them into a single member list under the
 * package-name node; the grouped listing still lives on the reference's
 * index page and the kind-index pages stay reachable by URL.
 */
export function flattenGroups(
  items: DefaultTheme.SidebarItem[],
): DefaultTheme.SidebarItem[] {
  return items.flatMap((item) => (item.items ? item.items : [item]));
}

// Module nodes carry a link and kind groups don't; a linkless node outside a module is a folder (`strategies/` in `strategies/simulate`).
const liftModules = (
  nodes: DefaultTheme.SidebarItem[],
  prefix = '',
): DefaultTheme.SidebarItem[] =>
  nodes.flatMap((node) => {
    if (node.link === undefined) {
      return liftModules(node.items ?? [], `${prefix}${node.text}/`);
    }

    const text = `${prefix}${node.text}`;
    const children = node.items ?? [];
    const groups = children.filter((child) => child.link === undefined);
    const submodules = children.filter((child) => child.link !== undefined);

    return [
      { ...node, text, items: node.items && groups },
      ...liftModules(submodules, `${text}/`),
    ];
  });

/**
 * Multi-entry packages emit one typedoc module per subpath export, so the
 * module level is the import surface — keep it, retitle each module to its
 * import specifier, and flatten only the kind groups within.
 */
export function entrySidebar(
  pkg: string,
  modules: DefaultTheme.SidebarItem[],
): DefaultTheme.SidebarItem[] {
  return (
    liftModules(modules)
      .map((module) => ({
        ...module,
        text: module.text === 'index' ? pkg : `${pkg}/${module.text}`,
        collapsed: true,
        items: module.items && flattenGroups(module.items),
      }))
      // root module first; stable sort keeps the subpaths in typedoc order
      .sort((a, b) => Number(b.text === pkg) - Number(a.text === pkg))
  );
}

/** The sidebar key of a reference link: VitePress matches a page's path against it, so it ends at the folder. */
const referencePath = (link: string): string =>
  link.endsWith('/') ? link : `${link}/`;

/** A package reference's own sidebar: the way back to its package page and the reference index, then its pages and generated members. */
function referenceSidebar(
  entry: DefaultTheme.SidebarItem,
  members: DefaultTheme.SidebarItem[],
): DefaultTheme.SidebarItem[] {
  const name = entry.text ?? '';

  if (!isPackageName(name))
    throw new Error(`No catalog package is named ${name}`);

  return [
    { text: 'Package', items: [{ text: name, link: packagePagePath(name) }] },
    {
      text: 'API',
      items: [
        { text: 'Overview', link: '/reference/', docFooterText: 'API' },
        {
          ...entry,
          collapsed: false,
          items: [...(entry.items ?? []), ...members],
        },
      ],
    },
  ];
}

/** VitePress's sidebar by path, each value an item list. */
export type SidebarByPath = Record<string, DefaultTheme.SidebarItem[]>;

/**
 * VitePress renders the whole sidebar into every page, so the generated
 * members stay out of the catalog sidebar: each reference the catalog links
 * gets a sidebar of its own, keyed by its path, and the catalog sidebar under
 * `/` keeps the reference as a single link.
 */
export function sidebarByPath(
  catalog: DefaultTheme.SidebarItem[],
  references: Readonly<Record<string, DefaultTheme.SidebarItem[]>>,
): SidebarByPath {
  const sidebars = new Map<string, DefaultTheme.SidebarItem[]>();

  const withoutMembers = (
    entries: DefaultTheme.SidebarItem[],
  ): DefaultTheme.SidebarItem[] =>
    entries.map((entry) => {
      const members = entry.link ? references[entry.link] : undefined;

      if (entry.link && members) {
        sidebars.set(
          referencePath(entry.link),
          referenceSidebar(entry, members),
        );

        return { text: entry.text, link: entry.link };
      }

      return entry.items
        ? { ...entry, items: withoutMembers(entry.items) }
        : entry;
    });

  return Object.fromEntries([['/', withoutMembers(catalog)], ...sidebars]);
}
