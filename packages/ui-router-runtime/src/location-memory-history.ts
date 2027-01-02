/**
 * The memory location plugin with a history: an entry list with an index
 * that pushes, replaces, moves back and forward, saves and restores, for an
 * app whose host keeps no session history.
 *
 * @experimental
 * @module location/memory-history
 */

export {
  memoryHistoryLocationPlugin,
  MemoryHistoryLocationService,
} from './memory-history-location.ts';

export type {
  MemoryHistory,
  MemoryHistoryEntry,
  MemoryHistoryLocation,
  MemoryHistoryLocationOptions,
} from './memory-history-location.ts';

export type { MemoryLocationOptions } from './memory-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
