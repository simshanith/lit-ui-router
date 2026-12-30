/**
 * The earlier name for `lit-ui-router/runtime/types`: the same import, with the same declarations.
 *
 * @experimental
 * @module runtime/tag-map
 */
// Not type-only: lit-analyzer's no-missing-import doesn't follow a type-only re-export to the tags.
import './runtime-types.js';

export type { RuntimeTagMapCheck } from './runtime-types.js';
