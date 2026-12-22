// `catalog:` dependency specifiers. Kept apart from workspace.ts so a caller
// that only reads specs never loads the pnpm workspace SDK.

import { parseCatalogProtocol } from '@pnpm/catalogs.protocol-parser';

/** Catalogs keyed by name; the unnamed catalog is `default`. */
export type Catalogs = Record<string, Record<string, string>>;

/**
 * The catalog a spec names; bare `catalog:` is `default`, per pnpm. undefined
 * for any other protocol.
 */
export function catalogOf(spec: string | undefined): string | undefined {
  return spec === undefined
    ? undefined
    : (parseCatalogProtocol(spec) ?? undefined);
}

/**
 * The range a spec resolves to: the catalog's entry for `name` when the spec is
 * `catalog:`, the spec itself otherwise. undefined when the catalog has none.
 */
export function resolveCatalogSpec(
  spec: string | undefined,
  name: string,
  catalogs: Catalogs,
): string | undefined {
  const catalog = catalogOf(spec);

  return catalog === undefined ? spec : catalogs[catalog]?.[name];
}
