/**
 * A value for a `.style=${…}` binding. Assigning `element.style` sets its `cssText` through CSSOM, which a page's
 * `style-src` doesn't restrict as it does a `style` attribute.
 */
export const inlineStyle = (text: string): CSSStyleDeclaration =>
  // SAFETY: `style` forwards an assigned string to `cssText`; the template checker knows only the getter's type
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a string and a CSSStyleDeclaration share no type
  text as unknown as CSSStyleDeclaration;
