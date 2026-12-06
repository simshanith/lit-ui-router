import { afterEach, expect, it } from 'vitest';
import { html, nothing, render } from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import { directive } from 'lit/directive.js';
import type { ViewConfig } from '@uirouter/core';

import { keyedView } from '../keyed-view.js';

const disconnects: string[] = [];

class Probe extends AsyncDirective {
  private name = '';

  render(name: string) {
    this.name = name;

    return nothing;
  }

  override disconnected(): void {
    disconnects.push(this.name);
  }
}

const probe = directive(Probe);

let container: HTMLElement;

afterEach(() => {
  render(html``, container);
  container.remove();
  disconnects.length = 0;
});

it('disconnects the async directives of a plain template the part held before it', () => {
  container = document.createElement('div');
  document.body.append(container);
  // SAFETY: keyedView reads no field of the config, only its identity
  const config = {} as ViewConfig;

  render(html`<span>${probe('plain')}</span>`, container);
  render(keyedView(config, html`<b>keyed</b>`), container);

  expect(disconnects).toEqual(['plain']);
  expect(container.querySelector('span')).toBeNull();
  expect(container.querySelector('b')?.textContent).toBe('keyed');
});
