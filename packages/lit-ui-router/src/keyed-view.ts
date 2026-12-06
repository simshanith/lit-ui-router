// lit's `keyed()` resets the part's committed value before the part clears it, so the dropped template's async directives never disconnect.
import type { TemplateResult } from 'lit';
import { Directive, directive } from 'lit/directive.js';
import type { ChildPart, DirectiveResult } from 'lit/directive.js';
import { clearPart, setCommittedValue } from 'lit/directive-helpers.js';
import type { ViewConfig } from '@uirouter/core';

class KeyedView extends Directive {
  private config: ViewConfig | undefined;

  render(_config: ViewConfig, template: TemplateResult): TemplateResult {
    return template;
  }

  override update(
    part: ChildPart,
    [config, template]: [ViewConfig, TemplateResult],
  ): TemplateResult {
    if (config !== this.config) {
      // a first config leaves the part alone: hydration adopts the nodes it holds
      if (this.config) clearPart(part);

      setCommittedValue(part);
      this.config = config;
    }

    return template;
  }
}

/**
 * `keyed()` for a `<ui-view>` render: a new `config` disconnects and removes
 * the template the part held, then renders `template` from fresh nodes.
 *
 * @internal
 */
export const keyedView: (
  config: ViewConfig,
  template: TemplateResult,
) => DirectiveResult<typeof KeyedView> = directive(KeyedView);
