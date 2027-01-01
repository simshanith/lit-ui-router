// Every entry point of the registry, beside the adapters it augments, in an app that compiles without `strict`.
import type {} from 'ui-router-effect';
import type {} from 'ui-router-mobx';
import type {
  ParamsOf,
  ResolvedParamsOf,
  StatesOf,
  TypedStateService,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type {} from 'ui-router-registry/mobx';
import type {} from 'ui-router-registry/runtime';
import type {} from 'ui-router-registry/signals';
import type {} from 'ui-router-signals';

declare const states: readonly [
  {
    readonly name: 'tags';
    readonly url: '/tags/:tag';
    readonly params: { readonly tag: { readonly array: true } };
  },
  {
    readonly name: 'tags.open';
    readonly url: '/{id:int}';
    readonly params: { readonly tag: { readonly dynamic: true } };
  },
];

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

export const params: ParamsOf<'tags'> = { tag: ['a'] };

// @ts-expect-error a missing required param
export const missing: ParamsOf<'tags'> = {};

export const href = (service: TypedStateService): string =>
  service.href('tags', { tag: ['a'] });

type Tag = ResolvedParamsOf<'tags.open'>['tag'];

export const tags: Tag[] = ['a', ['a', 'b']];

// @ts-expect-error a passed-through array param reads as strings, not as `unknown`
export const unknownTag: Tag = 1;
