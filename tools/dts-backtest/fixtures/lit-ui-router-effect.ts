import { html, LitElement, type TemplateResult } from 'lit';
import { Effect, SubscriptionRef } from 'effect';
import { UIRouterLit } from 'lit-ui-router';
import { UIRouterLit as RuntimeUIRouterLit } from 'lit-ui-router/runtime/pure';
import {
  RefController,
  RouterRefController,
  routeRef,
  type RefControllerOptions,
  type RouteRefRouter,
  type RouteSnapshot,
  type RouterRefControllerOptions,
} from 'lit-ui-router-effect';

const structuralEquals = <T>(a: T, b: T): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const structural: RefControllerOptions<string | undefined> = {
  equals: structuralEquals,
  onChange: (value) => void value,
};

export class NavElement extends LitElement {
  private readonly route = routeRef(new UIRouterLit());

  private readonly count = Effect.runSync(SubscriptionRef.make(0));

  private readonly stateName = new RouterRefController(
    this,
    (route: RouteSnapshot) => route.current?.name,
    structural satisfies RouterRefControllerOptions<string | undefined>,
  );

  private readonly params = new RefController(
    this,
    [this.route, this.count],
    // SAFETY: the `id` param, when present, is a string-typed path param
    (route, count) => ({ id: route.params.id as string | undefined, count }),
    { equals: structuralEquals },
  );

  private readonly onRuntime = new RouterRefController(
    this,
    (route) => route.current?.name,
    { router: new RuntimeUIRouterLit() },
  );

  follow(router: RouteRefRouter): void {
    this.onRuntime.setRouter(router);
  }

  render(): TemplateResult {
    const transition = this.params.value.count;

    return html`${this.stateName.value} ${this.params.value.id} ${transition}`;
  }
}
