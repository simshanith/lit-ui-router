import { html, LitElement, css, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import {
  bootedLocationPlugin,
  canUseNavigationAPI,
  describeLocationPlugin,
  featureFlags,
  type FeatureFlagDefinitions,
  type LocationPluginFeatureSymbol,
  type LocationPluginSource,
  type ResolvedLocationPlugin,
} from '../util/featureDetection.js';

/** Flag keys whose declared value type is assignable to `T`. */
type FlagKeysOfType<T> = {
  [K in keyof FeatureFlagDefinitions]: FeatureFlagDefinitions[K] extends T
    ? K
    : never;
}[keyof FeatureFlagDefinitions];

interface FlagConfigBase {
  label: string;
  description: string;
  /** Re-read on every render, so it tracks a pending selection. */
  status?: () => TemplateResult;
}

interface BooleanFlagConfig extends FlagConfigBase {
  key: FlagKeysOfType<boolean>;
  type: 'boolean';
}

interface SelectFlagConfig extends FlagConfigBase {
  key: FlagKeysOfType<string | undefined>;
  type: 'select';
  options: { value: string | undefined; label: string }[];
}

// Discriminated so `type` correlates the control with the flag's value type.
type FlagConfig = BooleanFlagConfig | SelectFlagConfig;

const navigationApiLabel = canUseNavigationAPI()
  ? 'Navigation API (Available)'
  : 'Navigation API (Not supported)';

const PLUGIN_LABELS: Record<LocationPluginFeatureSymbol, string> = {
  hash: 'Hash',
  pushState: 'Push State',
  navigation: 'Navigation API',
};

const SOURCE_LABELS: Record<LocationPluginSource, string> = {
  url: 'from the URL param',
  session: 'from this session',
  env: 'from VITE_SAMPLE_APP_LOCATION_PLUGIN',
  auto: 'auto-detected',
};

function describeResolution(resolved: ResolvedLocationPlugin): string {
  const why = resolved.downgraded
    ? `${SOURCE_LABELS[resolved.source]}, downgraded: no Navigation API`
    : SOURCE_LABELS[resolved.source];

  return `${PLUGIN_LABELS[resolved.plugin]} (${why})`;
}

/** The select shows the preference; this shows what the router resolved it to. */
function renderLocationPluginStatus(): TemplateResult {
  const pending = describeLocationPlugin();
  const booted = bootedLocationPlugin();

  if (!booted) {
    return html`<div class="flag-resolved">
      Resolves to: ${describeResolution(pending)}
    </div>`;
  }

  return html`
    <div class="flag-resolved">In use: ${describeResolution(booted)}</div>
    ${
      pending.plugin === booted.plugin
        ? ''
        : html`<div class="flag-pending">
            Reload to use ${describeResolution(pending)}
          </div>`
    }
  `;
}

const FLAG_CONFIGS: FlagConfig[] = [
  {
    key: 'location-plugin',
    label: 'Location Plugin',
    description: 'Router location strategy (requires page reload)',
    status: renderLocationPluginStatus,
    type: 'select',
    options: [
      { value: undefined, label: 'Auto-detect' },
      { value: 'hash', label: 'Hash' },
      { value: 'pushState', label: 'Push State' },
      { value: 'navigation', label: navigationApiLabel },
    ],
  },
  {
    key: 'enable-devtools',
    label: 'Enable Devtools',
    description: 'Show the ui-router-devtools panel (requires page reload)',
    type: 'boolean',
  },
  {
    key: 'enable-otel',
    label: 'Enable OpenTelemetry',
    description:
      'Show OpenTelemetry spans in the devtools Timeline; they stay in the page unless an OTLP endpoint is set (needs Devtools; requires page reload)',
    type: 'boolean',
  },
  {
    key: 'enable-visualizer',
    label: 'Enable Visualizer',
    description:
      'Show the @uirouter/visualizer state tree and transition log (requires page reload)',
    type: 'boolean',
  },
  {
    key: 'enable-trace',
    label: 'Enable Trace',
    description: 'Enable transition/view tracing in console',
    type: 'boolean',
  },
  {
    key: 'enable-api-docs',
    label: 'Enable API Docs',
    description:
      'Show the Custom Elements Manifest API viewer below the app (requires page reload)',
    type: 'boolean',
  },
];

@customElement('feature-flags-panel')
export class FeatureFlagsPanel extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 1rem;
      border: 1px solid #ddd;
      border-radius: 4px;
      margin-block-start: 1rem;
    }

    h2 {
      font-size: 1.17em;
      margin-block-start: 0;
      margin-block-end: 1rem;
    }

    .flag-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-block: 0.5rem;
      border-block-end: 1px solid #eee;
    }

    .flag-row:last-child {
      border-block-end: none;
    }

    .flag-info {
      flex: 1;
    }

    .flag-label {
      display: block;
      font-weight: bold;
    }

    .flag-description {
      font-size: 0.85em;
      color: #666;
    }

    .flag-control {
      margin-inline-start: 1rem;
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .flag-resolved {
      font-size: 0.85em;
      color: #333;
    }

    .flag-pending {
      font-size: 0.85em;
      color: #f0ad4e;
    }

    .url-override {
      font-size: 0.75em;
      color: #f0ad4e;
      margin-inline-start: 0.5rem;
    }

    .actions {
      margin-block-start: 1rem;
      padding-block-start: 1rem;
      border-block-start: 1px solid #ddd;
      display: flex;
      gap: 0.5rem;
    }
  `;

  @state()
  private _flags: FeatureFlagDefinitions = featureFlags.getAll();

  private _handleBooleanChange(flag: keyof FeatureFlagDefinitions, e: Event) {
    // SAFETY: bound only to the flag checkbox <input> in render
    const checked = (e.target as HTMLInputElement).checked;
    featureFlags.set(flag, checked);
    this._flags = featureFlags.getAll();
  }

  private _handleSelectChange(flag: keyof FeatureFlagDefinitions, e: Event) {
    // SAFETY: bound only to the flag <select> in render
    const value = (e.target as HTMLSelectElement).value;

    if (value === '') {
      featureFlags.reset(flag);
    } else {
      // SAFETY: the <select> offers only this flag's config.options values
      featureFlags.set(flag, value as FeatureFlagDefinitions[typeof flag]);
    }

    this._flags = featureFlags.getAll();
  }

  private _handleReset(flag: keyof FeatureFlagDefinitions) {
    featureFlags.reset(flag);
    this._flags = featureFlags.getAll();
  }

  private _handleResetAll() {
    featureFlags.resetAll();
    this._flags = featureFlags.getAll();
  }

  private _handleApply() {
    document.location.reload();
  }

  private _renderFlagControl(config: FlagConfig): TemplateResult {
    const isOverridden = featureFlags.isUrlOverridden(config.key);

    if (config.type === 'boolean') {
      const value = this._flags[config.key];

      return html`
        <input
          type="checkbox"
          id=${config.key}
          ?checked=${value}
          ?disabled=${isOverridden}
          @change=${(e: Event) => this._handleBooleanChange(config.key, e)}
        />
      `;
    }

    const value = this._flags[config.key];

    return html`
      <select
        id=${config.key}
        ?disabled=${isOverridden}
        @change=${(e: Event) => this._handleSelectChange(config.key, e)}
      >
        ${config.options.map(
          (opt) => html`
            <option value=${opt.value ?? ''} ?selected=${value === opt.value}>
              ${opt.label}
            </option>
          `,
        )}
      </select>
    `;
  }

  render() {
    return html`
      <h2>Feature Flags</h2>

      ${FLAG_CONFIGS.map(
        (config) => html`
          <div class="flag-row">
            <div class="flag-info">
              <label class="flag-label" for=${config.key}>
                ${config.label}
                ${
                  featureFlags.isUrlOverridden(config.key)
                    ? html`<span class="url-override">(URL override)</span>`
                    : ''
                }
              </label>
              <div class="flag-description">${config.description}</div>
              ${config.status?.() ?? ''}
            </div>
            <div class="flag-control">
              ${this._renderFlagControl(config)}
              <button
                class="btn btn-sm"
                @click=${() => this._handleReset(config.key)}
                title="Reset to default"
              >
                <i class="fa fa-undo"></i>
              </button>
            </div>
          </div>
        `,
      )}

      <div class="actions">
        <button class="btn btn-secondary" @click=${this._handleResetAll}>
          Reset All
        </button>
        <button class="btn btn-primary" @click=${this._handleApply}>
          Apply & Reload
        </button>
      </div>
    `;
  }
}

export default FeatureFlagsPanel;
