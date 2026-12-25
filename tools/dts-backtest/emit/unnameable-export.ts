import { hidden } from './hidden-type.js';

// Checks clean, and fails declaration emit alone: TS4023, `Hidden` cannot be named.
export const value = hidden();
