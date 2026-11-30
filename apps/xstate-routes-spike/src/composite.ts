import type { RawParams, StateRule, UIRouter } from '@uirouter/core';

import {
  createMachineRouter,
  type GuardContext,
  type Implementations,
  type MachineEvent,
  type MachineRouter,
  type SendResult,
} from './machineRouter.ts';
import { project } from './project.ts';
import type { MachineData } from './schema.ts';

export interface Composite<E extends MachineEvent> {
  regions: Record<string, MachineRouter<E>>;
  /** the region whose router owns the URL */
  main: string;
  start(): Promise<void>;
  /** sends one event to every region, in declaration order */
  send(event: E): Promise<Record<string, SendResult>>;
  /** each region's current router state */
  value(): Record<string, string>;
  /** the main URL with every other region serialised into a query param */
  href(): string;
  /** restores every region from an `href()` string */
  restore(href: string): Promise<void>;
}

async function restoreRegion(router: UIRouter, path: string | null) {
  const match = path ? router.urlService.match({ path }) : undefined;
  // SAFETY: a STATE rule is a StateRule
  const rule = match?.rule as StateRule | undefined;

  if (!match || rule?.type !== 'STATE') throw new Error(`no state for ${path}`);

  // SAFETY: a StateRule's match is the parameter values of its URL
  const params = match.match as RawParams;
  await router.stateService.go(rule.state, params, {
    custom: { restore: true },
  });
}

/** One router per region of a parallel root; the first region owns the URL. */
export function createComposite<E extends MachineEvent>(
  machine: MachineData,
  implementations: Implementations<E>,
  order: readonly string[] = Object.keys(machine.states ?? {}),
): Composite<E> {
  if (machine.type !== 'parallel') throw new Error('the root must be parallel');
  const regions: Record<string, MachineRouter<E>> = {};

  // a guard reads the live routers, so a region that already moved shows its new state
  const context: GuardContext = {
    get value() {
      return Object.fromEntries(
        Object.entries(regions).map(([name, region]) => [
          name,
          region.current(),
        ]),
      );
    },
  };

  for (const name of order) {
    const region = createMachineRouter(
      project(machine, name),
      implementations,
      context,
    );

    regions[name] = region;
  }

  const [main, ...others] = order;

  if (!main) throw new Error('a parallel root needs a region');

  const region = (name: string) => regions[name];

  return {
    regions,
    main,
    start: async () => {
      for (const name of order) await region(name).start();
    },
    send: async (event) => {
      const results: Record<string, SendResult> = {};

      for (const name of order) results[name] = await region(name).send(event);

      return results;
    },
    value: () =>
      Object.fromEntries(order.map((name) => [name, region(name).current()])),
    href: () => {
      const url = new URL(region(main).router.urlService.url(), 'memory:/');

      for (const name of others) {
        url.searchParams.set(name, region(name).router.urlService.url());
      }

      return `${url.pathname}${url.search}`;
    },
    restore: async (href) => {
      const url = new URL(href, 'memory:/');
      await restoreRegion(region(main).router, url.pathname);

      for (const name of others) {
        await restoreRegion(region(name).router, url.searchParams.get(name));
      }
    },
  };
}
