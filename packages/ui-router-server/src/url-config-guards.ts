import type { RouterUrlConfig, UrlConfigRouter } from './url-config.ts';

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

/** Throws once a url has compiled, which a url config could no longer reach. */
export const assertUncompiled = (router: UrlConfigRouter): void => {
  const compiled = compiledUrl(router);

  if (compiled)
    throw new Error(
      `applyUrlConfig: ${compiled} is already registered, and core compiled its url under the previous config. Apply the url config before registering states or url rules.`,
    );
};

/** Throws when the config's `trailingSlash` has no `'url'` decorator to format through. */
export const assertDecorator = (
  router: UrlConfigRouter,
  { trailingSlash }: RouterUrlConfig,
): void => {
  if (trailingSlash !== undefined && !router.stateRegistry.decorator)
    throw new Error(
      "applyUrlConfig: trailingSlash needs the state registry's decorator(); on a ui-router-runtime router install viewsPlugin from ui-router-runtime/views first",
    );
};
