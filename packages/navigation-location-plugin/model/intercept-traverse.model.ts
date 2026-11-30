import { readFileSync } from 'node:fs';

import { check } from 'everystate';

const read = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8');

const checkConfig = (config: string) =>
  check({
    root: 'InterceptTraverse',
    modules: { InterceptTraverse: read('InterceptTraverse.tla') },
    config: read(`${config}.cfg`),
  }).result;

describe('InterceptTraverse model', () => {
  it.each([
    'InterceptTraverse',
    'InFlightRedirect',
    'AppGoInWindow',
    'AdoptInListener',
  ])('%s holds', (config) => {
    expect(checkConfig(config)).toMatchObject({ status: 'ok' });
  });

  it.each([
    ['AdoptFirstCreated', 'HandlerGetsTraversal'],
    ['AdoptUrlSourceSync', 'HandlerGetsTraversal'],
    ['AdoptUrlSourceRule', 'HandlerGetsTraversal'],
    ['NonAtomicRedirect', 'HandlerAfterSettle'],
    ['UnmemoizedRerun', 'HandlerRunsAtMostOnce'],
  ])('%s violates %s', (config, name) => {
    expect(checkConfig(config)).toMatchObject({ status: 'invariant', name });
  });
});
