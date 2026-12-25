import 'lit-ui-router/runtime/tag-map';
import type { ContextRouter } from 'lit-ui-router/context';
import { UIRouterLit, UIRouterLitElement, UiView } from 'lit-ui-router/pure';

// The tag map types the elements' router as the runtime's, program-wide, so a core router no longer fits.

const router = new UIRouterLit();

export const view: UiView = new UiView();

// @ts-expect-error TS2739: the core router lacks the runtime router's members
view.uiRouter = router;

export const routerEl: UIRouterLitElement = new UIRouterLitElement();

// @ts-expect-error TS2739: as above
routerEl.uiRouter = router;

export class Mine extends UiView {
  // @ts-expect-error TS2416: an override narrows the runtime's router to core's
  declare uiRouter: UIRouterLit;
}

// Annotated with the program's router, an override holds.
export class Theirs extends UiView {
  declare uiRouter: ContextRouter;
}
