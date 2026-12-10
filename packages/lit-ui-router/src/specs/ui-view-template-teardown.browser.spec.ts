import { afterEach, expect, it, vi } from 'vitest';
import { html, render } from 'lit';

import '../ui-router.register.js';
import '../ui-view.register.js';

import { alternate } from './template-teardown.js';

let container: HTMLElement;

afterEach(() => {
  render(html``, container);
  container.remove();
  vi.restoreAllMocks();
});

it('a view alternating between template components releases the links of the one it leaves', async () => {
  container = document.createElement('div');
  document.body.append(container);
  const { before, after } = await alternate(container, 20);

  expect(after).toEqual(before);
  expect(before.clicks).toBeGreaterThan(0);
});
