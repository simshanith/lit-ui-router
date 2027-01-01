// Each member of the root's stand-ins read right, which fails once it is missing, and read wrong, whose
// `@ts-expect-error` fails once the member, or the whole type, is `any` or unresolved.
import type {
  ParamsOf,
  TypedRouteSnapshot,
  TypedStateService,
} from 'ui-router-registry';

declare const service: TypedStateService;

declare const route: TypedRouteSnapshot;

declare const homeParams: ParamsOf<'home'>;

// The declaration.
export const url: string | null | undefined = route.current?.url;

export const dynamic: boolean | undefined = service.current.dynamic;

export const parent = service.current.parent;

export const gotName: string | undefined = service.get('home')?.name;

// @ts-expect-error -- no such member
export const currentMember: unknown = service.current.nope;

// @ts-expect-error -- no such member
export const gotMember: unknown = service.get('home')?.nope;

// @ts-expect-error -- no such member
export const everyMember: unknown = service.get()[0]?.nope;

// The registered state.
export const ancestor: string | undefined = service.$current?.parent?.name;

export const self: string | undefined = service.$current?.self.name;

export const rootName: string | undefined =
  service.$current?.path[0]?.self.name;

// @ts-expect-error -- no such member
export const $currentMember: unknown = service.$current?.nope;

// The transition.
export const active: boolean | undefined = route.transition?.isActive();

export const entered: string | undefined = route.transition?.$to().name;

export const toUrl: string | null | undefined = route.transition?.to().url;

export const fromUrl: string | null | undefined = route.transition?.from().url;

export const redirected: number | undefined =
  route.transition?.redirectedFrom()?.$id;

export const enteredParam: unknown = route.transition?.params('entering').id;

export const settledUrl = route.transition?.promise.then(({ url }) => url);

export const typedParams = route.transition?.params<{ id: number }>().id;

export const source = service.transition?.options().source;

// @ts-expect-error -- no such member
export const snapshotTransitionMember: unknown = route.transition?.nope;

// @ts-expect-error -- no such member
export const transitionMember: unknown = service.transition?.nope;

// What `go`, `transitionTo` and `reload` return.
const going = service.go('home');

const reloading = service.reload();

export const goingId: number | undefined = going.transition?.$id;

// @ts-expect-error -- no such member
export const goingMember: unknown = going.nope;

// @ts-expect-error -- no such member
export const goingTransitionMember: unknown = going.transition?.nope;

export const reloaded = reloading.then((declaration) => declaration.url);

void reloading.then((declaration) => {
  // @ts-expect-error -- no such member
  return String(declaration.nope);
});

// The target.
const target = service.target('home');

export const retargeted = target.withParams({ id: 1 }).withState('away');

export const $stateName: string | undefined = target.$state()?.name;

export const stateName: string | undefined = target.state()?.name;

export const invalid: string | undefined = target.valid()
  ? undefined
  : target.error();

// @ts-expect-error -- no such member
export const targetMember: unknown = target.nope;

// @ts-expect-error -- no such member
export const $stateMember: unknown = target.$state()?.nope;

// @ts-expect-error -- no such member
export const stateMember: unknown = target.state()?.nope;

// The params.
// @ts-expect-error -- a bag, not a string
export const params: string = service.params;

// @ts-expect-error -- a bag, not a string
export const wrongHomeParams: string = homeParams;

// The options.
void service.go(
  'home',
  {},
  {
    location: 'replace',
    relative: service.$current,
    inherit: false,
    notify: true,
    reload: 'home',
    custom: { any: 'value' },
    supercede: false,
    source: 'otherwise',
  },
);

service.href(
  'home',
  {},
  { relative: 'home', lossy: true, inherit: true, absolute: true },
);

// @ts-expect-error -- not a location
void service.go('home', {}, { location: 'nope' });

// @ts-expect-error -- not a state
void service.go('home', {}, { relative: 1 });

// @ts-expect-error -- not a state
void service.go('home', {}, { reload: 1 });

// @ts-expect-error -- not a source
void service.go('home', {}, { source: 'nope' });

// @ts-expect-error -- not a state
service.href('home', {}, { relative: 1 });

// @ts-expect-error -- not a boolean
service.href('home', {}, { absolute: 'nope' });

// What an app's own declarations must name: emit-text.ts reads how these print.
export const emitted = (router: TypedStateService) => ({
  current: router.current,
  $current: router.$current,
  transition: router.transition,
  params: router.params,
  param: router.$current?.params.id,
  all: router.get(),
  get: router.get,
  target: router.target('home'),
  identifier: router.target('home').identifier(),
  options: router.target('home').options(),
  going: router.go('home'),
  reloading: router.reload(),
  rejection: router.transition?.error(),
  onError: router.defaultErrorHandler(),
  setOnError: router.defaultErrorHandler,
  transitionParams: router.transition?.params,
});

export const emittedTransition = (
  transition: NonNullable<TypedStateService['transition']>,
) => ({ ...transition });

export const emittedState = (
  state: NonNullable<TypedStateService['$current']>,
) => ({ ...state });

export const emittedCurrent = (state: TypedStateService['current']) => ({
  ...state,
});
