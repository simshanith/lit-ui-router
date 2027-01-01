import type { UrlConfigRouter } from './url-config.ts';

const compiledUrl = (router: UrlConfigRouter): string | undefined => {
  // The root state ('') always exists; its url never reaches a child's regexp.
  const state = router.stateRegistry
    .get()
    .find(({ name, url }) => name !== '' && url);

  if (state) return `state '${state.name}'`;

  const rule = router.urlService?.rules
    ?.rules()
    .find(({ type }) => type === 'URLMATCHER');

  return rule ? 'a url rule' : undefined;
};

/** Throws, in `where`'s name, once a url has compiled, which a url config could no longer reach. */
export const assertUncompiled = (
  where: string,
  router: UrlConfigRouter,
): void => {
  const compiled = compiledUrl(router);

  if (compiled)
    throw new Error(
      `${where}: ${compiled} is already registered, and the router compiled its url under the previous config. Apply the url config before registering states or url rules.`,
    );
};
