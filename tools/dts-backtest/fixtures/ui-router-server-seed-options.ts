// What a bare SeedOptions reads off a core transition: SsrTransition's members, typed more loosely than core's. SeedOptions<Transition> takes every line.
import type {
  ResolvableLiteral,
  StateDeclaration,
  Transition,
} from '@uirouter/core';
import type { SeedOptions } from 'ui-router-server/ssr/client';

declare const resolvable: ResolvableLiteral;

declare const takesDeclaration: (to: StateDeclaration) => void;

declare function bare(options: SeedOptions): void;
declare function onCore(options: SeedOptions<Transition>): void;

// Compiles either way.
bare({ onSeed: (t) => void t.to().name });

onCore({ onSeed: (t) => void t.to().name });

bare({ onSeed: (t) => void t.to().redirectStatusCode });

onCore({ onSeed: (t) => void t.to().redirectStatusCode });

bare({ onSeed: (t) => void t.$to().name });

onCore({ onSeed: (t) => void t.$to().name });

bare({ onSeed: (t) => void t.$to().path.map((state) => state.name) });

onCore({ onSeed: (t) => void t.$to().path.map((state) => state.name) });

bare({ onSeed: (t) => void t.$to().params.id?.type });

onCore({ onSeed: (t) => void t.$to().params.id?.type });

bare({ onSeed: (t) => void t.$to().resolvables?.length });

onCore({ onSeed: (t) => void t.$to().resolvables?.length });

bare({ onSeed: (t) => void t.$to().navigable?.url?.format({}) });

onCore({ onSeed: (t) => void t.$to().navigable?.url?.format({}) });

bare({ onSeed: (t) => void t.$to().lazyLoad });

onCore({ onSeed: (t) => void t.$to().lazyLoad });

bare({ onSeed: (t) => void t.$to().self.lazyLoad });

onCore({ onSeed: (t) => void t.$to().self.lazyLoad });

bare({ onSeed: (t) => void t.params().id });

onCore({ onSeed: (t) => void t.params().id });

bare({ onSeed: (t) => void t.params('from').id });

onCore({ onSeed: (t) => void t.params('from').id });

bare({ onSeed: (t) => void t.error()?.message });

onCore({ onSeed: (t) => void t.error()?.message });

bare({ onSeed: (t) => void t.error()?.type });

onCore({ onSeed: (t) => void t.error()?.type });

bare({ onSeed: (t) => void t.error()?.detail });

onCore({ onSeed: (t) => void t.error()?.detail });

bare({ onSeed: (t) => void t.options().location });

onCore({ onSeed: (t) => void t.options().location });

bare({ onSeed: (t) => void t.options().source });

onCore({ onSeed: (t) => void t.options().source });

bare({ onSeed: (t) => void t.redirectedFrom()?.to().name });

onCore({ onSeed: (t) => void t.redirectedFrom()?.to().name });

bare({ onSeed: (t) => void t.treeChanges().from.length });

onCore({ onSeed: (t) => void t.treeChanges().from.length });

bare({ onSeed: (t) => void t.treeChanges().to.map((node) => node.state.name) });

onCore({
  onSeed: (t) => void t.treeChanges().to.map((node) => node.state.name),
});

bare({ onSeed: (t) => void t.treeChanges().entering[0]?.resolvables?.length });

onCore({
  onSeed: (t) => void t.treeChanges().entering[0]?.resolvables?.length,
});

bare({ onSeed: (t) => void t.treeChanges().exiting[0]?.paramSchema.length });

onCore({ onSeed: (t) => void t.treeChanges().exiting[0]?.paramSchema.length });

bare({ onSeed: (t) => void t.promise.then(() => undefined) });

onCore({ onSeed: (t) => void t.promise.then(() => undefined) });

bare({ onSeed: (_t, { adopted }) => void adopted.length });

onCore({ onSeed: (_t, { adopted }) => void adopted.length });

// Needs core's type named, though the callback names none.
bare({
  // @ts-expect-error -- error() may be undefined
  onSeed: (t) => void t.error().message,
});

