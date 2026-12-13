/**
 * The onInvalid plugin: core's `stateService.onInvalid()`. Without it, a
 * target that names no registered state rejects INVALID straight away.
 *
 * @module on-invalid
 */

export { onInvalidPlugin } from './invalid-target.ts';

export type { OnInvalidCallback } from './router.ts';
