// Shared custom-element registration guard used by the runtime entry without pulling `@uirouter/core` types into `dist/runtime.d.ts`.

/** @internal */
export function defineElement(
  tag: string,
  ctor: CustomElementConstructor,
): void {
  const defined = customElements.get(tag);

  if (!defined) {
    customElements.define(tag, ctor);
  } else if (defined !== ctor && !(defined.prototype instanceof ctor)) {
    console.warn(
      `lit-ui-router: <${tag}> is already defined by ${defined.name || 'an anonymous class'}; lit-ui-router did not register its own. ` +
        'Import names from lit-ui-router/pure if another package is meant to own the tag, otherwise two copies of lit-ui-router may be loaded.',
    );
  }
}
