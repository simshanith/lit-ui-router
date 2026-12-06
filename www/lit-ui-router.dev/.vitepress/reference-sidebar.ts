import type { DefaultTheme } from 'vitepress';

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

// Module nodes carry a link and kind groups don't; a linkless node outside a module is a folder (`router/` in `router/matcher`).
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
