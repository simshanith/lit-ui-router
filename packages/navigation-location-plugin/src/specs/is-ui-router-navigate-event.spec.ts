/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { UIRouter } from '@uirouter/core';
import {
  isUIRouterNavigateEvent,
  NavigationLocationService,
} from '../index.js';

const listeners: Pick<Navigation, 'addEventListener' | 'removeEventListener'> =
  { addEventListener: () => {}, removeEventListener: () => {} };

// SAFETY: the service touches only addEventListener and removeEventListener while it is constructed and disposed.
const navigation = listeners as Navigation;

class StubbedService extends NavigationLocationService {
  protected override _navigation(): Navigation {
    return navigation;
  }
}

function navigateEvent(fields: { info?: unknown }): NavigateEvent {
  // SAFETY: isUIRouterNavigateEvent reads only `info` off the event.
  return fields as NavigateEvent;
}

// Pure predicate over plain objects: no window.navigation, so this runs in
// happy-dom while the rest of the suite pays for a real browser.
describe('isUIRouterNavigateEvent', () => {
  it('returns true for events whose info names a router the service serves', () => {
    const router = new UIRouter();
    new StubbedService(router);

    const event = navigateEvent({ info: { uiRouter: router } });

    expect(isUIRouterNavigateEvent(event)).toBe(true);
  });

  it('returns true for a duck-typed router the service serves', () => {
    // SAFETY: the service reads only urlService.config off its router while it is constructed.
    const router = { urlService: { config: {} } } as UIRouter;
    new StubbedService(router);

    const event = navigateEvent({ info: { uiRouter: router } });

    expect(isUIRouterNavigateEvent(event)).toBe(true);
  });

  it('returns false for a router the service does not serve', () => {
    const event = navigateEvent({ info: { uiRouter: new UIRouter() } });

    expect(isUIRouterNavigateEvent(event)).toBe(false);
  });

  it('returns false for events without info', () => {
    const event = navigateEvent({});
    expect(isUIRouterNavigateEvent(event)).toBe(false);
  });

  it('returns false for events with non-UIRouter info', () => {
    const event = navigateEvent({ info: { uiRouter: {} } });

    expect(isUIRouterNavigateEvent(event)).toBe(false);
  });

  it('returns false for events with null info', () => {
    const event = navigateEvent({ info: null });

    expect(isUIRouterNavigateEvent(event)).toBe(false);
  });

  it('returns false for undefined input', () => {
    expect(isUIRouterNavigateEvent(undefined)).toBe(false);
  });
});
