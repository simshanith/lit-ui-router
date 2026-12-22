import type { PathNode, ViewConfig, _ViewDeclaration } from '@uirouter/core';

/**
 * Internal counter for generating unique view config IDs.
 * @internal
 */
let viewConfigIdCounter = 0;

/**
 * The view config {@link UIRouterLit} builds for each lit view declaration,
 * implementing `@uirouter/core`'s `ViewConfig`.
 *
 * `<ui-view>` renders a view only when its config is a `LitViewConfig`; a
 * renderer that draws lit views outside `<ui-view>` makes the same
 * `instanceof` check before it reads `viewDecl`.
 *
 * @category core
 */
export class LitViewConfig implements ViewConfig {
  /** Unique identifier for this view config */
  $id: number = viewConfigIdCounter++;
  /** Whether the view configuration has been loaded */
  loaded = true;

  /**
   * Create a new LitViewConfig.
   * @param path - The path nodes for this view
   * @param viewDecl - The view declaration
   */
  constructor(
    public path: PathNode[],
    public viewDecl: _ViewDeclaration,
  ) {}

  /**
   * Load the view configuration.
   * @returns A promise that resolves to this view config
   */
  load(): Promise<this> {
    return Promise.resolve(this);
  }
}
