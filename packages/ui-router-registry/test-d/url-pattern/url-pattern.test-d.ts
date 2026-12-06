// States whose url is a ui-router-server `urlPattern()`, against string-url twins. `urlPattern()` keeps its pathname
// and query names in its return type, so the registry reads the same params from it as from the twin's placeholders,
// and a `params` declaration overrides them as it does for a string url. `tsc --noEmit` is the assertion; nothing runs
// this file.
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

declare const widePathname: string;

declare const wideOptions: { readonly query: readonly string[] };

const states = [
  // Groups read as core's `path` type, the one the plugin gives a group by default.
  { name: 'user', url: urlPattern('/users/:id') },
  { name: 'userTwin', url: '/users/:id' },
  { name: 'code', url: urlPattern('/codes/:code(\\d+)') },
  { name: 'codeTwin', url: '/codes/{code:\\d+}' },
  { name: 'components', url: urlPattern({ pathname: '/users/:id' }) },
  // A regexp with nested groups and escapes, and an escaped `:` in literal text.
  { name: 'nested', url: urlPattern('/v/:a((?:x|y)\\))/:b\\:c/:d(\\(\\d)') },
  { name: 'nestedTwin', url: '/v/:a/:b/:d' },
  // An explicit `params` declaration overrides the group's type, as for a string url.
  { name: 'count', url: urlPattern('/n/:n'), params: { n: { type: 'int' } } },
  { name: 'countTwin', url: '/n/{n:int}' },
  {
    name: 'declared',
    url: urlPattern('/users/:id'),
    params: { id: { type: 'path' } },
  },
  // A nested chain adds each level's groups.
  { name: 'org', url: urlPattern('/orgs/:orgId') },
  { name: 'org.team', url: urlPattern('/teams/:teamId') },
  { name: 'orgTwin', url: '/orgs/:orgId' },
  { name: 'orgTwin.team', url: '/teams/:teamId' },
  // Declared query names read as the twin's `?q`.
  { name: 'search', url: urlPattern('/search', { query: ['q'] }) },
  { name: 'searchTwin', url: '/search?q' },
  {
    name: 'list',
    url: urlPattern('/lists/:listId', { query: ['sort', 'page'] }),
    params: { page: { type: 'int', value: 1 } },
  },
  {
    name: 'listTwin',
    url: '/lists/:listId?sort&page',
    params: { page: { type: 'int', value: 1 } },
  },
  {
    name: 'searchDeclared',
    url: urlPattern('/search', { query: ['q'] }),
    params: { q: { type: 'query', value: undefined } },
  },
  {
    name: 'searchDeclaredTwin',
    url: '/search?q',
    params: { q: { type: 'query', value: undefined } },
  },
  // A widened pathname or query list declares nothing the registry can read; the other part still types.
  { name: 'wide', url: urlPattern(widePathname) },
  { name: 'wideQuery', url: urlPattern(widePathname, { query: ['q'] }) },
  { name: 'wideNames', url: urlPattern('/users/:id', wideOptions) },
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

accepts<StateName>('user');

accepts<StateName>('org.team');

// @ts-expect-error a misspelled state name
accepts<StateName>('usr');

// -- params read as the twin's placeholders -----------------------------------

accepts<Equal<ParamsOf<'user'>, ParamsOf<'userTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'user'>, ResolvedParamsOf<'userTwin'>>>(true);

accepts<Equal<ParamsOf<'components'>, ParamsOf<'userTwin'>>>(true);

accepts<Equal<ParamsOf<'code'>, ParamsOf<'codeTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'code'>, ResolvedParamsOf<'codeTwin'>>>(true);

accepts<Equal<ParamsOf<'nested'>, ParamsOf<'nestedTwin'>>>(true);

accepts<Equal<keyof ParamsOf<'nested'>, 'a' | 'b' | 'd' | '#'>>(true);

accepts<Equal<ParamsOf<'count'>, ParamsOf<'countTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'count'>, ResolvedParamsOf<'countTwin'>>>(true);

accepts<Equal<ParamsOf<'count'>['n'], number>>(true);

accepts<Equal<ParamsOf<'declared'>, ParamsOf<'userTwin'>>>(true);

accepts<Equal<ParamsOf<'org.team'>, ParamsOf<'orgTwin.team'>>>(true);

accepts<Equal<ResolvedParamsOf<'org.team'>, ResolvedParamsOf<'orgTwin.team'>>>(
  true,
);

accepts<Equal<ParamsOf<'search'>, ParamsOf<'searchTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'search'>, ResolvedParamsOf<'searchTwin'>>>(
  true,
);

accepts<Equal<ParamsOf<'search'>['q'], string | readonly string[] | undefined>>(
  true,
);

accepts<Equal<ResolvedParamsOf<'search'>['q'], string | undefined>>(true);

accepts<Equal<ParamsOf<'list'>, ParamsOf<'listTwin'>>>(true);

accepts<Equal<ResolvedParamsOf<'list'>, ResolvedParamsOf<'listTwin'>>>(true);

accepts<Equal<ParamsOf<'searchDeclared'>, ParamsOf<'searchDeclaredTwin'>>>(
  true,
);

accepts<
  Equal<
    ResolvedParamsOf<'searchDeclared'>,
    ResolvedParamsOf<'searchDeclaredTwin'>
  >
>(true);

accepts<Equal<keyof ParamsOf<'wide'>, '#'>>(true);

accepts<Equal<keyof ParamsOf<'wideQuery'>, 'q' | '#'>>(true);

accepts<Equal<ParamsOf<'wideNames'>, ParamsOf<'userTwin'>>>(true);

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

uiSref('list', { listId: 'l1', sort: 'name', page: 2 });

// @ts-expect-error an int query name takes a number
uiSref('list', { listId: 'l1', page: '2' });

// @ts-expect-error a misspelled param
uiSref('search', { query: 'lit' });

// @ts-expect-error a required group's param is missing
uiSref('org.team', { orgId: 'o1' });