onCore({ onSeed: (t) => void t.error().message });

bare({
  // @ts-expect-error -- the promise resolves with unknown
  onSeed: (t) => void t.promise.then(takesDeclaration),
});

onCore({ onSeed: (t) => void t.promise.then(takesDeclaration) });

bare({
  // @ts-expect-error -- a node's resolvables may be undefined
  onSeed: (t) => void t.treeChanges().to[0].resolvables.length,
});

onCore({ onSeed: (t) => void t.treeChanges().to[0].resolvables.length });

bare({
  // @ts-expect-error -- a node has no paramValues
  onSeed: (t) => void t.treeChanges().to[0].paramValues,
});

onCore({ onSeed: (t) => void t.treeChanges().to[0].paramValues });

bare({
  // @ts-expect-error -- no retained path
  onSeed: (t) => void t.treeChanges().retained,
});

onCore({ onSeed: (t) => void t.treeChanges().retained });

bare({
  // @ts-expect-error -- treeChanges() takes no path name
  onSeed: (t) => void t.treeChanges('entering'),
});

onCore({ onSeed: (t) => void t.treeChanges('entering') });

bare({
  // @ts-expect-error -- params() takes 'to' or 'from'
  onSeed: (t) => void t.params('entering'),
});

onCore({ onSeed: (t) => void t.params('entering') });

bare({
  // @ts-expect-error -- params() takes no type argument
  onSeed: (t) => void t.params<{ id: string }>(),
});

onCore({ onSeed: (t) => void t.params<{ id: string }>() });

bare({
  // @ts-expect-error -- a declaration's name and redirectStatusCode alone
  onSeed: (t) => void t.to().data,
});

onCore({ onSeed: (t) => void t.to().data });

bare({
  // @ts-expect-error -- a declaration's name and redirectStatusCode alone
  onSeed: (t) => void t.to().url,
});

onCore({ onSeed: (t) => void t.to().url });

bare({
  // @ts-expect-error -- a state has no url
  onSeed: (t) => void t.$to().url,
});

onCore({ onSeed: (t) => void t.$to().url });

bare({
  // @ts-expect-error -- a state's declaration has lazyLoad alone
  onSeed: (t) => void t.$to().self.url,
});

onCore({ onSeed: (t) => void t.$to().self.url });

bare({
  // @ts-expect-error -- a state's resolvables may be undefined
  onSeed: (t) => void t.$to().resolvables.length,
});

onCore({ onSeed: (t) => void t.$to().resolvables.length });

bare({
  // @ts-expect-error -- location and source alone
  onSeed: (t) => void t.options().custom,
});

onCore({ onSeed: (t) => void t.options().custom });

bare({
  // @ts-expect-error -- an SsrTransition
  onSeed: (t) => void t.redirectedFrom()?.injector,
});

onCore({ onSeed: (t) => void t.redirectedFrom()?.injector });

bare({
  // @ts-expect-error -- optional, and its arguments are typed never
  onSeed: (t) => void t.addResolvable(resolvable),
});

onCore({
  onSeed: (t) => void t.addResolvable(resolvable),
});

bare({
  // @ts-expect-error -- core's own member
  onSeed: (t) => void t.injector,
});

onCore({ onSeed: (t) => void t.injector });

bare({
  // @ts-expect-error -- core's own member
  onSeed: (t) => void t.entering,
});

onCore({ onSeed: (t) => void t.entering });

// Classes and interfaces built on a bare one.
export class CoreSeed implements SeedOptions {
  // @ts-expect-error -- is handed an SsrTransition
  onSeed(_transition: Transition): void {}
}

export class CoreSeedOnCore implements SeedOptions<Transition> {
  onSeed(_transition: Transition): void {}
}

// @ts-expect-error -- its onSeed is handed an SsrTransition
export interface CoreSeedOptions extends SeedOptions {
  onSeed: (transition: Transition) => void;
}

export interface CoreSeedOptionsOnCore extends SeedOptions<Transition> {
  onSeed: (transition: Transition) => void;
}
