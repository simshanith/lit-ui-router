// The runtime lanes: the specs run on ui-router-runtime's own surface, which ./compat patches core's onto.
import { StateObject } from 'ui-router-runtime';
import { afterAll, expect } from 'vitest';

afterAll(() => {
  expect('parameters' in StateObject.prototype).toBe(false);
});
