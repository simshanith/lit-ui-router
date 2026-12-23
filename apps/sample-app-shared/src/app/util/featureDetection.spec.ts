import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  canUseNavigationAPI,
  chooseLocationPlugin,
  describeInstalledLocationPlugin,
  describeLocationPlugin,
  featureFlags,
  type FeatureFlagDefinitions,
  isValidLocationPlugin,
  LOCATION_PLUGIN_AUTO,
  parseFeatureParams,
  resolveLocationPlugin,
  resolveLocationPluginFeature,
} from './featureDetection.js';

const ENV_KEY = 'VITE_SAMPLE_APP_LOCATION_PLUGIN';

const originalHref = window.location.href;

// the Navigation interface global is an independent signal from window.navigation
const shipsNavigationAPI = typeof Navigation !== 'undefined';

// the tester iframe URL carries params vitest needs, so add to it rather than replace it
const setFeatureParam = (key: string, value: string) => {
  const url = new URL(window.location.href);
  url.searchParams.set(`feature-${key}`, value);
  history.replaceState(null, '', url);
};

// SAFETY: featureFlags.save writes the flags object as JSON
const readStoredFlags = () =>
  JSON.parse(
    sessionStorage.getItem('featureFlags') ?? '{}',
  ) as Partial<FeatureFlagDefinitions>;

const clearFlags = () => {
  // reset the module singleton's in-memory flags, then the storage itself
  featureFlags.resetAll();
  sessionStorage.clear();
};

