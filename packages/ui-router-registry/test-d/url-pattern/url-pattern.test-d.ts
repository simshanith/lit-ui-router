// States whose url is a ui-router-server `urlPattern()`, against string-url twins. `urlPattern()` returns a branded
// `string` with no literal pathname, so the registry reads no params from it; declaring each path group in `params`
// types it as the twin's placeholder, and a query name declared there only partly. `tsc --noEmit` is the assertion;
// nothing runs this file.
import { uiSref as untypedUiSref } from 'lit-ui-router';
import type { UiSrefTransitionOptions } from 'lit-ui-router';
import { urlPattern } from 'ui-router-server/url-pattern';
import type {
  ParamsOf,
  ResolvedParamsOf,
  StateName,
  TargetArgs,
  TypedStateService,
} from 'ui-router-registry';

const states = [
  // Bare patterns: registered by name, no params.
  { name: 'bare', url: urlPattern('/users/:id') },
  { name: 'bare.regexp', url: urlPattern('/codes/:code(\\d+)') },
  { name: 'barequery', url: urlPattern('/search', { query: ['q'] }) },
  // Each group and query name declared in `params`, with the type the plugin gives it by default.
  {
    name: 'user',
    url: urlPattern('/users/:id'),
    params: { id: { type: 'path' } },
  },
  { name: 'userTwin', url: '/users/:id' },
  { name: 'count', url: urlPattern('/n/:n'), params: { n: { type: 'int' } } },
  { name: 'countTwin', url: '/n/{n:int}' },
  {
    name: 'code',
    url: urlPattern('/codes/:code(\\d+)'),
    params: { code: { type: 'path' } },
  },
  { name: 'codeTwin', url: '/codes/{code:\\d+}' },
  {
    name: 'org',
    url: urlPattern('/orgs/:orgId'),
    params: { orgId: { type: 'path' } },
  },
  {
    name: 'org.team',
    url: urlPattern('/teams/:teamId'),
    params: { teamId: { type: 'path' } },
  },
  { name: 'orgTwin', url: '/orgs/:orgId' },
  { name: 'orgTwin.team', url: '/teams/:teamId' },
  {
    name: 'search',
    url: urlPattern('/search', { query: ['q'] }),
    // `value: undefined` is core's default; without it the registry reads a required non-url param.
    params: { q: { type: 'query', value: undefined } },
  },
  { name: 'searchTwin', url: '/search?q' },
] as const;

declare module 'ui-router-registry' {
  interface Register {
    states: (typeof states)[number];
  }
}

declare const $state: TypedStateService;

declare function accepts<T>(value: T): T;

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** lit-ui-router's `uiSref` with registered names and params, as an app types it. */
const uiSref: <T extends StateName>(
  state: T,
  ...args: TargetArgs<T, UiSrefTransitionOptions>
) => ReturnType<typeof untypedUiSref> = untypedUiSref;

// -- names --------------------------------------------------------------------

accepts<StateName>('bare');

accepts<StateName>('bare.regexp');

accepts<StateName>('org.team');

// @ts-expect-error a misspelled state name
accepts<StateName>('usr');

// -- a bare pattern declares no params ----------------------------------------

accepts<Equal<keyof ParamsOf<'bare'>, '#'>>(true);

accepts<Equal<keyof ParamsOf<'bare.regexp'>, '#'>>(true);

accepts<Equal<keyof ParamsOf<'barequery'>, '#'>>(true);

void $state.go('bare');

// @ts-expect-error the group the pattern names is not a param the registry knows
void $state.go('bare', { id: '42' });

// @ts-expect-error nor is a query name
$state.href('barequery', { q: 'lit' });

// @ts-expect-error nor is a regexp group
uiSref('bare.regexp', { code: '7' });

// -- groups declared in params read as the twin's placeholders ----------------

accepts<Equal<ParamsOf<'user'>, ParamsOf<'userTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'user'>, ResolvedParamsOf<'userTwin'>>>(true);

accepts<Equal<ParamsOf<'count'>, ParamsOf<'countTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'count'>, ResolvedParamsOf<'countTwin'>>>(true);

accepts<Equal<ParamsOf<'code'>, ParamsOf<'codeTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'code'>, ResolvedParamsOf<'codeTwin'>>>(true);

accepts<Equal<ParamsOf<'org.team'>, ParamsOf<'orgTwin.team'>>>(true);

accepts<Equal<ResolvedParamsOf<'org.team'>, ResolvedParamsOf<'orgTwin.team'>>>(
  true,
);

// A query name declared in params is a non-url param to the registry: no array input, and it resolves as defined.
accepts<Equal<ParamsOf<'search'>['q'], string | undefined>>(true);

accepts<
  Equal<ParamsOf<'searchTwin'>['q'], string | readonly string[] | undefined>
>(true);

accepts<Equal<ResolvedParamsOf<'search'>['q'], string>>(true);

accepts<Equal<ResolvedParamsOf<'searchTwin'>['q'], string | undefined>>(true);

accepts<Equal<ParamsOf<'user'>['id'], string>>(true);

accepts<Equal<ParamsOf<'count'>['n'], number>>(true);

// -- go, href and uiSref check them -------------------------------------------

void $state.go('user', { id: '42' });

// @ts-expect-error a required group's param is missing
void $state.go('user');

// @ts-expect-error a misspelled param
void $state.go('user', { idd: '42' });

// @ts-expect-error an int group takes a number
$state.href('count', { n: '1' });

$state.href('org.team', { orgId: 'o1', teamId: 't2' });

// @ts-expect-error a nested chain needs the parent's group too
$state.href('org.team', { teamId: 't2' });

uiSref('code', { code: '7' });

uiSref('search');

uiSref('search', { q: 'lit' }, { inherit: false });

// @ts-expect-error a misspelled param
uiSref('search', { query: 'lit' });

// @ts-expect-error a required group's param is missing
uiSref('org.team', { orgId: 'o1' });
