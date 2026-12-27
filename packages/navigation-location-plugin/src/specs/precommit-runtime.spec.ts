/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { UIRouter } from 'ui-router-runtime';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from '../index.js';
import { restoreUrl } from './real-navigation.js';

// The precommit option on a root-only ui-router-runtime router, which has no urlRouter (#2667).

const hasPrecommit =
  typeof window !== 'undefined' &&
  'navigation' in window &&
  'NavigationPrecommitController' in window;

describe.skipIf(!hasPrecommit)(
  'precommit on a ui-router-runtime router',
  () => {
    let router: UIRouter;
    let originalHref: string;
    let errors: unknown[];

    const onError = (event: ErrorEvent) => void errors.push(event.error);

    beforeEach(() => {
      originalHref = window.location.href;
      errors = [];
      window.addEventListener('error', onError);
    });

    afterEach(async () => {
      window.removeEventListener('error', onError);
      router.dispose();
      await restoreUrl(originalHref);
    });

    it('commits an allowed navigation without core’s urlRouter', async () => {
      router = new UIRouter();
      router.plugin(urlRulesPlugin);
      // SAFETY: the factory is typed against core's UIRouter, but reads only what both cores share (#2667).
      router.plugin(
        navigationLocationPlugin as never,
        { precommit: true } satisfies NavigationLocationPluginOptions as never,
      );
      router.urlService!.config.baseHref = () => '/';

      for (const name of ['a', 'b']) {
        router.stateRegistry.register({
          name,
          url: `/precommit-runtime-${name}`,
        });
      }

      router.urlService!.listen();
      await router.stateService.go('a');

      await window.navigation.navigate('/precommit-runtime-b').finished;
      await vi.waitFor(() => expect(router.globals.transition).toBeFalsy());

      expect(errors).toEqual([]);
      expect(router.globals.current.name).toBe('b');
      expect(window.location.pathname).toBe('/precommit-runtime-b');
    });
  },
);
