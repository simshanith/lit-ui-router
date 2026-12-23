/**
 * The navigation location's `precommit` option (#2976): runs the transition
 * of a navigation the service did not start before the browser commits its
 * url. Importing `navigationPrecommit` is the only way this module enters a
 * bundle.
 *
 * @internal
 * @module
 */

import { browserGlobals, stripLastPathElement } from './browser-location.ts';
import { searchValues } from './memory-location.ts';
import {
  firstOf,
  isUIRouterNavigateEvent,
  pathUrls,
} from './navigation-location.ts';
import type {
  BrowserNavigateEvent,
  BrowserNavigationPrecommitController,
  BrowserNavigationType,
  BrowserNavigationWindow,
  NavigationLocationRouter,
  NavigationPrecommit,
  NavigationPrecommitFactory,
  NavigationTransition,
} from './navigation-location.ts';
import type { RawParams } from './target-state.ts';
import { splitUrl } from '@repo/router-url/url-parts';

const DEV = import.meta.env?.DEV !== false;

// The host's DOMException, as a cancelled navigation rejects with.
declare const DOMException: new (message?: string, name?: string) => Error;

// ES2022 has no console.
declare const console: { warn(...data: unknown[]): void };

const CONTROLLER = 'NavigationPrecommitController';

// Core's limit on consecutive redirects, applied to url rules that rewrite a precommitted navigation's url.
const MAX_URL_REWRITES = 20;

// What the option's doc says a transition must have beyond the service's own reads.
interface PrecommitTransition extends NavigationTransition {
  readonly $id: number;
  readonly success?: boolean;
}

// What the option's doc says a router must have beyond the service's own reads.
type PrecommitRouter = NavigationLocationRouter<PrecommitTransition> & {
  readonly globals: { readonly lastStartedTransitionId: number };
  readonly urlService?: {
    match(url: {
      path: string;
      search: RawParams;
      hash: string;
    }): { readonly rule: { readonly _group?: number } } | null | undefined;
  };
};

// A precommitted navigation: its router url while its transition runs, which a redirect rewrites, and the latest transition of the chain its sync started.
interface Precommit {
  url: string;
  redirected?: true;
  transition?: PrecommitTransition;
}

// The navigation types a precommitHandler takes, and so the only ones its commit has.
const pushes = (type: BrowserNavigationType | null): boolean =>
  type === 'push' || type === 'replace';

// Whether a navigation is one a precommitHandler may take: a push or replace the service did not start, and no form submission, download or History API call.
const cancellable = (event: BrowserNavigateEvent): boolean =>
  // intercept() throws on an event an earlier listener cancelled.
  event.canIntercept &&
  !event.defaultPrevented &&
  !isUIRouterNavigateEvent(event) &&
  pushes(event.navigationType) &&
  event.cancelable === true &&
  !event.formData &&
  event.downloadRequest === null &&
  // history.pushState() and replaceState() apply at once for their callers; only they stay in the document without a fragment navigation.
  !(event.destination?.sameDocument && !event.hashChange);

