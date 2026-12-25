import { describe, expect, it, vi } from 'vitest';
import type * as PureModule from '../pure.js';
import type * as RuntimePureModule from '../runtime-pure.js';

// Loaded in order: nothing else in this file may load a module that registers.
const define = vi.spyOn(customElements, 'define');

const view = await import('../view.js');

const definedOnImport = define.mock.calls.map(([tag]) => tag);

define.mockRestore();

const pure: typeof PureModule = await import('../pure.js');

const runtimePure: typeof RuntimePureModule =
  await import('../runtime-pure.js');

const { routedViewTemplateFor } = await import('../routed-view.js');

describe('lit-ui-router/view', () => {
  it('defines no custom element', () => {
    expect(definedOnImport).toEqual([]);
  });

  it('exports the pinned values', () => {
    expect(Object.keys(view).sort()).toEqual([
      'LitViewConfig',
      'UIRouterLitElement',
      'UiView',
      'adoptServedElement',
      'isRoutedClassRenderer',
      'isRoutedLitElement',
      'routedElementOf',
      'routedViewTemplateFor',
    ]);
  });

  it('hands out the very objects lit-ui-router/pure does', () => {
    const { routedViewTemplateFor: own, ...shared } = view;

    const fromPure = new Map<string, unknown>(Object.entries(pure));

    for (const [name, value] of Object.entries(shared)) {
      expect(value, name).toBe(fromPure.get(name));
    }

    // The one value `pure` leaves out.
    expect(pure).not.toHaveProperty('routedViewTemplateFor');
    expect<unknown>(own).toBe(routedViewTemplateFor);
  });

  it('hands out the very objects lit-ui-router/runtime/pure does, where it has them', () => {
    const fromRuntime = new Map<string, unknown>(Object.entries(runtimePure));

    const shared = Object.entries(view).filter(([name]) =>
      fromRuntime.has(name),
    );

    expect(shared.map(([name]) => name).sort()).toEqual([
      'LitViewConfig',
      'UIRouterLitElement',
      'UiView',
      'isRoutedLitElement',
    ]);

    for (const [name, value] of shared) {
      expect(value, name).toBe(fromRuntime.get(name));
    }
  });
});
