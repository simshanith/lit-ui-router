// The server entry comes first, so the root entry's tag map is read before the runtime's.
import { renderToString } from 'lit-ui-router-ssr';
import 'lit-ui-router/runtime/tag-map';
import {
  provideRouter,
  requestRouter,
  withRouterSync,
  type ContextRouter,
} from 'lit-ui-router/context';
import { UIRouterLit, type UIViewInjectedProps } from 'lit-ui-router/runtime';

export { renderToString };

// Only the runtime tag map fills in RouterContextTypes, so the runtime's router wins in any order.
export const provided = (value: ContextRouter): UIRouterLit => value;

const router = new UIRouterLit();

export const uninstall: () => void = provideRouter(document.body, router);

export const requested: UIRouterLit | undefined = requestRouter(document.body);

export const scoped = (props: UIViewInjectedProps): number =>
  withRouterSync(props.router, () => 1);