const precommit: NavigationPrecommitFactory = (served, options, listeners) => {
  // SAFETY: the option's doc states these members; core 6's router and the runtime's have them.
  const router = served as PrecommitRouter;
  // SAFETY: the service threw, before it called, without a Navigation API.
  const host = options.window ?? (browserGlobals as BrowserNavigationWindow);
  const navigation = (options.navigation ?? host.navigation)!;
  const urls = options._urls ?? pathUrls;
  // The precommitted navigation whose transition is running.
  let running: Precommit | undefined;
  // The precommitted navigation about to commit, whose transition already ran.
  let committing: Precommit | undefined;

  if (
    DEV &&
    options.window &&
    !(CONTROLLER in options.window) &&
    CONTROLLER in browserGlobals
  )
    console.warn(
      'precommit is off: the window option has no NavigationPrecommitController',
    );

  const beforeCommit = async (
    event: BrowserNavigateEvent,
    precommit: Precommit,
    controller: BrowserNavigationPrecommitController,
  ): Promise<void> => {
    let syncing = true;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const stop = router.transitionService.onCreate({}, (created) => {
      // Only the url sync starts the chain; a redirect follows it.
      if (
        precommit.transition
          ? firstOf(created) === firstOf(precommit.transition)
          : syncing
      )
        precommit.transition = created;
    }) as () => void;

    // An aborted navigation lets go of the chain and of the router's url at once.
    const aborted = new Promise<void>((resolve) =>
      event.signal.addEventListener(
        'abort',
        () => {
          stop();

          if (running === precommit) running = undefined;

          if (committing === precommit) committing = undefined;

          resolve();
        },
        { once: true },
      ),
    );

    running = precommit;

    try {
      // A string url rule rewrites the url without a transition; sync the rewritten url, as its commit would.
      let synced: string | undefined;

      for (
        let rewrites = 0;
        !precommit.transition &&
        synced !== precommit.url &&
        rewrites <= MAX_URL_REWRITES;
        rewrites++
      ) {
        synced = precommit.url;
        // Live, as an entry change's notify.
        listeners.forEach((listener) => listener({ url: synced }));
      }

      syncing = false;

      // A redirect replaces the awaited transition before its promise settles.
      for (
        let awaited = precommit.transition;
        awaited && !event.signal.aborted;
      ) {
        await Promise.race([
          Promise.resolve(awaited.promise).catch(() => undefined),
          aborted,
        ]);
        awaited =
          awaited === precommit.transition ? undefined : precommit.transition;
      }

      // Throwing cancels the navigation before its url commits, so the put-back finds nothing to undo.
      if (
        // A sync that starts no transition is allowed, unless its url rules were still rewriting the url.
        (precommit.transition
          ? precommit.transition.success === false
          : synced !== precommit.url) ||
        event.signal.aborted ||
        running !== precommit
      )
        throw new DOMException(
          DEV ? 'The router did not take the navigation' : undefined,
          'AbortError',
        );

      if (precommit.redirected)
        controller.redirect(
          urls.write(precommit.url, host.location, router.urlService!.config),
        );

      committing = precommit;
    } finally {
      stop();

      if (running === precommit) running = undefined;
    }
  };

  const onNavigate = (event: BrowserNavigateEvent): void => {
    const { destination } = event;

    if (
      !cancellable(event) ||
      !destination ||
      !listeners.length ||
      !(CONTROLLER in (options.window ?? browserGlobals))
    )
      return;

    const to = splitUrl(destination.url.replace(/^[^/]*\/\/[^/?#]*/, ''));
    const { config } = router.urlService!;
    const { location } = host;

    if (
      options._urls
        ? // A fragment of another path or query is another page's.
          to.path !== location.pathname || to.search !== location.search
        : // A path outside the base href belongs to whatever else the origin serves.
          !`${to.path}/`.startsWith(
            `${stripLastPathElement(config.baseHref())}/`,
          )
    )
      return;

    const url = urls.read(
      { pathname: to.path, search: to.search, hash: to.hash },
      config,
    );

    const { path, search, hash } = splitUrl(url);

    const best = router.urlService!.match({
      path,
      search: searchValues(search.slice(1)),
      hash: hash.slice(1),
    });

    // otherwise() matches every url, so only a rule of the app's own makes one the router's; it alone has no group.
    if (best?.rule._group === undefined) return;

    event.intercept({
      focusReset: 'manual',
      precommitHandler: (controller) =>
        beforeCommit(event, { url }, controller),
    });
  };

  navigation.addEventListener('navigate', onNavigate);

  return {
    get url() {
      return running?.url;
    },
    write(url) {
      const taken = running?.transition;

      // A newer transition took over: its url is compared with the browser's, and navigating to it cancels the precommitted navigation.
      if (
        url !== undefined &&
        taken &&
        router.globals.lastStartedTransitionId > taken.$id
      )
        running = undefined;

      if (url === undefined || !running || url === running.url) return false;

      running.url = url;
      running.redirected = true;

      return true;
    },
    commits(type) {
      // An entry change of another kind landing before the commit leaves it to come.
      const commits = pushes(type) && committing !== undefined;

      if (commits) committing = undefined;

      return commits;
    },
    dispose() {
      navigation.removeEventListener('navigate', onNavigate);
      running = undefined;
      committing = undefined;
    },
  };
};

/**
 * The navigation location's `precommit` option: with it, a push or replace
 * navigation the service did not start, such as a link or
 * `navigation.navigate()`, runs its transition before the browser commits its
 * url. A rejected or ignored transition cancels the navigation, and a
 * redirect commits its target's url as the navigation's single entry.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { navigationLocationPlugin } from 'ui-router-runtime/location/navigation';
 * import { navigationPrecommit } from 'ui-router-runtime/location/navigation-precommit';
 *
 * const router = new UIRouter();
 *
 * router.plugin(navigationLocationPlugin, { precommit: navigationPrecommit });
 * ```
 */
export const navigationPrecommit: NavigationPrecommit =
  // SAFETY: the type is opaque so the service's call stays private; the service casts it back.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an opaque brand has no overlap with the function behind it
  precommit as unknown as NavigationPrecommit;
