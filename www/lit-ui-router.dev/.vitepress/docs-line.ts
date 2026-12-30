// Shared by a line's config and its theme: no node, DOM or vitepress imports.
import { type DocsLine, exitBase, locate, pageAt } from './lines.ts';
import { surfaceOf } from './surfaces.ts';
import { BUNDLED_MANIFEST, type VersionManifest } from './versions.ts';

/** Whether a path is one of the line's own pages. */
export function onLine(
  line: DocsLine,
  path: string,
  manifest: VersionManifest = BUNDLED_MANIFEST,
): boolean {
  const place = locate(manifest, path);

  return (
    !place.siteLine &&
    place.package === line.package &&
    place.packageLine === line.id
  );
}

/** A root path as a line's page links it: the package's own pages stay on the line, and every other page is read at `exitBase`. */
export function lineHref(
  line: DocsLine,
  href: string,
  manifest: VersionManifest = BUNDLED_MANIFEST,
): string {
  const [, path = '', rest = ''] = /^(\/(?!\/)[^?#]*)(.*)$/s.exec(href) ?? [];

  if (!path) return href;

  const place = locate(manifest, path);

  if (place.unversioned || place.siteLine || place.packageLine) return href;

  const own = pageAt(place, {
    kind: 'package',
    package: line.package,
    line: line.id,
  });

  if (own) return `${own}${rest}`;

  const { id, renderer } = surfaceOf(path);

  // The worker's mounts and the changelogs have one live copy; the built examples have one per site-wide version.
  if (renderer === 'worker' || (renderer === 'static' && id !== 'examples'))
    return href;

  return `${exitBase(line, manifest)}${path.slice(1)}${rest}`;
}

/** A nav or sidebar entry, as far as its links go. */
interface Linked {
  link?: string;
  items?: Linked[];
}

/** A nav or a sidebar with its links as the line's pages link them. */
export const lineItems = <Item extends Linked>(
  line: DocsLine,
  items: readonly Item[],
): Item[] =>
  items.map((item) => ({
    ...item,
    ...(item.link !== undefined && { link: lineHref(line, item.link) }),
    ...(item.items && { items: lineItems(line, item.items) }),
  }));
