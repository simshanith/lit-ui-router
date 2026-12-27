/**
 * The in-memory location plugin: url state held in the router, for a
 * headless or server-side router with no browser location.
 *
 * @module location/memory
 */

export { memoryLocationPlugin } from './memory-location.ts';

export type { MemoryLocationOptions } from './memory-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
