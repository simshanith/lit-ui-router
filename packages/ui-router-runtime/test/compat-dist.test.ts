import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { bundleEntry, bundlers, PRODUCTION_DEFINE } from '@tools/bundle-probe';

import type * as Runtime from '../dist/index.js';

// What ./compat ships: each dist build's compat file patches that build's classes, and bundlers keep the patch (package.json sideEffects).

const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

/** Where ./compat adds members: a label, how to reach the object in a build, and the members. */
const PATCHED: readonly (readonly [
  label: string,
  pick: (runtime: typeof Runtime) => object,
  members: readonly string[],
])[] = [
  ['TargetState', (runtime) => runtime.TargetState, ['isDef']],
  ['Rejection', (runtime) => runtime.Rejection, ['isRejectionPromise']],
  [
    'StateObject.prototype',
    (runtime) => runtime.StateObject.prototype,
    ['parameters', 'parameter'],
  ],
  [
    'Transition.prototype',
    (runtime) => runtime.Transition.prototype,
    [
      'is',
      'paramsChanged',
      'dynamic',
      'originalTransition',
      'entering',
      'exiting',
      'retained',
      'toString',
    ],
  ],
  [
    'TargetState.prototype',
    (runtime) => runtime.TargetState.prototype,
    ['toString'],
  ],
  ['Param.prototype', (runtime) => runtime.Param.prototype, ['toString']],
  [
    'StateService.prototype',
    (runtime) => runtime.StateService.prototype,
    ['onInvalid', '_handleInvalid'],
  ],
  [
    'Queue.prototype',
    (runtime) =>
      // SAFETY: a class instance's prototype is an object.
      Object.getPrototypeOf(
        new runtime.UIRouter().globals.transitionHistory,
      ) as object,
    ['dequeue', 'size', 'remove', 'peekHead'],
  ],
];

for (const build of ['', 'development/']) {
  describe(`./compat (dist/${build})`, () => {
    it("patches that build's classes", async () => {
      // SAFETY: both builds emit from the same source, so their exports match.
      const runtime = (await import(
        path.join(distDir, build, 'index.js')
      )) as typeof Runtime;

      // Every class already has a toString; the rest are absent until compat loads.
      for (const [label, pick, members] of PATCHED)
        for (const member of members)
          if (member !== 'toString')
            assert.equal(member in pick(runtime), false, `${label}.${member}`);

      await import(path.join(distDir, build, 'compat.js'));

      for (const [label, pick, members] of PATCHED)
        for (const member of members)
          assert.ok(Object.hasOwn(pick(runtime), member), `${label}.${member}`);

      assert.match(String(runtime.Rejection.invalid('x')), /, detail: x\)$/);
    });

    it("installs url rules and lazy load with the memory location, once across that build's entries", async () => {
      // SAFETY: both builds emit from the same source, so their exports match.
      const runtime = (await import(
        path.join(distDir, build, 'index.js')
      )) as typeof Runtime;

      // SAFETY: as above.
      const compat = (await import(
        path.join(distDir, build, 'compat.js')
      )) as typeof import('../dist/compat.js');

      // SAFETY: as above.
      const urlRules = (await import(
        path.join(distDir, build, 'url-rules.js')
      )) as typeof import('../dist/url-rules.js');

      // SAFETY: as above.
      const lazyLoad = (await import(
        path.join(distDir, build, 'lazy-load.js')
      )) as typeof import('../dist/lazy-load.js');

      const router = new runtime.UIRouter();
      router.plugin(compat.memoryLocationPlugin);
      router.stateRegistry.register({ name: 'home', url: '/home' });
      router.stateRegistry.register({ name: 'lazy.**' });
      const installed = router.getPlugin('runtime.urlRules');
      const lazy = router.getPlugin('runtime.lazyLoad');

      assert.equal(router.stateService.href('home'), '#/home');
      assert.equal(router.plugin(urlRules.urlRulesPlugin), installed);
      assert.ok(lazy);
      assert.equal(router.plugin(lazyLoad.lazyLoadPlugin), lazy);
      router.dispose();
    });

    it('keeps evict listeners when compat evaluates twice', async () => {
      // SAFETY: both builds emit from the same source, so their exports match.
      const runtime = (await import(
        path.join(distDir, build, 'index.js')
      )) as typeof Runtime;

      const queue = new runtime.UIRouter().globals.transitionHistory;
      const evicted: unknown[] = [];
      queue.onEvict((item) => evicted.push(item));

      await import(`${path.join(distDir, build, 'compat.js')}?twice`);

      // SAFETY: the queue only stores and evicts what it is given.
      const items = ['a', 'b'] as never[];

      for (const item of items) queue.enqueue(item);

      assert.deepEqual(evicted, ['a']);
    });
  });
}

const probeDir = mkdtempSync(path.join(tmpdir(), 'ui-router-runtime-compat-'));

after(() => rmSync(probeDir, { recursive: true, force: true }));

for (const bundler of bundlers) {
  it(`keeps the compat patch in a ${bundler} bundle`, async () => {
    const file = path.join(probeDir, `${bundler}.ts`);

    writeFileSync(
      file,
      [
        `import ${JSON.stringify(path.join(distDir, 'compat.js'))};`,
        `export { UIRouter } from ${JSON.stringify(path.join(distDir, 'index.js'))};`,
      ].join('\n'),
    );

    const { entry } = await bundleEntry(file, bundler, {
      minify: true,
      define: PRODUCTION_DEFINE,
    });

    for (const member of PATCHED.flatMap(([, , members]) => members))
      assert.ok(entry.code.includes(member), member);
  });
}
