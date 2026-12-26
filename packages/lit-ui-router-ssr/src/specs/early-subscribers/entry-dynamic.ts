// The same order with each step a chunk of its own, a task apart.
import type { EarlyApp } from './boot.js';

const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

const load = async (): Promise<EarlyApp> => {
  if (window.earlyPage.hydrateSupport)
    await import('@lit-labs/ssr-client/lit-element-hydrate-support.js');

  await import('../../register.js');
  await nextTask();
  await import('./app-nav.js');
  await nextTask();
  const { boot } = await import('./boot.js');

  return boot(await import('./fixture.js'), await import('../../client.js'));
};

window.earlyPage.app = load();
