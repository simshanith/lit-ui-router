import { expect } from 'vitest';
import { Cause, Context, Data, Exit, Option, Tracer } from 'effect';
import {
  memoryLocationPlugin,
  servicesPlugin,
  StateDeclaration,
  UIRouter,
} from '@uirouter/core';

import type { RouterRejection } from '@repo/router-types';

import { causeOf } from '../cause.js';

export { routerGo, testStates, tick } from '@tools/lit-test-env/router.ts';

/** A DOM-free router on the memory location plugin. */
export function createTestRouter(states: StateDeclaration[] = []): UIRouter {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  // Copies: registration binds a declaration to one router, and specs share testStates.
  states.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
}

/** Holds every transition entering `state` until the returned function runs. */
export function hold(router: UIRouter, state: string): () => void {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
}

/** The Effect `Cause` kept beside a rejection's `detail`; fails when there is none. */
export function assertCause(rejection: RouterRejection): Cause.Cause<unknown> {
  const cause = causeOf(rejection.detail);
  expect(Cause.isCause(rejection.detail)).toBe(false);

  if (!cause) {
    throw new Error('Expected an Effect Cause beside the detail');
  }

  return cause;
}

/** The router's rejection `promise` rejects with; rethrows anything else. */
export async function catchRejection(
  promise: Promise<unknown>,
  isRejection: (err: unknown) => err is RouterRejection,
): Promise<RouterRejection> {
  try {
    await promise;
  } catch (err) {
    if (isRejection(err)) return err;

    throw err;
  }

  throw new Error('Expected transition to reject');
}

type DualContext = typeof Context & {
  GenericTag?: (id: string) => any;
};

// Effect 4 uses Context.Service; Effect 3 uses Context.GenericTag.
export function makeTag(id: string): any {
  const compat: DualContext = Context;

  if (compat.GenericTag) {
    return compat.GenericTag(id);
  }

  return Context.Service(id);
}

export interface RecordedSpan {
  readonly name: string;
  readonly parentName: string | undefined;
  ended: boolean;
  ok: boolean | undefined;
}

function readParentName(
  parent:
    | Option.Option<{ readonly name?: string }>
    | { readonly name?: string }
    | undefined,
): string | undefined {
  if (!parent) return undefined;

  if (Option.isOption(parent)) {
    return Option.isSome(parent) ? parent.value.name : undefined;
  }

  return parent.name;
}

type FakeSpanNodes =
  | { readonly _tag: 'Started'; readonly startTime: bigint }
  | {
      readonly _tag: 'Span';
      readonly name: string;
      readonly spanId: string;
      readonly traceId: string;
      readonly sampled: boolean;
      readonly parent: any;
      readonly context: any;
      readonly links: any;
      readonly kind: any;
      readonly attributes: Map<string, unknown>;
      readonly status: any;
      readonly end: (endTime: bigint, exit: Exit.Exit<any, any>) => void;
      readonly attribute: () => void;
      readonly event: () => void;
      readonly addLinks: () => void;
    };

const FakeSpanNodes = Data.taggedEnum<FakeSpanNodes>();

// Effect 4 passes a single options object to Tracer.span; Effect 3 passes positional args and requires Tracer.context.
export function makeTestTracer() {
  const spans: RecordedSpan[] = [];
  const isEffect3 = !('NativeSpan' in Tracer);

  const spanImpl = (first: any, ...rest: any[]): any => {
    const name: string = isEffect3 ? first : first.name;
    const parent = isEffect3 ? rest[0] : first.parent;
    const context = isEffect3 ? rest[1] : first.annotations;
    const links = isEffect3 ? rest[2] : first.links;
    const startTime: bigint = isEffect3 ? rest[3] : first.startTime;
    const kind = isEffect3 ? rest[4] : first.kind;

    const record: RecordedSpan = {
      name,
      parentName: readParentName(parent),
      ended: false,
      ok: undefined,
    };

    spans.push(record);

    return FakeSpanNodes.Span({
      name,
      spanId: `span-${spans.length}`,
      traceId: 'trace-test',
      sampled: true,
      parent,
      context,
      links,
      kind,
      attributes: new Map(),
      status: FakeSpanNodes.Started({ startTime }),
      end(_endTime: bigint, exit: Exit.Exit<any, any>) {
        record.ended = true;
        record.ok = Exit.isSuccess(exit);
      },
      attribute() {},
      event() {},
      addLinks() {},
    });
  };

  // SAFETY: Effect 3 and Effect 4 declare different Tracer.make parameter shapes.
  const tracer = Tracer.make(
    (isEffect3
      ? {
          span: spanImpl,
          context: (f: () => any) => f(),
        }
      : { span: spanImpl }) as any,
  );

  return { spans, tracer };
}