describe('feature detection', () => {
  beforeEach(clearFlags);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    history.replaceState(null, '', originalHref);
    clearFlags();
  });

  describe('parseFeatureParams', () => {
    it('strips the feature- prefix', () => {
      expect(
        parseFeatureParams('?feature-location-plugin=navigation&feature-x=1'),
      ).toEqual({ 'location-plugin': 'navigation', x: '1' });
    });

    it('ignores params without the prefix', () => {
      expect(parseFeatureParams('?location-plugin=hash&debug=1')).toEqual({});
    });

    it('returns an empty object for an empty search', () => {
      expect(parseFeatureParams('')).toEqual({});
    });

    it('keeps the last value of a repeated key', () => {
      expect(parseFeatureParams('?feature-x=1&feature-x=2')).toEqual({
        x: '2',
      });
    });

    it('keeps an = inside a value', () => {
      expect(parseFeatureParams('?feature-token=a=b')).toEqual({
        token: 'a=b',
      });
    });
  });

  describe('isValidLocationPlugin', () => {
    it.each(['pushState', 'navigation', 'hash'])('accepts %s', (value) => {
      expect(isValidLocationPlugin(value)).toBe(true);
    });

    it('rejects undefined', () => {
      expect(isValidLocationPlugin(undefined)).toBe(false);
    });

    it('rejects an unknown symbol', () => {
      expect(isValidLocationPlugin('memory')).toBe(false);
    });
  });

  describe('canUseNavigationAPI', () => {
    it.runIf(shipsNavigationAPI)(
      'is true in a browser that ships the Navigation API',
      () => {
        expect(canUseNavigationAPI()).toBe(true);
      },
    );

    it.runIf(!shipsNavigationAPI)(
      'is false in a browser with no window.navigation',
      () => {
        expect(canUseNavigationAPI()).toBe(false);
      },
    );

    it('is false when window.navigation is undefined', () => {
      vi.stubGlobal('navigation', undefined);
      expect(canUseNavigationAPI()).toBe(false);
    });

    it('is false when navigation.navigate is not a function', () => {
      vi.stubGlobal('navigation', { navigate: 'nope' });
      expect(canUseNavigationAPI()).toBe(false);
    });
  });

  describe('resolveLocationPluginFeature', () => {
    it('prefers the stored flag over the env var', () => {
      vi.stubEnv(ENV_KEY, 'hash');
      featureFlags.set('location-plugin', 'navigation');
      expect(resolveLocationPluginFeature()).toBe('navigation');
    });

    it('falls back to the env var when no flag is stored', () => {
      vi.stubEnv(ENV_KEY, 'hash');
      expect(resolveLocationPluginFeature()).toBe('hash');
    });

    it('prefers a URL param over the stored flag', () => {
      featureFlags.set('location-plugin', 'navigation');
      setFeatureParam('location-plugin', 'hash');
      expect(resolveLocationPluginFeature()).toBe('hash');
    });

    it('returns an invalid env value unvalidated', () => {
      vi.stubEnv(ENV_KEY, 'memory');
      expect(resolveLocationPluginFeature()).toBe('memory');
    });

    it('reads a default env var as no preference', () => {
      vi.stubEnv(ENV_KEY, LOCATION_PLUGIN_AUTO);
      expect(resolveLocationPluginFeature()).toBeUndefined();
    });

    it('stops at a default URL param instead of reading the env var', () => {
      vi.stubEnv(ENV_KEY, 'hash');
      setFeatureParam('location-plugin', LOCATION_PLUGIN_AUTO);
      expect(resolveLocationPluginFeature()).toBeUndefined();
    });
  });

  describe('resolveLocationPlugin', () => {
    it('keeps navigation when the Navigation API is available', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      featureFlags.set('location-plugin', 'navigation');
      expect(resolveLocationPlugin()).toBe('navigation');
    });

    it('downgrades navigation to pushState without the Navigation API', () => {
      vi.stubGlobal('navigation', undefined);
      featureFlags.set('location-plugin', 'navigation');
      expect(resolveLocationPlugin()).toBe('pushState');
    });

    it('downgrades a navigation env var too', () => {
      vi.stubGlobal('navigation', undefined);
      vi.stubEnv(ENV_KEY, 'navigation');
      expect(resolveLocationPlugin()).toBe('pushState');
    });

    it('keeps hash whatever the Navigation API support', () => {
      vi.stubGlobal('navigation', undefined);
      featureFlags.set('location-plugin', 'hash');
      expect(resolveLocationPlugin()).toBe('hash');
    });

    it('auto-detects past an unrecognized preference', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, 'memory');
      expect(resolveLocationPlugin()).toBe('navigation');
    });

    it('auto-detects when the env var is default', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, LOCATION_PLUGIN_AUTO);
      expect(resolveLocationPlugin()).toBe('navigation');
    });

    it('defaults to navigation when nothing is configured', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, undefined);
      expect(resolveLocationPlugin()).toBe('navigation');
    });

    it('defaults to pushState when the browser lacks the Navigation API', () => {
      vi.stubGlobal('navigation', undefined);
      vi.stubEnv(ENV_KEY, undefined);
      expect(resolveLocationPlugin()).toBe('pushState');
    });
  });

  describe('describeLocationPlugin', () => {
    it('reports an auto-detected navigation resolution', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, undefined);
      expect(describeLocationPlugin()).toEqual({
        plugin: 'navigation',
        source: 'auto',
        downgraded: false,
      });
    });

    it('reports the auto fallback without the Navigation API', () => {
      vi.stubGlobal('navigation', undefined);
      vi.stubEnv(ENV_KEY, undefined);
      expect(describeLocationPlugin()).toEqual({
        plugin: 'pushState',
        source: 'auto',
        downgraded: false,
      });
    });

    it('names the URL param as the source', () => {
      setFeatureParam('location-plugin', 'hash');
      expect(describeLocationPlugin()).toMatchObject({
        plugin: 'hash',
        source: 'url',
      });
    });

    it('names session storage as the source', () => {
      featureFlags.set('location-plugin', 'hash');
      expect(describeLocationPlugin()).toMatchObject({
        plugin: 'hash',
        source: 'session',
      });
    });

    it('names the env var as the source', () => {
      vi.stubEnv(ENV_KEY, 'hash');
      expect(describeLocationPlugin()).toMatchObject({
        plugin: 'hash',
        source: 'env',
      });
    });

    it('flags a downgrade and keeps the source that asked for it', () => {
      vi.stubGlobal('navigation', undefined);
      featureFlags.set('location-plugin', 'navigation');
      expect(describeLocationPlugin()).toEqual({
        plugin: 'pushState',
        source: 'session',
        downgraded: true,
      });
    });

    it('reports auto for the default sentinel, not the env var beneath it', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, 'hash');
      setFeatureParam('location-plugin', LOCATION_PLUGIN_AUTO);
      expect(describeLocationPlugin()).toMatchObject({
        plugin: 'navigation',
        source: 'auto',
      });
    });

    it('reports auto for an unrecognized env value', () => {
      vi.stubGlobal('navigation', { navigate: () => undefined });
      vi.stubEnv(ENV_KEY, 'memory');
      expect(describeLocationPlugin()).toMatchObject({
        plugin: 'navigation',
        source: 'auto',
      });
    });
  });

  describe('chooseLocationPlugin', () => {
    it('chooses navigation without the Navigation API too', () => {
      vi.stubGlobal('navigation', undefined);
      vi.stubEnv(ENV_KEY, undefined);
      expect(chooseLocationPlugin()).toEqual({
        plugin: 'navigation',
        source: 'auto',
      });
    });

    it('keeps an explicit preference and its source', () => {
      featureFlags.set('location-plugin', 'pushState');
      expect(chooseLocationPlugin()).toEqual({
        plugin: 'pushState',
        source: 'session',
      });
    });
  });

  describe('describeInstalledLocationPlugin', () => {
    // the fallback decides, whatever this browser ships
    const fallback = { name: 'vanilla.pushStateLocation' };

    it('reports navigation when its plugin was installed', () => {
      expect(
        describeInstalledLocationPlugin(
          { plugin: 'navigation', source: 'session' },
          { name: 'vanilla.navigationLocation' },
        ),
      ).toEqual({ plugin: 'navigation', source: 'session', downgraded: false });
    });

    it('reports a downgrade when a preferred navigation fell back', () => {
      expect(
        describeInstalledLocationPlugin(
          { plugin: 'navigation', source: 'session' },
          fallback,
        ),
      ).toEqual({ plugin: 'pushState', source: 'session', downgraded: true });
    });

    it('reports no downgrade when the app itself chose navigation', () => {
      expect(
        describeInstalledLocationPlugin(
          { plugin: 'navigation', source: 'auto' },
          fallback,
        ),
      ).toEqual({ plugin: 'pushState', source: 'auto', downgraded: false });
    });

    it('reports a hash preference as it is', () => {
      expect(
        describeInstalledLocationPlugin(
          { plugin: 'hash', source: 'url' },
          { name: 'sampleApp.replaceAwareHashLocation' },
        ),
      ).toEqual({ plugin: 'hash', source: 'url', downgraded: false });
    });
  });

  describe('FeatureFlags', () => {
    it('returns the default when nothing is stored', () => {
      expect(featureFlags.get('enable-devtools')).toBe(true);
      expect(featureFlags.get('enable-visualizer')).toBe(false);
      expect(featureFlags.get('location-plugin')).toBeUndefined();
    });

    it('lets a URL param override the stored value', () => {
      featureFlags.set('enable-devtools', true);
      setFeatureParam('enable-devtools', 'false');
      expect(featureFlags.get('enable-devtools')).toBe(false);
      expect(featureFlags.getAll()['enable-devtools']).toBe(false);
      // the override does not rewrite storage
      expect(readStoredFlags()['enable-devtools']).toBe(true);
    });

    it.each([
      ['true', true],
      ['1', true],
      ['false', false],
      ['0', false],
      ['yes', false],
    ])('coerces the boolean param %s to %s', (raw, parsed) => {
      setFeatureParam('enable-api-docs', raw);
      expect(featureFlags.get('enable-api-docs')).toBe(parsed);
    });

    it('leaves a non-boolean param as a string', () => {
      setFeatureParam('location-plugin', 'hash');
      expect(featureFlags.get('location-plugin')).toBe('hash');
    });

    it('reports which flags the URL overrides', () => {
      setFeatureParam('enable-trace', '1');
      expect(featureFlags.isUrlOverridden('enable-trace')).toBe(true);
      expect(featureFlags.isUrlOverridden('enable-devtools')).toBe(false);
    });

    it('drops unknown URL params from getAll', () => {
      setFeatureParam('not-a-flag', '1');
      expect(featureFlags.getAll()).not.toHaveProperty('not-a-flag');
    });

    it('persists a set value', () => {
      featureFlags.set('location-plugin', 'hash');
      expect(readStoredFlags()).toEqual({ 'location-plugin': 'hash' });
    });

    it('toggles a boolean flag and persists it', () => {
      expect(featureFlags.toggle('enable-devtools')).toBe(false);
      expect(featureFlags.get('enable-devtools')).toBe(false);
      expect(readStoredFlags()['enable-devtools']).toBe(false);
      expect(featureFlags.toggle('enable-devtools')).toBe(true);
    });

    it('throws when toggling a non-boolean flag', () => {
      expect(() => featureFlags.toggle('location-plugin')).toThrow(
        'Cannot toggle non-boolean flag: location-plugin',
      );
    });

    it('resets one flag back to its default', () => {
      featureFlags.set('enable-devtools', false);
      featureFlags.set('location-plugin', 'hash');
      featureFlags.reset('enable-devtools');
      expect(featureFlags.get('enable-devtools')).toBe(true);
      expect(featureFlags.get('location-plugin')).toBe('hash');
      expect(readStoredFlags()).toEqual({ 'location-plugin': 'hash' });
    });

    it('resets every flag', () => {
      featureFlags.set('enable-devtools', false);
      featureFlags.set('location-plugin', 'hash');
      featureFlags.resetAll();
      expect(featureFlags.getAll()).toEqual({
        'location-plugin': undefined,
        'enable-devtools': true,
        'enable-otel': true,
        'enable-visualizer': false,
        'enable-trace': import.meta.env.VITE_TRACE === 'true',
        'enable-api-docs': false,
      });
      expect(readStoredFlags()).toEqual({});
    });

    it('survives corrupt JSON in session storage', () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      sessionStorage.setItem('featureFlags', '{not json');
      expect(() => featureFlags.load()).not.toThrow();
      expect(logged).toHaveBeenCalled();
      expect(featureFlags.get('enable-devtools')).toBe(true);
      logged.mockRestore();
    });
  });
});
