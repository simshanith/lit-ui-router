import { afterEach, describe, expect, it } from 'vitest';

// The import order is the case under test: this package first, then the runtime entry.
import '../index.js';
import { UIRouterLit } from 'lit-ui-router/runtime';

describe('importing the package ahead of lit-ui-router/runtime', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('leaves a bare <ui-router> to create a runtime router', async () => {
    const element = document.createElement('ui-router');
    document.body.append(element);
    await element.updateComplete;

    expect(element.uiRouter).toBeInstanceOf(UIRouterLit);
  });
});
